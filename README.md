# CMSik — Traveland CMS (faza 2, demo)

CMS dla strony biura podróży opartej na szablonie **TraveLand** (Bootstrap 4.5.2) + panel administracyjny **Astro + Tailwind v4** (Tabler-like) + backend **Express + SQLite**.

Po fazie 1 (logowanie, edycja hero, ustawienia) w fazie 2 dodano: **CRUD postów**, **CRUD stron statycznych**, **zarządzanie menu z drag&drop**, **skrzynkę wiadomości**, **listę subskrybentów**, **auth check i logout**, oraz **dashboard z realnymi statystykami**.

## Struktura

```
cmsik/
├── traveland/              # statyczny szablon TraveLand (HTML/CSS/JS) — niezmieniony
├── tabler/                 # panel administracyjny (Astro + Tailwind v4)
│   ├── astro.config.mjs    # proxy /api i /uploads do Express
│   ├── src/scripts/ui.ts   # submit handler obsługuje data-api (fetch do Express)
│   ├── src/layouts/AdminLayout.astro    # ← auth check + logout + rozszerzony sidebar
│   ├── src/pages/
│   │   ├── index.astro                  # ← dashboard: real stats z /api/stats
│   │   ├── login.astro                  # ← auto-redirect jeśli zalogowany
│   │   ├── messages.astro               # ← NOWY: skrzynka wiadomości
│   │   ├── subscribers.astro            # ← NOWY: lista subskrybentów
│   │   ├── menu.astro                   # ← NOWY: zarządzanie menu z drag&drop
│   │   ├── static-pages.astro           # ← NOWY: lista stron statycznych
│   │   ├── static-pages/new.astro       # ← NOWY: formularz nowej strony
│   │   ├── static-pages/[id].astro      # ← NOWY: edycja strony statycznej
│   │   ├── settings.astro               # ← prefill z API + data-api
│   │   └── pages/
│   │       ├── home.astro               # ← prefill z API + data-api="/api/home"
│   │       └── blog/
│   │           ├── index.astro          # ← lista postów fetchowana z API
│   │           ├── new.astro            # ← data-api="/api/posts"
│   │           └── [id].astro           # ← data-api="/api/posts/:id"
│   ├── src/components/
│   │   ├── EditorShell.astro            # ← props api/method przekazywane do form
│   │   └── PostForm.astro               # ← przepisany: pola zgodne z API
│   └── src/data/site.ts                 # dane demo dla sekcji panelu jeszcze nie podpiętych
└── server/                 # Express + SQLite backend
    ├── server.js
    ├── db.js
    ├── schema.sql          # 12 tabel
    ├── seed.js             # 2 adminów, 7 stron, 5 sekcji, 8 komponentów, 12 menu items, 3 posty
    ├── middleware/{auth,upload}.js
    ├── routes/
    │   ├── auth.js         # login, logout, me
    │   ├── api.js          # ← rozbudowany: pełny CRUD postów, menu, stron statycznych, media
    │   └── public.js       # /, /post/:id, /p/:slug, /contact, /newsletter
    └── views/public/{index,post,static}.ejs
```

## Uruchomienie

Wymagany **Node.js 22+**.

### 1. Backend

```bash
cd cmsik/server
npm install
npm run seed     # tworzy bazę z domyślnymi danymi
npm start        # → http://localhost:3000
```

### 2. Panel

W drugim terminalu:

```bash
cd cmsik/tabler
npm install
npm run dev      # → http://localhost:4321
```

### 3. Logowanie

Otwórz **http://localhost:4321/login**:

- `admin@traveland.com` / `admin123`
- `editor@traveland.com` / `editor123`

Jeśli nie jesteś zalogowany, każda strona panelu przekierowuje automatycznie na `/login`. Po zalogowaniu dashboard pokazuje realne statystyki z bazy.

## Co działa w fazie 2

| Funkcja | Endpoint | Status |
|---|---|---|
| **Auth check (auto-redirect)** | client-side `GET /api/auth/me` | ✅ |
| **Logout** | `POST /api/auth/logout` | ✅ |
| **Dashboard z real stats** | `GET /api/stats` + `GET /api/posts/list` | ✅ |
| **CRUD postów** | `GET/POST/PUT/DELETE /api/posts[/:id]` | ✅ |
| **Lista postów w panelu** | fetch z API, delete z potwierdzeniem | ✅ |
| **Formularz new/edit post** | prefill z API + submit do API | ✅ |
| **CRUD stron statycznych** | `GET/POST/PUT/DELETE /api/static-pages[/:id]` | ✅ |
| **Publiczna strona statyczna /p/:slug** | render EJS z bazy | ✅ |
| **Zarządzanie menu (CRUD)** | `POST/PUT/DELETE /api/menu/items[/:id]` | ✅ |
| **Drag&drop reorder menu** | `PUT /api/menu/reorder` | ✅ |
| **Hide/show menu items** | checkbox → PUT is_visible | ✅ |
| **Edycja etykiet i URL inline** | input + debounce auto-save | ✅ |
| **Skrzynka wiadomości** | `GET/PATCH/DELETE /api/messages[/:id]` | ✅ |
| **Oznacz jako przeczytane** | `PATCH /api/messages/:id/read` | ✅ |
| **Odpowiedź mailto** | `mailto:?subject=&body=` | ✅ |
| **Lista subskrybentów** | `GET/DELETE /api/subscribers[/:id]` | ✅ |
| **Media upload** | `POST /api/media` (multer) | ✅ API gotowe |
| **Wszystko z fazy 1** | logowanie, hero, settings, formularz kontaktowy, newsletter, render EJS | ✅ |

## Co jest jeszcze w trybie demo

| Funkcja | Status |
|---|---|
| Edytor sekcji About / Services / Blog / Contact (treść na home) | demo (API `PUT /api/sections/:slug` gotowe) |
| Edytor kafelków Packages i Gallery | demo |
| Media library UI | demo (API upload gotowe) |
| Kafelki z PgUp/PgDn + auto-renumeracja co 10 | demo |
| Reset hasła | odłożony (schema `password_resets` gotowa) |
| Activity log | demo (statyczne dane z site.ts) |

## Endpointy API (pełna lista)

### Auth
- `POST /api/auth/login` — logowanie, zwraca cookie sesji
- `POST /api/auth/logout` — wylogowanie
- `GET /api/auth/me` — aktualny użytkownik

### Settings
- `GET /api/settings` — wszystkie ustawienia key→value
- `PUT /api/settings` — aktualizacja (dowolne klucze)

### Home editor
- `GET /api/home` — hero z DB (płaskie pola)
- `PUT /api/home` — zapis hero

### Posts
- `GET /api/posts` — lista (stara wersja, bez kategorii)
- `GET /api/posts/list` — lista z kategorią i datą
- `GET /api/posts/:id` — pełny post
- `POST /api/posts` — tworzenie
- `PUT /api/posts/:id` — aktualizacja
- `DELETE /api/posts/:id` — usuwanie
- `GET /api/post-categories` — lista kategorii

### Pages
- `GET /api/pages` — lista stron systemowych (home, about, services, ...)
- `GET /api/sections/:slug` — sekcje dla strony
- `PUT /api/sections/:slug` — aktualizacja wielu sekcji
- `PUT /api/section/:id` — aktualizacja jednej sekcji
- `PUT /api/component/:id` — aktualizacja komponentu (kafelek)

### Menu
- `GET /api/menu` — menu publiczne (tylko widoczne)
- `GET /api/menu/all` — wszystkie itemy (do panelu)
- `POST /api/menu/items` — dodaj
- `PUT /api/menu/items/:id` — edytuj (label, url, position, is_visible)
- `DELETE /api/menu/items/:id` — usuń
- `PUT /api/menu/reorder` — zmiana kolejności `{ menu, ids: [] }`

### Static pages (/p/:slug)
- `GET /api/static-pages` — lista
- `POST /api/static-pages` — utwórz
- `PUT /api/static-pages/:id` — edytuj
- `DELETE /api/static-pages/:id` — usuń (nie pozwala usuwać stron systemowych)

### Messages
- `GET /api/messages` — lista
- `PATCH /api/messages/:id/read` — oznacz przeczytane `{ is_read: bool }`
- `DELETE /api/messages/:id` — usuń
- `POST /contact` — formularz publiczny

### Subscribers
- `GET /api/subscribers` — lista
- `DELETE /api/subscribers/:id` — usuń
- `POST /newsletter` — formularz publiczny

### Media
- `GET /api/media` — lista
- `POST /api/media` — upload (multipart, pole `file`)
- `DELETE /api/media/:id` — usuń

### Stats
- `GET /api/stats` — liczniki dla dashboardu

## Baza danych

12 tabel: `users`, `password_resets`, `settings`, `section_categories`, `component_categories`, `post_categories`, `menu_items`, `pages`, `sections`, `components`, `posts`, `contact_messages`, `newsletter_subscribers`, `media`.

Sekcja About jest **rekordem współdzielonym**: ten sam rekord w `sections` renderowany na home i (docelowo) na landing page About.

## Następne kroki (faza 3)

1. Edytor sekcji About / Services / Blog / Contact (PUT `/api/sections/:slug` — endpoint gotowy).
2. Edytor kafelków Packages i Gallery (z PgUp/PgDn + auto-renumeracja co 10).
3. Media library UI (upload + galeria + wybór obrazka w polach obrazkowych).
4. Activity log (real events zamiast statycznych danych).
5. Reset hasła (token + expires_at — schema gotowa).

## Licencja

Szablon TraveLand: free lite, UIdeck — zakaz używania komercyjnego, zakaz usuwania stopki.
