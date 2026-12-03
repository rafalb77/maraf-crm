import { NextRequest, NextResponse } from 'next/server'
import { promises as fs } from 'fs'
import path from 'path'
import { resolveChangeFilePath, resolveChangeToken } from '@/lib/zmiany/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const INLINE_MIME: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
}

/**
 * GET /api/public/zmiany/[token]/file/[fileId] — załącznik zmiany dla wykonawcy.
 * Catch-all /uploads wymaga sesji, więc wykonawca dostaje pliki tylko przez token
 * i tylko te, które wolno mu widzieć (ogólne zmiany + swoich pozycji).
 * PDF i zdjęcia otwierają się w przeglądarce, reszta (DWG, Word...) jako pobranie.
 */
export async function GET(_req: NextRequest, { params }: { params: { token: string; fileId: string } }) {
  const ctx = await resolveChangeToken(params.token)
  if (!ctx) return new NextResponse('Not found', { status: 404 })
  const file = ctx.files.find((f) => f.id === params.fileId)
  if (!file) return new NextResponse('Not found', { status: 404 })
  const abs = resolveChangeFilePath(file.url)
  if (!abs) return new NextResponse('Not found', { status: 404 })
  try {
    const buf = await fs.readFile(abs)
    const inline = INLINE_MIME[path.extname(abs).toLowerCase()]
    return new NextResponse(buf, {
      status: 200,
      headers: {
        'content-type': inline || 'application/octet-stream',
        'content-disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
        'x-content-type-options': 'nosniff',
        'cache-control': 'private, max-age=3600',
      },
    })
  } catch {
    return new NextResponse('Not found', { status: 404 })
  }
}
