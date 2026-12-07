# AUDIT — CMSik (Traveland CMS)

Data: 2026-12-07 · branch `phase2` @ `7c51099` (jedyny commit w historii) · Node 24.11.1 / npm 11.6.2

## 0. Jak sprawdzano

- Backend uruchomiony z **kopii** katalogu `server/` w scratchpadzie, na **świeżej bazie** z `npm run seed`. Lokalna baza `server/db/cms.sqlite` (4 posty, 2 userów) **nie była ruszana**.
- Panel: `npm run build` + `astro dev` (port 4321) + zbudowana wersja `node dist/server/entry.mjs` (port 4322).
- Każda funkcja sprawdzona requestami `curl` (API, SSR panelu, front EJS); dowody w tabeli są wynikami tych requestów.
- Nie było przeklikania w przeglądarce — logikę JS panelu (ui.ts, skrypty stron) sprawdzono przez odczyt kodu i odtworzenie wysyłanych requestów.

### Założenia (brief miał niewypełnione pola — wywnioskowane z kodu i README)

| Pole | Założenie |
|---|---|
| Do czego / kto | Strona biura podróży na szablonie TraveLand; 2 konta: admin + redaktor (seed: `admin@…`, `basia@…`) |
| Must-have | logowanie, (role — **do decyzji**), CRUD wpisów i stron, edytor treści, upload zdjęć, szkic/publikacja, podstawowe SEO (title/description), formularz kontaktowy + newsletter, menu, ustawienia |
| Poza zakresem | wielojęzyczność, komentarze, wysyłka maili (brak jakiejkolwiek infrastruktury mailowej) |
| Hosting | VPS z Node 22+ (wymusza to `node:sqlite` + Express + Astro SSR; zwykły hosting/Vercel odpada przez SQLite na dysku) |
| Nie ruszać | wygląd frontu (szablon TraveLand, widoki EJS), istniejące dane w `server/db/cms.sqlite` |

### Narzędzia jakości

| Co | Stan |
|---|---|
| `server` build | brak (czysty JS, ESM) — startuje |
| `tabler` build | ✅ przechodzi (1 ostrzeżenie: `getStaticPaths()` ignorowane w `pages/packages/[id].astro`) |
| Lint | **brak** w obu projektach |
| Typy | `astro check` niezainstalowany; brak `tsconfig` strict w użyciu |
| Testy | **brak** jakichkolwiek testów |
| `git status` | zmieniony `tabler/package-lock.json` (extraneous: sharp-wasm32, napi-rs, tslib) |

---

## 1. Tabela funkcji

Legenda: ✅ działa · 🟡 częściowo · 🎭 atrapa · ❌ brak/zepsute

| Funkcja | Stan | Dowód | Co zrobić |
|---|---|---|---|
| Logowanie (`POST /api/auth/login`) | ✅ | 200 + cookie `cmsik_sid`; złe hasło → 401 | dodać limit prób, `secure` cookie w prod |
| Wylogowanie | ✅ | `session.destroy` + clearCookie | — |
| Ochrona panelu (redirect na /login) | ❌ | wszystkie 27 tras panelu → **200 bez sesji**; SSR renderuje dane (np. `/messages` zawiera nazwisko nadawcy); sprawdzenie tylko w JS po stronie klienta, a przy błędzie sieci „zostaw demo” | middleware Astro sprawdzające sesję po stronie serwera |
| Autoryzacja API | ❌ | `requireAuth` zaimportowany, **nigdzie nie użyty**; `PUT /api/settings`, `POST /api/posts`, `POST /api/media`, `GET /api/messages` itd. działają anonimowo | `requireAuth` na całym `/api` poza listą publicznych |
| Role użytkowników | ❌ | tabela `users` nie ma kolumny roli; oba konta mają identyczne uprawnienia | **decyzja biznesowa** (pkt 5) |
| Zarządzanie użytkownikami / zmiana hasła | 🎭 | zakładka „Account” w Ustawieniach wysyła `pw_current/pw_new/pw_repeat` do `PUT /api/settings` → zapisane **jawnym tekstem** w tabeli `settings` i zwracane publicznie przez `GET /api/settings`; hasło się nie zmienia (login nowym → 401) | prawdziwy endpoint zmiany hasła; usunąć pola z formularza ustawień |
| Reset hasła (forgot/reset) | ❌ niebezpieczne | `POST /api/auth/forgot` zwraca token w odpowiedzi → anonimowo zresetowano hasło admina i zalogowano się nowym | usunąć (brak maili); reset przez admina / skrypt CLI |
| Dashboard (statystyki) | 🟡 | `/api/stats` zwraca realne liczby; baner „Phase 2 demo” na sztywno | usunąć baner |
| Lista wpisów w panelu | ✅ | `/api/posts/list` | — |
| Utworzenie wpisu (szkic) | ✅ | POST → 200; `/post/:id` → 404, brak na `/blog` | — |
| Publikacja wpisu | ✅ | PUT status=Published → `/post/:id` 200, widoczny na `/blog` i `/` | — |
| Edycja wpisu | 🟡 | gdy `category_id=""` → **500 FOREIGN KEY constraint failed**; slug edytowalny | normalizować puste pola do NULL, walidacja |
| Usunięcie wpisu | 🟡 | API działa; w panelu listener `{once:true}` zostaje po „Cancel” → kolejne potwierdzenie usuwa **także poprzedni** wpis; globalny toast „deleted (demo – nothing was removed)” | jeden handler modala z callbackiem |
| Status „Scheduled” / data publikacji w przyszłości | 🎭 | Scheduled → `is_published=0` na zawsze; Published z datą 2030 → od razu widoczny | albo filtr `published_at <= now`, albo usunąć Scheduled |
| Pole „Visibility” (Public/Password/Private) | 🎭 | nie zapisywane nigdzie | usunąć |
| Przełączniki wpisu (comments, author box, pinned) | 🎭 | nie zapisywane; komentarze poza zakresem | usunąć |
| Lista autorów | 🎭 | na sztywno z `data/site.ts` („Anna Nowak”, „Marek Lis”) | autor = zalogowany użytkownik / lista z `users` |
| Przycisk „Preview” | 🎭 | tylko toast „not connected yet” | link do `/post/:id` lub usunąć |
| Edytor treści (RichText) | 🟡 | contenteditable + execCommand, zapisuje HTML; **HTML renderowany bez sanitizacji** (patrz XSS) | sanitizacja po stronie serwera |
| Zdjęcie wpisu | 🟡 | tylko pole tekstowe z URL; brak wyboru z biblioteki | wybór z biblioteki mediów / upload w formularzu |
| Upload mediów | 🟡 niebezpieczne | działa anonimowo; przyjmuje dowolny typ — wgrany `.html` serwowany jako `text/html` z tej samej domeny co panel (proxy `/uploads`) → XSS w panelu | auth + whitelist MIME/rozszerzeń (jpg/png/webp/gif) |
| Usuwanie mediów | 🟡 | usuwa rekord, **plik zostaje na dysku** | `unlink` pliku |
| Strony statyczne `/p/:slug` (CRUD) | 🟡 | działa; `PUT /api/static-pages/1 {slug:"home2"}` zmienia stronę systemową → home renderuje się pusta | blokada stron systemowych także w PUT |
| Strony modularne `/page/:slug` + page builder | 🟡 | ta sama tabela `pages` co static-pages, dwa równoległe UI i dwa URL-e na tę samą stronę (`/p/about` i `/page/about` → 200) | zostawić jeden model (pkt 5) |
| Edytor sekcji (About/Services/Blog/Contact/Gallery) | 🟡 | `PUT /api/section/:id` działa; panel i front mają **na sztywno id sekcji** (2, 3, 4) | szukać sekcji po stronie/kategorii, nie po id |
| Kafelki (TileRepeater) — dodaj/edytuj/usuń | ✅ (API) | `/api/components` POST/PUT/DELETE | — |
| Kafelki — zmiana kolejności | ❌ | `PUT /api/components/reorder` → 404 „Component not found” (route `/components/:id` zdefiniowany wcześniej przechwytuje) | przenieść route przed `/:id` |
| Edytor Home: hero | 🟡 | tekstowe pola zapisują się; wybranie obrazka w `ImageField` zmienia request na multipart → backend nie parsuje → **nic się nie zapisuje** | wybór obrazka z biblioteki (URL) |
| Edytor Home: drugi przycisk, highlights, featured packages, newsletter, ustawienia | 🎭 | pola wysyłane, ignorowane przez `PUT /api/home`; wartości domyślne na sztywno | usunąć albo podpiąć (decyzja: co jest w zakresie) |
| Pakiety: nowy / edycja | 🎭 | `PackageForm` bez `api` → toast „demo mode”; `/pages/packages/<cokolwiek>` pokazuje pusty formularz; dane z `site.ts` | usunąć formularz, pakiety = kafelki (już działa przez TileRepeater) |
| Pakiety na stronie głównej | 🎭 | `server/views/public/index.ejs:169` — karty pakietów wpisane na sztywno | renderować kafelki `package` z bazy |
| Menu: CRUD, reorder, widoczność | ✅ | `/api/menu/*` | błędy zapisu inline połykane (`menu.astro:195`) |
| Wiadomości z formularza (panel) | ✅ | lista, read/unread, delete | — |
| Formularz kontaktowy — `/contact` | ✅ | JSON → 200 | — |
| Formularz kontaktowy + newsletter — strona główna | ❌ | `index.ejs:443` wysyła `FormData` (multipart) → serwer nie parsuje → 400 „wymagane” | wysyłać `URLSearchParams` |
| Subskrybenci | ✅ | lista + delete | — |
| Ustawienia strony | 🟡 | zapis działa, ale **przyjmuje dowolne klucze** (anonimowo); śmieci w tabeli | whitelist kluczy |
| Activity log | 🟡 | realne wpisy, ale część akcji nie jest logowana (edycja/usunięcie wpisu, media) | logować spójnie |
| Front: home, about, services, packages, gallery, blog, contact, post | ✅ | wszystkie 200 z bazy | — |
| SEO | 🟡 | `<title>` z bazy; `meta description` tylko na About; home ma `content=""` | description z ustawień / excerpt |
| Panel w produkcji (`npm run build`) | ❌ | zbudowany panel: `/api/health` → **404** — proxy `/api` istnieje tylko w `vite dev`; SSR ma 41× `http://localhost:3000` na sztywno | `API_URL` z env + reverse proxy (nginx) |
| Uruchomienie wg README | 🟡 | działa, ale README podaje `editor@traveland.com / editor123`, seed tworzy `basia@traveland.com / basia123` | poprawić README |
| `.env.example` | ❌ | brak | dodać |

---

## 2. Problemy według wagi

### Krytyczne (bezpieczeństwo)

1. **Brak autoryzacji na całym API** — `server/routes/api.js:6` importuje `requireAuth`, nie używa go; `server/server.js:48` montuje `/api` tylko z `optionalAuth`. Anonim może: zmieniać ustawienia, tworzyć/edytować/usuwać wpisy, strony, menu, sekcje, czytać wiadomości (dane osobowe) i subskrybentów (RODO), uploadować pliki.
2. **Przejęcie dowolnego konta** — `api.js:918-938` `POST /api/auth/forgot` zwraca token resetu w odpowiedzi. Zweryfikowane: reset hasła admina i logowanie bez wcześniejszej wiedzy.
3. **Hasła jawnym tekstem publicznie** — `tabler/src/pages/settings.astro:69-87` pola hasła w formularzu `PUT /api/settings` → `settings` → `GET /api/settings` (publiczny).
4. **Stored XSS** — `<%-` bez sanitizacji: `server/views/public/post.ejs:46`, `static.ejs:42`, `about.ejs:58,80`, `page.ejs:67,87`. W połączeniu z p.1 każdy anonim wstrzykuje skrypt na front (zweryfikowane `<script>alert(1)</script>` na `/post/4`).
5. **Upload bez walidacji typu** — `server/middleware/upload.js:355-358`: brak `fileFilter`, rozszerzenie z nazwy klienta. Plik `.html` serwowany jako `text/html` spod `/uploads`, który panel proxuje na własną domenę → JS w kontekście panelu z sesją admina.
6. **Panel dostępny bez logowania** — `tabler/src/layouts/AdminLayout.astro:184-204` tylko klientowy check; SSR wysyła HTML z danymi (wiadomości, subskrybenci) każdemu.

### Wysokie

7. Sekret sesji z domyślną wartością — `server/server.js:24`; cookie bez `secure` (`:27-31`); domyślny `MemoryStore` (wyciek pamięci, sesje giną po restarcie, ostrzeżenie Express w prod).
8. Brak limitu prób logowania — `server/routes/auth.js` (bcrypt cost 10, brute force online).
9. CSRF: brak tokenów. Łagodzi `sameSite: lax` + JSON, ale API przyjmuje też `urlencoded` (`server.js:37`) — do zamknięcia: zmiany stanu tylko z `Content-Type: application/json` + sprawdzenie `Origin`.
10. Panel nie działa po buildzie produkcyjnym — `tabler/astro.config.mjs:10-15` (proxy tylko dla dev), adresy `http://localhost:3000` w 22 plikach.
11. `PUT /api/static-pages/:id` modyfikuje strony systemowe — `api.js:561-585` (front Home pustoszeje po zmianie sluga).

### Średnie (zepsute funkcje)

12. `PUT /api/components/reorder` nieosiągalny — `api.js:726` vs `api.js:759`.
13. Edycja wpisu z pustą kategorią → 500 — `api.js:396-401` (`""` zamiast NULL).
14. Formularze na stronie głównej (kontakt, newsletter) — `server/views/public/index.ejs:443` (multipart).
15. Usuwanie z listy wpisów może usunąć niewłaściwy rekord — `tabler/src/pages/pages/blog/index.astro:90-106` (+ ten sam wzorzec w `static-pages.astro`, `subscribers.astro`, `menu.astro`, `TileRepeater.astro` — do sprawdzenia przy naprawie); globalny toast „demo” w `tabler/src/scripts/ui.ts:243-246`.
16. `ImageField` w formularzach z `data-api` zmienia body na multipart, którego żaden endpoint JSON nie parsuje — `ui.ts:385-386` + `pages/pages/home.astro:41`.
17. Usunięcie mediów nie kasuje pliku — `api.js:631-636`.
18. Brak walidacji wejścia: dowolne klucze w `PUT /api/settings` (`api.js:19-36`), brak walidacji e-maila w `/contact` i `/newsletter` (`public.js:383-408`), brak limitów długości.
19. Na sztywno id sekcji — `server/routes/public.js:156` (id=2), `:206` (id=3); panel `pages/about.astro:13`, `services.astro:13`, `blog/index.astro:16`.
20. Opublikowane wpisy z datą w przyszłości widoczne od razu; „Scheduled” nigdy się nie publikuje — `api.js:347-348`, `public.js:84`, `db.js:262`.

### Niskie / jakość

21. Puste catche: `server/db.js:153` (migracja), `db.js:276` (logActivity), `server.js:97`, `ui.ts:449`, `menu.astro:195` („ignore for demo”), wszystkie SSR `try { fetch } catch {}` w panelu (błąd API = pusta strona bez komunikatu).
22. `checkPortAvailable` w `server.js:71-86` — obejście objawu, nie przyczyny; obie gałęzie zwracają `false`.
23. `db.transaction` polyfill (`db.js:157-169`) nieużywany — wszędzie ręczne `BEGIN/COMMIT`.
24. Martwy kod w `api.js:458-462` (`staticPages` liczone i nieużywane).
25. Duplikacja: mapowanie komponentów skopiowane 5× (`db.js`, `public.js` ×3, `api.js` ×2); `formatDate` ×3; lista slugów systemowych ×4.
26. README nieaktualne (dane logowania, „12 tabel” przy 14, opis „faza 2” vs commit „Phase 3”); `tabler/README.md` twierdzi, że „logika nie jest podpięta”.
27. Brak lint/testów/typecheck.

---

## 3. Do usunięcia (do potwierdzenia grepem przed każdym usunięciem — Etap 2)

| Co | Uzasadnienie |
|---|---|
| `admin/index.html` | pusty plik (0 B), nic nie odwołuje się do `/admin` |
| `db/` (katalog główny) | pusty, nieśledzony; baza żyje w `server/db/` |
| `POST /api/auth/forgot`, `POST /api/auth/reset`, `tabler/src/pages/forgot-password.astro`, `reset.astro`, tabela `password_resets` (zostaje w schemacie, nieużywana — bez migracji usuwającej) | niebezpieczne, brak maili; zastąpione resetem przez admina |
| `tabler/src/pages/pages/packages/new.astro`, `[id].astro`, `components/PackageForm.astro`, `TagInput.astro` (jedyny użytkownik: PackageForm) | atrapa; pakiety obsługuje już TileRepeater na `/pages/packages` |
| `tabler/src/data/site.ts`: `packages`, `posts`, `activity`, `media`, `tile`, `tones`, `authors` | dane demo; `pageItems` → zastąpić listą z API albo stałą nawigacji |
| Pola-atrapy: Visibility, Scheduled (jeśli decyzja „usuń”), comments/author_box/pinned, Preview, sekcje Home poza hero, „Notifications”, „Profile” w ustawieniach | nie zapisują niczego |
| Tryb `data-demo` w `ui.ts:435-440`, toast demo w `ui.ts:245`, baner w `pages/index.astro:150-153` | atrapy |
| Nieużywane endpointy: `GET /api/posts` (stara lista), `GET /api/menu`, `GET /api/pages`, `GET/PUT /api/sections/:slug`, `PUT /api/component/:id`, `GET /api/pages/all` | żaden plik panelu/frontu ich nie woła (sprawdzone grepem, do ponownego sprawdzenia) |
| `db.transaction` polyfill, `checkPortAvailable` | nieużywane / zbędne |
| `traveland/index.html`, `blog.html`, `about.html`, `services.html`, `packages.html`, `gallery.html`, `contact.html` | przesłonięte przez trasy EJS; `/index.html` serwuje stare demo. **Zostają** `assets/`, `package-details.html`, `blog-details.html` dopóki coś do nich linkuje (`index.ejs:169`) |
| extraneous pakiety w `tabler/node_modules` + zmiana w `package-lock.json` | czysty `npm ci` |
| Jeden z dwóch modeli stron (static-pages vs page builder) | duplikat — decyzja w pkt 5 |

---

## 4. Plan dokończenia (małe kroki; po każdym: build + start + commit)

**Etap 2 — sprzątanie**
1. `.gitignore` += `.env`, `server/db/*.bak`; commit stanu wyjściowego (z `AUDIT.md`), branch `fix/audit`.
2. Usunięcie pustych plików/katalogów i przesłoniętych HTML-i szablonu.
3. Usunięcie atrap (pakiety demo, `site.ts`, pola bez zapisu, tryb demo, baner).
4. Usunięcie nieużywanych endpointów i martwego kodu (polyfill, port check, `staticPages`).
5. Dodanie narzędzi: `node --test` (wbudowany, bez zależności) dla serwera; `astro check` + ESLint — **wymagają nowych devDependencies**, zapytam przed dodaniem.

**Etap 3 — bezpieczeństwo**
6. `requireAuth` na całym `/api` poza: `login`, `logout`, `me`; testy 401 dla każdego endpointu.
7. Usunięcie forgot/reset; skrypt `npm run user:set-password` + (jeśli role) zarządzanie userami przez admina.
8. Endpoint zmiany własnego hasła; usunięcie pól hasła z ustawień; whitelist kluczy ustawień; skasowanie `pw_*` z tabeli `settings` jeśli występują (to usunięcie danych — zapytam).
9. Sanitizacja HTML z edytora przy zapisie (whitelist tagów) — potrzebny sanitizer: własna prosta whitelista albo `sanitize-html` (nowa zależność — zapytam).
10. Upload: auth, whitelist MIME + rozszerzeń, nazwa z rozszerzenia wyliczonego po MIME, `X-Content-Type-Options: nosniff`, usuwanie plików.
11. Sesja: wymagany `SESSION_SECRET` w prod, `secure` cookie, store w SQLite (własny prosty store na `node:sqlite`, bez zależności), limit prób logowania, wymuszenie JSON + check `Origin` dla zmian stanu.
12. Middleware Astro: SSR sprawdza sesję (forward cookie do `/api/auth/me`), redirect na `/login`; wszystkie SSR fetch przez helper z `API_URL` i przekazaniem cookie.

**Etap 3 — zepsute funkcje**
13. Kolejność route `components/reorder`; NULL dla pustych pól; blokada stron systemowych w PUT.
14. Formularze na home (URLSearchParams); walidacja e-mail/długości.
15. Jeden handler modala usuwania; komunikaty błędów zamiast pustych catchy.
16. Wybór obrazka z biblioteki mediów (modal z `/api/media`) dla wpisu i hero zamiast multipart.
17. Id sekcji → wyszukiwanie po stronie/kategorii.

**Etap 3 — brakujące must-have**
18. Role (jeśli zaakceptowane): kolumna `role` (migracja addytywna), `requireRole('admin')` na ustawieniach/menu/userach.
19. Harmonogram publikacji (`published_at <= now`) albo usunięcie „Scheduled”.
20. SEO: meta description z excerpt/ustawień na wszystkich widokach.
21. Pakiety na home z bazy (`index.ejs:169`).
22. Produkcja: `API_URL`, `.env.example`, README (lokalnie + VPS: systemd/pm2 + nginx z przykładem configu).
23. Test E2E przepływu requestami: login → wpis → zdjęcie → szkic → publikacja → front → edycja → usunięcie; 401/403 dla anonima i redaktora.

---

## 5. Decyzje do podjęcia przez właściciela

1. **Role**: proponuję `admin` (wszystko + użytkownicy + ustawienia + menu) i `editor` (wpisy, strony, media, wiadomości). Obecnie brak ról.
2. **Model stron**: zostawić **jeden** — proponuję page builder (`/page/:slug`, sekcje) i usunąć „static pages” (`/p/:slug`, osobny ekran), z przekierowaniem `/p/:slug` → `/page/:slug`.
3. **Reset hasła**: proponuję usunąć (brak SMTP) i zostawić reset przez admina / skrypt CLI. Alternatywa: SMTP = nowa zależność (`nodemailer`) + konfiguracja.
4. **Edytor Home**: zostawić tylko hero (dziś realnie zapisywane), czy podpiąć highlights/newsletter (nowe dane w bazie)?
5. **Hosting**: VPS + nginx (panel na subdomenie `admin.`, `/api` i `/uploads` proxowane do Express) — potwierdzenie.
6. **Nowe devDependencies** na lint/typecheck (`eslint`, `@astrojs/check`, `typescript`) i ewentualnie `sanitize-html`.

---

## 6. Stan po naprawach (branch `fix/audit`)

Decyzja właściciela: projekt nie będzie wdrażany — **bezpieczeństwo pominięte**, priorytet: działające funkcje.
Przyjęte propozycje: jeden model stron (`/page/:slug`), edytor Home = tylko hero, usunięcie atrap.

### Odhaczone z tabeli funkcji

- [x] Ochrona panelu — middleware Astro sprawdza sesję po stronie serwera, niezalogowany → `/login` (sprawdzone E2E)
- [x] Zmiana hasła — `POST /api/auth/password`, osobny formularz w Settings → Account; pola hasła nie trafiają już do `settings`
- [x] Dashboard — usunięty baner demo
- [x] Edycja wpisu z pustą kategorią / obrazkiem (puste → NULL)
- [x] Usuwanie z listy — jeden mechanizm (`data-confirm` + `data-delete-url` w `ui.ts`), „Cancel” nie zostawia handlera (sprawdzone E2E)
- [x] Publikacja zaplanowana — `published_at` w przyszłości = niewidoczny na froncie, status „Scheduled” na liście
- [x] Usunięte atrapy: Visibility, Scheduled w selekcie, toggles komentarzy/autora/pinned, Preview (zastąpione linkiem „View on site”), sekcje Home poza hero, pakiety demo, ustawienia language/timezone/GA/maintenance/favicon, Profile/Notifications, „Remember me”, tryb `data-demo`
- [x] Autor — pole tekstowe (domyślnie nazwa zalogowanego), nie lista z `site.ts`
- [x] Zdjęcia — pole obrazka z uploadem do biblioteki (wpis, hero, sekcje, logo, kafelki)
- [x] Upload — tylko JPG/PNG/WebP/GIF, rozszerzenie z MIME; usunięcie medium kasuje plik
- [x] Strony: jeden model, edycja tytułu/slugu/treści/statusu w page builderze, usuwanie; strony szablonu chronione przed zmianą sluga/usunięciem; `/p/:slug` → 301 `/page/:slug`
- [x] Sekcje szukane po roli (layout/kategoria), nie po id 2/3/4 — panel i front
- [x] Zmiana kolejności kafelków (route przed `/:id`)
- [x] Edytor Contact — dane kontaktowe, godziny otwarcia (repeater → JSON), komunikat sukcesu formularza, social linki zapisują się (`PUT /api/contact`)
- [x] Menu — wybór linku z listy zapisywał pusty URL; naprawione, błędy pokazywane w toastach
- [x] Formularze kontakt + newsletter na stronie głównej (urlencoded), walidacja e-maila
- [x] Pakiety na stronie głównej z bazy (3 pierwsze kafelki ze strony Packages)
- [x] Ustawienia — whitelist kluczy (nieznane → 400)
- [x] Activity log — logowane też edycje/usunięcia wpisów, stron, sekcji, mediów
- [x] Zbudowany panel działa (`npm start`) — proxy `/api` i `/uploads`, `API_URL` z env
- [x] README z poprawnymi kontami, `.env.example` w `server/` i `tabler/`
- [x] Puste catche usunięte (SSR panelu rzuca błąd zamiast pokazywać pustą stronę)

### Usunięte

`admin/index.html`, pusty `db/`; strony szablonu przesłonięte przez EJS (`traveland/index.html`, `about.html`, `blog.html`, `blog-details.html`, `services.html`, `packages.html`, `gallery.html`, `contact.html`); `views/public/static.ejs`; panel: `static-pages*`, `packages/new`, `packages/[id]`, `PackageForm`, `TagInput`, `Toggle`, `data/site.ts`; API: `/api/static-pages*`, `GET /api/posts`, `GET /api/menu`, `GET /api/pages/all`, `GET/PUT /api/sections/:slug`, `PUT /api/component/:id`; polyfill `db.transaction`, `checkPortAvailable`, `getComponents`, `toBool`.

### Weryfikacja

- `server`: `npm test` — 12/12 (przepływ wpisu, strony, kafelki, ustawienia, contact, hasło, media, formularze, menu), `npm run lint` — 0 błędów
- `tabler`: `npm run lint` (astro check) — 0 błędów (2 podpowiedzi: przestarzałe `document.execCommand` w edytorze), `npm run build` — OK
- E2E w Edge headless (CDP), dev i zbudowany panel: 26/26 kroków głównego przepływu (login → wpis → zdjęcie → szkic → publikacja → front → edycja → usunięcie, strony, ustawienia, contact, menu, wylogowanie) + 12/12 dla hero, About, kafelków, mediów, wiadomości; brak wyjątków JS. Skrypty E2E nie są w repo (sterowanie przeglądarką przez CDP bez zależności, uruchamiane ręcznie).
- Start od zera: `npm run seed` na pustej bazie (dwukrotnie — idempotentny) + `npm start` z `.env`

### Czego nie zrobiono (świadomie)

Bezpieczeństwo — wszystko z sekcji 2 „Krytyczne/Wysokie” poza uploadem pozostaje otwarte:
- API **nadal nie wymaga logowania** (panel tak, ale bezpośrednie requesty do `:3000/api` — nie)
- `/api/auth/forgot` nadal pokazuje link resetu na ekranie (pozwala przejąć konto, jeśli zna się e-mail)
- brak sanitizacji HTML z edytora (stored XSS), brak CSRF tokenów, brak limitu prób logowania, domyślny `SESSION_SECRET`, `MemoryStore`
- brak ról (admin/redaktor)

Inne:
- edytor treści oparty na przestarzałym `document.execCommand` (działa w obecnych przeglądarkach)
- `published_at` porównywany z czasem lokalnym serwera (`datetime('now','localtime')`); stare wpisy utworzone w UTC mogą się pokazać do kilku godzin wcześniej/później
- lokalna baza `server/db/cms.sqlite` nie była modyfikowana ani migrowana; jeśli zapisano w niej pola hasła z dawnej zakładki Account (`pw_current`, `pw_new`, `pw_repeat`), zostały w tabeli `settings` — do ręcznego usunięcia (operacja usuwająca dane, nie wykonana bez zgody)
