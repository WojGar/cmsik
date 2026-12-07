# CMSik — Traveland CMS

CMS do strony biura podróży zbudowanej na szablonie **TraveLand** (Bootstrap 4).

- **`server/`** — backend Express + SQLite (`node:sqlite`, bez natywnych zależności). Renderuje stronę publiczną (EJS) i udostępnia JSON API dla panelu.
- **`tabler/`** — panel administracyjny Astro (SSR, adapter Node) + Tailwind v4.
- **`traveland/`** — zasoby szablonu (CSS, JS, fonty, obrazki), serwowane przez backend.

## Wymagania

- **Node.js 22.9+** (testowane na 24.11). Wbudowany `node:sqlite` i `--env-file-if-exists`.
- Nic więcej — baza to plik SQLite tworzony automatycznie.

## Uruchomienie od zera

Dwa terminale.

**1. Backend** (strona publiczna + API) → http://localhost:3000

```bash
cd server
npm install
cp .env.example .env      # opcjonalnie: PORT, SESSION_SECRET, DB_PATH, UPLOAD_DIR
npm run seed              # tworzy bazę server/db/cms.sqlite z przykładową treścią (można uruchamiać wielokrotnie)
npm start
```

**2. Panel** → http://localhost:4321

```bash
cd tabler
npm install
npm run dev
```

Panel w trybie dev przekazuje `/api` i `/uploads` do backendu na porcie 3000 (proxy Vite).

### Konta z seeda

| E-mail | Hasło |
|---|---|
| `admin@traveland.com` | `admin123` |
| `basia@traveland.com` | `basia123` |

Hasło zmienisz w panelu: **Settings → Account**. Oba konta mają te same uprawnienia (projekt nie ma ról).

## Co umie CMS

| Obszar | Panel | Strona publiczna |
|---|---|---|
| Logowanie / wylogowanie | `/login`; każda inna strona panelu bez sesji → `/login` | — |
| Wpisy na blogu | `/pages/blog`: lista, szkic / publikacja, data publikacji (przyszła = zaplanowany), kategoria, edytor treści, zdjęcie z uploadem, usuwanie | `/blog`, `/post/:id`, 3 najnowsze na `/` |
| Strony własne | `/pages` → *Add page*: tytuł, slug, treść, szkic/publikacja, sekcje z kafelkami, kolejność sekcji (drag & drop) | `/page/:slug` (stare `/p/:slug` przekierowują) |
| Strony szablonu | Home (hero), About, Services, Packages, Gallery, Blog, Contact — teksty, obrazki i kafelki (dodawanie, edycja, kolejność, ukrywanie, usuwanie) | `/`, `/about`, `/services`, `/packages`, `/gallery`, `/contact` (także `*.html`) |
| Biblioteka mediów | `/media`: upload (JPG/PNG/WebP/GIF, do 10 MB), podgląd, kopiowanie URL, usuwanie (razem z plikiem) | `/uploads/...` |
| Menu | `/menu`: nagłówek i stopka, drag & drop, ukrywanie, zmiana etykiety i linku | nawigacja na wszystkich stronach |
| Wiadomości | `/messages`: lista, przeczytane / nieprzeczytane, odpowiedź (mailto), usuwanie | formularz kontaktowy (`/` i `/contact`) |
| Newsletter | `/subscribers`: lista, usuwanie | formularz w stopce strony głównej |
| Ustawienia | `/settings`: nazwa strony, tagline, stopka, logo, kolor akcentu; zmiana hasła | wszystkie strony |
| Dziennik zmian | `/activity` | — |
| Reset hasła | `/forgot-password` → link resetu **pokazywany na ekranie** (nie ma wysyłki maili) | — |

## Testy i kontrola jakości

```bash
cd server
npm test        # testy API i całego przepływu (node:test, tymczasowa baza)
npm run lint    # ESLint

cd tabler
npm run lint    # astro check (TypeScript)
npm run build
```

## Uruchomienie wersji zbudowanej (produkcyjnej)

```bash
cd server && npm ci --omit=dev && npm run seed && npm start      # .env: PORT, SESSION_SECRET
cd tabler && npm ci && npm run build && npm start                # .env: PORT, API_URL, PUBLIC_SITE_URL
```

Zbudowany panel sam przekazuje `/api` i `/uploads` do `API_URL`, więc działa bez dodatkowego proxy.
Projekt **nie był przygotowywany do wystawienia w internecie** — przed publicznym wdrożeniem trzeba zamknąć problemy bezpieczeństwa opisane w `AUDIT.md` (sekcja „Czego nie zrobiono”).

## Struktura

```
server/
  app.js              # konfiguracja Express (sesje, parsery, routing, statyki)
  server.js           # start HTTP
  db.js               # połączenie SQLite, schemat, helpery zapytań
  schema.sql          # tabele (CREATE IF NOT EXISTS)
  seed.js             # przykładowa treść i konta
  middleware/         # auth (sesja), upload (multer, tylko obrazki)
  routes/auth.js      # login, logout, me, zmiana i reset hasła
  routes/api.js       # API panelu
  routes/public.js    # strona publiczna (EJS) + formularze kontakt/newsletter
  views/public/       # szablony EJS
  test/               # testy node:test
tabler/src/
  middleware.ts       # wymaga zalogowania na stronach panelu
  lib/api.ts          # pobieranie danych z API w SSR (z cookie sesji)
  lib/proxy.ts        # proxy /api i /uploads w zbudowanym panelu
  scripts/ui.ts       # formularze → JSON, usuwanie z potwierdzeniem, upload obrazków, zakładki
  pages/              # każdy plik = adres w panelu
```

## Licencja szablonu

TraveLand: free lite, UIdeck — zakaz użycia komercyjnego i usuwania stopki (`traveland/license.txt`).
