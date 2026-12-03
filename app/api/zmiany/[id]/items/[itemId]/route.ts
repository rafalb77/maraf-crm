import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { json, jsonError, requireUser } from '@/lib/odbiory/server'
import {
  BILLING_LABELS,
  CHANGE_KINDS,
  CHANGE_KIND_LABELS,
  ITEM_STATUSES,
  ITEM_STATUS_LABELS,
  type Billing,
  type ChangeKind,
  type ItemStatus,
} from '@/lib/zmiany/constants'
import { logChangeEvent, parseMoney } from '@/lib/zmiany/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** PATCH /api/zmiany/[id]/items/[itemId] — edycja pozycji (opis, wykonawca, rozliczenie, kwoty, status). */
export async function PATCH(req: NextRequest, { params }: { params: { id: string; itemId: string } }) {
  const user = await requireUser()
  if (!user) return jsonError('Unauthorized', 401)
  const item = await prisma.unitChangeItem.findUnique({ where: { id: params.itemId } })
  if (!item || item.changeId !== params.id) return jsonError('Pozycja nie istnieje', 404)
  let body: any
  try {
    body = await req.json()
  } catch {
    return jsonError('Nieprawidłowe dane')
  }

  const data: any = {}
  const notes: string[] = []
  if (body.kind !== undefined && (CHANGE_KINDS as string[]).includes(body.kind)) data.kind = body.kind
  if (body.description !== undefined) data.description = body.description ? String(body.description).slice(0, 5000) : null
  if (body.subcontractorId !== undefined && (body.subcontractorId || null) !== item.subcontractorId) {
    data.subcontractorId = body.subcontractorId || null
    // Nowy wykonawca nie dostał jeszcze tej pozycji — wraca do „Nowa", żeby trafiła do wysyłki.
    if (item.status === 'WYSLANA' || item.status === 'PRZYJETA') data.status = 'NOWA'
  }
  if (body.billing !== undefined && (body.billing === 'W_CENIE' || body.billing === 'PLATNA') && body.billing !== item.billing) {
    data.billing = body.billing
    notes.push(`rozliczenie: ${BILLING_LABELS[body.billing as Billing]}`)
  }
  if (body.cost !== undefined) data.cost = parseMoney(body.cost)
  if (body.clientPrice !== undefined) data.clientPrice = parseMoney(body.clientPrice)
  if (body.status !== undefined && (ITEM_STATUSES as string[]).includes(body.status) && body.status !== item.status) {
    data.status = body.status
    data.doneAt = body.status === 'WYKONANA' ? new Date() : null
    notes.push(`status: ${ITEM_STATUS_LABELS[body.status as ItemStatus]}`)
  }

  const updated = await prisma.unitChangeItem.update({ where: { id: params.itemId }, data })
  if (notes.length) {
    await logChangeEvent(
      params.id,
      'POZYCJA',
      `${CHANGE_KIND_LABELS[updated.kind as ChangeKind] || updated.kind} — ${notes.join(', ')}`,
      { name: user.name },
    )
  }
  return json(updated)
}

/** DELETE /api/zmiany/[id]/items/[itemId] */
export async function DELETE(_req: NextRequest, { params }: { params: { id: string; itemId: string } }) {
  const user = await requireUser()
  if (!user) return jsonError('Unauthorized', 401)
  const item = await prisma.unitChangeItem.findUnique({ where: { id: params.itemId } })
  if (!item || item.changeId !== params.id) return jsonError('Pozycja nie istnieje', 404)
  await prisma.unitChangeItem.delete({ where: { id: params.itemId } })
  await logChangeEvent(params.id, 'POZYCJA', `usunięto: ${CHANGE_KIND_LABELS[item.kind as ChangeKind] || item.kind}`, { name: user.name })
  return json({ ok: true })
}
