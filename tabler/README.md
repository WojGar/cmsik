# Traveland CMS – interfejs panelu (Astro + Tailwind CSS)

Kompletny interfejs panelu CMS. **Logika nie jest podpięta** – wszystkie widoki, zakładki i formularze działają
wizualnie (przełączanie tabów, repeatery, tagi, edytor tekstu, upload z podglądem, filtry, modale, powiadomienia),
a zapis formularzy pokazuje tylko komunikat „demo mode”.

## Uruchomienie

Wymagany Node.js 22 lub nowszy.

```bash
npm install
npm run dev
```

Panel otworzy się pod adresem **http://localhost:4321**.

Pozostałe komendy:

```bash
npm run build     # produkcyjny build do folderu dist/
npm run preview   # podgląd zbudowanej wersji
```

## Mapa widoków

| Adres                               | Co to jest                                              |
| ----------------------------------- | ------------------------------------------------------- |
| `/`                                 | Dashboard (statystyki, strony, quick actions, aktywność) |
| `/pages`                            | Lista wszystkich stron + wyszukiwarka i filtr statusu    |
| `/pages/new`                        | Nowa strona                                              |
| `/pages/home`                       | Edytor: Home (hero, highlights, polecane pakiety, newsletter) |
| `/pages/about`                      | Edytor: About (historia, liczby, zespół)                 |
| `/pages/packages`                   | Lista pakietów + treść strony Packages                   |
| `/pages/packages/new`               | Formularz nowego pakietu                                 |
| `/pages/packages/<id>`              | Edycja pakietu (np. `summer-in-the-alps`)                |
| `/pages/services`                   | Edytor: Services                                         |
| `/pages/gallery`                    | Edytor: Gallery (zdjęcia, albumy, układ)                 |
| `/pages/blog`                       | Lista wpisów + treść strony Blog                         |
| `/pages/blog/new`                   | Formularz nowego wpisu                                   |
| `/pages/blog/<id>`                  | Edycja wpisu (np. `coastal-escapes`)                     |
| `/pages/contact`                    | Edytor: Contact (dane, godziny, formularz, mapa)         |
| `/media`                            | Media Library (upload, filtr, panel szczegółów pliku)    |
| `/activity`                         | Pełna lista aktywności                                   |
| `/settings`                         | Ustawienia strony i konta                                |
| `/login`                            | Ekran logowania                                          |

## Struktura projektu

```
src/
  layouts/       AdminLayout (sidebar + topbar), BareLayout (login)
  components/    Field, RichText, Repeater, TagInput, ImageField, Toggle, Card,
                 EditorShell (wspólna powłoka edytora: Content / SEO / Settings),
                 PackageForm, PostForm, FilterBar, StatusBadge, Icon …
  pages/         każdy plik = jeden adres w panelu
  data/site.ts   przykładowe dane (strony, pakiety, wpisy, media, aktywność)
  scripts/ui.ts  cała interaktywność interfejsu
  styles/global.css  motyw kolorów Tailwind + klasy pomocnicze
```

## Jak później podpiąć logikę

* Formularze mają atrybut `data-demo`. Obsługa jest na końcu `src/scripts/ui.ts` (zdarzenie `submit`) –
  tam zamienisz komunikat „demo” na prawdziwy `fetch()` do API.
* Wszystkie pola mają atrybuty `name`, więc po stronie serwera dostaniesz je jako zwykły formularz.
  Pola powtarzalne mają nazwy w formie `highlights[title]`, `itinerary[text]` itd.
* Dane przykładowe (`src/data/site.ts`) zastąp zapytaniami do bazy/API w frontmatterze stron `.astro`.
* Kolory zmienisz w jednym miejscu: blok `@theme` w `src/styles/global.css`.
