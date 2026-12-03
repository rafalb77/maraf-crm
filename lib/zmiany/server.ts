// Moduł Zmiany lokatorskie — helpery serwerowe (sygnatura, oś zdarzeń, pliki, token wykonawcy).
// Patrz docs/zmiany-lokatorskie-decyzje.md.

import { promises as fs } from 'fs'
import path from 'path'
import { prisma } from '@/lib/prisma'
import { hashToken } from '@/lib/odbiory/server'
import { CHANGE_FILE_EXTENSIONS, CHANGE_FILE_MAX_BYTES } from './constants'

/** Sygnatura ZL/<rok>/<NNNN> — liczona od najwyższego numeru (odporne na usuwanie). */
export async function nextChangeNumber(): Promise<string> {
  const pattern = `ZL/${new Date().getFullYear()}/`
  const last = await prisma.unitChange.findFirst({
    where: { number: { startsWith: pattern } },
    orderBy: { number: 'desc' },
    select: { number: true },
  })
  let seq = 1
  if (last) {
    const n = parseInt(last.number.slice(pattern.length), 10)
    if (!isNaN(n)) seq = n + 1
  }
  return `${pattern}${String(seq).padStart(4, '0')}`
}

export async function logChangeEvent(
  changeId: string,
  event: string,
  details: string | null,
  actor: { type?: 'USER' | 'WYKONAWCA' | 'SYSTEM'; name?: string | null },
) {
  try {
    await prisma.unitChangeEvent.create({
      data: { changeId, event, details, actorType: actor.type || 'USER', actorName: actor.name || null },
    })
  } catch (e) {
    console.error('unitChangeEvent error:', e)
  }
}

/** Walidacja po rozszerzeniu (DWG/DXF nie mają wiarygodnego MIME z przeglądarki). */
export function validateChangeFile(file: File): string | null {
  if (file.size === 0) return `Plik ${file.name} jest pusty`
  if (file.size > CHANGE_FILE_MAX_BYTES) {
    return `Plik ${file.name} przekracza limit ${CHANGE_FILE_MAX_BYTES / 1024 / 1024} MB`
  }
  const ext = path.extname(file.name).toLowerCase()
  if (!CHANGE_FILE_EXTENSIONS.includes(ext)) {
    return `Plik ${file.name}: niedozwolony typ (dozwolone: PDF, zdjęcia, DWG/DXF, Word, Excel)`
  }
  return null
}

export async function saveChangeFile(opts: {
  changeId: string
  itemId?: string | null
  file: File
  source: 'KLIENT' | 'WEWNETRZNY' | 'WYKONAWCA'
  uploadedById?: string | null
}) {
  const dir = path.join(process.cwd(), 'public', 'uploads', 'zmiany', opts.changeId)
  await fs.mkdir(dir, { recursive: true })
  const safeName = opts.file.name.replace(/[^\w.\-]/g, '_').slice(-120)
  const filename = `${Date.now()}-${safeName}`
  await fs.writeFile(path.join(dir, filename), Buffer.from(await opts.file.arrayBuffer()))
  return prisma.unitChangeFile.create({
    data: {
      changeId: opts.changeId,
      itemId: opts.itemId || null,
      filename: opts.file.name,
      url: `/uploads/zmiany/${opts.changeId}/${filename}`,
      mimeType: opts.file.type || 'application/octet-stream',
      size: opts.file.size,
      source: opts.source,
      uploadedById: opts.uploadedById || null,
    },
  })
}

/** Ścieżka absolutna pliku z /uploads/zmiany/... albo null (anty path-traversal). */
export function resolveChangeFilePath(url: string): string | null {
  if (!url.startsWith('/uploads/zmiany/')) return null
  const rel = url.replace(/^\/uploads\//, '')
  if (rel.includes('..') || rel.includes('\0')) return null
  const root = path.resolve(process.cwd(), 'public', 'uploads')
  const abs = path.resolve(root, rel)
  if (!abs.startsWith(root + path.sep)) return null
  return abs
}

/** Best-effort usunięcie pliku z dysku. Nie rzuca. */
export async function deleteChangeFile(url: string): Promise<void> {
  const abs = resolveChangeFilePath(url)
  if (!abs) return
  try {
    await fs.unlink(abs)
  } catch {
    // plik mógł już nie istnieć
  }
}

/**
 * Token wykonawcy → wysyłka + zmiana + TYLKO pozycje tego wykonawcy.
 * Null gdy token zły / wygasł / zastąpiony nowszym.
 */
export async function resolveChangeToken(token: string) {
  if (!token || token.length < 16 || token.length > 128) return null
  const dispatch = await prisma.unitChangeDispatch.findUnique({
    where: { tokenHash: hashToken(token) },
    include: {
      subcontractor: { select: { id: true, name: true, contactName: true } },
      change: {
        include: {
          unit: { select: { number: true, building: true, floor: true } },
          items: { orderBy: { position: 'asc' } },
          files: { orderBy: { uploadedAt: 'asc' } },
        },
      },
    },
  })
  if (!dispatch) return null
  if (dispatch.tokenExpiresAt.getTime() < Date.now()) return null
  if (dispatch.status === 'ZAMKNIETY') return null
  const items = dispatch.change.items.filter((i) => i.subcontractorId === dispatch.subcontractorId)
  const itemIds = new Set(items.map((i) => i.id))
  // Wykonawca widzi: pliki ogólne zmiany (od klienta / wewnętrzne) + pliki swoich pozycji.
  // Nie widzi plików innych wykonawców.
  const files = dispatch.change.files.filter((f) =>
    f.itemId ? itemIds.has(f.itemId) : f.source !== 'WYKONAWCA',
  )
  return { dispatch, change: dispatch.change, items, files }
}

/** Wykorzystanie puli „w cenie lokalu" klienta: suma kosztów pozycji W_CENIE. */
export async function freeChangesUsed(clientId: string): Promise<number> {
  const agg = await prisma.unitChangeItem.aggregate({
    _sum: { cost: true },
    where: {
      billing: 'W_CENIE',
      status: { not: 'NIEWYKONALNA' },
      change: { clientId, status: { not: 'ODRZUCONA' } },
    },
  })
  return agg._sum.cost || 0
}

export function parseMoney(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/\s/g, '').replace(',', '.'))
  if (!isFinite(n) || n < 0 || n > 100_000_000) return null
  return Math.round(n * 100) / 100
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
}
