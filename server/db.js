// Połączenie z SQLite — używa wbudowanego node:sqlite (Node 22.5+, brak natywnych zależności)
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DB_PATH = process.env.DB_PATH || join(__dirname, "db", "cms.sqlite");
const DB_DIR = dirname(DB_PATH);
const SCHEMA_PATH = join(__dirname, "schema.sql");

export { DB_PATH };

// Upewnij się, że katalog db/ istnieje (dla świeżej instalacji z zipa)
mkdirSync(DB_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA journal_mode = WAL");
db.exec("PRAGMA foreign_keys = ON");

// Inicjalizuj schemat (idempotentnie — CREATE TABLE IF NOT EXISTS)
const schema = readFileSync(SCHEMA_PATH, "utf-8");
db.exec(schema);

// Migracje dla istniejących baz — dodaj brakujące kolumny
const hasColumn = (table, column) =>
  db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
if (!hasColumn("sections", "meta")) db.exec("ALTER TABLE sections ADD COLUMN meta TEXT");

// Strony szablonu — zawsze istnieją, nie można ich usuwać ani zmieniać sluga
export const SYSTEM_PAGES = ["home", "about", "services", "packages", "gallery", "blog", "contact"];

// Wpis jest widoczny publicznie, gdy jest opublikowany i jego data publikacji już minęła
// (published_at w przyszłości = publikacja zaplanowana)
export const PUBLISHED_POST = "is_published = 1 AND published_at <= datetime('now','localtime')";

// Wyciąga settings jako obiekt key→value
export function getSettings() {
  const rows = db.prepare("SELECT key, value FROM settings").all();
  const out = {};
  for (const r of rows) out[r.key] = r.value ?? "";
  return out;
}

// Wyciąga menu jako { header: [...], footer: [...] }
export function getMenu() {
  const rows = db
    .prepare(
      `SELECT id, menu, label, target_url, position, is_visible
       FROM menu_items
       WHERE is_visible = 1
       ORDER BY menu, position, id`
    )
    .all();
  const out = { header: [], footer: [] };
  for (const r of rows) {
    out[r.menu]?.push({
      id: r.id,
      label: r.label,
      target_url: r.target_url,
      is_scroll: r.target_url.startsWith("#"),
    });
  }
  return out;
}

// Zwraca sekcje dla strony (po slug) z komponentami
export function getSectionsForPage(slug) {
  const page = db.prepare("SELECT id FROM pages WHERE slug = ?").get(slug);
  if (!page) return [];
  const sections = db
    .prepare(
      `SELECT s.*, sc.name AS category_name
       FROM sections s
       JOIN section_categories sc ON sc.id = s.category_id
       WHERE s.page_id = ? AND s.is_visible = 1
       ORDER BY s.position, s.id`
    )
    .all(page.id);
  return sections.map((s) => ({
    id: s.id,
    page_id: s.page_id,
    category: s.category_name,
    layout: s.layout,
    heading: s.heading ?? "",
    highlighted_word: s.highlighted_word ?? "",
    text: s.text ?? "",
    image: s.image ?? "",
    button_text: s.button_text ?? "",
    button_url: s.button_url ?? "",
    position: s.position,
    is_visible: s.is_visible,
    components: db
      .prepare(
        `SELECT c.*, cc.name AS category_name
         FROM components c
         JOIN component_categories cc ON cc.id = c.category_id
         WHERE c.section_id = ? AND c.is_visible = 1
         ORDER BY c.position, c.id`
      )
      .all(s.id)
      .map((c) => ({
        id: c.id,
        category: c.category_name,
        title: c.title ?? "",
        text: c.text ?? "",
        icon: c.icon ?? "",
        image: c.image ?? "",
        value: c.value ?? "",
        label: c.label ?? "",
        link_url: c.link_url ?? "",
        price: c.price ?? "",
        duration_days: c.duration_days ?? "",
        position: c.position,
      })),
  }));
}

// Ostatnie opublikowane posty (do sekcji Recent Blog Post na home)
export function getRecentPosts(limit = 3) {
  return db
    .prepare(
      `SELECT id, title, slug, author, image, excerpt, published_at
       FROM posts
       WHERE ${PUBLISHED_POST}
       ORDER BY published_at DESC, id DESC
       LIMIT ?`
    )
    .all(limit);
}

// ----- Activity log -----
export function logActivity({ userId, userEmail, action, entityType = null, entityId = null, entityTitle = null, detail = null }) {
  db.prepare(
    `INSERT INTO activity_log (user_id, user_email, action, entity_type, entity_id, entity_title, detail)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(userId ?? null, userEmail ?? null, action, entityType, entityId, entityTitle, detail);
}

export function getActivity(limit = 50) {
  return db
    .prepare(
      `SELECT id, user_email, action, entity_type, entity_id, entity_title, detail, created_at
       FROM activity_log ORDER BY created_at DESC, id DESC LIMIT ?`
    )
    .all(limit);
}

