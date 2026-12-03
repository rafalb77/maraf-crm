'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { formatDate, formatDateTime } from '@/lib/utils'
import {
  BILLING_COLORS,
  CHANGE_KINDS,
  CHANGE_KIND_LABELS,
  CHANGE_STATUSES,
  CHANGE_STATUS_COLORS,
  CHANGE_STATUS_LABELS,
  DISPATCH_STATUS_LABELS,
  ITEM_STATUSES,
  ITEM_STATUS_COLORS,
  ITEM_STATUS_LABELS,
  fmtZl,
  parseNum,
  type ChangeKind,
  type ChangeStatus,
  type ItemStatus,
} from '@/lib/zmiany/constants'

// Komponenty klienckie karty zmiany lokatorskiej (/zmiany/[id]). Każda mutacja kończy się
// router.refresh() — źródłem prawdy są propsy z serwera, bez lokalnych kopii list.

export type FileRow = { id: string; filename: string; url: string; size: number | null; source: string }
export type ItemRow = {
  id: string
  kind: string
  description: string | null
  subcontractorId: string | null
  status: string
  billing: string
  cost: number | null
  clientPrice: number | null
  contractorNote: string | null
  contractorDueAt: string | null
  updatedAt: string
  files: FileRow[]
}
export type SubOpt = { id: string; name: string; email: string | null }
export type DispatchRow = {
  id: string
  subcontractorId: string
  status: string
  createdAt: string
  sentAt: string | null
  sentTo: string | null
  openedAt: string | null
  respondedAt: string | null
}

const inputCls =
  'w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500'
const FILE_ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,.heic,.dwg,.dxf,.doc,.docx,.xls,.xlsx'

async function call(url: string, method: string, body?: unknown): Promise<any> {
  const res = await fetch(url, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const j = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(j.error || `Błąd (${res.status})`)
  return j
}

function fmtSize(b: number | null): string {
  if (!b) return ''
  if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} KB`
  return `${(b / 1024 / 1024).toFixed(1)} MB`
}

const SOURCE_LABELS: Record<string, string> = { KLIENT: 'od klienta', WEWNETRZNY: 'wewnętrzny', WYKONAWCA: 'od wykonawcy' }

// ---------------------------------------------------------------------------
// Status zmiany + usuwanie
// ---------------------------------------------------------------------------

export function ChangeStatusChanger({ changeId, status }: { changeId: string; status: ChangeStatus }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)

  async function pick(s: ChangeStatus) {
    setOpen(false)
    if (s === status) return
    setLoading(true)
    try {
      await call(`/api/zmiany/${changeId}`, 'PATCH', { status: s })
      router.refresh()
    } catch (e: any) {
      alert(e?.message || 'Błąd')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        disabled={loading}
        className={`px-3 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5 border ${CHANGE_STATUS_COLORS[status]}`}
      >
        {CHANGE_STATUS_LABELS[status]}
        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full mt-1 bg-white rounded-xl shadow-lg border border-gray-200 py-1 z-50 min-w-[220px]">
            {CHANGE_STATUSES.map((s) => (
              <button
                key={s}
                onClick={() => pick(s)}
                className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 flex items-center justify-between"
              >
                <span>{CHANGE_STATUS_LABELS[s]}</span>
                {s === status && <span className="text-blue-500">✓</span>}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

export function DeleteChangeButton({ changeId, number }: { changeId: string; number: string }) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  async function remove() {
    if (!confirm(`Usunąć zmianę ${number} razem z pozycjami, plikami i linkami wykonawców? Tego nie da się cofnąć.`)) return
    setLoading(true)
    try {
      await call(`/api/zmiany/${changeId}`, 'DELETE')
      router.push('/zmiany')
      router.refresh()
    } catch (e: any) {
      alert(e?.message || 'Błąd')
      setLoading(false)
    }
  }
  return (
    <button
      onClick={remove}
      disabled={loading}
      className="px-3 py-2 border border-red-200 text-red-600 rounded-lg text-sm hover:bg-red-50 disabled:opacity-50"
    >
      Usuń
    </button>
  )
}

// ---------------------------------------------------------------------------
// Opis + termin (edycja w miejscu)
// ---------------------------------------------------------------------------

export function ChangeHeaderEditor({
  changeId,
  title,
  description,
  deadline,
}: {
  changeId: string
  title: string
  description: string | null
  deadline: string | null
}) {
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({ title, description: description || '', deadline: deadline ? deadline.slice(0, 10) : '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    setSaving(true)
    setError('')
    try {
      await call(`/api/zmiany/${changeId}`, 'PATCH', {
        title: form.title,
        description: form.description,
        deadline: form.deadline ? new Date(`${form.deadline}T12:00:00`).toISOString() : null,
      })
      setEditing(false)
      router.refresh()
    } catch (e: any) {
      setError(e?.message || 'Błąd')
    } finally {
      setSaving(false)
    }
  }

  if (!editing) {
    return (
      <div>
        {description ? (
          <p className="text-sm text-gray-700 whitespace-pre-wrap">{description}</p>
        ) : (
          <p className="text-sm text-gray-400">Brak opisu</p>
        )}
        <button onClick={() => setEditing(true)} className="mt-3 text-sm text-blue-600 hover:text-blue-700 font-medium">
          Edytuj tytuł, opis i termin
        </button>
      </div>
    )
  }
  return (
    <div className="space-y-3">
      <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputCls} />
      <textarea
        rows={6}
        value={form.description}
        onChange={(e) => setForm({ ...form, description: e.target.value })}
        className={inputCls}
        placeholder="Opis zmian (widzi go wykonawca)"
      />
      <div className="flex items-center gap-2">
        <span className="text-xs text-gray-500">Termin</span>
        <input
          type="date"
          value={form.deadline}
          onChange={(e) => setForm({ ...form, deadline: e.target.value })}
          className={`${inputCls} max-w-[180px]`}
        />
      </div>
      {error && <p className="text-xs text-red-500">{error}</p>}
      <div className="flex gap-2">
        <button onClick={save} disabled={saving} className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-sm font-medium disabled:opacity-50">
          {saving ? 'Zapisuję…' : 'Zapisz'}
        </button>
        <button onClick={() => setEditing(false)} className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm text-gray-600">
          Anuluj
        </button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Pliki
// ---------------------------------------------------------------------------

export function ChangeFiles({
  changeId,
  itemId,
  files,
  compact,
}: {
  changeId: string
  itemId?: string
  files: FileRow[]
  compact?: boolean
}) {
  const router = useRouter()
  const [source, setSource] = useState<'KLIENT' | 'WEWNETRZNY'>('KLIENT')
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement | null>(null)

  async function upload(list: FileList | null) {
    if (!list || list.length === 0) return
    setError('')
    setUploading(true)
    try {
      const fd = new FormData()
      for (const f of Array.from(list)) fd.append('files', f)
      fd.append('source', source)
      if (itemId) fd.append('itemId', itemId)
      const res = await fetch(`/api/zmiany/${changeId}/files`, { method: 'POST', body: fd })
      if (!res.ok) {
        const j = await res.json().catch(() => ({}))
        throw new Error(j.error || `Błąd uploadu (${res.status})`)
      }
      if (inputRef.current) inputRef.current.value = ''
      router.refresh()
    } catch (e: any) {
      setError(e?.message || 'Błąd uploadu')
    } finally {
      setUploading(false)
    }
  }

  async function remove(f: FileRow) {
    if (!confirm(`Usunąć plik "${f.filename}"?`)) return
    try {
      await call(`/api/zmiany/${changeId}/files/${f.id}`, 'DELETE')
      router.refresh()
    } catch (e: any) {
      setError(e?.message || 'Błąd')
    }
  }

  return (
    <div className="space-y-2">
      {files.length === 0 ? (
        !compact && <p className="text-gray-400 text-sm">Brak plików</p>
      ) : (
        <ul className="space-y-1">
          {files.map((f) => (
            <li key={f.id} className="flex items-center gap-2 group">
              <a
                href={f.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-blue-600 hover:text-blue-700 truncate flex-1"
                title={f.filename}
              >
                📎 {f.filename}
              </a>
              <span className="text-[10px] text-gray-400 whitespace-nowrap">{SOURCE_LABELS[f.source] || f.source}</span>
              <span className="text-xs text-gray-400 tabular-nums whitespace-nowrap">{fmtSize(f.size)}</span>
              <button
                type="button"
                onClick={() => remove(f)}
                className="text-xs text-red-500 hover:text-red-700 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
              >
                Usuń
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className={compact ? '' : 'pt-3 border-t border-gray-100'}>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={FILE_ACCEPT}
            onChange={(e) => upload(e.target.files)}
            disabled={uploading}
            className="block flex-1 min-w-[180px] text-xs text-gray-500 file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-xs file:font-medium file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 file:cursor-pointer disabled:opacity-50"
          />
          <select
            value={source}
            onChange={(e) => setSource(e.target.value as 'KLIENT' | 'WEWNETRZNY')}
            className="px-2 py-1 border border-gray-300 rounded text-xs bg-white text-gray-600"
            title="Skąd pochodzi plik"
          >
            <option value="KLIENT">od klienta</option>
            <option value="WEWNETRZNY">wewnętrzny</option>
          </select>
        </div>
        {!compact && (
          <p className="text-[11px] text-gray-400 mt-1">
            PDF, zdjęcia, DWG/DXF, Word, Excel — do 25 MB. Te pliki widzą wszyscy wykonawcy tej zmiany.
          </p>
        )}
        {uploading && <p className="text-xs text-blue-600 mt-1">Wgrywam…</p>}
        {error && <p className="text-xs text-red-500 mt-1">{error}</p>}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Pozycje (branże)
// ---------------------------------------------------------------------------

/** „+ Nowy wykonawca" pod polem wyboru — dodaje do wspólnego rejestru i od razu wybiera na pozycji. */
function NewSubcontractor({ onCreated }: { onCreated: (id: string) => void }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({ name: '', email: '', phone: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')

  async function create() {
    setBusy(true)
    setError('')
    try {
      const j = await call('/api/zmiany/wykonawcy', 'POST', form)
      onCreated(j.id)
      setInfo(j.existed ? `„${j.name}” był już w rejestrze — wybrano go.` : `Dodano „${j.name}”.`)
      setForm({ name: '', email: '', phone: '' })
      setOpen(false)
      router.refresh()
    } catch (e: any) {
      setError(e?.message || 'Błąd')
    } finally {
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <div className="mt-1">
        <button
          type="button"
          onClick={() => {
            setInfo('')
            setOpen(true)
          }}
          className="text-xs text-blue-600 hover:text-blue-700 font-medium"
        >
          + Nowy wykonawca
        </button>
        {info && <p className="text-[11px] text-green-600 mt-0.5">{info} Kliknij „Zapisz pozycję”.</p>}
      </div>
    )
  }
  return (
    <div className="mt-2 p-2.5 bg-gray-50 border border-gray-200 rounded-lg space-y-2">
      <input
        autoFocus
        value={form.name}
        onChange={(e) => setForm({ ...form, name: e.target.value })}
        placeholder="Nazwa firmy *"
        className={inputCls}
      />
      <input
        type="email"
        value={form.email}
        onChange={(e) => setForm({ ...form, email: e.target.value })}
        placeholder="E-mail (na niego idzie link do wyceny)"
        className={inputCls}
      />
      <input
        type="tel"
        value={form.phone}
        onChange={(e) => setForm({ ...form, phone: e.target.value })}
        placeholder="Telefon"
        className={inputCls}
      />
      {error && <p className="text-xs text-red-500">{error}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={create}
          disabled={busy || !form.name.trim()}
          className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-medium disabled:opacity-50"
        >
          {busy ? 'Dodaję…' : 'Dodaj wykonawcę'}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="px-3 py-1.5 border border-gray-300 rounded-lg text-xs text-gray-600">
          Anuluj
        </button>
      </div>
    </div>
  )
}

const MARKUP_KEY = 'zmiany.narzutPct'

/**
 * Pozycja zmiany jako wiersz rozwijanej listy. Zwinięta pokazuje to, co najważniejsze:
 * ZAKRES zmiany (opis) dużą czcionką, pod nim wykonawcę i kwoty, po prawej status.
 * Rozwinięta — pełną edycję. Stan formularza żyje w komponencie także po zwinięciu.
 */
function ItemCard({
  changeId,
  item,
  index,
  subs,
  vatRate,
  open,
  onToggle,
}: {
  changeId: string
  item: ItemRow
  index: number
  subs: SubOpt[]
  vatRate: number
  open: boolean
  onToggle: () => void
}) {
  const router = useRouter()
  const initial = {
    kind: item.kind,
    description: item.description || '',
    subcontractorId: item.subcontractorId || '',
    billing: item.billing,
    cost: item.cost != null ? String(item.cost) : '',
    clientPrice: item.clientPrice != null ? String(item.clientPrice) : '',
    status: item.status,
  }
  const [form, setForm] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const dirty = JSON.stringify(form) !== JSON.stringify(initial)
  const free = form.billing === 'W_CENIE'

  // Narzut: cena klienta = koszt wykonawcy × (1 + narzut%) + VAT. Ostatnio użyty % pamięta przeglądarka.
  const [markup, setMarkup] = useState('')
  useEffect(() => {
    try {
      setMarkup(localStorage.getItem(MARKUP_KEY) || '')
    } catch {}
  }, [])
  const costNum = parseNum(form.cost)
  const priceNum = free ? null : parseNum(form.clientPrice)
  const priceNet = priceNum != null ? priceNum / (1 + vatRate / 100) : null
  const margin = priceNet != null && costNum != null ? priceNet - costNum : null
  const marginPct = margin != null && costNum ? Math.round((margin / costNum) * 100) : null

  function applyMarkup() {
    const m = parseNum(markup)
    if (costNum == null || m == null) return
    try {
      localStorage.setItem(MARKUP_KEY, markup)
    } catch {}
    // zaokrąglenie do pełnych złotych — cena dla klienta ma być „okrągła"
    const gross = Math.round(costNum * (1 + m / 100) * (1 + vatRate / 100))
    setForm((f) => ({ ...f, clientPrice: String(gross) }))
  }

  async function save() {
    setSaving(true)
    setError('')
    try {
      await call(`/api/zmiany/${changeId}/items/${item.id}`, 'PATCH', {
        ...form,
        cost: form.cost === '' ? null : form.cost,
        clientPrice: free || form.clientPrice === '' ? null : form.clientPrice,
      })
      router.refresh()
    } catch (e: any) {
      setError(e?.message || 'Błąd')
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    if (!confirm(`Usunąć pozycję „${CHANGE_KIND_LABELS[item.kind as ChangeKind] || item.kind}"?`)) return
    try {
      await call(`/api/zmiany/${changeId}/items/${item.id}`, 'DELETE')
      router.refresh()
    } catch (e: any) {
      setError(e?.message || 'Błąd')
    }
  }

  const subName = subs.find((s) => s.id === form.subcontractorId)?.name
  const desc = form.description.trim()
  const fileCount = item.files.length

  return (
    <div className={`border rounded-xl overflow-hidden transition-colors ${open ? 'border-blue-300' : 'border-gray-200'}`}>
      {/* Wiersz zwinięty = podsumowanie pozycji */}
      <button type="button" onClick={onToggle} aria-expanded={open} className="w-full text-left px-4 py-3 flex items-start gap-3 hover:bg-gray-50">
        <span className="mt-0.5 w-6 h-6 rounded-full bg-gray-100 text-gray-600 text-xs font-semibold flex items-center justify-center flex-shrink-0">
          {index + 1}
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-[11px] font-semibold uppercase text-gray-500" style={{ letterSpacing: '.06em' }}>
            {CHANGE_KIND_LABELS[form.kind as ChangeKind] || form.kind}
          </span>
          {desc ? (
            <span className={`block text-[15px] leading-snug font-medium text-gray-900 mt-0.5 whitespace-pre-wrap ${open ? '' : 'line-clamp-2'}`}>{desc}</span>
          ) : (
            <span className="block text-sm text-amber-600 mt-0.5">Brak opisu zakresu — rozwiń i uzupełnij</span>
          )}
          <span className="block text-xs text-gray-500 mt-1">
            {subName ? subName : <span className="text-amber-600">bez wykonawcy</span>}
            {costNum != null ? ` · koszt ${fmtZl(costNum)}` : ''}
            {free ? '' : priceNum != null ? ` · klient ${fmtZl(priceNum)}` : ' · cena dla klienta nieustawiona'}
            {fileCount > 0 ? ` · ${fileCount} zał.` : ''}
            {dirty ? <span className="text-amber-600 font-medium"> · niezapisane zmiany</span> : null}
          </span>
        </span>
        <span className="flex flex-col items-end gap-1 flex-shrink-0">
          <span className={`px-2 py-0.5 rounded text-xs font-medium ${ITEM_STATUS_COLORS[item.status as ItemStatus] || ''}`}>
            {ITEM_STATUS_LABELS[item.status as ItemStatus] || item.status}
          </span>
          {item.billing === 'W_CENIE' && (
            <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${BILLING_COLORS.W_CENIE}`}>W cenie lokalu</span>
          )}
        </span>
        <svg className={`w-4 h-4 mt-1 text-gray-400 flex-shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && (
        <div className="px-4 pb-4 pt-3 border-t border-gray-100 space-y-4">
          {/* 1. Zakres — najważniejsze pole */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Zakres zmiany — co dokładnie ma zrobić wykonawca</label>
            <textarea
              rows={4}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="np. 3 gniazda podwójne na ścianie TV, wys. 110 cm; przesunąć włącznik przy drzwiach o 40 cm w lewo"
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-[15px] leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* 2. Kto */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-gray-500 mb-1">Branża</label>
              <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} className={`${inputCls} bg-white`}>
                {CHANGE_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {CHANGE_KIND_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Wykonawca</label>
              <select
                value={form.subcontractorId}
                onChange={(e) => setForm({ ...form, subcontractorId: e.target.value })}
                className={`${inputCls} bg-white`}
              >
                <option value="">— nieprzypisany —</option>
                {subs.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <NewSubcontractor onCreated={(id) => setForm((f) => ({ ...f, subcontractorId: id }))} />
            </div>
          </div>

          {/* 3. Pieniądze */}
          <div className="p-3 bg-gray-50 border border-gray-200 rounded-lg space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-gray-500 mb-1">Rozliczenie</label>
                <select value={form.billing} onChange={(e) => setForm({ ...form, billing: e.target.value })} className={`${inputCls} bg-white`}>
                  <option value="PLATNA">Płatna (dopłata klienta)</option>
                  <option value="W_CENIE">W cenie lokalu (gratis)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Koszt wykonawcy (zł netto)</label>
                <input
                  inputMode="decimal"
                  value={form.cost}
                  onChange={(e) => setForm({ ...form, cost: e.target.value })}
                  placeholder="—"
                  className={`${inputCls} bg-white tabular-nums`}
                />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Cena dla klienta (zł brutto)</label>
                <input
                  inputMode="decimal"
                  value={free ? '' : form.clientPrice}
                  onChange={(e) => setForm({ ...form, clientPrice: e.target.value })}
                  placeholder={free ? '0 — w cenie lokalu' : '—'}
                  disabled={free}
                  className={`${inputCls} bg-white tabular-nums disabled:text-gray-400`}
                />
              </div>
            </div>
            {!free && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="text-xs text-gray-500">Narzut na koszt</span>
                <input
                  inputMode="decimal"
                  value={markup}
                  onChange={(e) => setMarkup(e.target.value)}
                  placeholder="np. 100"
                  className="w-20 px-2 py-1 border border-gray-300 rounded text-sm tabular-nums bg-white"
                />
                <span className="text-xs text-gray-500">%</span>
                <button
                  type="button"
                  onClick={applyMarkup}
                  disabled={costNum == null || parseNum(markup) == null}
                  className="px-2.5 py-1 border border-blue-200 text-blue-700 bg-blue-50 rounded text-xs font-medium hover:bg-blue-100 disabled:opacity-50"
                  title={`Cena dla klienta = koszt × (1 + narzut) + VAT ${vatRate}%`}
                >
                  Wylicz cenę dla klienta
                </button>
                <span className="ml-auto text-xs text-gray-600 tabular-nums">
                  {margin != null ? (
                    <>
                      Marża:{' '}
                      <b className={margin < 0 ? 'text-red-600' : 'text-green-700'}>
                        {fmtZl(Math.round(margin * 100) / 100)} netto{marginPct != null ? ` (${marginPct}%)` : ''}
                      </b>
                    </>
                  ) : costNum == null ? (
                    'Wpisz koszt wykonawcy, żeby policzyć narzut'
                  ) : (
                    'Cena dla klienta nieustawiona'
                  )}
                </span>
              </div>
            )}
          </div>

          {(item.contractorNote || item.contractorDueAt) && (
            <div className="px-3 py-2 bg-blue-50 border border-blue-100 rounded-lg text-sm text-gray-700">
              <span className="text-xs font-semibold text-gray-600">Odpowiedź wykonawcy: </span>
              {item.contractorDueAt && <span>termin {formatDate(item.contractorDueAt)}. </span>}
              {item.contractorNote && <span className="whitespace-pre-wrap">{item.contractorNote}</span>}
            </div>
          )}

          <div>
            <p className="text-xs text-gray-500 mb-1">Pliki tylko dla tej pozycji (widzi je wyłącznie jej wykonawca)</p>
            <ChangeFiles changeId={changeId} itemId={item.id} files={item.files} compact />
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-gray-100">
            <label className="text-xs text-gray-500">Status pozycji</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              className="px-2 py-1 border border-gray-300 rounded text-xs bg-white"
            >
              {ITEM_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {ITEM_STATUS_LABELS[s]}
                </option>
              ))}
            </select>
            <button type="button" onClick={remove} className="text-xs text-red-500 hover:text-red-700 ml-2">
              Usuń pozycję
            </button>
            {error && <span className="text-xs text-red-500">{error}</span>}
            <div className="ml-auto flex gap-2">
              {dirty && (
                <button type="button" onClick={() => setForm(initial)} className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm text-gray-600">
                  Cofnij
                </button>
              )}
              <button
                type="button"
                onClick={save}
                disabled={saving || !dirty}
                className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-sm font-medium disabled:opacity-40"
              >
                {saving ? 'Zapisuję…' : dirty ? 'Zapisz pozycję' : 'Zapisano'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export function ChangeItems({
  changeId,
  items,
  subs,
  defaultBilling,
  vatRate,
}: {
  changeId: string
  items: ItemRow[]
  subs: SubOpt[]
  defaultBilling: string
  vatRate: number
}) {
  const router = useRouter()
  const [kind, setKind] = useState<ChangeKind>('INNE')
  const [adding, setAdding] = useState(false)
  // Otwarte pozycje trzymamy tutaj (nie w ItemCard) — karta przemontowuje się po zapisie.
  // Na start: jedyna pozycja otwarta, przy kilku wszystkie zwinięte (czytelna lista).
  const [openIds, setOpenIds] = useState<string[]>(() => (items.length === 1 ? [items[0].id] : []))
  const allOpen = items.length > 0 && items.every((i) => openIds.includes(i.id))

  function toggle(id: string) {
    setOpenIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  async function add() {
    setAdding(true)
    try {
      const created = await call(`/api/zmiany/${changeId}/items`, 'POST', { kind, billing: defaultBilling })
      if (created?.id) setOpenIds((prev) => [...prev, created.id])
      router.refresh()
    } catch (e: any) {
      alert(e?.message || 'Błąd')
    } finally {
      setAdding(false)
    }
  }

  return (
    <div className="space-y-2.5">
      {items.length === 0 && <p className="text-gray-400 text-sm">Brak pozycji — dodaj branżę poniżej.</p>}
      {items.length > 1 && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setOpenIds(allOpen ? [] : items.map((i) => i.id))}
            className="text-xs text-blue-600 hover:text-blue-700 font-medium"
          >
            {allOpen ? 'Zwiń wszystkie' : 'Rozwiń wszystkie'}
          </button>
        </div>
      )}
      {items.map((i, idx) => (
        // key z updatedAt: po zapisie/odpowiedzi wykonawcy karta dostaje świeży stan formularza
        <ItemCard
          key={`${i.id}:${i.updatedAt}`}
          changeId={changeId}
          item={i}
          index={idx}
          subs={subs}
          vatRate={vatRate}
          open={openIds.includes(i.id)}
          onToggle={() => toggle(i.id)}
        />
      ))}
      <div className="flex flex-wrap items-center gap-2 pt-2">
        <select value={kind} onChange={(e) => setKind(e.target.value as ChangeKind)} className="px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm bg-white">
          {CHANGE_KINDS.map((k) => (
            <option key={k} value={k}>
              {CHANGE_KIND_LABELS[k]}
            </option>
          ))}
        </select>
        <button onClick={add} disabled={adding} className="px-3 py-1.5 border border-blue-200 text-blue-700 bg-blue-50 rounded-lg text-sm font-medium hover:bg-blue-100 disabled:opacity-50">
          + Dodaj pozycję
        </button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Wysyłka do wykonawców
// ---------------------------------------------------------------------------

function DispatchRowCard({
  changeId,
  sub,
  itemCount,
  newCount,
  last,
}: {
  changeId: string
  sub: SubOpt
  itemCount: number
  newCount: number
  last: DispatchRow | null
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [to, setTo] = useState(sub.email || '')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ url: string; sent: boolean; sentTo: string | null; mailError: string | null } | null>(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  async function send(withMail: boolean) {
    if (last && !confirm('Poprzedni link tego wykonawcy przestanie działać. Utworzyć nowy?')) return
    setBusy(true)
    setError('')
    try {
      const j = await call(`/api/zmiany/${changeId}/dispatch`, 'POST', {
        subcontractorId: sub.id,
        send: withMail,
        to: to.trim() || undefined,
        message,
      })
      setResult(j)
      setOpen(false)
      router.refresh()
    } catch (e: any) {
      setError(e?.message || 'Błąd')
    } finally {
      setBusy(false)
    }
  }

  async function copy() {
    if (!result) return
    try {
      await navigator.clipboard.writeText(result.url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      prompt('Skopiuj link:', result.url)
    }
  }

  return (
    <div className="border border-gray-200 rounded-lg p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-gray-900 truncate">{sub.name}</p>
          <p className="text-xs text-gray-500">
            {itemCount} poz.{newCount > 0 ? ` · ${newCount} jeszcze niewysłane` : ''}
          </p>
        </div>
        <button
          onClick={() => setOpen(!open)}
          className="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-medium flex-shrink-0"
        >
          {last ? 'Wyślij ponownie' : 'Wyślij'}
        </button>
      </div>

      {last && (
        <div className="mt-2 text-xs text-gray-500 space-y-0.5">
          <p>
            <span className="font-medium text-gray-700">{DISPATCH_STATUS_LABELS[last.status] || last.status}</span>
            {last.sentAt ? ` · ${formatDateTime(last.sentAt)}${last.sentTo ? ` → ${last.sentTo}` : ''}` : ` · ${formatDateTime(last.createdAt)}`}
          </p>
          <p>
            {last.openedAt ? `👁 otworzył ${formatDateTime(last.openedAt)}` : '— jeszcze nie otworzył linku'}
            {last.respondedAt ? ` · ✓ odpowiedział ${formatDateTime(last.respondedAt)}` : ''}
          </p>
        </div>
      )}

      {open && (
        <div className="mt-3 space-y-2">
          <input value={to} onChange={(e) => setTo(e.target.value)} placeholder="E-mail wykonawcy" className={inputCls} />
          <textarea
            rows={2}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Dopisek do maila (opcjonalnie)"
            className={inputCls}
          />
          <div className="flex flex-wrap gap-2">
            <button onClick={() => send(true)} disabled={busy || !to.trim()} className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-medium disabled:opacity-50">
              {busy ? 'Wysyłam…' : 'Wyślij mail z linkiem'}
            </button>
            <button onClick={() => send(false)} disabled={busy} className="px-3 py-1.5 border border-gray-300 rounded-lg text-xs text-gray-700 disabled:opacity-50">
              Tylko utwórz link
            </button>
          </div>
          <p className="text-[11px] text-gray-400">Wykonawca nie widzi danych klienta ani tego, czy zmiana jest płatna.</p>
        </div>
      )}

      {error && <p className="text-xs text-red-500 mt-2">{error}</p>}
      {result && (
        <div className="mt-2 px-2.5 py-2 bg-gray-50 border border-gray-200 rounded-lg">
          <p className="text-xs text-gray-700">
            {result.sent ? `Mail wysłany na ${result.sentTo}.` : 'Link utworzony.'}
            {result.mailError ? <span className="text-red-500"> Mail nie wyszedł: {result.mailError}</span> : null}
          </p>
          <div className="flex items-center gap-2 mt-1">
            <code className="text-[11px] text-gray-500 truncate flex-1">{result.url}</code>
            <button onClick={copy} className="text-xs text-blue-600 hover:text-blue-700 font-medium flex-shrink-0">
              {copied ? 'Skopiowano ✓' : 'Kopiuj link'}
            </button>
          </div>
          <p className="text-[11px] text-gray-400 mt-1">Link widać tylko teraz — skopiuj go, jeśli chcesz wysłać np. SMS-em.</p>
        </div>
      )}
    </div>
  )
}

export function ChangeDispatch({
  changeId,
  items,
  subs,
  dispatches,
}: {
  changeId: string
  items: ItemRow[]
  subs: SubOpt[]
  dispatches: DispatchRow[]
}) {
  const subIds = [...new Set(items.map((i) => i.subcontractorId).filter((x): x is string => !!x))]
  const unassigned = items.filter((i) => !i.subcontractorId).length

  if (subIds.length === 0) {
    return <p className="text-gray-400 text-sm">Przypisz wykonawcę do pozycji, żeby wysłać mu zmianę do wyceny.</p>
  }
  return (
    <div className="space-y-2">
      {subIds.map((id) => {
        const sub = subs.find((s) => s.id === id)
        if (!sub) return null
        const own = items.filter((i) => i.subcontractorId === id)
        // najnowsza aktywna wysyłka (lista posortowana malejąco po dacie)
        const last = dispatches.find((d) => d.subcontractorId === id && d.status !== 'ZAMKNIETY') || null
        return (
          <DispatchRowCard
            key={id}
            changeId={changeId}
            sub={sub}
            itemCount={own.length}
            newCount={last ? own.filter((i) => i.status === 'NOWA').length : 0}
            last={last}
          />
        )
      })}
      {unassigned > 0 && <p className="text-xs text-amber-600">{unassigned} poz. bez wykonawcy — nie trafią do żadnej wysyłki.</p>}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Pula „w cenie lokalu" klienta (karta zmiany + karta klienta)
// ---------------------------------------------------------------------------

export function FreeChangesPool({
  clientId,
  limit,
  note,
  used,
}: {
  clientId: string
  limit: number | null
  note: string | null
  used: number
}) {
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({ limit: limit != null ? String(limit) : '', note: note || '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const hasPool = limit != null || !!note
  const over = limit != null && used > limit
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0

  async function save() {
    setSaving(true)
    setError('')
    try {
      await call(`/api/zmiany/pula/${clientId}`, 'PATCH', { limit: form.limit === '' ? null : form.limit, note: form.note })
      setEditing(false)
      router.refresh()
    } catch (e: any) {
      setError(e?.message || 'Błąd')
    } finally {
      setSaving(false)
    }
  }

  if (editing) {
    return (
      <div className="space-y-2">
        <label className="block text-xs text-gray-500">Limit zmian w cenie lokalu (zł netto, wg kosztu wykonawcy)</label>
        <input
          inputMode="decimal"
          value={form.limit}
          onChange={(e) => setForm({ ...form, limit: e.target.value })}
          placeholder="puste = bez limitu kwotowego"
          className={`${inputCls} tabular-nums`}
        />
        <textarea
          rows={2}
          value={form.note}
          onChange={(e) => setForm({ ...form, note: e.target.value })}
          placeholder="Co uzgodniono przy sprzedaży, np. „zmiany ścianek i elektryki w cenie”"
          className={inputCls}
        />
        {error && <p className="text-xs text-red-500">{error}</p>}
        <div className="flex gap-2">
          <button onClick={save} disabled={saving} className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-medium disabled:opacity-50">
            {saving ? 'Zapisuję…' : 'Zapisz'}
          </button>
          <button onClick={() => setEditing(false)} className="px-3 py-1.5 border border-gray-300 rounded-lg text-xs text-gray-600">
            Anuluj
          </button>
        </div>
      </div>
    )
  }

  return (
    <div>
      {hasPool || used > 0 ? (
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs text-gray-500">W cenie lokalu — wykorzystano</span>
            <span className={`text-sm font-semibold tabular-nums ${over ? 'text-red-600' : 'text-gray-900'}`}>
              {fmtZl(used)}
              {limit != null ? ` z ${fmtZl(limit)}` : ''}
            </span>
          </div>
          {limit != null && limit > 0 && (
            <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
              <div className={`h-full rounded-full ${over ? 'bg-red-500' : 'bg-green-500'}`} style={{ width: `${pct}%` }} />
            </div>
          )}
          {over && <p className="text-xs text-red-600">Pula przekroczona o {fmtZl(used - (limit || 0))} — kolejne zmiany rozważ jako płatne.</p>}
          {limit == null && hasPool && <p className="text-xs text-gray-400">Bez limitu kwotowego</p>}
          {note && <p className="text-xs text-gray-600 whitespace-pre-wrap">„{note}”</p>}
        </div>
      ) : (
        <p className="text-xs text-gray-400">Brak wynegocjowanej puli zmian w cenie lokalu.</p>
      )}
      <button onClick={() => setEditing(true)} className="mt-2 text-xs text-blue-600 hover:text-blue-700 font-medium">
        {hasPool ? 'Zmień pulę' : '+ Ustaw pulę z negocjacji'}
      </button>
    </div>
  )
}
