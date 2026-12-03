import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { audit } from '@/lib/audit-log'
import { json, jsonError, requireUser } from '@/lib/odbiory/server'
import { CHANGE_STATUSES, CHANGE_STATUS_LABELS, type ChangeStatus } from '@/lib/zmiany/constants'
import { deleteChangeFile, logChangeEvent } from '@/lib/zmiany/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** PATCH /api/zmiany/[id] — edycja nagłówka zmiany i statusu. */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await requireUser()
  if (!user) return jsonError('Unauthorized', 401)
  const current = await prisma.unitChange.findUnique({ where: { id: params.id } })
  if (!current) return jsonError('Zmiana nie istnieje', 404)
  let body: any
  try {
    body = await req.json()
  } catch {
    return jsonError('Nieprawidłowe dane')
  }

  const data: any = {}
  if (body.title !== undefined) {
    const t = String(body.title).trim()
    if (!t) return jsonError('Tytuł nie może być pusty')
    data.title = t.slice(0, 200)
  }
  if (body.description !== undefined) data.description = body.description ? String(body.description).slice(0, 10000) : null
  if (body.clientId !== undefined) data.clientId = body.clientId || null
  if (body.unitId !== undefined) data.unitId = body.unitId || null
  if (body.deadline !== undefined) data.deadline = body.deadline ? new Date(body.deadline) : null

  let statusChanged = false
  if (body.status !== undefined && body.status !== current.status) {
    if (!(CHANGE_STATUSES as string[]).includes(body.status)) return jsonError('Nieznany status')
    data.status = body.status
    statusChanged = true
    if (body.status === 'ZLECONA' && !current.acceptedAt) data.acceptedAt = new Date()
    data.closedAt = body.status === 'ROZLICZONA' || body.status === 'ODRZUCONA' ? new Date() : null
  }

  const updated = await prisma.unitChange.update({ where: { id: params.id }, data })
  if (statusChanged) {
    await logChangeEvent(
      params.id,
      'STATUS',
      `${CHANGE_STATUS_LABELS[current.status as ChangeStatus] || current.status} → ${CHANGE_STATUS_LABELS[updated.status as ChangeStatus]}`,
      { name: user.name },
    )
  }
  void audit({
    action: 'UPDATE',
    userId: user.id,
    userEmail: user.email,
    entity: 'UnitChange',
    entityId: params.id,
    path: req.nextUrl.pathname,
    metadata: { fields: Object.keys(data) },
  })
  return json(updated)
}

/** DELETE /api/zmiany/[id] — usuwa zmianę z pozycjami, plikami i linkami wykonawców. */
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await requireUser()
  if (!user) return jsonError('Unauthorized', 401)
  const current = await prisma.unitChange.findUnique({ where: { id: params.id }, include: { files: true } })
  if (!current) return jsonError('Zmiana nie istnieje', 404)
  await prisma.unitChange.delete({ where: { id: params.id } })
  for (const f of current.files) await deleteChangeFile(f.url)
  void audit({
    action: 'DELETE',
    userId: user.id,
    userEmail: user.email,
    entity: 'UnitChange',
    entityId: params.id,
    path: req.nextUrl.pathname,
    metadata: { number: current.number },
  })
  return json({ ok: true })
}
