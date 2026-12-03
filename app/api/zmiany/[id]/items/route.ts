import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { json, jsonError, requireUser } from '@/lib/odbiory/server'
import { CHANGE_KINDS, CHANGE_KIND_LABELS, type ChangeKind } from '@/lib/zmiany/constants'
import { logChangeEvent, parseMoney } from '@/lib/zmiany/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** POST /api/zmiany/[id]/items — nowa pozycja (branża) zmiany. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await requireUser()
  if (!user) return jsonError('Unauthorized', 401)
  const change = await prisma.unitChange.findUnique({
    where: { id: params.id },
    select: { id: true, _count: { select: { items: true } } },
  })
  if (!change) return jsonError('Zmiana nie istnieje', 404)
  let body: any
  try {
    body = await req.json()
  } catch {
    return jsonError('Nieprawidłowe dane')
  }
  const kind = (CHANGE_KINDS as string[]).includes(body.kind) ? body.kind : 'INNE'
  const item = await prisma.unitChangeItem.create({
    data: {
      changeId: params.id,
      position: change._count.items,
      kind,
      description: body.description ? String(body.description).slice(0, 5000) : null,
      subcontractorId: body.subcontractorId || null,
      billing: body.billing === 'W_CENIE' ? 'W_CENIE' : 'PLATNA',
      cost: parseMoney(body.cost),
      clientPrice: parseMoney(body.clientPrice),
    },
  })
  await logChangeEvent(params.id, 'POZYCJA', `dodano: ${CHANGE_KIND_LABELS[kind as ChangeKind]}`, { name: user.name })
  return json(item, 201)
}
