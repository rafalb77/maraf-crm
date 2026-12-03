# Zmiany lokatorskie — decyzje

**Moduł** `/zmiany` (workspace CRM, uprawnienie `zmiany`). MVP zbudowany 2026-12-03.
Zmiany zgłaszane przez nabywcę lokalu w trakcie budowy (ścianki, elektryka, wod-kan…): opis, rodzaj, pliki od klienta, wysyłka do podwykonawcy branżowego, rozliczenie płatne **albo w cenie lokalu**.

## Jak to działa

1. **Zgłoszenie** (`UnitChange`, sygnatura `ZL/2026/0014`) — klient + lokal + tytuł + opis + termin + pliki.
2. **Pozycje per branża** (`UnitChangeItem`) — jedna zmiana = wiele pozycji, każda z własnym wykonawcą (`Subcontractor`), wyceną, statusem i rozliczeniem. W formularzu zaznacza się rodzaje (chipy) → powstaje po pozycji na rodzaj.
3. **Wysyłka do wykonawcy** — panel „Wykonawcy" na karcie zmiany; prywatny link `/z/[token]` (bez logowania) + mail. Wykonawca wpisuje wycenę netto i termin, zgłasza „niewykonalne" (z powodem) albo „wykonane" (ze zdjęciem).
4. **Oś zdarzeń** (`UnitChangeEvent`) — kto co zmienił, kiedy wysłano, kiedy wykonawca otworzył link i co odpowiedział.

Wejścia: zakładka `/zmiany` (lista z filtrami: status, wykonawca, „w cenie lokalu", szukajka) + panel „Zmiany lokatorskie" na karcie klienta (`components/zmiany/ClientChangesPanel.tsx`, widoczny tylko z uprawnieniem `zmiany`). Karta klienta **nie była przebudowywana** — doszedł jeden panel w prawej kolumnie.

## Decyzje

- **Lokal jest ważniejszy niż tytuł zmiany** (feedback Rafała po pierwszym użyciu, 2026-12-03): lista `/zmiany` jest pogrupowana PO LOKALACH (karta lokalu z dużym numerem → wiersze zmian), nagłówek karty zmiany to „Lokal B1.2.M20", tytuł jest podtytułem.
- **Pozycje zmiany jako rozwijana lista**: zwinięty wiersz pokazuje zakres (opis) dużą czcionką + wykonawcę, kwoty i status; edycja po rozwinięciu. Przy jednej pozycji jest od razu rozwinięta, przy kilku wszystkie zwinięte. Stan otwarcia trzyma `ChangeItems` (karta pozycji przemontowuje się po zapisie).
- **Zmiany widoczne w module Lokale**: kolumna „Zmiany lok." na liście lokali (znacznik z liczbą; bursztynowy = są w toku; klik → `/zmiany?unit=<id>`) oraz na karcie lokalu znacznik w nagłówku + panel `UnitChangesPanel` z rozpisanymi pozycjami każdej zmiany („brak — lokal w standardzie", gdy nie ma żadnej). Panel i znaczniki widzi każdy z dostępem do Lokali; wejście w zmianę wymaga uprawnienia `zmiany`.

- **Rozliczenie na poziomie POZYCJI** (`billing`: `PLATNA` | `W_CENIE`), nie całej zmiany — bo jedna zmiana bywa mieszana (ścianki gratis z negocjacji, dodatkowe gniazda płatne). Zmiana pokazuje zbiorczą etykietę „W cenie lokalu" / „Częściowo w cenie".
- **„W cenie lokalu" = element negocjacji sprzedażowej** (decyzja Rafała 2026-12-03). Pozycja gratis nadal ma **koszt wykonawcy** — sumujemy go jako „nasz koszt ustępstwa". Cena dla klienta jest wtedy wyłączona (0).
- **Pula z negocjacji na kliencie**: `Client.freeChangesLimit` (zł netto wg kosztu wykonawcy) + `Client.freeChangesNote` (co uzgodniono). Pusty limit + notatka = „bez limitu kwotowego". Wykorzystanie = suma `cost` pozycji `W_CENIE` (bez niewykonalnych i bez zmian odrzuconych) — `freeChangesUsed()` w `lib/zmiany/server.ts`. Przekroczenie puli pokazuje ostrzeżenie, **nie blokuje** (decyzja handlowa, nie systemowa). Klient z pulą → nowa zmiana domyślnie „w cenie lokalu".
  - Pula jest per KLIENT, nie per umowa/lokal — świadome uproszczenie (klient z dwoma lokalami ma jedną pulę).
- **Wykonawca nie widzi**: danych klienta, rozliczenia (płatna/gratis), ceny dla klienta, pozycji i plików innych wykonawców. Widzi: numer zmiany, lokal (numer/budynek/piętro), tytuł, opis, pliki ogólne + pliki swoich pozycji.
- **Jeden aktualny link na (zmiana, wykonawca)** — „Wyślij ponownie" zamyka poprzedni (`ZAMKNIETY`). Link obejmuje pozycje dynamicznie (wszystkie pozycje zmiany przypisane do wykonawcy), więc dopisana później pozycja jest widoczna pod starym linkiem. Token: sha256 w bazie, ważny 90 dni (`CHANGE_TOKEN_DAYS`); pełny URL widać tylko raz po utworzeniu.
- **Kwoty**: koszt wykonawcy w **netto**, cena dla klienta w **brutto** — dwa NIEZALEŻNE pola na każdej pozycji (klient nie płaci „po kosztach"). Cenę wpisuje się ręcznie albo przyciskiem „Wylicz cenę dla klienta": koszt × (1 + narzut %) + VAT, zaokrąglone do pełnych złotych; ostatnio użyty narzut pamięta przeglądarka (localStorage `zmiany.narzutPct`), nie baza. Marża (netto) widoczna na pozycji i w panelu „Rozliczenie". **VAT zmiany = `Unit.vatRate` lokalu** (bez lokalu 8%) — założenie, że zmiana jest częścią dostawy lokalu.
- **Automaty statusów** (reszta ręcznie z dropdownu):
  - pierwsza wysyłka: zmiana `ZGLOSZONA → W_WYCENIE`, pozycje `NOWA → WYSLANA`;
  - przejście na `ZLECONA` ustawia `acceptedAt` (akceptacja klienta);
  - wykonawca oznaczył wszystkie wykonalne pozycje zleconej zmiany jako wykonane → zmiana `WYKONANA`;
  - po `ZLECONA` wykonawca nie może już zmienić wyceny przez link.
- **Pliki**: `public/uploads/zmiany/<changeId>/`, walidacja po rozszerzeniu (DWG/DXF nie mają wiarygodnego MIME), 25 MB. `source`: `KLIENT` | `WEWNETRZNY` | `WYKONAWCA`. Wewnątrz CRM serwuje catch-all `/uploads` (sesja), wykonawcy — `/api/public/zmiany/[token]/file/[id]` (PDF/zdjęcia inline, reszta jako pobranie).
- **Wykonawcy = wspólny rejestr `Subcontractor`** (Przeroby → Podwykonawcy). Na pozycji zmiany jest „+ Nowy wykonawca" (`POST /api/zmiany/wykonawcy`: nazwa, e-mail, telefon), żeby osoba z samym uprawnieniem `zmiany` nie potrzebowała dostępu do Przerobów. Ta sama nazwa → bez duplikatu (zwraca istniejącego, nieaktywnego przywraca, puste e-mail/telefon uzupełnia).
- **Nazwy**: modele `UnitChange*`, helpery `lib/zmiany/`, strona wykonawcy `/z/[token]` (obok `/w/[token]` z Odbiorów; `hashToken`/`newToken`/`requireUser` reużyte z `lib/odbiory/server.ts`).

## Statusy

- Zmiana: `ZGLOSZONA | W_WYCENIE | DO_AKCEPTACJI | ZLECONA | WYKONANA | ROZLICZONA | ODRZUCONA`
- Pozycja: `NOWA | WYSLANA | PRZYJETA | WYCENIONA | NIEWYKONALNA | WYKONANA`
- Wysyłka: `UTWORZONY | WYSLANY | OTWARTY | ODPOWIEDZIANY | ZAMKNIETY`
- Rodzaje (branże): `SCIANKI | ELEKTRYKA | WOD_KAN | CO | WENTYLACJA | STOLARKA | INNE` — stała `CHANGE_KINDS` w `lib/zmiany/constants.ts` (nie słownik w bazie).

## Deploy

1. Push → Coolify.
2. Coolify Terminal: `node node_modules/prisma/build/index.js db push --skip-generate` — 5 nowych tabel (`UnitChange`, `UnitChangeItem`, `UnitChangeFile`, `UnitChangeDispatch`, `UnitChangeEvent`) + 2 nullable kolumny na `Client`. Istniejące dane nietknięte.
3. `/settings` → użytkownicy → nadać uprawnienie **Zmiany lokatorskie**; user musi się przelogować (uprawnienia są w JWT).
4. Wysyłka maili używa SMTP z `/settings`; link buduje się z `NEXTAUTH_URL`.

## Pułapki

- Bez `db push` karta klienta padnie (panel czyta `Client.freeChangesLimit`) — schemat PRZED pierwszym wejściem na produkcji.
- Usunięcie wykonawcy (`Subcontractor`) kasuje jego wysyłki (cascade) i odpina go od pozycji (SetNull).
- Rate limit publicznych tras jest in-memory per IP (`lib/rate-limit.ts`).

## Otwarte (kolejne etapy)

- AI rozbijające opis/mail klienta na pozycje per branża (wzorzec `api/odbiory/ai/parse`).
- Pinezka zmiany na rzucie kondygnacji (viewer z Rzutów/Odbiorów).
- PDF wyceny do akceptacji klienta + dopłata jako `ContractPayment` w harmonogramie umowy.
- Domyślny narzut wspólny dla zespołu w `/settings` (dziś pamiętany per przeglądarka).
- Terminy graniczne z harmonogramu Budowy („elektryka zamyka się przed tynkami").
- Powiadomienie (zadanie na pulpicie / mail), gdy wykonawca odpowie.
- Most do odbioru lokalu: lista wykonanych zmian jako checklista.
- Edytowalny słownik rodzajów zmian.
