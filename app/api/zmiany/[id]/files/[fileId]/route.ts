import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { json, jsonError, requireUser } from '@/lib/odbiory/server'
import { deleteChangeFile, logChangeEvent } from '@/lib/zmiany/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** DELETE /api/zmiany/[id]/files/[fileId] */
export async function DELETE(_req: NextRequest, { params }: { params: { id: string; fileId: string } }) {
  const user = await requireUser()
  if (!user) return jsonError('Unauthorized', 401)
  const file = await prisma.unitChangeFile.findUnique({ where: { id: params.fileId } })
  if (!file || file.changeId !== params.id) return jsonError('Plik nie istnieje', 404)
  await prisma.unitChangeFile.delete({ where: { id: params.fileId } })
  await deleteChangeFile(file.url)
  await logChangeEvent(params.id, 'PLIK', `usunięto: ${file.filename}`, { name: user.name })
  return json({ ok: true })
}
