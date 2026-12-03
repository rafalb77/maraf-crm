import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { audit } from '@/lib/audit-log'
import { json, jsonError, requireUser } from '@/lib/odbiory/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * POST /api/zmiany/wykonawcy — szybkie dodanie wykonawcy branżowego z pozycji zmiany
 * (pełna karta wykonawcy jest w Przeroby → Podwykonawcy; tu tylko nazwa + kontakt).
 * Dzięki temu osoba z samym uprawnieniem `zmiany` nie musi mieć dostępu do Przerobów.
 * Ta sama nazwa (bez rozróżniania wielkości liter) → zwraca istniejącego, bez duplikatu;
 * nieaktywnego przywraca, a pusty e-mail/telefon uzupełnia podanymi wartościami.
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
  const name = String(body.name || '').trim().slice(0, 160)
  if (!name) return jsonError('Podaj nazwę wykonawcy')
  const email = body.email ? String(body.email).trim().slice(0, 160) : null
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonError('Nieprawidłowy e-mail')
  const phone = body.phone ? String(body.phone).trim().slice(0, 40) : null

  const existing = await prisma.subcontractor.findFirst({ where: { name: { equals: name, mode: 'insensitive' } } })
  if (existing) {
    const data: any = {}
    if (!existing.active) data.active = true
    if (!existing.email && email) data.email = email
    if (!existing.phone && phone) data.phone = phone
    const row = Object.keys(data).length
      ? await prisma.subcontractor.update({ where: { id: existing.id }, data })
      : existing
    if (Object.keys(data).length) {
      void audit({
        userId: user.id,
        userEmail: user.email,
        action: 'UPDATE',
        entity: 'Subcontractor',
        entityId: row.id,
        path: req.nextUrl.pathname,
        metadata: { fields: Object.keys(data) },
      })
    }
    return json({ id: row.id, name: row.name, email: row.email, existed: true, reactivated: !existing.active })
  }

  const created = await prisma.subcontractor.create({ data: { name, email, phone } })
  void audit({
    userId: user.id,
    userEmail: user.email,
    action: 'CREATE',
    entity: 'Subcontractor',
    entityId: created.id,
    path: req.nextUrl.pathname,
  })
  return json({ id: created.id, name: created.name, email: created.email, existed: false, reactivated: false }, 201)
}
