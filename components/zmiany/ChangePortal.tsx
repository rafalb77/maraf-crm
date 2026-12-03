'use client'

import { useEffect, useRef, useState } from 'react'
import { compressImage } from '@/lib/compress-image'
import { formatDate } from '@/lib/utils'
import { CHANGE_KIND_LABELS, ITEM_STATUS_COLORS, fmtZl, type ChangeKind, type ItemStatus } from '@/lib/zmiany/constants'

// Strona wykonawcy (/z/[token]) — mobile-first, bez logowania. Wykonawca widzi tylko swoje
// pozycje: wpisuje wycenę i termin, zgłasza „niewykonalne" albo oznacza „wykonane" ze zdjęciem.

type PFile = { id: string; filename: string; size: number | null; own: boolean; url: string }
type PItem = {
  id: string
  kind: string
  description: string | null
  status: string
  cost: number | null
  contractorNote: string | null
  contractorDueAt: string | null
  doneAt: string | null
  files: PFile[]
}
type Portal = {
  contractor: { name: string }
  change: {
    number: string
    title: string
    description: string | null
    status: string
    deadline: string | null
    unit: { number: string; building: string | null; floor: number | null } | null
  }
  files: PFile[]
  items: PItem[]
}

// Etykiety z perspektywy wykonawcy (inne niż w CRM)
const STATUS_FOR_CONTRACTOR: Record<string, string> = {
  NOWA: 'Czeka na Państwa odpowiedź',
  WYSLANA: 'Czeka na Państwa odpowiedź',
  PRZYJETA: 'Przyjęta — prosimy o wycenę',
  WYCENIONA: 'Wycena wysłana',
  NIEWYKONALNA: 'Zgłoszona jako niewykonalna',
  WYKONANA: 'Wykonana',
}

const inputCls =
  'w-full px-3 py-2.5 border border-gray-300 rounded-lg text-base bg-white focus:outline-none focus:ring-2 focus:ring-blue-500'

function FileList({ files }: { files: PFile[] }) {
  if (files.length === 0) return null
  return (
    <ul className="space-y-1">
      {files.map((f) => (
        <li key={f.id}>
          <a href={f.url} target="_blank" rel="noopener noreferrer" className="text-sm text-blue-700 underline break-all">
            📎 {f.filename}
          </a>
          {f.own && <span className="text-xs text-gray-400"> (Państwa plik)</span>}
        </li>
      ))}
    </ul>
  )
}

function ItemCard({ token, item, locked, onDone }: { token: string; item: PItem; locked: boolean; onDone: () => Promise<void> }) {
  const [cost, setCost] = useState(item.cost != null ? String(item.cost) : '')
  const [dueAt, setDueAt] = useState(item.contractorDueAt ? item.contractorDueAt.slice(0, 10) : '')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const fileRef = useRef<HTMLInputElement | null>(null)

  const done = item.status === 'WYKONANA'
  const rejected = item.status === 'NIEWYKONALNA'

  async function act(action: 'QUOTE' | 'REJECT' | 'DONE') {
    setError('')
    setInfo('')
    if (action === 'QUOTE' && cost.trim() === '') return setError('Wpisz kwotę wyceny (zł netto). Jeśli bez dopłaty — wpisz 0.')
    if (action === 'REJECT' && !note.trim()) return setError('Napisz krótko w polu uwag, dlaczego zmiana jest niewykonalna.')
    if (action === 'REJECT' && !confirm('Zgłosić tę pozycję jako niewykonalną?')) return
    if (action === 'DONE' && !confirm('Oznaczyć tę pozycję jako wykonaną?')) return
    setBusy(true)
    try {
      const fd = new FormData()
      fd.append('action', action)
      fd.append('cost', cost)
      fd.append('dueAt', dueAt)
      fd.append('note', note)
      for (const f of Array.from(fileRef.current?.files || [])) fd.append('files', await compressImage(f))
      const res = await fetch(`/api/public/zmiany/${encodeURIComponent(token)}/items/${item.id}`, { method: 'POST', body: fd })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || 'Nie udało się zapisać')
      setNote('')
      if (fileRef.current) fileRef.current.value = ''
      setInfo(action === 'QUOTE' ? 'Wycena wysłana. Dziękujemy!' : action === 'DONE' ? 'Zapisano jako wykonane. Dziękujemy!' : 'Zgłoszenie zapisane.')
      await onDone()
    } catch (e: any) {
      setError(e?.message || 'Błąd')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold text-gray-900">{CHANGE_KIND_LABELS[item.kind as ChangeKind] || item.kind}</h3>
        <span className={`px-2 py-0.5 rounded text-xs font-medium ${ITEM_STATUS_COLORS[item.status as ItemStatus] || 'bg-gray-100 text-gray-600'}`}>
          {STATUS_FOR_CONTRACTOR[item.status] || item.status}
        </span>
      </div>
      {item.description && <p className="text-sm text-gray-800 whitespace-pre-wrap">{item.description}</p>}
      <FileList files={item.files} />

      {(item.cost != null || item.contractorDueAt || item.contractorNote) && (
        <div className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm text-gray-700">
          <p className="text-xs font-medium text-gray-500 mb-0.5">Państwa ostatnia odpowiedź</p>
          {item.cost != null && <p>Wycena: <b>{fmtZl(item.cost)}</b> netto</p>}
          {item.contractorDueAt && <p>Termin: <b>{formatDate(item.contractorDueAt)}</b></p>}
          {item.contractorNote && <p className="whitespace-pre-wrap">{item.contractorNote}</p>}
        </div>
      )}

      {locked ? (
        <p className="text-sm text-gray-500">Zmiana jest zamknięta — odpowiedzi nie są już przyjmowane.</p>
      ) : done ? (
        <p className="text-sm text-green-700 font-medium">✓ Wykonane{item.doneAt ? ` ${formatDate(item.doneAt)}` : ''}</p>
      ) : (
        <div className="space-y-3 pt-1">
          {!rejected && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-gray-500 mb-1">Wycena (zł netto)</label>
                <input inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="np. 850" className={`${inputCls} tabular-nums`} />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Termin wykonania</label>
                <input type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} className={inputCls} />
              </div>
            </div>
          )}
          <div>
            <label className="block text-xs text-gray-500 mb-1">Uwagi (opcjonalnie)</label>
            <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} placeholder="Uwagi, zakres, zastrzeżenia…" />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Zdjęcie lub plik (opcjonalnie)</label>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.doc,.docx,.xls,.xlsx,image/*"
              className="block w-full text-sm text-gray-500 file:mr-3 file:py-2 file:px-3 file:rounded file:border-0 file:text-sm file:font-medium file:bg-blue-50 file:text-blue-700"
            />
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex flex-col sm:flex-row gap-2">
            <button onClick={() => act('QUOTE')} disabled={busy} className="flex-1 px-4 py-3 bg-blue-600 text-white rounded-lg text-sm font-semibold disabled:opacity-50">
              {item.status === 'WYCENIONA' ? 'Popraw wycenę' : 'Wyślij wycenę'}
            </button>
            <button onClick={() => act('DONE')} disabled={busy} className="flex-1 px-4 py-3 bg-green-600 text-white rounded-lg text-sm font-semibold disabled:opacity-50">
              Wykonane
            </button>
            {!rejected && (
              <button onClick={() => act('REJECT')} disabled={busy} className="px-4 py-3 border border-red-300 text-red-700 rounded-lg text-sm font-medium disabled:opacity-50">
                Niewykonalne
              </button>
            )}
          </div>
        </div>
      )}
      {info && <p className="text-sm text-green-700">{info}</p>}
    </div>
  )
}

export function ChangePortal({ token }: { token: string }) {
  const [data, setData] = useState<Portal | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    try {
      const res = await fetch(`/api/public/zmiany/${encodeURIComponent(token)}`, { cache: 'no-store' })
      const j = await res.json()
      if (!res.ok) throw new Error(j?.error || 'Nie udało się wczytać')
      setData(j)
      setError(null)
    } catch (e: any) {
      setError(e?.message || 'Błąd')
    }
  }
  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  if (error && !data) {
    return (
      <div className="max-w-xl mx-auto p-6 pt-16 text-center">
        <p className="text-lg font-semibold text-gray-900">Nie można otworzyć zmiany</p>
        <p className="text-sm text-gray-600 mt-2">{error}</p>
        <p className="text-sm text-gray-500 mt-4">Jeśli link wygasł albo został zastąpiony nowszym, prosimy o kontakt z biurem MARAF.</p>
      </div>
    )
  }
  if (!data) return <div className="p-10 text-center text-gray-500 text-sm">Wczytuję…</div>

  const { change } = data
  const locked = change.status === 'ROZLICZONA' || change.status === 'ODRZUCONA'
  const unitLabel = change.unit
    ? [`lokal ${change.unit.number}`, change.unit.building ? `budynek ${change.unit.building}` : null, change.unit.floor != null ? `piętro ${change.unit.floor}` : null]
        .filter(Boolean)
        .join(' · ')
    : null

  return (
    <div className="max-w-2xl mx-auto p-4 pb-16 space-y-4">
      <div className="bg-white rounded-xl border border-gray-200 p-4">
        <p className="text-xs text-gray-500">MARAF · zmiana lokatorska {change.number} · dla: {data.contractor.name}</p>
        <h1 className="text-lg font-bold text-gray-900 mt-1">{change.title}</h1>
        {unitLabel && <p className="text-sm text-gray-600 mt-0.5">{unitLabel}</p>}
        {change.deadline && (
          <p className="text-sm mt-2">
            Termin, do którego zmiana musi być wykonana: <b>{formatDate(change.deadline)}</b>
          </p>
        )}
        {change.description && <p className="text-sm text-gray-800 whitespace-pre-wrap mt-3 pt-3 border-t border-gray-100">{change.description}</p>}
        {data.files.length > 0 && (
          <div className="mt-3 pt-3 border-t border-gray-100">
            <p className="text-xs font-medium text-gray-500 mb-1">Załączniki (rysunki, zdjęcia)</p>
            <FileList files={data.files} />
          </div>
        )}
      </div>

      <p className="text-sm text-gray-600 px-1">
        Państwa pozycje ({data.items.length}). Prosimy o wycenę netto i termin albo informację, że zmiana jest niewykonalna. Po robocie — przycisk „Wykonane".
      </p>

      {data.items.map((i) => (
        // key ze statusem: po odpowiedzi karta odświeża pola z zapisanych wartości
        <ItemCard key={`${i.id}:${i.status}:${i.cost}`} token={token} item={i} locked={locked} onDone={load} />
      ))}

      {error && <p className="text-sm text-red-600 px-1">{error}</p>}
      <p className="text-xs text-gray-400 px-1">Link jest prywatny — prosimy nie przekazywać go dalej.</p>
    </div>
  )
}
