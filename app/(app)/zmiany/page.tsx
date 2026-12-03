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
  type ChangeKind,
  type ChangeStatus,
} from '@/lib/zmiany/constants'

/**
 * /zmiany — zmiany lokatorskie: wszystkie zgłoszenia nabywców z filtrami.
 * Patrz docs/zmiany-lokatorskie-decyzje.md.
 */
export default async function ChangesPage({
  searchParams,
}: {
  searchParams: { q?: string; status?: string; billing?: string; sub?: string }
}) {
  const q = (searchParams.q || '').trim()
  const status = searchParams.status || ''
  const billing = searchParams.billing || ''
  const sub = searchParams.sub || ''

  const where: any = {
    AND: [
      status === 'OTWARTE' ? { status: { notIn: CHANGE_CLOSED_STATUSES } } : status ? { status } : {},
      billing === 'W_CENIE' ? { items: { some: { billing: 'W_CENIE' } } } : {},
      sub ? { items: { some: { subcontractorId: sub } } } : {},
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
        client: { select: { firstName: true, lastName: true } },
        unit: { select: { number: true } },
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

  const open = changes.filter((c) => !CHANGE_CLOSED_STATUSES.includes(c.status as ChangeStatus)).length
  const filtered = !!(q || status || billing || sub)
  const link = (p: Record<string, string>) => {
    const sp = new URLSearchParams(p)
    const s = sp.toString()
    return s ? `/zmiany?${s}` : '/zmiany'
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Zmiany lokatorskie</h1>
          <p className="text-gray-500 text-sm mt-1">
            {open} otwartych · {changes.length} {filtered ? 'znalezionych' : 'łącznie'}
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
          placeholder="Szukaj: numer, tytuł, opis, lokal, nazwisko..."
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

      <div className="flex gap-2 mb-4 flex-wrap">
        <FilterLink href="/zmiany" label="Wszystkie" active={!status && !billing} />
        <FilterLink href={link({ status: 'OTWARTE' })} label="Otwarte" active={status === 'OTWARTE'} />
        <FilterLink href={link({ status: 'ZGLOSZONA' })} label="Zgłoszone" active={status === 'ZGLOSZONA'} />
        <FilterLink href={link({ status: 'W_WYCENIE' })} label="W wycenie" active={status === 'W_WYCENIE'} />
        <FilterLink href={link({ status: 'DO_AKCEPTACJI' })} label="Do akceptacji" active={status === 'DO_AKCEPTACJI'} />
        <FilterLink href={link({ status: 'ZLECONA' })} label="Zlecone" active={status === 'ZLECONA'} />
        <FilterLink href={link({ status: 'WYKONANA' })} label="Wykonane" active={status === 'WYKONANA'} />
        <span className="w-px bg-gray-200 mx-1" />
        <FilterLink href={link({ billing: 'W_CENIE' })} label="W cenie lokalu" active={billing === 'W_CENIE'} />
      </div>

      <div className="space-y-2">
        {changes.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 p-12 text-center text-gray-400">
            {filtered ? 'Brak zmian spełniających kryteria' : 'Brak zmian lokatorskich — dodaj pierwszą'}
          </div>
        ) : (
          changes.map((c) => {
            const totals = changeTotals(c.items)
            const bill = changeBillingSummary(c.items)
            const kinds = [...new Set(c.items.map((i) => i.kind))]
            const overdue =
              c.deadline && c.deadline.getTime() < Date.now() && !['WYKONANA', 'ROZLICZONA', 'ODRZUCONA'].includes(c.status)
            return (
              <Link
                key={c.id}
                href={`/zmiany/${c.id}`}
                className="flex flex-col sm:flex-row sm:items-start gap-3 sm:gap-4 bg-white rounded-xl border border-gray-200 p-4 hover:border-blue-200 hover:shadow-sm transition-all"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-mono text-gray-400">{c.number}</span>
                    {kinds.map((k) => (
                      <span key={k} className="px-2 py-0.5 rounded text-[11px] font-medium bg-gray-100 text-gray-700">
                        {CHANGE_KIND_LABELS[k as ChangeKind] || k}
                      </span>
                    ))}
                  </div>
                  <p className="font-medium text-gray-900 mt-1">{c.title}</p>
                  <p className="text-sm text-gray-500 mt-0.5">
                    {c.client ? `${c.client.firstName} ${c.client.lastName}` : '— bez klienta —'}
                    {c.unit ? ` · lokal ${c.unit.number}` : ''}
                    {c._count.files > 0 ? ` · ${c._count.files} zał.` : ''}
                    {totals.cost > 0 ? ` · koszt ${fmtZl(totals.cost)}` : ''}
                    {totals.clientTotal > 0 ? ` · dopłata klienta ${fmtZl(totals.clientTotal)}` : ''}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                  <div className="flex gap-2">
                    {bill === 'W_CENIE' && (
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${BILLING_COLORS.W_CENIE}`}>W cenie lokalu</span>
                    )}
                    {bill === 'MIESZANA' && (
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${BILLING_COLORS.W_CENIE}`}>Częściowo w cenie</span>
                    )}
                    <span className={`px-2 py-0.5 rounded text-xs font-medium ${CHANGE_STATUS_COLORS[c.status as ChangeStatus]}`}>
                      {CHANGE_STATUS_LABELS[c.status as ChangeStatus] || c.status}
                    </span>
                  </div>
                  {c.deadline && (
                    <span className={`text-xs ${overdue ? 'text-red-600 font-medium' : 'text-gray-500'}`}>
                      {overdue ? '⚠ ' : ''}termin: {formatDate(c.deadline)}
                    </span>
                  )}
                </div>
              </Link>
            )
          })
        )}
      </div>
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
