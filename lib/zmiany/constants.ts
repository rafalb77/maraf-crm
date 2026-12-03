// Moduł Zmiany lokatorskie — stałe współdzielone przez serwer i klienta (bez importów Node).
// Patrz docs/zmiany-lokatorskie-decyzje.md.

export type ChangeStatus =
  | 'ZGLOSZONA'
  | 'W_WYCENIE'
  | 'DO_AKCEPTACJI'
  | 'ZLECONA'
  | 'WYKONANA'
  | 'ROZLICZONA'
  | 'ODRZUCONA'

export const CHANGE_STATUSES: ChangeStatus[] = [
  'ZGLOSZONA',
  'W_WYCENIE',
  'DO_AKCEPTACJI',
  'ZLECONA',
  'WYKONANA',
  'ROZLICZONA',
  'ODRZUCONA',
]

export const CHANGE_STATUS_LABELS: Record<ChangeStatus, string> = {
  ZGLOSZONA: 'Zgłoszona',
  W_WYCENIE: 'W wycenie',
  DO_AKCEPTACJI: 'Do akceptacji klienta',
  ZLECONA: 'Zlecona',
  WYKONANA: 'Wykonana',
  ROZLICZONA: 'Rozliczona',
  ODRZUCONA: 'Odrzucona',
}

export const CHANGE_STATUS_COLORS: Record<ChangeStatus, string> = {
  ZGLOSZONA: 'bg-blue-100 text-blue-700',
  W_WYCENIE: 'bg-yellow-100 text-yellow-700',
  DO_AKCEPTACJI: 'bg-amber-100 text-amber-700',
  ZLECONA: 'bg-indigo-100 text-indigo-700',
  WYKONANA: 'bg-green-100 text-green-700',
  ROZLICZONA: 'bg-gray-100 text-gray-600',
  ODRZUCONA: 'bg-red-100 text-red-700',
}

/** Statusy „zamknięte" — nie liczą się do otwartych zmian. */
export const CHANGE_CLOSED_STATUSES: ChangeStatus[] = ['ROZLICZONA', 'ODRZUCONA']

export type ChangeKind = 'SCIANKI' | 'ELEKTRYKA' | 'WOD_KAN' | 'CO' | 'WENTYLACJA' | 'STOLARKA' | 'INNE'

export const CHANGE_KINDS: ChangeKind[] = ['SCIANKI', 'ELEKTRYKA', 'WOD_KAN', 'CO', 'WENTYLACJA', 'STOLARKA', 'INNE']

export const CHANGE_KIND_LABELS: Record<ChangeKind, string> = {
  SCIANKI: 'Ścianki działowe',
  ELEKTRYKA: 'Elektryka',
  WOD_KAN: 'Wod-kan',
  CO: 'Ogrzewanie (CO)',
  WENTYLACJA: 'Wentylacja',
  STOLARKA: 'Stolarka / drzwi',
  INNE: 'Inne',
}

export type ItemStatus = 'NOWA' | 'WYSLANA' | 'PRZYJETA' | 'WYCENIONA' | 'NIEWYKONALNA' | 'WYKONANA'

export const ITEM_STATUSES: ItemStatus[] = ['NOWA', 'WYSLANA', 'PRZYJETA', 'WYCENIONA', 'NIEWYKONALNA', 'WYKONANA']

export const ITEM_STATUS_LABELS: Record<ItemStatus, string> = {
  NOWA: 'Nowa',
  WYSLANA: 'Wysłana do wykonawcy',
  PRZYJETA: 'Przyjęta',
  WYCENIONA: 'Wyceniona',
  NIEWYKONALNA: 'Niewykonalna',
  WYKONANA: 'Wykonana',
}

export const ITEM_STATUS_COLORS: Record<ItemStatus, string> = {
  NOWA: 'bg-gray-100 text-gray-600',
  WYSLANA: 'bg-blue-100 text-blue-700',
  PRZYJETA: 'bg-indigo-100 text-indigo-700',
  WYCENIONA: 'bg-amber-100 text-amber-700',
  NIEWYKONALNA: 'bg-red-100 text-red-700',
  WYKONANA: 'bg-green-100 text-green-700',
}

export type Billing = 'PLATNA' | 'W_CENIE'

export const BILLING_LABELS: Record<Billing, string> = {
  PLATNA: 'Płatna',
  W_CENIE: 'W cenie lokalu',
}

export const BILLING_COLORS: Record<Billing, string> = {
  PLATNA: 'bg-gray-100 text-gray-700',
  W_CENIE: 'bg-green-100 text-green-700',
}

export const DISPATCH_STATUS_LABELS: Record<string, string> = {
  UTWORZONY: 'Link utworzony (niewysłany)',
  WYSLANY: 'Wysłano',
  OTWARTY: 'Otwarty przez wykonawcę',
  ODPOWIEDZIANY: 'Wykonawca odpowiedział',
  ZAMKNIETY: 'Zastąpiony nowszym',
}

/** Ważność prywatnego linku wykonawcy. */
export const CHANGE_TOKEN_DAYS = 90

export const CHANGE_FILE_EXTENSIONS = [
  '.pdf', '.jpg', '.jpeg', '.png', '.webp', '.heic',
  '.dwg', '.dxf', '.doc', '.docx', '.xls', '.xlsx',
]
export const CHANGE_FILE_MAX_BYTES = 25 * 1024 * 1024

type ItemForTotals = { status: string; billing: string; cost: number | null; clientPrice: number | null }

/**
 * Sumy zmiany. Pozycje NIEWYKONALNE nie liczą się nigdzie.
 *  - cost:       łączny koszt wykonawców (zł netto)
 *  - freeCost:   koszt pozycji „w cenie lokalu" — tyle kosztuje nas ustępstwo
 *  - clientTotal: dopłata klienta (zł brutto) z pozycji płatnych
 */
export function changeTotals(items: ItemForTotals[]) {
  let cost = 0
  let freeCost = 0
  let clientTotal = 0
  for (const i of items) {
    if (i.status === 'NIEWYKONALNA') continue
    cost += i.cost || 0
    if (i.billing === 'W_CENIE') freeCost += i.cost || 0
    else clientTotal += i.clientPrice || 0
  }
  return { cost, freeCost, clientTotal }
}

/**
 * Marża na pozycjach PŁATNYCH, w zł netto: cena klienta (brutto → netto wg stawki VAT lokalu)
 * minus koszt wykonawcy. Liczy tylko pozycje, które mają ustawioną cenę dla klienta.
 */
export function changeMargin(items: ItemForTotals[], vatRate: number) {
  let revenueNet = 0
  let cost = 0
  for (const i of items) {
    if (i.status === 'NIEWYKONALNA' || i.billing === 'W_CENIE' || i.clientPrice == null) continue
    revenueNet += i.clientPrice / (1 + vatRate / 100)
    cost += i.cost || 0
  }
  return { revenueNet, cost, margin: revenueNet - cost }
}

/** Liczba z pola tekstowego („1 250,50" → 1250.5); null gdy puste / nieliczbowe. */
export function parseNum(v: string): number | null {
  const t = v.replace(/\s/g, '').replace(',', '.')
  if (t === '') return null
  const n = parseFloat(t)
  return isFinite(n) ? n : null
}

/** Zbiorcza etykieta rozliczenia zmiany na podstawie pozycji. */
export function changeBillingSummary(items: { billing: string }[]): 'PLATNA' | 'W_CENIE' | 'MIESZANA' | null {
  if (items.length === 0) return null
  const free = items.filter((i) => i.billing === 'W_CENIE').length
  if (free === items.length) return 'W_CENIE'
  if (free === 0) return 'PLATNA'
  return 'MIESZANA'
}

/** 1 zmiana / 2 zmiany / 5 zmian */
export function pluralZmiana(n: number): string {
  if (n === 1) return 'zmiana'
  const m10 = n % 10
  const m100 = n % 100
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'zmiany'
  return 'zmian'
}

export function fmtZl(n: number | null | undefined): string {
  if (n == null) return '—'
  return new Intl.NumberFormat('pl-PL', { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(n) + ' zł'
}
