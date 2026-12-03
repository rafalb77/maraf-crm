'use client'
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { formatCurrency, formatArea } from '@/lib/utils'
import {
  UNIT_TYPE_LABELS, UNIT_STATUS_LABELS, UNIT_STATUS_COLORS,
  type UnitType, type UnitStatus
} from '@/lib/types'

export type UnitRow = {
  id: string
  number: string
  type: string
  rooms: number | null
  floor: number | null
  area: number
  pricePerSqmNet: number
  pricePerSqmGross: number
  priceNet: number
  priceGross: number
  vatRate: number
  status: string
  /** Zmiany lokatorskie lokalu (null = brak, lokal w standardzie) */
  changes?: { total: number; open: number } | null
  clientUnits: { clientId: string; client: { firstName: string; lastName: string } }[]
}

type ColumnKey =
  | 'number' | 'type' | 'rooms' | 'floor' | 'area'
  | 'pricePerSqmNet' | 'pricePerSqmGross'
  | 'priceNet' | 'priceGross' | 'vatRate'
  | 'status' | 'changes' | 'client'

type Column = {
  key: ColumnKey
  label: string
  align: 'left' | 'right'
  sortable: boolean
  summable: boolean
  defaultVisible: boolean
}

const COLUMNS: Column[] = [
  { key: 'number',           label: 'Nr lokalu',         align: 'left',  sortable: true, summable: false, defaultVisible: true },
  { key: 'type',             label: 'Typ',               align: 'left',  sortable: true, summable: false, defaultVisible: true },
  { key: 'rooms',            label: 'Pokoje',            align: 'left',  sortable: true, summable: false, defaultVisible: true },
  { key: 'floor',            label: 'Piętro',            align: 'left',  sortable: true, summable: false, defaultVisible: true },
  { key: 'area',             label: 'Powierzchnia',      align: 'right', sortable: true, summable: true,  defaultVisible: true },
  { key: 'pricePerSqmNet',   label: 'Cena za m² netto',  align: 'right', sortable: true, summable: false, defaultVisible: false },
  { key: 'pricePerSqmGross', label: 'Cena za m² brutto', align: 'right', sortable: true, summable: false, defaultVisible: true },
  { key: 'priceNet',         label: 'Cena netto',        align: 'right', sortable: true, summable: true,  defaultVisible: true },
  { key: 'priceGross',       label: 'Cena brutto',       align: 'right', sortable: true, summable: true,  defaultVisible: true },
  { key: 'vatRate',          label: 'VAT',               align: 'right', sortable: true, summable: false, defaultVisible: false },
  { key: 'status',           label: 'Status',            align: 'left',  sortable: true, summable: false, defaultVisible: true },
  { key: 'changes',          label: 'Zmiany lok.',       align: 'left',  sortable: true, summable: false, defaultVisible: true },
  { key: 'client',           label: 'Klient',            align: 'left',  sortable: false, summable: false, defaultVisible: true },
]

const STORAGE_KEY = 'units-table-visible-cols-v1'

// Sort „Nr lokalu": najpierw mieszkania, potem usługowe, garaże, postojowe,
// komórki — bez tego alfabet decydował (np. „…KL1" przed „…M1") i komórki
// lądowały na górze listy.
const TYPE_SORT_ORDER: Record<string, number> = {
  MIESZKALNY: 0,
  USLUGOWY: 1,
  GARAZ: 2,
  PARKING: 3,
  KOMORKA: 4,
}

function floorLabel(f: number | null) {
  if (f === null) return '—'
  if (f === 0) return 'Parter'
  if (f === -1) return 'Podziemie'
  return `${f} p.`
}

export function UnitsTable({ units }: { units: UnitRow[] }) {
  const router = useRouter()
  const [visible, setVisible] = useState<Record<ColumnKey, boolean>>(() => {
    const init = {} as Record<ColumnKey, boolean>
    for (const c of COLUMNS) init[c.key] = c.defaultVisible
    return init
  })
  const [sortKey, setSortKey] = useState<ColumnKey>('number')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [colMenuOpen, setColMenuOpen] = useState(false)

  // Load saved column visibility
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (raw) {
        const saved = JSON.parse(raw) as Record<string, boolean>
        setVisible((prev) => {
          const next = { ...prev }
          for (const c of COLUMNS) if (c.key in saved) next[c.key] = !!saved[c.key]
          return next
        })
      }
    } catch {}
  }, [])

  function toggleCol(key: ColumnKey) {
    setVisible((prev) => {
      const next = { ...prev, [key]: !prev[key] }
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)) } catch {}
      return next
    })
  }

  function resetCols() {
    const init = {} as Record<ColumnKey, boolean>
    for (const c of COLUMNS) init[c.key] = c.defaultVisible
    setVisible(init)
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(init)) } catch {}
  }

  function onSort(key: ColumnKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  const sorted = useMemo(() => {
    const arr = [...units]
    const dir = sortDir === 'asc' ? 1 : -1
    arr.sort((a, b) => {
      if (sortKey === 'number') {
        const t = (TYPE_SORT_ORDER[a.type] ?? 9) - (TYPE_SORT_ORDER[b.type] ?? 9)
        if (t !== 0) return t * dir
        return a.number.localeCompare(b.number, 'pl', { numeric: true }) * dir
      }
      const va = getSortValue(a, sortKey)
      const vb = getSortValue(b, sortKey)
      if (va == null && vb == null) return 0
      if (va == null) return 1
      if (vb == null) return -1
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir
      return String(va).localeCompare(String(vb), 'pl', { numeric: true }) * dir
    })
    return arr
  }, [units, sortKey, sortDir])

  // Sums for visible summable columns
  const sums = useMemo(() => {
    return {
      area: sorted.reduce((s, u) => s + u.area, 0),
      priceNet: sorted.reduce((s, u) => s + u.priceNet, 0),
      priceGross: sorted.reduce((s, u) => s + u.priceGross, 0),
    }
  }, [sorted])

  const visibleCols = COLUMNS.filter((c) => visible[c.key])

  async function exportXlsx() {
    const XLSX = await import('xlsx')
    const header = visibleCols.map((c) => c.label)
    const rows = sorted.map((u) => visibleCols.map((c) => exportValue(u, c.key)))
    const sumRow = visibleCols.map((c, idx) => {
      if (idx === 0) return `Suma (${sorted.length})`
      if (c.summable) return sums[c.key as 'area' | 'priceNet' | 'priceGross']
      return ''
    })
    const aoa: (string | number)[][] = [header, ...rows]
    if (sorted.length > 0) aoa.push(sumRow)
    const ws = XLSX.utils.aoa_to_sheet(aoa)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Lokale')
    const date = new Date().toISOString().slice(0, 10)
    XLSX.writeFile(wb, `lokale-export-${date}.xlsx`)
  }

  return (
    <div>
      {/* Toolbar */}
      <div className="flex items-center justify-end gap-2 mb-3 relative flex-wrap">
        <button
          type="button"
          onClick={exportXlsx}
          className="px-3 py-2 border border-gray-300 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors flex items-center gap-2 bg-white"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 15V3" />
          </svg>
          Eksport do Excela
        </button>
        <button
          type="button"
          onClick={() => setColMenuOpen((v) => !v)}
          className="px-3 py-2 border border-gray-300 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors flex items-center gap-2 bg-white"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 6h18M3 12h18M3 18h18" />
          </svg>
          Kolumny
        </button>
        {colMenuOpen && (
          <>
            <div className="fixed inset-0 z-10" onClick={() => setColMenuOpen(false)} />
            <div className="absolute right-0 top-full mt-1 z-20 bg-white border border-gray-200 rounded-lg shadow-lg p-3 w-64">
              <p className="text-xs font-semibold text-gray-500 uppercase mb-2">Pokaż kolumny</p>
              <div className="space-y-1.5 max-h-72 overflow-y-auto">
                {COLUMNS.map((c) => (
                  <label key={c.key} className="flex items-center gap-2 text-sm cursor-pointer hover:bg-gray-50 rounded px-1 py-0.5">
                    <input
                      type="checkbox"
                      checked={visible[c.key]}
                      onChange={() => toggleCol(c.key)}
                      className="rounded text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-gray-700">{c.label}</span>
                  </label>
                ))}
              </div>
              <button
                type="button"
                onClick={resetCols}
                className="mt-3 w-full text-xs text-blue-600 hover:text-blue-700 font-medium"
              >
                Przywróć domyślne
              </button>
            </div>
          </>
        )}
      </div>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        {/* Mobile (<md): karty zamiast tabeli — wzorzec z ClientsTable.tsx. Karta pokazuje tylko
            kluczowe pola (numer, status, typ/piętro/metraż, cena); pełna konfigurowalna tabela zostaje na md+. */}
        <ul className="md:hidden divide-y divide-gray-100">
          {sorted.length === 0 ? (
            <li className="px-4 py-12 text-center text-gray-400 text-sm">
              Brak lokali spełniających kryteria
            </li>
          ) : (
            sorted.map((unit) => (
              <li key={unit.id} className="relative px-4 py-3">
                <Link
                  href={`/units/${unit.id}`}
                  prefetch={false}
                  className="absolute inset-0"
                  aria-label={unit.number}
                />
                <div className="flex items-center justify-between gap-3">
                  <p className="font-semibold text-gray-900 truncate">{unit.number}</p>
                  <span className={`px-2 py-0.5 rounded text-xs font-medium flex-shrink-0 ${UNIT_STATUS_COLORS[unit.status as UnitStatus]}`}>
                    {UNIT_STATUS_LABELS[unit.status as UnitStatus]}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between gap-2 text-xs text-gray-500">
                  <span className="truncate">
                    {UNIT_TYPE_LABELS[unit.type as UnitType]}
                    {unit.floor !== null ? ` · ${floorLabel(unit.floor)}` : ''}
                    {unit.area > 0 ? ` · ${formatArea(unit.area)}` : ''}
                  </span>
                  <span className="font-medium text-gray-900 flex-shrink-0">{formatCurrency(unit.priceGross)}</span>
                </div>
                {unit.changes && (
                  <p className={`mt-1 text-xs font-medium ${unit.changes.open > 0 ? 'text-amber-600' : 'text-gray-500'}`}>
                    ✎ zmiany lokatorskie: {unit.changes.total}
                    {unit.changes.open > 0 ? ` (w toku: ${unit.changes.open})` : ''}
                  </p>
                )}
              </li>
            ))
          )}
        </ul>

        {/* Desktop/tablet (md+): pełna tabela z konfigurowalnymi kolumnami */}
        <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50">
              {visibleCols.map((c) => (
                <th
                  key={c.key}
                  className={`px-4 py-3 font-medium text-gray-500 select-none ${c.align === 'right' ? 'text-right' : 'text-left'} ${c.sortable ? 'cursor-pointer hover:text-gray-700' : ''}`}
                  onClick={c.sortable ? () => onSort(c.key) : undefined}
                >
                  <span className="inline-flex items-center gap-1">
                    {c.label}
                    {c.sortable && sortKey === c.key && (
                      <span className="text-gray-400">{sortDir === 'asc' ? '▲' : '▼'}</span>
                    )}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 ? (
              <tr>
                <td colSpan={visibleCols.length} className="px-4 py-12 text-center text-gray-400">
                  Brak lokali spełniających kryteria
                </td>
              </tr>
            ) : (
              sorted.map((unit) => (
                <tr
                  key={unit.id}
                  onClick={() => router.push(`/units/${unit.id}`)}
                  className="row-link border-b border-gray-50"
                >
                  {visibleCols.map((c) => (
                    <td
                      key={c.key}
                      className={`px-4 py-3 ${c.align === 'right' ? 'text-right' : ''} ${c.key === 'number' ? 'font-semibold text-gray-900' : 'text-gray-600'} ${c.key === 'priceGross' ? 'font-medium text-gray-900' : ''}`}
                    >
                      {renderCell(unit, c.key)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
          {sorted.length > 0 && (
            <tfoot>
              <tr className="bg-gray-50 border-t-2 border-gray-200 font-semibold text-gray-900">
                {visibleCols.map((c, idx) => (
                  <td key={c.key} className={`px-4 py-3 ${c.align === 'right' ? 'text-right' : ''}`}>
                    {idx === 0 ? `Suma (${sorted.length})` : c.summable ? renderSum(c.key, sums) : ''}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
        </div>
      </div>
    </div>
  )
}

function getSortValue(u: UnitRow, key: ColumnKey): string | number | null {
  switch (key) {
    case 'number': return u.number
    case 'type': return UNIT_TYPE_LABELS[u.type as UnitType] || u.type
    case 'rooms': return u.rooms
    case 'floor': return u.floor
    case 'area': return u.area
    case 'pricePerSqmNet': return u.pricePerSqmNet
    case 'pricePerSqmGross': return u.pricePerSqmGross
    case 'priceNet': return u.priceNet
    case 'priceGross': return u.priceGross
    case 'vatRate': return u.vatRate
    case 'status': return UNIT_STATUS_LABELS[u.status as UnitStatus] || u.status
    case 'changes': return u.changes?.total ?? 0
    case 'client': return u.clientUnits[0]
      ? `${u.clientUnits[0].client.lastName} ${u.clientUnits[0].client.firstName}`
      : ''
  }
}

function exportValue(u: UnitRow, key: ColumnKey): string | number {
  switch (key) {
    case 'number': return u.number
    case 'type': return UNIT_TYPE_LABELS[u.type as UnitType] || u.type
    case 'rooms': return u.rooms ?? ''
    case 'floor': return floorLabel(u.floor)
    case 'area': return u.area
    case 'pricePerSqmNet': return u.pricePerSqmNet
    case 'pricePerSqmGross': return u.pricePerSqmGross
    case 'priceNet': return u.priceNet
    case 'priceGross': return u.priceGross
    case 'vatRate': return u.vatRate
    case 'status': return UNIT_STATUS_LABELS[u.status as UnitStatus] || u.status
    case 'changes': return u.changes ? `${u.changes.total}${u.changes.open > 0 ? ` (w toku: ${u.changes.open})` : ''}` : ''
    case 'client': return u.clientUnits.map((cu) => `${cu.client.firstName} ${cu.client.lastName}`).join(', ')
  }
}

function renderCell(u: UnitRow, key: ColumnKey) {
  switch (key) {
    case 'number': return u.number
    case 'type': return UNIT_TYPE_LABELS[u.type as UnitType]
    case 'rooms': return u.rooms ?? '—'
    case 'floor': return floorLabel(u.floor)
    case 'area': return u.area > 0 ? formatArea(u.area) : '—'
    case 'pricePerSqmNet': return u.pricePerSqmNet > 0 ? formatCurrency(u.pricePerSqmNet) : '—'
    case 'pricePerSqmGross': return u.pricePerSqmGross > 0 ? formatCurrency(u.pricePerSqmGross) : '—'
    case 'priceNet': return formatCurrency(u.priceNet)
    case 'priceGross': return formatCurrency(u.priceGross)
    case 'vatRate': return `${u.vatRate}%`
    case 'status': return (
      <span className={`px-2 py-0.5 rounded text-xs font-medium ${UNIT_STATUS_COLORS[u.status as UnitStatus]}`}>
        {UNIT_STATUS_LABELS[u.status as UnitStatus]}
      </span>
    )
    case 'changes': return u.changes ? (
      <Link
        href={`/zmiany?unit=${u.id}`}
        prefetch={false}
        onClick={(e) => e.stopPropagation()}
        title={u.changes.open > 0 ? `Zmiany lokatorskie: ${u.changes.total}, w toku: ${u.changes.open}` : `Zmiany lokatorskie: ${u.changes.total} (zakończone)`}
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${u.changes.open > 0 ? 'bg-amber-100 text-amber-700' : 'bg-gray-100 text-gray-600'}`}
      >
        ✎ {u.changes.total}
        {u.changes.open > 0 ? ' w toku' : ''}
      </Link>
    ) : <span className="text-gray-400">—</span>
    case 'client': return u.clientUnits.length > 0 ? (
      <span className="space-x-1">
        {u.clientUnits.map((cu) => (
          <Link
            key={cu.clientId}
            href={`/clients/${cu.clientId}`}
            onClick={(e) => e.stopPropagation()}
            className="hover:text-blue-600"
          >
            {cu.client.firstName} {cu.client.lastName}
          </Link>
        ))}
      </span>
    ) : <span className="text-gray-400">—</span>
  }
}

function renderSum(key: ColumnKey, sums: { area: number; priceNet: number; priceGross: number }) {
  switch (key) {
    case 'area': return formatArea(sums.area)
    case 'priceNet': return formatCurrency(sums.priceNet)
    case 'priceGross': return formatCurrency(sums.priceGross)
    default: return ''
  }
}
