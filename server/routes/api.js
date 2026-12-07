// API dla panelu administracyjnego (JSON)
import { Router } from "express";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { db, getSettings, getSectionsForPage, logActivity, getActivity, SYSTEM_PAGES, PUBLISHED_POST } from "../db.js";
import { upload, UPLOAD_DIR } from "../middleware/upload.js";

export const apiRouter = Router();

// ----- Helpers -----
const userId = (req) => req.session?.userId ?? null;
const log = (req, data) => logActivity({ userId: req.session?.userId, userEmail: req.session?.email, ...data });
const emptyToNull = (v) => (v === undefined || v === null || v === "" ? null : v);

export const slugify = (s) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/ł/g, "l")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

// Formularz panelu wysyła status "Draft" / "Published" (lub is_published jako bool)
export function parsePublished(body) {
  if (body.status === "Published") return 1;
  if (body.status === "Draft") return 0;
  if (body.is_published !== undefined) return body.is_published === true || body.is_published === "true" || body.is_published === 1 ? 1 : 0;
  return undefined;
}

// datetime-local "2026-12-08T10:00" → "2026-12-08 10:00:00" (czas lokalny serwera, jak datetime('now','localtime'))
export function parsePublishAt(value) {
  if (!value) return null;
  const m = String(value).match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(:\d{2})?$/);
  if (!m) {
    const err = new Error("Invalid publish date");
    err.status = 400;
    throw err;
  }
  return `${m[1]} ${m[2]}${m[3] ?? ":00"}`;
}

// Buduje UPDATE z dozwolonych pól; zwraca liczbę zmienionych pól
function updateRow(table, id, updates, req) {
  const keys = Object.keys(updates);
  if (keys.length === 0) return 0;
  db.prepare(
    `UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(", ")}, updated_by = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(...Object.values(updates), userId(req), id);
  return keys.length;
}

function inTransaction(fn) {
  db.exec("BEGIN");
  try {
    fn();
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

const mapComponent = (c) => ({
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
  meta: c.meta ?? "",
  position: c.position,
  is_visible: Boolean(c.is_visible),
});

const componentsOfSection = (sectionId) =>
  db
    .prepare(
      `SELECT c.*, cc.name AS category_name
       FROM components c JOIN component_categories cc ON cc.id = c.category_id
       WHERE c.section_id = ? ORDER BY c.position, c.id`
    )
    .all(sectionId)
    .map(mapComponent);

// ----- Status -----
apiRouter.get("/health", (_req, res) => res.json({ ok: true }));

// ----- Settings -----
export const SETTINGS_KEYS = [
  "site_name", "tagline", "logo_url", "footer_text", "accent_color",
  "social_facebook", "social_twitter", "social_instagram", "social_linkedin",
  "phone", "contact_email", "address", "whatsapp", "city", "opening_hours",
  "contact_form_success_message", "newsletter_text",
];

function saveSettings(updates, req) {
  const unknown = Object.keys(updates).filter((k) => !SETTINGS_KEYS.includes(k));
  if (unknown.length) {
    const err = new Error(`Unknown settings: ${unknown.join(", ")}`);
    err.status = 400;
    throw err;
  }
  const upsert = db.prepare(
    `INSERT INTO settings (key, value, updated_by) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = datetime('now')`
  );
  for (const [k, v] of Object.entries(updates)) upsert.run(k, String(v ?? ""), userId(req));
}

apiRouter.get("/settings", (_req, res) => res.json(getSettings()));

apiRouter.put("/settings", (req, res) => {
  const updates = req.body ?? {};
  inTransaction(() => saveSettings(updates, req));
  log(req, { action: "settings_updated", entityType: "settings", entityTitle: Object.keys(updates).join(", ") });
  res.json({ message: "Settings saved", settings: getSettings() });
});

// ----- Dashboard -----
apiRouter.get("/stats", (_req, res) => {
  const n = (sql) => db.prepare(sql).get().n;
  res.json({
    posts: n("SELECT COUNT(*) AS n FROM posts"),
    published_posts: n(`SELECT COUNT(*) AS n FROM posts WHERE ${PUBLISHED_POST}`),
    drafts: n("SELECT COUNT(*) AS n FROM posts WHERE is_published = 0"),
    pages: n("SELECT COUNT(*) AS n FROM pages"),
    messages: n("SELECT COUNT(*) AS n FROM contact_messages"),
    unread_messages: n("SELECT COUNT(*) AS n FROM contact_messages WHERE is_read = 0"),
    subscribers: n("SELECT COUNT(*) AS n FROM newsletter_subscribers"),
    media: n("SELECT COUNT(*) AS n FROM media"),
  });
});

apiRouter.get("/activity", (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 50, 200);
  res.json(getActivity(limit));
});

// ----- Home (hero) -----
const findHero = () => {
  const page = db.prepare("SELECT id FROM pages WHERE slug = 'home'").get();
  if (!page) return null;
  return db
    .prepare("SELECT * FROM sections WHERE page_id = ? AND layout = 'full' ORDER BY position, id LIMIT 1")
    .get(page.id);
};

apiRouter.get("/home", (_req, res) => {
  const hero = findHero();
  if (!hero) return res.status(404).json({ error: "Hero section not found" });
  res.json({
    hero_title: hero.heading ?? "",
    hero_highlight: hero.highlighted_word ?? "",
    hero_subtitle: hero.text ?? "",
    cta_label: hero.button_text ?? "",
    cta_link: hero.button_url ?? "",
    hero_image: hero.image ?? "",
    updated_at: hero.updated_at,
  });
});

apiRouter.put("/home", (req, res) => {
  const hero = findHero();
  if (!hero) return res.status(404).json({ error: "Hero section not found" });
  const b = req.body ?? {};
  const map = { hero_title: "heading", hero_highlight: "highlighted_word", hero_subtitle: "text", cta_label: "button_text", cta_link: "button_url", hero_image: "image" };
  const updates = {};
  for (const [field, col] of Object.entries(map)) if (b[field] !== undefined) updates[col] = b[field];
  updateRow("sections", hero.id, updates, req);
  log(req, { action: "home_updated", entityType: "section", entityId: hero.id, entityTitle: "Hero" });
  res.json({ message: "Home saved" });
});

// ----- Posts -----
apiRouter.get("/posts/list", (_req, res) => {
  const rows = db
    .prepare(
      `SELECT p.id, p.title, p.slug, p.author, p.image, p.excerpt, p.published_at, p.is_published, p.updated_at,
              pc.name AS category, (p.is_published = 1 AND p.published_at > datetime('now','localtime')) AS is_scheduled
       FROM posts p LEFT JOIN post_categories pc ON pc.id = p.category_id
       ORDER BY p.published_at DESC, p.id DESC`
    )
    .all();
  res.json(rows.map((r) => ({ ...r, is_published: Boolean(r.is_published), is_scheduled: Boolean(r.is_scheduled) })));
});

apiRouter.get("/posts/:id", (req, res) => {
  const post = db.prepare("SELECT * FROM posts WHERE id = ?").get(req.params.id);
  if (!post) return res.status(404).json({ error: "Post not found" });
  res.json({ ...post, is_published: Boolean(post.is_published) });
});

apiRouter.get("/post-categories", (_req, res) => {
  res.json(db.prepare("SELECT id, name, slug FROM post_categories ORDER BY name").all());
});

const slugTaken = (table, slug, exceptId = 0) =>
  Boolean(db.prepare(`SELECT id FROM ${table} WHERE slug = ? AND id != ?`).get(slug, exceptId));

apiRouter.post("/posts", (req, res) => {
  const b = req.body ?? {};
  const title = String(b.title ?? "").trim();
  if (!title) return res.status(400).json({ error: "Title is required" });
  const slug = slugify(b.slug || title);
  if (!slug) return res.status(400).json({ error: "Slug is invalid" });
  if (slugTaken("posts", slug)) return res.status(409).json({ error: "Slug already exists" });
  const publishedAt = parsePublishAt(b.publish_at) ?? db.prepare("SELECT datetime('now','localtime') AS d").get().d;
  const info = db
    .prepare(
      `INSERT INTO posts (title, slug, author, category_id, image, body, excerpt, published_at, is_published, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      title,
      slug,
      emptyToNull(b.author) ?? req.user?.display_name ?? "Administrator",
      emptyToNull(b.category_id),
      emptyToNull(b.image),
      b.body ?? "",
      b.excerpt ?? "",
      publishedAt,
      parsePublished(b) ?? 0,
      userId(req),
      userId(req)
    );
  const id = Number(info.lastInsertRowid);
  log(req, { action: "post_created", entityType: "post", entityId: id, entityTitle: title });
  res.status(201).json({ message: "Post created", id, slug, redirect: `/pages/blog/${id}` });
});

apiRouter.put("/posts/:id", (req, res) => {
  const existing = db.prepare("SELECT * FROM posts WHERE id = ?").get(req.params.id);
  if (!existing) return res.status(404).json({ error: "Post not found" });
  const b = req.body ?? {};
  const updates = {};
  for (const f of ["author", "body", "excerpt"]) if (b[f] !== undefined) updates[f] = b[f];
  for (const f of ["category_id", "image"]) if (b[f] !== undefined) updates[f] = emptyToNull(b[f]);
  if (b.title !== undefined) {
    updates.title = String(b.title).trim();
    if (!updates.title) return res.status(400).json({ error: "Title is required" });
  }
  if (b.slug !== undefined) {
    updates.slug = slugify(b.slug || updates.title || existing.title);
    if (slugTaken("posts", updates.slug, existing.id)) return res.status(409).json({ error: "Slug already exists" });
  }
  const published = parsePublished(b);
  if (published !== undefined) updates.is_published = published;
  const publishAt = parsePublishAt(b.publish_at);
  if (publishAt) updates.published_at = publishAt;
  updateRow("posts", existing.id, updates, req);
  log(req, { action: "post_updated", entityType: "post", entityId: existing.id, entityTitle: updates.title ?? existing.title });
  res.json({ message: "Post saved" });
});

apiRouter.delete("/posts/:id", (req, res) => {
  const post = db.prepare("SELECT id, title FROM posts WHERE id = ?").get(req.params.id);
  if (!post) return res.status(404).json({ error: "Post not found" });
  db.prepare("DELETE FROM posts WHERE id = ?").run(post.id);
  log(req, { action: "post_deleted", entityType: "post", entityId: post.id, entityTitle: post.title });
  res.json({ message: "Post deleted" });
});

// ----- Menu -----
apiRouter.get("/menu/all", (_req, res) => {
  res.json(
    db.prepare("SELECT id, menu, label, target_url, position, is_visible FROM menu_items ORDER BY menu, position, id").all()
  );
});

// Lista linków do wyboru w edytorze menu
apiRouter.get("/page-links", (_req, res) => {
  const links = [
    { label: "Home (scroll)", url: "#home" },
    { label: "Home (root)", url: "/" },
    { label: "About", url: "/about.html" },
    { label: "Services", url: "/services.html" },
    { label: "Packages", url: "/packages.html" },
    { label: "Gallery", url: "/gallery.html" },
    { label: "Blog", url: "/blog.html" },
    { label: "Contact", url: "/contact.html" },
  ];
  const custom = db
    .prepare(`SELECT title, slug FROM pages WHERE is_published = 1 AND slug NOT IN (${SYSTEM_PAGES.map(() => "?").join(",")}) ORDER BY title`)
    .all(...SYSTEM_PAGES);
  for (const p of custom) links.push({ label: `${p.title} (custom)`, url: `/page/${p.slug}` });
  res.json(links);
});

apiRouter.post("/menu/items", (req, res) => {
  const b = req.body ?? {};
  if (!b.label || !b.target_url) return res.status(400).json({ error: "label and target_url are required" });
  const menu = b.menu === "footer" ? "footer" : "header";
  const position =
    b.position ?? db.prepare("SELECT COALESCE(MAX(position), 0) + 10 AS p FROM menu_items WHERE menu = ?").get(menu).p;
  const info = db
    .prepare(
      `INSERT INTO menu_items (menu, label, target_url, position, is_visible, created_by, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(menu, b.label, b.target_url, position, b.is_visible === false ? 0 : 1, userId(req), userId(req));
  const id = Number(info.lastInsertRowid);
  log(req, { action: "menu_created", entityType: "menu_item", entityId: id, entityTitle: b.label });
  res.status(201).json({ message: "Menu item created", id });
});

// Uwaga: /menu/reorder musi być przed /menu/items/:id (inny prefiks, ale trzymamy porządek)
apiRouter.put("/menu/reorder", (req, res) => {
  const { menu, ids } = req.body ?? {};
  if (!menu || !Array.isArray(ids)) return res.status(400).json({ error: "menu and ids[] are required" });
  const upd = db.prepare("UPDATE menu_items SET position = ?, updated_at = datetime('now') WHERE id = ? AND menu = ?");
  inTransaction(() => ids.forEach((id, i) => upd.run((i + 1) * 10, id, menu)));
  res.json({ message: "Menu reordered" });
});

apiRouter.put("/menu/items/:id", (req, res) => {
  const existing = db.prepare("SELECT id FROM menu_items WHERE id = ?").get(req.params.id);
  if (!existing) return res.status(404).json({ error: "Menu item not found" });
  const b = req.body ?? {};
  const updates = {};
  for (const f of ["menu", "label", "target_url", "position"]) if (b[f] !== undefined) updates[f] = b[f];
  if (b.is_visible !== undefined) updates.is_visible = b.is_visible ? 1 : 0;
  if (updates.label === "" || updates.target_url === "") return res.status(400).json({ error: "Label and URL cannot be empty" });
  updateRow("menu_items", existing.id, updates, req);
  res.json({ message: "Menu item saved" });
});

apiRouter.delete("/menu/items/:id", (req, res) => {
  const item = db.prepare("SELECT id, label FROM menu_items WHERE id = ?").get(req.params.id);
  if (!item) return res.status(404).json({ error: "Menu item not found" });
  db.prepare("DELETE FROM menu_items WHERE id = ?").run(item.id);
  log(req, { action: "menu_deleted", entityType: "menu_item", entityId: item.id, entityTitle: item.label });
  res.json({ message: "Menu item deleted" });
});

// ----- Pages (strony systemowe + własne strony z sekcjami, publicznie /page/:slug) -----
apiRouter.get("/pages", (_req, res) => {
  const rows = db
    .prepare(
      `SELECT p.id, p.title, p.slug, p.is_published, p.updated_at,
              (SELECT COUNT(*) FROM sections s WHERE s.page_id = p.id) AS section_count
       FROM pages p ORDER BY p.id`
    )
    .all();
  res.json(rows.map((r) => ({ ...r, is_published: Boolean(r.is_published), is_system: SYSTEM_PAGES.includes(r.slug) })));
});

apiRouter.get("/pages/:slug/sections", (req, res) => {
  const page = db.prepare("SELECT id, title, slug, description, is_published, updated_at FROM pages WHERE slug = ?").get(req.params.slug);
  if (!page) return res.status(404).json({ error: "Page not found" });
  const sections = db
    .prepare(
      `SELECT s.*, sc.name AS category_name
       FROM sections s JOIN section_categories sc ON sc.id = s.category_id
       WHERE s.page_id = ? ORDER BY s.position, s.id`
    )
    .all(page.id)
    .map((s) => ({ ...s, is_visible: Boolean(s.is_visible), category: s.category_name, components: componentsOfSection(s.id) }));
  res.json({
    page: { ...page, is_published: Boolean(page.is_published), is_system: SYSTEM_PAGES.includes(page.slug) },
    sections,
  });
});

apiRouter.post("/pages", (req, res) => {
  const b = req.body ?? {};
  const title = String(b.title ?? "").trim();
  if (!title) return res.status(400).json({ error: "Title is required" });
  const slug = slugify(b.slug || title);
  if (!slug) return res.status(400).json({ error: "Slug is invalid" });
  if (slugTaken("pages", slug)) return res.status(409).json({ error: "Slug already exists" });
  let id;
  inTransaction(() => {
    const info = db
      .prepare(`INSERT INTO pages (title, slug, description, is_published, created_by, updated_by) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(title, slug, b.description ?? "", parsePublished(b) ?? 1, userId(req), userId(req));
    id = Number(info.lastInsertRowid);
    const catId = db.prepare("SELECT id FROM section_categories WHERE name = 'content'").get().id;
    db.prepare(
      `INSERT INTO sections (page_id, category_id, layout, heading, position, is_visible, created_by, updated_by)
       VALUES (?, ?, ?, ?, 100, 1, ?, ?)`
    ).run(id, catId, b.layout === "image_left" ? "image_left" : "full", emptyToNull(b.heading) ?? title, userId(req), userId(req));
  });
  log(req, { action: "page_created", entityType: "page", entityId: id, entityTitle: title });
  res.status(201).json({ message: "Page created", id, slug, redirect: `/pages/edit/${slug}` });
});

apiRouter.put("/pages/:id", (req, res) => {
  const page = db.prepare("SELECT * FROM pages WHERE id = ?").get(req.params.id);
  if (!page) return res.status(404).json({ error: "Page not found" });
  if (SYSTEM_PAGES.includes(page.slug)) return res.status(400).json({ error: "System pages cannot be renamed or unpublished" });
  const b = req.body ?? {};
  const updates = {};
  if (b.title !== undefined) {
    updates.title = String(b.title).trim();
    if (!updates.title) return res.status(400).json({ error: "Title is required" });
  }
  if (b.description !== undefined) updates.description = b.description;
  if (b.slug !== undefined) {
    updates.slug = slugify(b.slug || updates.title || page.title);
    if (slugTaken("pages", updates.slug, page.id)) return res.status(409).json({ error: "Slug already exists" });
  }
  const published = parsePublished(b);
  if (published !== undefined) updates.is_published = published;
  updateRow("pages", page.id, updates, req);
  log(req, { action: "page_updated", entityType: "page", entityId: page.id, entityTitle: updates.title ?? page.title });
  const slug = updates.slug ?? page.slug;
  res.json({ message: "Page saved", slug, redirect: slug !== page.slug ? `/pages/edit/${slug}` : undefined });
});

apiRouter.delete("/pages/:id", (req, res) => {
  const page = db.prepare("SELECT id, slug, title FROM pages WHERE id = ?").get(req.params.id);
  if (!page) return res.status(404).json({ error: "Page not found" });
  if (SYSTEM_PAGES.includes(page.slug)) return res.status(400).json({ error: "Cannot delete system page" });
  db.prepare("DELETE FROM pages WHERE id = ?").run(page.id);
  log(req, { action: "page_deleted", entityType: "page", entityId: page.id, entityTitle: page.title });
  res.json({ message: "Page deleted" });
});

apiRouter.put("/pages/:slug/sections/reorder", (req, res) => {
  const page = db.prepare("SELECT id FROM pages WHERE slug = ?").get(req.params.slug);
  if (!page) return res.status(404).json({ error: "Page not found" });
  const { ids } = req.body ?? {};
  if (!Array.isArray(ids)) return res.status(400).json({ error: "ids[] is required" });
  const upd = db.prepare("UPDATE sections SET position = ?, updated_at = datetime('now') WHERE id = ? AND page_id = ?");
  inTransaction(() => ids.forEach((id, i) => upd.run((i + 1) * 100, id, page.id)));
  res.json({ message: "Sections reordered" });
});

// ----- Sections -----
apiRouter.get("/sections/:slug/full", (req, res) => {
  res.json(getSectionsForPage(req.params.slug));
});

apiRouter.get("/section/:id/full", (req, res) => {
  const s = db.prepare("SELECT * FROM sections WHERE id = ?").get(req.params.id);
  if (!s) return res.status(404).json({ error: "Section not found" });
  let meta = {};
  if (s.meta) meta = JSON.parse(s.meta);
  const page = db.prepare("SELECT title, slug FROM pages WHERE id = ?").get(s.page_id);
  res.json({ ...s, ...meta, page, is_visible: Boolean(s.is_visible), components: componentsOfSection(s.id) });
});

apiRouter.post("/sections", (req, res) => {
  const b = req.body ?? {};
  const page = db.prepare("SELECT id FROM pages WHERE id = ?").get(b.page_id);
  if (!page) return res.status(400).json({ error: "page_id is invalid" });
  const catId = b.category_id ?? db.prepare("SELECT id FROM section_categories WHERE name = 'content'").get().id;
  const position = b.position ?? db.prepare("SELECT COALESCE(MAX(position), 0) + 100 AS p FROM sections WHERE page_id = ?").get(page.id).p;
  const info = db
    .prepare(
      `INSERT INTO sections (page_id, category_id, layout, heading, position, is_visible, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
    )
    .run(page.id, catId, b.layout === "image_left" ? "image_left" : "full", b.heading ?? "New section", position, userId(req), userId(req));
  const id = Number(info.lastInsertRowid);
  log(req, { action: "section_created", entityType: "section", entityId: id, entityTitle: b.heading || "New section" });
  res.status(201).json({ message: "Section created", id, redirect: `/pages/section/${id}` });
});

// Pola opcjonalne trzymane w kolumnie meta (JSON)
const SECTION_META_FIELDS = ["secondary_text", "button2_text", "button2_url", "meta_description"];

apiRouter.put("/section/:id", (req, res) => {
  const s = db.prepare("SELECT * FROM sections WHERE id = ?").get(req.params.id);
  if (!s) return res.status(404).json({ error: "Section not found" });
  const b = req.body ?? {};
  const updates = {};
  for (const f of ["heading", "highlighted_word", "text", "image", "button_text", "button_url", "layout"]) {
    if (b[f] !== undefined) updates[f] = b[f];
  }
  if (b.is_visible !== undefined) updates.is_visible = b.is_visible === true || b.is_visible === "true" ? 1 : 0;
  if (SECTION_META_FIELDS.some((f) => b[f] !== undefined)) {
    const meta = s.meta ? JSON.parse(s.meta) : {};
    for (const f of SECTION_META_FIELDS) if (b[f] !== undefined) meta[f] = b[f];
    updates.meta = JSON.stringify(meta);
  }
  updateRow("sections", s.id, updates, req);
  log(req, { action: "section_updated", entityType: "section", entityId: s.id, entityTitle: updates.heading ?? s.heading ?? "" });
  res.json({ message: "Section saved" });
});

apiRouter.delete("/section/:id", (req, res) => {
  const s = db.prepare("SELECT id, heading FROM sections WHERE id = ?").get(req.params.id);
  if (!s) return res.status(404).json({ error: "Section not found" });
  db.prepare("DELETE FROM sections WHERE id = ?").run(s.id);
  log(req, { action: "section_deleted", entityType: "section", entityId: s.id, entityTitle: s.heading || "" });
  res.json({ message: "Section deleted" });
});

// ----- Contact page: sekcja intro + ustawienia kontaktowe -----
apiRouter.put("/contact", (req, res) => {
  const b = req.body ?? {};
  const page = db.prepare("SELECT id FROM pages WHERE slug = 'contact'").get();
  const section = page && db.prepare("SELECT id FROM sections WHERE page_id = ? ORDER BY position, id LIMIT 1").get(page.id);
  if (!section) return res.status(404).json({ error: "Contact section not found" });
  const sectionUpdates = {};
  for (const f of ["heading", "highlighted_word", "text"]) if (b[f] !== undefined) sectionUpdates[f] = b[f];
  const settings = {};
  for (const k of SETTINGS_KEYS) if (b[k] !== undefined) settings[k] = b[k];
  if (Array.isArray(b.hours)) {
    settings.opening_hours = JSON.stringify(
      b.hours.filter((h) => h.days || h.hours).map((h) => ({ days: h.days ?? "", hours: h.hours ?? "" }))
    );
  }
  inTransaction(() => {
    updateRow("sections", section.id, sectionUpdates, req);
    saveSettings(settings, req);
  });
  log(req, { action: "contact_updated", entityType: "page", entityId: page.id, entityTitle: "Contact" });
  res.json({ message: "Contact page saved" });
});

// ----- Components (kafelki) -----
apiRouter.get("/component-categories", (_req, res) => {
  res.json(db.prepare("SELECT id, name FROM component_categories ORDER BY name").all());
});

const COMPONENT_FIELDS = ["title", "text", "icon", "image", "value", "label", "link_url", "price", "duration_days", "meta"];

apiRouter.post("/components", (req, res) => {
  const b = req.body ?? {};
  if (!b.section_id || !b.category_id) return res.status(400).json({ error: "section_id and category_id are required" });
  const count = db
    .prepare("SELECT COUNT(*) AS n FROM components WHERE section_id = ? AND category_id = ?")
    .get(b.section_id, b.category_id).n;
  if (count >= 16) return res.status(400).json({ error: "Limit of 16 tiles per type reached" });
  const position =
    b.position ??
    db.prepare("SELECT COALESCE(MAX(position), 0) + 10 AS p FROM components WHERE section_id = ? AND category_id = ?").get(b.section_id, b.category_id).p;
  const cols = ["section_id", "category_id", "position", "is_visible", "created_by", "updated_by"];
  const vals = [b.section_id, b.category_id, position, b.is_visible === false ? 0 : 1, userId(req), userId(req)];
  for (const f of COMPONENT_FIELDS) {
    if (b[f] !== undefined) {
      cols.push(f);
      vals.push(f === "duration_days" ? emptyToNull(b[f]) : b[f]);
    }
  }
  const info = db.prepare(`INSERT INTO components (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`).run(...vals);
  const id = Number(info.lastInsertRowid);
  log(req, { action: "component_created", entityType: "component", entityId: id, entityTitle: b.title || b.label || "" });
  res.status(201).json({ message: "Component created", id });
});

// /components/reorder musi być zdefiniowane przed /components/:id
apiRouter.put("/components/reorder", (req, res) => {
  const { section_id, category_id, ids } = req.body ?? {};
  if (!section_id || !category_id || !Array.isArray(ids)) {
    return res.status(400).json({ error: "section_id, category_id and ids[] are required" });
  }
  const upd = db.prepare(
    "UPDATE components SET position = ?, updated_at = datetime('now') WHERE id = ? AND section_id = ? AND category_id = ?"
  );
  inTransaction(() => ids.forEach((id, i) => upd.run((i + 1) * 10, id, section_id, category_id)));
  res.json({ message: "Components reordered" });
});

apiRouter.put("/components/:id", (req, res) => {
  const existing = db.prepare("SELECT * FROM components WHERE id = ?").get(req.params.id);
  if (!existing) return res.status(404).json({ error: "Component not found" });
  const b = req.body ?? {};
  const updates = {};
  for (const f of [...COMPONENT_FIELDS, "position"]) {
    if (b[f] !== undefined) updates[f] = f === "duration_days" ? emptyToNull(b[f]) : b[f];
  }
  if (b.is_visible !== undefined) updates.is_visible = b.is_visible ? 1 : 0;
  updateRow("components", existing.id, updates, req);
  log(req, { action: "component_updated", entityType: "component", entityId: existing.id, entityTitle: updates.title ?? existing.title ?? "" });
  res.json({ message: "Component saved" });
});

apiRouter.delete("/components/:id", (req, res) => {
  const c = db.prepare("SELECT id, title FROM components WHERE id = ?").get(req.params.id);
  if (!c) return res.status(404).json({ error: "Component not found" });
  db.prepare("DELETE FROM components WHERE id = ?").run(c.id);
  log(req, { action: "component_deleted", entityType: "component", entityId: c.id, entityTitle: c.title || "" });
  res.json({ message: "Component deleted" });
});

// ----- Contact messages -----
apiRouter.get("/messages", (_req, res) => {
  res.json(
    db.prepare("SELECT id, name, phone, email, trip, message, is_read, created_at FROM contact_messages ORDER BY created_at DESC, id DESC").all()
  );
});

apiRouter.patch("/messages/:id/read", (req, res) => {
  const info = db.prepare("UPDATE contact_messages SET is_read = ? WHERE id = ?").run(req.body?.is_read ? 1 : 0, req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: "Message not found" });
  res.json({ message: "Updated" });
});

apiRouter.delete("/messages/:id", (req, res) => {
  const info = db.prepare("DELETE FROM contact_messages WHERE id = ?").run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: "Message not found" });
  res.json({ message: "Message deleted" });
});

// ----- Newsletter subscribers -----
apiRouter.get("/subscribers", (_req, res) => {
  res.json(db.prepare("SELECT id, email, created_at FROM newsletter_subscribers ORDER BY created_at DESC, id DESC").all());
});

apiRouter.delete("/subscribers/:id", (req, res) => {
  const info = db.prepare("DELETE FROM newsletter_subscribers WHERE id = ?").run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: "Subscriber not found" });
  res.json({ message: "Subscriber deleted" });
});

// ----- Media -----
apiRouter.get("/media", (_req, res) => {
  const rows = db
    .prepare("SELECT id, filename, original_name, mime_type, size, alt, created_at FROM media ORDER BY created_at DESC, id DESC")
    .all();
  res.json(rows.map((r) => ({ ...r, url: `/uploads/${r.filename}` })));
});

apiRouter.post("/media", upload.single("file"), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "No file uploaded" });
  const info = db
    .prepare(`INSERT INTO media (filename, original_name, mime_type, size, alt, uploaded_by) VALUES (?, ?, ?, ?, ?, ?)`)
    .run(req.file.filename, req.file.originalname, req.file.mimetype, req.file.size, req.body.alt ?? "", userId(req));
  const id = Number(info.lastInsertRowid);
  log(req, { action: "media_uploaded", entityType: "media", entityId: id, entityTitle: req.file.originalname });
  res.status(201).json({ message: "File uploaded", id, filename: req.file.filename, url: `/uploads/${req.file.filename}` });
});

apiRouter.delete("/media/:id", (req, res) => {
  const m = db.prepare("SELECT id, filename, original_name FROM media WHERE id = ?").get(req.params.id);
  if (!m) return res.status(404).json({ error: "Media not found" });
  db.prepare("DELETE FROM media WHERE id = ?").run(m.id);
  rmSync(join(UPLOAD_DIR, m.filename), { force: true });
  log(req, { action: "media_deleted", entityType: "media", entityId: m.id, entityTitle: m.original_name });
  res.json({ message: "Media deleted" });
});
