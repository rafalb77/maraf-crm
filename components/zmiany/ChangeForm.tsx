'use client'

import { useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CHANGE_KINDS, CHANGE_KIND_LABELS, type ChangeKind } from '@/lib/zmiany/constants'

type ClientOpt = { id: string; name: string; hasPool: boolean }
type UnitOpt = { id: string; number: string }

const inputCls =
  'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500'
const labelCls = 'block text-sm font-medium text-gray-700 mb-1'

/**
 * Formularz nowej zmiany lokatorskiej: klient + lokal, opis, branże (każda → pozycja),
 * rozliczenie (płatna / w cenie lokalu) i od razu pliki od klienta.
 */
export function ChangeForm({
  clients,
  units,
  clientUnits,
  defaultClientId,
  defaultUnitId,
}: {
  clients: ClientOpt[]
  units: UnitOpt[]
  clientUnits: { clientId: string; unitId: string }[]
  defaultClientId?: string
  defaultUnitId?: string
}) {
  const router = useRouter()
  const unitsOf = (clientId: string) => clientUnits.filter((cu) => cu.clientId === clientId).map((cu) => cu.unitId)
  const initialClient = defaultClientId && clients.some((c) => c.id === defaultClientId) ? defaultClientId : ''
  const initialUnits = initialClient ? unitsOf(initialClient) : []

  const [clientId, setClientId] = useState(initialClient)
  const [unitId, setUnitId] = useState(defaultUnitId || (initialUnits.length === 1 ? initialUnits[0] : ''))
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [deadline, setDeadline] = useState('')
  const [kinds, setKinds] = useState<ChangeKind[]>([])
  const [free, setFree] = useState(!!clients.find((c) => c.id === initialClient)?.hasPool)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement | null>(null)

  const client = clients.find((c) => c.id === clientId)
  const ownUnitIds = useMemo(() => new Set(clientId ? unitsOf(clientId) : []), [clientId]) // eslint-disable-line react-hooks/exhaustive-deps
  const sortedUnits = useMemo(
    () => [...units].sort((a, b) => Number(ownUnitIds.has(b.id)) - Number(ownUnitIds.has(a.id))),
    [units, ownUnitIds],
  )

  function pickClient(id: string) {
    setClientId(id)
    const own = id ? unitsOf(id) : []
    if (own.length === 1) setUnitId(own[0])
    else if (unitId && id && !own.includes(unitId)) setUnitId('')
    // Klient z wynegocjowaną pulą → domyślnie „w cenie lokalu".
    setFree(!!clients.find((c) => c.id === id)?.hasPool)
  }

  function toggleKind(k: ChangeKind) {
    setKinds((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (kinds.length === 0) {
      setError('Zaznacz przynajmniej jeden rodzaj zmiany')
      return
    }
    setLoading(true)
    try {
      const res = await fetch('/api/zmiany', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          description,
          clientId: clientId || null,
          unitId: unitId || null,
          deadline: deadline ? new Date(`${deadline}T12:00:00`).toISOString() : null,
          billing: free ? 'W_CENIE' : 'PLATNA',
          kinds,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Błąd zapisu')

      const files = fileRef.current?.files
      if (files && files.length > 0) {
        const fd = new FormData()
        for (const f of Array.from(files)) fd.append('files', f)
        fd.append('source', 'KLIENT')
        const up = await fetch(`/api/zmiany/${data.id}/files`, { method: 'POST', body: fd })
        if (!up.ok) {
          // Zmiana już istnieje — nie blokujemy, pliki można dograć na karcie zmiany.
          const j = await up.json().catch(() => ({}))
          alert(`Zmiana zapisana, ale plików nie udało się wgrać: ${j.error || up.status}. Dodaj je na karcie zmiany.`)
        }
      }
      router.push(`/zmiany/${data.id}`)
      router.refresh()
    } catch (e: any) {
      setError(e?.message || 'Błąd zapisu')
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-gray-200 p-5 space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className={labelCls}>Klient</label>
          <select value={clientId} onChange={(e) => pickClient(e.target.value)} className={`${inputCls} bg-white`}>
            <option value="">— wybierz —</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls}>Lokal</label>
          <select value={unitId} onChange={(e) => setUnitId(e.target.value)} className={`${inputCls} bg-white`}>
            <option value="">— wybierz —</option>
            {sortedUnits.map((u) => (
              <option key={u.id} value={u.id}>
                {u.number}
                {ownUnitIds.has(u.id) ? ' (lokal klienta)' : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label className={labelCls}>Tytuł *</label>
        <input
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="np. Przesunięcie ścianki w sypialni + dodatkowe gniazda"
          className={inputCls}
        />
      </div>

      <div>
        <label className={labelCls}>Opis zmian</label>
        <textarea
          rows={5}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Wklej treść maila od klienta albo opisz zmiany. Ten opis zobaczy wykonawca (bez danych klienta)."
          className={inputCls}
        />
      </div>

      <div>
        <label className={labelCls}>Rodzaj zmian *</label>
        <div className="flex flex-wrap gap-2">
          {CHANGE_KINDS.map((k) => {
            const on = kinds.includes(k)
            return (
              <button
                key={k}
                type="button"
                onClick={() => toggleKind(k)}
                className={`px-3 py-1.5 border rounded-lg text-sm transition-colors ${
                  on ? 'bg-blue-600 text-white border-blue-600' : 'border-gray-300 text-gray-600 hover:bg-gray-50'
                }`}
              >
                {CHANGE_KIND_LABELS[k]}
              </button>
            )
          })}
        </div>
        <p className="text-xs text-gray-400 mt-1.5">
          Każdy rodzaj tworzy osobną pozycję — z własnym wykonawcą, wyceną i statusem. Szczegóły uzupełnisz na karcie zmiany.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className={labelCls}>Termin wykonania</label>
          <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Rozliczenie</label>
          <label className="flex items-start gap-2 px-3 py-2 border border-gray-300 rounded-lg cursor-pointer">
            <input type="checkbox" checked={free} onChange={(e) => setFree(e.target.checked)} className="mt-0.5" />
            <span className="text-sm text-gray-700">
              W cenie lokalu (bezpłatna dla klienta)
              {client?.hasPool && <span className="block text-xs text-green-600">Klient ma wynegocjowaną pulę zmian w cenie</span>}
            </span>
          </label>
        </div>
      </div>

      <div>
        <label className={labelCls}>Pliki od klienta</label>
        <input
          ref={fileRef}
          type="file"
          multiple
          accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.dwg,.dxf,.doc,.docx,.xls,.xlsx"
          className="block w-full text-xs text-gray-500 file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-xs file:font-medium file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 file:cursor-pointer"
        />
        <p className="text-[11px] text-gray-400 mt-1">PDF, zdjęcia, DWG/DXF, Word, Excel — do 25 MB każdy.</p>
      </div>

      {error && <p className="text-sm text-red-500">{error}</p>}

      <div className="flex gap-2 justify-end">
        <button
          type="button"
          onClick={() => router.back()}
          className="px-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-600 hover:bg-gray-50"
        >
          Anuluj
        </button>
        <button
          type="submit"
          disabled={loading}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium disabled:opacity-50"
        >
          {loading ? 'Zapisuję…' : 'Utwórz zmianę'}
        </button>
      </div>
    </form>
  )
}
