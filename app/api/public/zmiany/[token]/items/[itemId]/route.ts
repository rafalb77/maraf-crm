import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { json, jsonError } from '@/lib/odbiory/server'
import { rateLimit } from '@/lib/rate-limit'
import { extractRequestMeta } from '@/lib/audit-log'
import { CHANGE_KIND_LABELS, fmtZl, type ChangeKind } from '@/lib/zmiany/constants'
import { logChangeEvent, parseMoney, resolveChangeToken, saveChangeFile, validateChangeFile } from '@/lib/zmiany/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * POST /api/public/zmiany/[token]/items/[itemId] — odpowiedź wykonawcy (multipart).
 * Pola: action = ACCEPT | QUOTE | REJECT | DONE, cost (zł netto), dueAt (YYYY-MM-DD),
 * note, files (zdjęcia / dokumenty wykonawcy — opcjonalnie).
 *  - ACCEPT: „przyjąłem do wiadomości"
 *  - QUOTE:  wycena + termin (można poprawić, dopóki zmiana nie jest zlecona)
 *  - REJECT: niewykonalne (wymaga powodu)
 *  - DONE:   wykonane; gdy wszystkie pozycje zleconej zmiany są wykonane → zmiana „Wykonana"
 */
export async function POST(req: NextRequest, { params }: { params: { token: string; itemId: string } }) {
  const { ip } = extractRequestMeta(req)
  if (!rateLimit(`zmiany-pub-w:${ip}`, 40, 60_000).allowed) return jsonError('Zbyt wiele żądań — spróbuj za chwilę', 429)
  const ctx = await resolveChangeToken(params.token)
  if (!ctx) return jsonError('Link jest nieprawidłowy albo wygasł', 404)
  const { dispatch, change } = ctx
  const item = ctx.items.find((i) => i.id === params.itemId)
  if (!item) return jsonError('Pozycja nie istnieje', 404)
  if (change.status === 'ROZLICZONA' || change.status === 'ODRZUCONA') {
    return jsonError('Ta zmiana jest już zamknięta — w razie pytań prosimy o kontakt')
  }

  const fd = await req.formData().catch(() => null)
  if (!fd) return jsonError('Nieprawidłowe dane')
  const action = String(fd.get('action') || '')
  const note = String(fd.get('note') || '').trim().slice(0, 2000) || null
  const files = fd.getAll('files').filter((f): f is File => f instanceof File && f.size > 0).slice(0, 10)
  for (const f of files) {
    const err = validateChangeFile(f)
    if (err) return jsonError(err, 415)
  }

  const kindLabel = CHANGE_KIND_LABELS[item.kind as ChangeKind] || item.kind
  const data: any = {}
  let details = ''

  if (action === 'ACCEPT') {
    if (item.status !== 'NOWA' && item.status !== 'WYSLANA') return jsonError('Pozycja jest już w dalszym etapie')
    data.status = 'PRZYJETA'
    if (note) data.contractorNote = note
    details = `${kindLabel}: przyjęto do realizacji`
  } else if (action === 'QUOTE') {
    if (item.status === 'WYKONANA') return jsonError('Pozycja jest już wykonana')
    if (change.status === 'ZLECONA' || change.status === 'WYKONANA') {
      return jsonError('Zmiana jest już zlecona — zmianę wyceny prosimy uzgodnić telefonicznie')
    }
    const cost = parseMoney(fd.get('cost'))
    if (cost === null) return jsonError('Podaj kwotę wyceny (zł netto); wpisz 0, jeśli bez dopłaty')
    const dueRaw = String(fd.get('dueAt') || '')
    const dueAt = /^\d{4}-\d{2}-\d{2}$/.test(dueRaw) ? new Date(`${dueRaw}T12:00:00Z`) : null
    data.status = 'WYCENIONA'
    data.cost = cost
    data.contractorDueAt = dueAt
    data.contractorNote = note
    details = `${kindLabel}: wycena ${fmtZl(cost)} netto${dueAt ? `, termin ${dueAt.toLocaleDateString('pl-PL')}` : ''}`
  } else if (action === 'REJECT') {
    if (item.status === 'WYKONANA') return jsonError('Pozycja jest już wykonana')
    if (!note) return jsonError('Napisz krótko, dlaczego zmiana jest niewykonalna')
    data.status = 'NIEWYKONALNA'
    data.contractorNote = note
    details = `${kindLabel}: NIEWYKONALNE — ${note}`
  } else if (action === 'DONE') {
    if (item.status === 'NIEWYKONALNA') return jsonError('Pozycja została oznaczona jako niewykonalna')
    data.status = 'WYKONANA'
    data.doneAt = new Date()
    if (note) data.contractorNote = note
    details = `${kindLabel}: wykonano${files.length ? ` (${files.length} zał.)` : ''}`
  } else {
    return jsonError('Nieznana akcja')
  }

  await prisma.unitChangeItem.update({ where: { id: item.id }, data })
  for (const f of files) {
    await saveChangeFile({ changeId: change.id, itemId: item.id, file: f, source: 'WYKONAWCA' })
  }
  await prisma.unitChangeDispatch.update({
    where: { id: dispatch.id },
    data: { status: 'ODPOWIEDZIANY', respondedAt: new Date(), openedAt: dispatch.openedAt || new Date() },
  })
  await logChangeEvent(change.id, action === 'DONE' ? 'WYKONANO' : 'ODPOWIEDZ', details.slice(0, 500), {
    type: 'WYKONAWCA',
    name: dispatch.subcontractor.name,
  })

  // Wszystkie (wykonalne) pozycje zleconej zmiany wykonane → zmiana „Wykonana".
  if (action === 'DONE' && change.status === 'ZLECONA') {
    const rest = await prisma.unitChangeItem.count({
      where: { changeId: change.id, status: { notIn: ['WYKONANA', 'NIEWYKONALNA'] } },
    })
    if (rest === 0) {
      await prisma.unitChange.update({ where: { id: change.id }, data: { status: 'WYKONANA' } })
      await logChangeEvent(change.id, 'STATUS', 'Zlecona → Wykonana (wszystkie pozycje wykonane)', { type: 'SYSTEM' })
    }
  }
  return json({ ok: true })
}
