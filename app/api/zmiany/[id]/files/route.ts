import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { audit } from '@/lib/audit-log'
import { json, jsonError, requireUser } from '@/lib/odbiory/server'
import { logChangeEvent, saveChangeFile, validateChangeFile } from '@/lib/zmiany/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * POST /api/zmiany/[id]/files — załączniki zmiany (multipart).
 * Pola: "files" (wiele), opcjonalnie "itemId" (plik dotyczy jednej pozycji),
 * "source" = KLIENT (domyślnie — plik przysłany przez klienta) | WEWNETRZNY.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await requireUser()
  if (!user) return jsonError('Unauthorized', 401)
  const change = await prisma.unitChange.findUnique({ where: { id: params.id }, select: { id: true } })
  if (!change) return jsonError('Zmiana nie istnieje', 404)

  const formData = await req.formData().catch(() => null)
  if (!formData) return jsonError('Brak pliku w żądaniu')
  const files = formData.getAll('files').filter((f): f is File => f instanceof File && f.size > 0)
  if (files.length === 0) return jsonError('Brak pliku')
  for (const f of files) {
    const err = validateChangeFile(f)
    if (err) return jsonError(err, 415)
  }

  const source = formData.get('source') === 'WEWNETRZNY' ? 'WEWNETRZNY' : 'KLIENT'
  let itemId = (formData.get('itemId') as string) || null
  if (itemId) {
    const item = await prisma.unitChangeItem.findUnique({ where: { id: itemId }, select: { changeId: true } })
    if (!item || item.changeId !== params.id) itemId = null
  }

  const created = []
  for (const f of files) {
    created.push(await saveChangeFile({ changeId: params.id, itemId, file: f, source, uploadedById: user.id || null }))
  }
  await logChangeEvent(
    params.id,
    'PLIK',
    `${source === 'KLIENT' ? 'od klienta' : 'wewnętrzny'}: ${files.map((f) => f.name).join(', ')}`.slice(0, 500),
    { name: user.name },
  )
  void audit({
    action: 'CREATE',
    userId: user.id,
    userEmail: user.email,
    entity: 'UnitChangeFile',
    entityId: params.id,
    path: req.nextUrl.pathname,
    metadata: { count: files.length },
  })
  return json({ files: created }, 201)
}
