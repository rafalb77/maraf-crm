import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { audit } from '@/lib/audit-log'
import { sendEmail, toFriendlyMailError } from '@/lib/mailer'
import { hashToken, json, jsonError, newToken, requireUser } from '@/lib/odbiory/server'
import { CHANGE_KIND_LABELS, CHANGE_TOKEN_DAYS, type ChangeKind } from '@/lib/zmiany/constants'
import { escapeHtml, logChangeEvent } from '@/lib/zmiany/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function baseUrl(req: NextRequest): string {
  const env = process.env.NEXTAUTH_URL?.replace(/\/$/, '')
  return env || req.nextUrl.origin
}

/**
 * POST /api/zmiany/[id]/dispatch — wyślij pozycje zmiany do wykonawcy.
 * Body: { subcontractorId, send?: boolean, to?: string, message?: string }.
 * Tworzy prywatny link /z/[token] obejmujący wszystkie pozycje tej zmiany przypisane do
 * wykonawcy i — jeśli send — mail z linkiem. Link wraca zawsze (można przekazać SMS-em).
 * Poprzedni link tego wykonawcy do tej zmiany przestaje działać (jeden aktualny).
 * Wykonawca NIE widzi danych klienta ani rozliczenia (płatna / w cenie lokalu).
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await requireUser()
  if (!user) return jsonError('Unauthorized', 401)
  let body: any
  try {
    body = await req.json()
  } catch {
    return jsonError('Nieprawidłowe dane')
  }
  const subcontractorId = String(body.subcontractorId || '')
  if (!subcontractorId) return jsonError('Wybierz wykonawcę')

  const [change, sub] = await Promise.all([
    prisma.unitChange.findUnique({
      where: { id: params.id },
      include: { unit: { select: { number: true } }, items: { where: { subcontractorId }, orderBy: { position: 'asc' } } },
    }),
    prisma.subcontractor.findUnique({ where: { id: subcontractorId } }),
  ])
  if (!change) return jsonError('Zmiana nie istnieje', 404)
  if (!sub) return jsonError('Wykonawca nie istnieje', 404)
  const items = change.items.filter((i) => i.status !== 'NIEWYKONALNA')
  if (items.length === 0) return jsonError('Ten wykonawca nie ma przypisanych pozycji w tej zmianie')

  await prisma.unitChangeDispatch.updateMany({
    where: { changeId: change.id, subcontractorId, status: { not: 'ZAMKNIETY' } },
    data: { status: 'ZAMKNIETY' },
  })
  const token = newToken()
  const dispatch = await prisma.unitChangeDispatch.create({
    data: {
      changeId: change.id,
      subcontractorId,
      tokenHash: hashToken(token),
      tokenExpiresAt: new Date(Date.now() + CHANGE_TOKEN_DAYS * 24 * 3600 * 1000),
      createdById: user.id || null,
    },
  })
  const url = `${baseUrl(req)}/z/${token}`

  let sent = false
  let sentTo: string | null = null
  let mailError: string | null = null
  const to = body.to ? String(body.to).trim() : sub.email
  if (body.send !== false && to) {
    const message = body.message ? String(body.message).slice(0, 2000) : ''
    const rows = items
      .map(
        (i) =>
          `<li><b>${escapeHtml(CHANGE_KIND_LABELS[i.kind as ChangeKind] || i.kind)}</b>` +
          (i.description ? ` — ${escapeHtml(i.description).replace(/\n/g, '<br>')}` : '') +
          `</li>`,
      )
      .join('')
    const html =
      `<div style="font-family:Arial,sans-serif;font-size:14px;color:#111">` +
      `<p>Dzień dobry,</p>` +
      `<p>prosimy o wycenę i potwierdzenie wykonania zmiany lokatorskiej <b>${escapeHtml(change.number)}</b>` +
      (change.unit ? ` w lokalu <b>${escapeHtml(change.unit.number)}</b>` : '') +
      ` — ${escapeHtml(change.title)}.</p>` +
      `<ul>${rows}</ul>` +
      (message ? `<p>${escapeHtml(message).replace(/\n/g, '<br>')}</p>` : '') +
      `<p><a href="${url}" style="display:inline-block;background:#1F2D3F;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">Otwórz zmianę: opis, rysunki, wycena</a></p>` +
      `<p style="color:#555">Link otwiera się na telefonie i komputerze, bez logowania. Znajdą tam Państwo pełny opis i załączniki od klienta. ` +
      `Prosimy wpisać wycenę netto i termin albo zaznaczyć, że zmiana jest niewykonalna, a po robocie — oznaczyć „Wykonane". Link jest prywatny — prosimy nie przekazywać go dalej.</p>` +
      (change.deadline
        ? `<p>Termin, do którego zmiana musi być wykonana: <b>${change.deadline.toLocaleDateString('pl-PL', { timeZone: 'Europe/Warsaw' })}</b>.</p>`
        : '') +
      `<p style="color:#555;font-size:12px">Wiadomość wysłana z MARAF CRM przez ${escapeHtml(user.name)}.</p></div>`
    try {
      const info: any = await sendEmail({
        to,
        subject: `Zmiana lokatorska ${change.number}${change.unit ? ' · lokal ' + change.unit.number : ''} — prośba o wycenę`,
        html,
        headers: { 'X-Auto-Response-Suppress': 'All' },
      })
      const rejected = Array.isArray(info?.rejected) && info.rejected.length > 0
      const accepted = Array.isArray(info?.accepted) ? info.accepted.length : 1
      if (rejected || accepted === 0) mailError = 'Serwer pocztowy odrzucił adres odbiorcy'
      else {
        sent = true
        sentTo = to
      }
    } catch (e: any) {
      try {
        mailError = toFriendlyMailError(e).message
      } catch {
        mailError = e?.message || 'Błąd wysyłki'
      }
    }
  } else if (body.send !== false && !to) {
    mailError = 'Wykonawca nie ma adresu e-mail — przekaż link ręcznie'
  }

  await prisma.unitChangeDispatch.update({
    where: { id: dispatch.id },
    data: { status: sent ? 'WYSLANY' : 'UTWORZONY', sentAt: sent ? new Date() : null, sentTo },
  })
  await prisma.unitChangeItem.updateMany({
    where: { id: { in: items.filter((i) => i.status === 'NOWA').map((i) => i.id) } },
    data: { status: 'WYSLANA' },
  })
  if (change.status === 'ZGLOSZONA') {
    await prisma.unitChange.update({ where: { id: change.id }, data: { status: 'W_WYCENIE' } })
  }
  await logChangeEvent(
    change.id,
    'WYSLANO',
    `${sub.name}: ${items.length} poz.${sent ? ` — mail na ${sentTo}` : ' — link utworzony (bez maila)'}`,
    { name: user.name },
  )
  void audit({
    userId: user.id,
    userEmail: user.email,
    action: sent ? 'NOTIFY_EMAIL' : 'CREATE',
    entity: 'UnitChangeDispatch',
    entityId: dispatch.id,
    path: req.nextUrl.pathname,
    metadata: { changeId: change.id, subcontractorId, count: items.length, sent, sentTo },
  })
  return json({ id: dispatch.id, url, count: items.length, sent, sentTo, mailError }, 201)
}
