/**
 * System uprawnień per-user (per-section).
 *
 * Każdy user ma listę identyfikatorów sekcji do których ma dostęp (User.permissions).
 * Middleware sprawdza per-request czy user ma permission dla pathname (mapowanie URL → permission).
 * Sidebar filtruje sekcje nawigacji po permissions.
 *
 * Admin (NEXT_PUBLIC_ADMIN_EMAIL) zawsze ma override — nie sprawdzamy jego permissions.
 *
 * Aby zmienić uprawnienia: /settings → tabela userów → checkboxy → zapis. Po zapisaniu
 * user musi się wylogować i zalogować ponownie (permissions są snapshot w JWT przy logowaniu).
 */

export const ALL_PERMISSIONS = [
  'dashboard',
  'clients',
  'units',
  'oferty',
  'sales',
  'service',
  'cases',
  'zmiany',
  'mailing',
  'calendar',
  'przeroby',
  'finanse',
  'statystyki',
  'budowa',
  'checkin',
  'odbiory',
] as const

// Sub-permissions w obrębie sekcji. Stringi z dot-notation, sprawdzane przez
// hasPermission(perms, 'finanse.approve'). Wymagają posiadania parent permission
// ('finanse') żeby w ogóle wejść do sekcji.
export const SUB_PERMISSIONS = [
  'finanse.approve',  // prawo akceptowania faktur w inboksie /finanse/do-zatwierdzenia
] as const

export type Permission = (typeof ALL_PERMISSIONS)[number]
export type SubPermission = (typeof SUB_PERMISSIONS)[number]

export const PERMISSION_LABELS: Record<Permission, string> = {
  dashboard: 'Pulpit',
  clients: 'Klienci',
  units: 'Lokale',
  oferty: 'Oferty',
  sales: 'Sprzedaż',
  service: 'Serwis',
  cases: 'Sprawy',
  zmiany: 'Zmiany lokatorskie',
  mailing: 'Mailing',
  calendar: 'Kalendarz',
  przeroby: 'Przeroby',
  finanse: 'Finanse',
  statystyki: 'Statystyki',
  budowa: 'Budowa',
  checkin: 'Budowa — raport kierownika',
  odbiory: 'Odbiory (usterki na rzutach)',
}

export const SUB_PERMISSION_LABELS: Record<SubPermission, string> = {
  'finanse.approve': 'Finanse — zatwierdzanie faktur',
}

// Kolejność preferowana — po logowaniu user ląduje na pierwszej dostępnej.
// 'budowa'/'checkin' na końcu — user z szerszymi uprawnieniami (Marta, Bohdan)
// ląduje tam gdzie dotychczas; kierownik budowy (samo 'checkin') trafia na /checkin.
const PREFERRED_LANDING_ORDER: Permission[] = [
  'dashboard',
  'przeroby',
  'oferty',
  'sales',
  'finanse',
  'clients',
  'units',
  'service',
  'cases',
  'zmiany',
  'mailing',
  'calendar',
  'budowa',
  'odbiory',
  'checkin',
]

/**
 * Mapowanie URL pathname → wymagana permission.
 *
 * Zwraca:
 *  - Permission — gdy strona/API wymaga konkretnej sekcji
 *  - 'admin'    — gdy tylko admin (NEXT_PUBLIC_ADMIN_EMAIL) ma dostęp (settings, zarządzanie userami)
 *  - null       — gdy brak wymagań (auth, statics, root)
 */
export function getRequiredPermission(pathname: string): Permission | 'admin' | null {
  // Profil usera — każdy zalogowany ma dostęp do SWOJEGO (PATCH /api/users/me filtruje po session.user.id).
  // Musi być PRZED /api/users (które jest admin-only).
  if (pathname === '/profil' || pathname.startsWith('/profil/')) return null
  if (pathname === '/api/users/me' || pathname.startsWith('/api/users/me/')) return null

  // Diagnostyka wydajności — dostępna dla każdego zalogowanego (brak danych wrażliwych).
  if (pathname === '/diagnostyka' || pathname.startsWith('/diagnostyka/')) return null
  if (pathname === '/api/diag' || pathname.startsWith('/api/diag/')) return null

  // Strony
  if (pathname.startsWith('/dashboard')) return 'dashboard'
  if (pathname.startsWith('/clients')) return 'clients'
  if (pathname.startsWith('/units')) return 'units'
  if (pathname.startsWith('/rzuty')) return 'units' // rzuty pięter — widok modułu Lokale
  if (pathname.startsWith('/oferty')) return 'oferty'
  if (pathname.startsWith('/sales')) return 'sales'
  if (pathname.startsWith('/rezerwacje')) return 'sales' // moduł rezerwacji — workflow sprzedażowy
  if (pathname.startsWith('/service')) return 'service'
  if (pathname.startsWith('/cases')) return 'cases'
  if (pathname.startsWith('/zmiany')) return 'zmiany' // zmiany lokatorskie
  if (pathname.startsWith('/mailing')) return 'mailing'
  if (pathname.startsWith('/calendar')) return 'calendar'
  if (pathname.startsWith('/przeroby')) return 'przeroby'
  if (pathname.startsWith('/finanse')) return 'finanse'
  if (pathname.startsWith('/statystyki')) return 'statystyki'
  if (pathname.startsWith('/budowa')) return 'budowa'
  if (pathname.startsWith('/checkin')) return 'checkin' // mobilny raport kierownika (Etap 1)
  if (pathname.startsWith('/odbiory')) return 'odbiory' // odbiory robót + widok terenowy /odbiory/teren
  if (pathname.startsWith('/settings')) return 'admin'
  // Strona wykonawcy (pakiet usterek po tokenie) — publiczna, gate = token w route handlerze
  if (pathname === '/w' || pathname.startsWith('/w/')) return null
  // Strona wykonawcy zmian lokatorskich (po tokenie) — publiczna jak /w
  if (pathname === '/z' || pathname.startsWith('/z/')) return null

  // API
  if (pathname.startsWith('/api/dashboard')) return 'dashboard'
  if (pathname.startsWith('/api/clients')) return 'clients'
  if (pathname.startsWith('/api/activities')) return 'clients' // notatki/aktywności klienta
  if (pathname.startsWith('/api/units')) return 'units'
  if (pathname.startsWith('/api/oferty')) return 'oferty'
  if (pathname.startsWith('/api/sales')) return 'sales'
  if (pathname.startsWith('/api/contracts')) return 'sales' // umowy (zawierają dane klienta) — endpoint to /api/contracts, NIE /api/sales
  if (pathname.startsWith('/api/reservations')) return 'sales' // przedłużenie/zwolnienie rezerwacji miękkich
  if (pathname.startsWith('/api/service')) return 'service'
  if (pathname.startsWith('/api/cases')) return 'cases'
  if (pathname.startsWith('/api/zmiany')) return 'zmiany'
  // /api/public/zmiany/* — strona wykonawcy, autoryzacja tokenem w handlerze
  if (pathname.startsWith('/api/mailing')) return 'mailing'
  if (pathname.startsWith('/api/calendar')) return 'calendar'
  if (pathname.startsWith('/api/przeroby')) return 'przeroby'
  if (pathname.startsWith('/api/finanse')) return 'finanse'
  if (pathname.startsWith('/api/statystyki')) return 'statystyki'
  // UWAGA: /api/budowa/checkin PRZED /api/budowa (bardziej szczegółowy prefiks pierwszy)
  if (pathname.startsWith('/api/budowa/checkin')) return 'checkin'
  if (pathname.startsWith('/api/budowa')) return 'budowa'
  if (pathname.startsWith('/api/odbiory')) return 'odbiory'
  // /api/public/odbiory/w/* — strona wykonawcy, autoryzacja tokenem w handlerze (jak crony)

  // Admin-only API (zarządzanie userami, settings)
  if (pathname.startsWith('/api/users')) return 'admin'
  if (pathname.startsWith('/api/settings')) return 'admin'

  // Bez wymagań: /, /auth/*, /api/auth/*, statics, _next
  return null
}

/**
 * Po zalogowaniu — pierwsza dostępna sekcja dla usera.
 * Używane przez middleware przy redirect, gdy user trafi na stronę bez permission.
 */
export function getFirstAvailableUrl(permissions: readonly string[]): string {
  for (const p of PREFERRED_LANDING_ORDER) {
    if (permissions.includes(p)) return `/${p}`
  }
  return '/auth/signin?error=NoAccess'
}

export function hasPermission(permissions: readonly string[] | undefined, perm: string): boolean {
  if (!permissions) return false
  return permissions.includes(perm)
}
