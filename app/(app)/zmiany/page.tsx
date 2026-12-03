import { prisma } from '@/lib/prisma'
import Link from 'next/link'
import { formatDate } from '@/lib/utils'
import {
  BILLING_COLORS,
  CHANGE_CLOSED_STATUSES,
  CHANGE_KIND_LABELS,
  CHANGE_STATUS_COLORS,
  CHANGE_STATUS_LABELS,
  changeBillingSummary,
  changeTotals,
  fmtZl,
  pluralZmiana,
  type ChangeKind,
  type ChangeStatus,
} from '@/lib/zmiany/constants'

/**
 * /zmiany — zmiany lokatorskie pogrupowane PO LOKALACH (lokal jest ważniejszy niż tytuł
 * zmiany — decyzja Rafała 2026-12-03). Każdy lokal to karta z listą swoich zmian.
 * Patrz docs/zmiany-lokatorskie-decyzje.md.
 */
export default async function ChangesPage({
  searchParams,
}: {
  searchParams: { q?: string; status?: string; billing?: string; sub?: string; unit?: string }
}) {
  const q = (searchParams.q || '').trim()
  const status = searchParams.status || ''
  const billing = searchParams.billing || ''
  const sub = searchParams.sub || ''
  const unitFilter = searchParams.unit || ''

  const where: any = {
    AND: [
      status === 'OTWARTE' ? { status: { notIn: CHANGE_CLOSED_STATUSES } } : status ? { status } : {},
      billing === 'W_CENIE' ? { items: { some: { billing: 'W_CENIE' } } } : {},
      sub ? { items: { some: { subcontractorId: sub } } } : {},
      unitFilter ? { unitId: unitFilter } : {},
      q
        ? {
            OR: [
              { number: { contains: q, mode: 'insensitive' } },
              { title: { contains: q, mode: 'insensitive' } },
              { description: { contains: q, mode: 'insensitive' } },
              { unit: { number: { contains: q, mode: 'insensitive' } } },
              { client: { lastName: { contains: q, mode: 'insensitive' } } },
              { items: { some: { description: { contains: q, mode: 'insensitive' } } } },
            ],
          }
        : {},
    ],
  }

  const [changes, subcontractors] = await Promise.all([
    prisma.unitChange.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        client: { select: { id: true, firstName: true, lastName: true } },
        unit: { select: { id: true, number: true, building: true, floor: true } },
        items: { select: { kind: true, status: true, billing: true, cost: true, clientPrice: true } },
        _count: { select: { files: true } },
      },
    }),
    prisma.subcontractor.findMany({
      where: { unitChangeItems: { some: {} } },
      orderBy: { name: 'asc' },
      select: { id: true, name: true },
    }),
  ])

  const isOpen = (s: string) => !CHANGE_CLOSED_STATUSES.includes(s as ChangeStatus)
  const open = changes.filter((c) => isOpen(c.status)).length
  const filtered = !!(q || status || billing || sub || unitFilter)

  // Grupowanie po lokalu. Lokale z otwartymi zmianami na górze, potem numer naturalnie;
  // zmiany bez lokalu jako ostatnia grupa.
  type Row = (typeof changes)[number]
  const groupsMap = new Map<string, { unit: Row['unit']; rows: Row[] }>()
  for (const c of changes) {
    const key = c.unitId || ''
    if (!groupsMap.has(key)) groupsMap.set(key, { unit: c.unit, rows: [] })
    groupsMap.get(key)!.rows.push(c)
  }
  const groups = [...groupsMap.values()].sort((a, b) => {
    if (!a.unit !== !b.unit) return a.unit ? -1 : 1
    const ao = a.rows.some((r) => isOpen(r.status))
    const bo = b.rows.some((r) => isOpen(r.status))
    if (ao !== bo) return ao ? -1 : 1
    return (a.unit?.number || '').localeCompare(b.unit?.number || '', 'pl', { numeric: true })
  })
  const unitCount = groups.filter((g) => g.unit).length

  const link = (p: Record<string, string>) => {
    const sp = new URLSearchParams(p)
    const s = sp.toString()
    return s ? `/zmiany?${s}` : '/zmiany'
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Zmiany lokatorskie</h1>
          <p className="text-gray-500 text-sm mt-1">
            {unitCount} {unitCount === 1 ? 'lokal' : unitCount >= 2 && unitCount <= 4 ? 'lokale' : 'lokali'} · {changes.length}{' '}
            {pluralZmiana(changes.length)} · {open} w toku
          </p>
        </div>
        <Link
          href="/zmiany/new"
          className="w-full sm:w-auto justify-center bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          Nowa zmiana
        </Link>
      </div>

      <form method="GET" action="/zmiany" className="mb-4 flex flex-col sm:flex-row gap-2">
        {status && <input type="hidden" name="status" value={status} />}
        {billing && <input type="hidden" name="billing" value={billing} />}
        <input
          type="text"
          name="q"
          defaultValue={q}
          placeholder="Szukaj: numer lokalu, nazwisko, treść zmiany..."
          className="flex-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        {subcontractors.length > 0 && (
          <select
            name="sub"
            defaultValue={sub}
            className="w-full sm:w-56 px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">Wszyscy wykonawcy</option>
            {subcontractors.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
        <button type="submit" className="w-full sm:w-auto px-4 py-2 bg-gray-900 text-white rounded-lg text-sm font-medium hover:bg-gray-700">
          Szukaj
        </button>
        {filtered && (
          <Link href="/zmiany" className="w-full sm:w-auto text-center px-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-600 hover:bg-gray-50">
            Wyczyść
          </Link>
        )}
      </form>

      <div className="flex gap-2 mb-5 flex-wrap">
        <FilterLink href="/zmiany" label="Wszystkie" active={!status && !billing} />
        <FilterLink href={link({ status: 'OTWARTE' })} label="W toku" active={status === 'OTWARTE'} />
        <FilterLink href={link({ status: 'ZGLOSZONA' })} label="Zgłoszone" active={status === 'ZGLOSZONA'} />
        <FilterLink href={link({ status: 'W_WYCENIE' })} label="W wycenie" active={status === 'W_WYCENIE'} />
        <FilterLink href={link({ status: 'DO_AKCEPTACJI' })} label="Do akceptacji" active={status === 'DO_AKCEPTACJI'} />
        <FilterLink href={link({ status: 'ZLECONA' })} label="Zlecone" active={status === 'ZLECONA'} />
        <FilterLink href={link({ status: 'WYKONANA' })} label="Wykonane" active={status === 'WYKONANA'} />
        <span className="w-px bg-gray-200 mx-1" />
        <FilterLink href={link({ billing: 'W_CENIE' })} label="W cenie lokalu" active={billing === 'W_CENIE'} />
      </div>

      {groups.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center text-gray-400">
          {filtered ? 'Brak zmian spełniających kryteria' : 'Brak zmian lokatorskich — dodaj pierwszą'}
        </div>
      ) : (
        <div className="space-y-4">
          {groups.map((g) => {
            const clients = [
              ...new Map(g.rows.filter((r) => r.client).map((r) => [r.client!.id, r.client!])).values(),
            ]
            const openCount = g.rows.filter((r) => isOpen(r.status)).length
            const place = g.unit
              ? [g.unit.building ? `bud. ${g.unit.building}` : null, g.unit.floor != null ? (g.unit.floor === 0 ? 'parter' : `${g.unit.floor} p.`) : null]
                  .filter(Boolean)
                  .join(' · ')
              : ''
            return (
              <section key={g.unit?.id || 'none'} className="bg-white rounded-xl border border-gray-200 overflow-hidden">
                {/* Nagłówek grupy = lokal */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 bg-gray-50 border-b border-gray-200">
                  {g.unit ? (
                    <Link href={`/units/${g.unit.id}`} prefetch={false} className="text-xl font-bold text-gray-900 hover:text-blue-600 tabular-nums">
                      {g.unit.number}
                    </Link>
                  ) : (
                    <span className="text-lg font-bold text-gray-500">Bez przypisanego lokalu</span>
                  )}
                  <div className="min-w-0 text-sm text-gray-600">
                    {clients.length > 0 ? (
                      clients.map((c, i) => (
                        <span key={c.id}>
                          {i > 0 ? ', ' : ''}
                          <Link href={`/clients/${c.id}`} prefetch={false} className="font-medium hover:text-blue-600">
                            {c.firstName} {c.lastName}
                          </Link>
                        </span>
                      ))
                    ) : (
                      <span className="text-gray-400">bez klienta</span>
                    )}
                    {place ? <span className="text-gray-400"> · {place}</span> : null}
                  </div>
                  <div className="ml-auto flex items-center gap-3">
                    <span className="text-xs text-gray-500 whitespace-nowrap">
                      {g.rows.length} {pluralZmiana(g.rows.length)}
                      {openCount > 0 ? <span className="text-amber-600 font-medium"> · {openCount} w toku</span> : ' · zakończone'}
                    </span>
                    {g.unit && (
                      <Link
                        href={`/zmiany/new?unitId=${g.unit.id}${clients.length === 1 ? `&clientId=${clients[0].id}` : ''}`}
                        prefetch={false}
                        className="text-sm text-blue-600 hover:text-blue-700 font-medium whitespace-nowrap"
                      >
                        + Zmiana
                      </Link>
                    )}
                  </div>
                </div>

                <ul className="divide-y divide-gray-100">
                  {g.rows.map((c) => {
                    const totals = changeTotals(c.items)
                    const bill = changeBillingSummary(c.items)
                    const kinds = [...new Set(c.items.map((i) => CHANGE_KIND_LABELS[i.kind as ChangeKind] || i.kind))]
                    const overdue =
                      c.deadline && c.deadline.getTime() < Date.now() && !['WYKONANA', 'ROZLICZONA', 'ODRZUCONA'].includes(c.status)
                    return (
                      <li key={c.id}>
                        <Link href={`/zmiany/${c.id}`} className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 px-4 py-3 hover:bg-gray-50 transition-colors">
                          <div className="flex-1 min-w-0">
                            <p className="font-medium text-gray-900">{c.title}</p>
                            <p className="text-xs text-gray-500 mt-0.5">
                              <span className="font-mono">{c.number}</span>
                              {kinds.length ? ` · ${kinds.join(', ')}` : ''}
                              {c._count.files > 0 ? ` · ${c._count.files} zał.` : ''}
                              {totals.cost > 0 ? ` · koszt ${fmtZl(totals.cost)}` : ''}
                              {totals.clientTotal > 0 ? ` · klient ${fmtZl(totals.clientTotal)}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 flex-wrap sm:justify-end flex-shrink-0">
                            {c.deadline && (
                              <span className={`text-xs whitespace-nowrap ${overdue ? 'text-red-600 font-medium' : 'text-gray-500'}`}>
                                {overdue ? '⚠ ' : ''}do {formatDate(c.deadline)}
                              </span>
                            )}
                            {(bill === 'W_CENIE' || bill === 'MIESZANA') && (
                              <span className={`px-2 py-0.5 rounded text-xs font-medium ${BILLING_COLORS.W_CENIE}`}>
                                {bill === 'W_CENIE' ? 'W cenie lokalu' : 'Częściowo w cenie'}
                              </span>
                            )}
                            <span className={`px-2 py-0.5 rounded text-xs font-medium ${CHANGE_STATUS_COLORS[c.status as ChangeStatus]}`}>
                              {CHANGE_STATUS_LABELS[c.status as ChangeStatus] || c.status}
                            </span>
                          </div>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}

function FilterLink({ href, label, active }: { href: string; label: string; active: boolean }) {
  return (
    <Link
      href={href}
      className={`px-3 py-1.5 border rounded-lg text-sm transition-colors ${
        active ? 'bg-blue-600 text-white border-blue-600' : 'border-gray-300 text-gray-600 hover:bg-gray-50'
      }`}
    >
      {label}
    </Link>
  )
}
