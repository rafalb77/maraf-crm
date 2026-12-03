import Link from 'next/link'
import { formatDate } from '@/lib/utils'
import {
  CHANGE_CLOSED_STATUSES,
  CHANGE_KIND_LABELS,
  CHANGE_STATUS_COLORS,
  CHANGE_STATUS_LABELS,
  ITEM_STATUS_COLORS,
  ITEM_STATUS_LABELS,
  changeBillingSummary,
  pluralZmiana,
  type ChangeKind,
  type ChangeStatus,
  type ItemStatus,
} from '@/lib/zmiany/constants'

export type UnitChangeRow = {
  id: string
  number: string
  title: string
  status: string
  deadline: Date | null
  createdAt: Date
  client: { id: string; firstName: string; lastName: string } | null
  items: { id: string; kind: string; description: string | null; status: string; billing: string; subcontractor: { name: string } | null }[]
}

/**
 * Panel „Zmiany lokatorskie" na karcie lokalu: czy lokal ma zmiany i jakie dokładnie —
 * każda zmiana z rozpisanymi pozycjami (branża, zakres, wykonawca, status), bez wchodzenia głębiej.
 */
export function UnitChangesPanel({
  unitId,
  clientId,
  changes,
}: {
  unitId: string
  clientId?: string | null
  changes: UnitChangeRow[]
}) {
  const open = changes.filter((c) => !CHANGE_CLOSED_STATUSES.includes(c.status as ChangeStatus)).length
  const newHref = `/zmiany/new?unitId=${unitId}${clientId ? `&clientId=${clientId}` : ''}`

  return (
    <div id="zmiany-lokatorskie" className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6">
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h2 className="font-semibold text-gray-900">Zmiany lokatorskie</h2>
          {changes.length > 0 ? (
            <span className={`px-2 py-0.5 rounded text-xs font-medium ${open > 0 ? 'bg-amber-100 text-amber-700' : 'bg-gray-100 text-gray-600'}`}>
              {changes.length} {pluralZmiana(changes.length)}
              {open > 0 ? ` · ${open} w toku` : ' · zakończone'}
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-600">brak — lokal w standardzie</span>
          )}
        </div>
        <Link href={newHref} prefetch={false} className="text-sm text-blue-600 hover:text-blue-700 font-medium whitespace-nowrap">
          + Nowa zmiana
        </Link>
      </div>

      {changes.length === 0 ? (
        <p className="text-gray-400 text-sm">W tym lokalu nie zgłoszono żadnych zmian lokatorskich.</p>
      ) : (
        <div className="space-y-3">
          {changes.map((c) => {
            const bill = changeBillingSummary(c.items)
            return (
              <div key={c.id} className="border border-gray-200 rounded-lg overflow-hidden">
                <Link
                  href={`/zmiany/${c.id}`}
                  prefetch={false}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 bg-gray-50 hover:bg-gray-100 transition-colors"
                >
                  <span className="font-medium text-gray-900">{c.title}</span>
                  <span className="text-xs font-mono text-gray-400">{c.number}</span>
                  <span className="ml-auto flex items-center gap-2 flex-wrap">
                    {(bill === 'W_CENIE' || bill === 'MIESZANA') && (
                      <span className="px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-700">
                        {bill === 'W_CENIE' ? 'W cenie lokalu' : 'Częściowo w cenie'}
                      </span>
                    )}
                    <span className={`px-2 py-0.5 rounded text-xs font-medium ${CHANGE_STATUS_COLORS[c.status as ChangeStatus] || ''}`}>
                      {CHANGE_STATUS_LABELS[c.status as ChangeStatus] || c.status}
                    </span>
                  </span>
                </Link>
                {c.items.length > 0 && (
                  <ul className="divide-y divide-gray-100">
                    {c.items.map((i) => (
                      <li key={i.id} className="flex items-start gap-3 px-3 py-2">
                        <span className="w-28 flex-shrink-0 text-[11px] font-semibold uppercase text-gray-500 pt-0.5" style={{ letterSpacing: '.05em' }}>
                          {CHANGE_KIND_LABELS[i.kind as ChangeKind] || i.kind}
                        </span>
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm text-gray-800 whitespace-pre-wrap">
                            {i.description || <span className="text-gray-400">bez opisu</span>}
                          </span>
                          {i.subcontractor && <span className="block text-xs text-gray-500 mt-0.5">{i.subcontractor.name}</span>}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded text-[11px] font-medium flex-shrink-0 ${ITEM_STATUS_COLORS[i.status as ItemStatus] || ''}`}>
                          {ITEM_STATUS_LABELS[i.status as ItemStatus] || i.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="px-3 py-1.5 text-xs text-gray-400 border-t border-gray-100">
                  {c.client ? `${c.client.firstName} ${c.client.lastName} · ` : ''}
                  zgłoszono {formatDate(c.createdAt)}
                  {c.deadline ? ` · termin ${formatDate(c.deadline)}` : ''}
                </p>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
