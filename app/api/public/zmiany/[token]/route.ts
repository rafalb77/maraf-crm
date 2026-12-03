import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { json, jsonError } from '@/lib/odbiory/server'
import { rateLimit } from '@/lib/rate-limit'
import { extractRequestMeta } from '@/lib/audit-log'
import { logChangeEvent, resolveChangeToken } from '@/lib/zmiany/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * GET /api/public/zmiany/[token] — zmiana lokatorska dla wykonawcy (bez logowania; gate = token).
 * Zwraca tylko pozycje tego wykonawcy. Bez danych klienta, bez rozliczenia i cen dla klienta.
 * Pierwsze otwarcie zapisuje się w osi zdarzeń („wykonawca otworzył link").
 */
export async function GET(req: NextRequest, { params }: { params: { token: string } }) {
  const { ip } = extractRequestMeta(req)
  if (!rateLimit(`zmiany-pub:${ip}`, 120, 60_000).allowed) return jsonError('Zbyt wiele żądań — spróbuj za chwilę', 429)
  const ctx = await resolveChangeToken(params.token)
  if (!ctx) return jsonError('Link jest nieprawidłowy albo wygasł', 404)
  const { dispatch, change, items, files } = ctx

  if (!dispatch.openedAt) {
    await prisma.unitChangeDispatch.update({
      where: { id: dispatch.id },
      data: { openedAt: new Date(), status: dispatch.status === 'ODPOWIEDZIANY' ? 'ODPOWIEDZIANY' : 'OTWARTY' },
    })
    await logChangeEvent(change.id, 'OTWARTO', `${dispatch.subcontractor.name} otworzył(a) link`, {
      type: 'WYKONAWCA',
      name: dispatch.subcontractor.name,
    })
  }

  const fileDto = (f: (typeof files)[number]) => ({
    id: f.id,
    filename: f.filename,
    mimeType: f.mimeType,
    size: f.size,
    own: f.source === 'WYKONAWCA',
    url: `/api/public/zmiany/${params.token}/file/${f.id}`,
  })

  return json({
    contractor: { name: dispatch.subcontractor.name },
    change: {
      number: change.number,
      title: change.title,
      description: change.description,
      status: change.status,
      deadline: change.deadline ? change.deadline.toISOString() : null,
      unit: change.unit ? { number: change.unit.number, building: change.unit.building, floor: change.unit.floor } : null,
    },
    files: files.filter((f) => !f.itemId).map(fileDto),
    items: items.map((i) => ({
      id: i.id,
      kind: i.kind,
      description: i.description,
      status: i.status,
      cost: i.cost,
      contractorNote: i.contractorNote,
      contractorDueAt: i.contractorDueAt ? i.contractorDueAt.toISOString() : null,
      doneAt: i.doneAt ? i.doneAt.toISOString() : null,
      files: files.filter((f) => f.itemId === i.id).map(fileDto),
    })),
    expiresAt: dispatch.tokenExpiresAt.toISOString(),
  })
}
