import { prisma } from '@/lib/prisma'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { formatDate, formatDateTime } from '@/lib/utils'
import { changeBillingSummary, changeMargin, changeTotals, fmtZl, type ChangeStatus } from '@/lib/zmiany/constants'
import { freeChangesUsed } from '@/lib/zmiany/server'
import {
  ChangeDispatch,
  ChangeFiles,
  ChangeHeaderEditor,
  ChangeItems,
  ChangeStatusChanger,
  DeleteChangeButton,
  FreeChangesPool,
  type FileRow,
} from '@/components/zmiany/ChangeWorkspace'

const EVENT_ICONS: Record<string, string> = {
  UTWORZONO: '🆕',
  STATUS: '🔁',
  POZYCJA: '🧩',
  PLIK: '📎',
  WYSLANO: '📤',
  OTWARTO: '👁',
  ODPOWIEDZ: '💬',
  WYKONANO: '✅',
}

export default async function ChangeDetailPage({ params }: { params: { id: string } }) {
  const [change, subs] = await Promise.all([
    prisma.unitChange.findUnique({
      where: { id: params.id },
      include: {
        client: { select: { id: true, firstName: true, lastName: true, freeChangesLimit: true, freeChangesNote: true } },
        unit: { select: { id: true, number: true, vatRate: true } },
        items: { orderBy: { position: 'asc' } },
        files: { orderBy: { uploadedAt: 'desc' } },
        dispatches: { orderBy: { createdAt: 'desc' } },
        events: { orderBy: { createdAt: 'desc' }, take: 100 },
      },
    }),
    prisma.subcontractor.findMany({
      where: { active: true },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, email: true },
    }),
  ])
  if (!change) notFound()

  // Wykonawca przypisany do pozycji mógł zostać zdezaktywowany — nadal musi być na liście.
  const missingIds = change.items
    .map((i) => i.subcontractorId)
    .filter((id): id is string => !!id && !subs.some((s) => s.id === id))
  const extraSubs = missingIds.length
    ? await prisma.subcontractor.findMany({ where: { id: { in: missingIds } }, select: { id: true, name: true, email: true } })
    : []
  const allSubs = [...subs, ...extraSubs]

  const toFileRow = (f: (typeof change.files)[number]): FileRow => ({
    id: f.id,
    filename: f.filename,
    url: f.url,
    size: f.size,
    source: f.source,
  })
  const items = change.items.map((i) => ({
    id: i.id,
    kind: i.kind,
    description: i.description,
    subcontractorId: i.subcontractorId,
    status: i.status,
    billing: i.billing,
    cost: i.cost,
    clientPrice: i.clientPrice,
    contractorNote: i.contractorNote,
    contractorDueAt: i.contractorDueAt ? i.contractorDueAt.toISOString() : null,
    updatedAt: i.updatedAt.toISOString(),
    files: change.files.filter((f) => f.itemId === i.id).map(toFileRow),
  }))
  const generalFiles = change.files.filter((f) => !f.itemId).map(toFileRow)
  const totals = changeTotals(change.items)
  // Stawka VAT zmiany = stawka lokalu (zmiana jest częścią dostawy lokalu); bez lokalu 8%.
  const vatRate = change.unit?.vatRate ?? 8
  const marginInfo = changeMargin(change.items, vatRate)
  const pricedCount = change.items.filter((i) => i.billing !== 'W_CENIE' && i.status !== 'NIEWYKONALNA' && i.clientPrice != null).length
  const unpricedCount = change.items.filter((i) => i.billing !== 'W_CENIE' && i.status !== 'NIEWYKONALNA' && i.clientPrice == null).length
  const bill = changeBillingSummary(change.items)
  const used = change.client ? await freeChangesUsed(change.client.id) : 0
  const overdue =
    change.deadline && change.deadline.getTime() < Date.now() && !['WYKONANA', 'ROZLICZONA', 'ODRZUCONA'].includes(change.status)

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between mb-6">
        <div>
          <div className="flex items-center gap-2 text-sm text-gray-500 mb-1">
            <Link href="/zmiany" className="hover:text-blue-600">
              Zmiany lokatorskie
            </Link>
            <span>/</span>
            <span className="font-mono text-xs">{change.number}</span>
          </div>
          {/* Najważniejsze: KTÓREGO LOKALU dotyczy zmiana — tytuł jest drugorzędny */}
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-bold text-gray-900">
              {change.unit ? (
                <>
                  <span className="text-gray-500 font-semibold">Lokal </span>
                  <Link href={`/units/${change.unit.id}`} className="hover:text-blue-600">
                    {change.unit.number}
                  </Link>
                </>
              ) : (
                'Zmiana bez lokalu'
              )}
            </h1>
            {bill === 'W_CENIE' && <span className="px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-700">W cenie lokalu</span>}
            {bill === 'MIESZANA' && <span className="px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-700">Częściowo w cenie lokalu</span>}
          </div>
          <p className="text-base font-medium text-gray-700 mt-1">{change.title}</p>
          <p className="text-gray-500 text-sm mt-1">
            {change.client ? (
              <>
                <Link href={`/clients/${change.client.id}`} className="text-blue-600 hover:text-blue-700 font-medium">
                  {change.client.firstName} {change.client.lastName}
                </Link>
                {' · '}
              </>
            ) : null}
            utworzono {formatDateTime(change.createdAt)}
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <ChangeStatusChanger changeId={change.id} status={change.status as ChangeStatus} />
          <DeleteChangeButton changeId={change.id} number={change.number} />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Lewa (szeroka): opis + pozycje + historia */}
        <div className="lg:col-span-2 space-y-6">
          <Panel title="Opis ogólny (widzą go wszyscy wykonawcy)">
            <ChangeHeaderEditor
              changeId={change.id}
              title={change.title}
              description={change.description}
              deadline={change.deadline ? change.deadline.toISOString() : null}
            />
          </Panel>

          <Panel title={`Zmiany do wykonania (${items.length})`}>
            <ChangeItems
              changeId={change.id}
              items={items}
              subs={allSubs}
              defaultBilling={bill === 'W_CENIE' ? 'W_CENIE' : 'PLATNA'}
              vatRate={vatRate}
            />
          </Panel>

          <Panel title="Historia">
            {change.events.length === 0 ? (
              <p className="text-gray-400 text-sm">Brak zdarzeń</p>
            ) : (
              <ul className="space-y-2.5">
                {change.events.map((e) => (
                  <li key={e.id} className="flex gap-2.5 text-sm">
                    <span className="flex-shrink-0">{EVENT_ICONS[e.event] || '•'}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-gray-700 break-words">{e.details || e.event.toLowerCase()}</p>
                      <p className="text-xs text-gray-400">
                        {formatDateTime(e.createdAt)}
                        {e.actorName ? ` · ${e.actorName}` : ''}
                        {e.actorType === 'WYKONAWCA' ? ' (wykonawca)' : ''}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        {/* Prawa (wąska): szczegóły, rozliczenie, wysyłka, pliki */}
        <div className="space-y-6">
          <Panel title="Szczegóły">
            <dl className="space-y-3 text-sm">
              <Meta label="Klient">
                {change.client ? (
                  <Link href={`/clients/${change.client.id}`} className="text-blue-600 hover:text-blue-700 font-medium">
                    {change.client.firstName} {change.client.lastName}
                  </Link>
                ) : (
                  '—'
                )}
              </Meta>
              <Meta label="Lokal">
                {change.unit ? (
                  <Link href={`/units/${change.unit.id}`} className="text-blue-600 hover:text-blue-700 font-medium">
                    {change.unit.number}
                  </Link>
                ) : (
                  '—'
                )}
              </Meta>
              <Meta label="Termin">
                {change.deadline ? (
                  <span className={overdue ? 'text-red-600 font-medium' : ''}>
                    {overdue ? '⚠ ' : ''}
                    {formatDate(change.deadline)}
                  </span>
                ) : (
                  '—'
                )}
              </Meta>
              {change.acceptedAt && <Meta label="Zlecono">{formatDate(change.acceptedAt)}</Meta>}
              {change.closedAt && <Meta label="Zamknięto">{formatDate(change.closedAt)}</Meta>}
            </dl>
          </Panel>

          <Panel title="Rozliczenie">
            <dl className="space-y-3 text-sm">
              <Meta label="Koszt wykonawców (netto)">
                <span className="tabular-nums font-medium">{fmtZl(totals.cost)}</span>
              </Meta>
              <Meta label="Dopłata klienta (brutto)">
                <span className="tabular-nums font-medium">{totals.clientTotal > 0 ? fmtZl(totals.clientTotal) : bill === 'W_CENIE' ? '0 zł — w cenie lokalu' : '—'}</span>
              </Meta>
              {pricedCount > 0 && (
                <Meta label={`Marża na pozycjach płatnych (netto, VAT ${vatRate}%)`}>
                  <span className={`tabular-nums font-medium ${marginInfo.margin < 0 ? 'text-red-600' : 'text-green-700'}`}>
                    {fmtZl(Math.round(marginInfo.margin * 100) / 100)}
                  </span>
                </Meta>
              )}
              {totals.freeCost > 0 && (
                <Meta label="W tym w cenie lokalu (nasz koszt)">
                  <span className="tabular-nums font-medium text-green-700">{fmtZl(totals.freeCost)}</span>
                </Meta>
              )}
            </dl>
            {unpricedCount > 0 && (
              <p className="mt-3 text-xs text-amber-600">
                {unpricedCount} poz. płatnych bez ceny dla klienta — ustaw ją na pozycji (ręcznie albo narzutem).
              </p>
            )}
            {change.client && (
              <div className="mt-4 pt-4 border-t border-gray-100">
                <FreeChangesPool
                  clientId={change.client.id}
                  limit={change.client.freeChangesLimit}
                  note={change.client.freeChangesNote}
                  used={used}
                />
              </div>
            )}
          </Panel>

          <Panel title="Wykonawcy">
            <ChangeDispatch
              changeId={change.id}
              items={items}
              subs={allSubs}
              dispatches={change.dispatches.map((d) => ({
                id: d.id,
                subcontractorId: d.subcontractorId,
                status: d.status,
                createdAt: d.createdAt.toISOString(),
                sentAt: d.sentAt ? d.sentAt.toISOString() : null,
                sentTo: d.sentTo,
                openedAt: d.openedAt ? d.openedAt.toISOString() : null,
                respondedAt: d.respondedAt ? d.respondedAt.toISOString() : null,
              }))}
            />
          </Panel>

          <Panel title={`Pliki ogólne (${generalFiles.length})`}>
            <ChangeFiles changeId={change.id} files={generalFiles} />
          </Panel>
        </div>
      </div>
    </div>
  )
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5">
      <h2 className="text-sm font-semibold text-gray-900 mb-4">{title}</h2>
      {children}
    </div>
  )
}

function Meta({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="text-xs text-gray-500 flex-shrink-0">{label}</dt>
      <dd className="text-sm text-gray-700 text-right">{children}</dd>
    </div>
  )
}
