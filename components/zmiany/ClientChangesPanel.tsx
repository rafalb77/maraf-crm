import Link from 'next/link'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { isAdmin } from '@/lib/auth-utils'
import { prisma } from '@/lib/prisma'
import {
  CHANGE_KIND_LABELS,
  CHANGE_STATUS_COLORS,
  CHANGE_STATUS_LABELS,
  changeBillingSummary,
  type ChangeKind,
  type ChangeStatus,
} from '@/lib/zmiany/constants'
import { freeChangesUsed } from '@/lib/zmiany/server'
import { FreeChangesPool } from './ChangeWorkspace'

/**
 * Panel „Zmiany lokatorskie" na karcie klienta: lista zmian klienta + pula zmian
 * „w cenie lokalu" wynegocjowana przy sprzedaży. Server component — sam pobiera dane.
 * Niewidoczny dla użytkowników bez uprawnienia `zmiany` (linki i tak by ich odbiły).
 */
export async function ClientChangesPanel({
  clientId,
  freeChangesLimit,
  freeChangesNote,
}: {
  clientId: string
  freeChangesLimit: number | null
  freeChangesNote: string | null
}) {
  const session = await getServerSession(authOptions)
  const perms = ((session?.user as any)?.permissions as string[] | undefined) || []
  if (!session || (!isAdmin(session.user?.email) && !perms.includes('zmiany'))) return null

  const [changes, used] = await Promise.all([
    prisma.unitChange.findMany({
      where: { clientId },
      orderBy: { createdAt: 'desc' },
      include: { unit: { select: { number: true } }, items: { select: { kind: true, billing: true } } },
    }),
    freeChangesUsed(clientId),
  ])

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-5 v2-card-in" style={{ animationDelay: '.18s' }}>
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-semibold text-gray-900">Zmiany lokatorskie</h2>
        <Link href={`/zmiany/new?clientId=${clientId}`} prefetch={false} className="text-sm text-blue-600 hover:text-blue-700 font-medium">
          + Nowa
        </Link>
      </div>

      {changes.length === 0 ? (
        <p className="text-gray-400 text-sm">Brak zmian</p>
      ) : (
        <div className="space-y-2">
          {changes.map((c) => {
            const bill = changeBillingSummary(c.items)
            const kinds = [...new Set(c.items.map((i) => CHANGE_KIND_LABELS[i.kind as ChangeKind] || i.kind))]
            return (
              <Link
                key={c.id}
                href={`/zmiany/${c.id}`}
                prefetch={false}
                className="flex gap-3 items-start p-2 rounded-lg hover:bg-gray-50 transition-colors border border-gray-100"
              >
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900 truncate">{c.title}</p>
                  <p className="text-xs text-gray-500 truncate">
                    {c.number}
                    {c.unit ? ` · ${c.unit.number}` : ''}
                    {kinds.length ? ` · ${kinds.join(', ')}` : ''}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1 flex-shrink-0">
                  <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${CHANGE_STATUS_COLORS[c.status as ChangeStatus] || ''}`}>
                    {CHANGE_STATUS_LABELS[c.status as ChangeStatus] || c.status}
                  </span>
                  {(bill === 'W_CENIE' || bill === 'MIESZANA') && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-green-100 text-green-700">
                      {bill === 'W_CENIE' ? 'w cenie lokalu' : 'częściowo w cenie'}
                    </span>
                  )}
                </div>
              </Link>
            )
          })}
        </div>
      )}

      <div className="mt-4 pt-4 border-t border-gray-100">
        <FreeChangesPool clientId={clientId} limit={freeChangesLimit} note={freeChangesNote} used={used} />
      </div>
    </div>
  )
}
