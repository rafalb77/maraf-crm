import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { audit } from '@/lib/audit-log'
import { json, jsonError, requireUser } from '@/lib/odbiory/server'
import { parseMoney } from '@/lib/zmiany/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * PATCH /api/zmiany/pula/[clientId] — pula zmian „w cenie lokalu" wynegocjowana przy sprzedaży.
 * Body: { limit?: number|null, note?: string|null }. Limit w zł netto wg kosztu wykonawcy;
 * pusty limit + notatka = zmiany w cenie bez limitu kwotowego. Oba puste = brak puli.
 */
export async function PATCH(req: NextRequest, { params }: { params: { clientId: string } }) {
  const user = await requireUser()
  if (!user) return jsonError('Unauthorized', 401)
  let body: any
  try {
    body = await req.json()
  } catch {
    return jsonError('Nieprawidłowe dane')
  }
  const exists = await prisma.client.findUnique({ where: { id: params.clientId }, select: { id: true } })
  if (!exists) return jsonError('Klient nie istnieje', 404)
  const limit = parseMoney(body.limit)
  const note = body.note ? String(body.note).trim().slice(0, 1000) : null
  await prisma.client.update({
    where: { id: params.clientId },
    data: { freeChangesLimit: limit, freeChangesNote: note || null },
  })
  void audit({
    action: 'UPDATE',
    userId: user.id,
    userEmail: user.email,
    entity: 'Client',
    entityId: params.clientId,
    path: req.nextUrl.pathname,
    metadata: { freeChangesLimit: limit, hasNote: !!note },
  })
  return json({ limit, note })
}
