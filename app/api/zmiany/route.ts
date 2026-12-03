import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { audit } from '@/lib/audit-log'
import { json, jsonError, requireUser } from '@/lib/odbiory/server'
import { CHANGE_KINDS } from '@/lib/zmiany/constants'
import { logChangeEvent, nextChangeNumber } from '@/lib/zmiany/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * POST /api/zmiany — nowa zmiana lokatorska.
 * Body: { title, description?, clientId?, unitId?, deadline?, billing?, kinds?: string[] }.
 * `kinds` tworzy od razu po jednej pozycji na zaznaczoną branżę; `billing` to rozliczenie
 * startowe tych pozycji (W_CENIE = w cenie lokalu).
 */
export async function POST(req: NextRequest) {
  const user = await requireUser()
  if (!user) return jsonError('Unauthorized', 401)
  let body: any
  try {
    body = await req.json()
  } catch {
    return jsonError('Nieprawidłowe dane')
  }
  const title = String(body.title || '').trim()
  if (!title) return jsonError('Podaj krótki tytuł zmiany')
  const billing = body.billing === 'W_CENIE' ? 'W_CENIE' : 'PLATNA'
  const kinds: string[] = Array.isArray(body.kinds)
    ? body.kinds.filter((k: unknown) => (CHANGE_KINDS as string[]).includes(String(k)))
    : []

  let created: any = null
  for (let attempt = 0; attempt < 3; attempt++) {
    const number = await nextChangeNumber()
    try {
      created = await prisma.unitChange.create({
        data: {
          number,
          title: title.slice(0, 200),
          description: body.description ? String(body.description).slice(0, 10000) : null,
          clientId: body.clientId || null,
          unitId: body.unitId || null,
          deadline: body.deadline ? new Date(body.deadline) : null,
          createdById: user.id || null,
          items: { create: kinds.map((kind, idx) => ({ kind, position: idx, billing })) },
        },
      })
      break
    } catch (e: any) {
      if (e?.code === 'P2002' && attempt < 2) continue
      throw e
    }
  }

  await logChangeEvent(created.id, 'UTWORZONO', billing === 'W_CENIE' ? 'zmiana w cenie lokalu' : null, { name: user.name })
  void audit({
    action: 'CREATE',
    userId: user.id,
    userEmail: user.email,
    entity: 'UnitChange',
    entityId: created.id,
    path: req.nextUrl.pathname,
    metadata: { number: created.number },
  })
  return json(created, 201)
}
