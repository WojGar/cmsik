// API routes — dla panelu admin (JSON)
import { Router } from "express";
import { randomBytes, createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import { db, getSettings, getMenu, getSectionsForPage, getComponents, logActivity, getActivity } from "../db.js";
import { requireAuth } from "../middleware/auth.js";
import { upload } from "../middleware/upload.js";

export const apiRouter = Router();

// ----- Status -----
apiRouter.get("/health", (_req, res) => res.json({ ok: true }));

// ----- Settings -----
apiRouter.get("/settings", (_req, res) => {
  res.json(getSettings());
});

apiRouter.put("/settings", (req, res) => {
  const updates = req.body ?? {};
  const userId = req.session?.userId ?? null;
  const upsert = db.prepare(
    `INSERT INTO settings (key, value, updated_by) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = datetime('now')`
  );
  db.exec("BEGIN");
  try {
    for (const [k, v] of Object.entries(updates)) upsert.run(k, String(v ?? ""), userId);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  logActivity({ userId: req.session?.userId, userEmail: req.session?.email, action: "settings_updated", entityType: "settings", entityTitle: Object.keys(updates).join(", ") });
  res.json({ message: "Settings saved", settings: getSettings() });
});

// ----- Menu -----
apiRouter.get("/menu", (_req, res) => {
  res.json(getMenu());
});

apiRouter.get("/menu/all", (_req, res) => {
  const rows = db
    .prepare(
      `SELECT id, menu, label, target_url, position, is_visible
       FROM menu_items ORDER BY menu, position, id`
    )
    .all();
  res.json(rows);
});

// ----- Pages -----
apiRouter.get("/pages", (_req, res) => {
  const rows = db
    .prepare(
      `SELECT id, title, slug, is_published, updated_at FROM pages ORDER BY id`
    )
    .all();
  res.json(rows);
});

// ----- Posts -----
apiRouter.get("/posts", (_req, res) => {
  const rows = db
    .prepare(
      `SELECT id, title, slug, author, image, excerpt, published_at, is_published
       FROM posts ORDER BY published_at DESC, id DESC`
    )
    .all();
  res.json(rows);
});

// ----- Sections -----
// Zwraca wszystkie sekcje dla strony (po slug)
apiRouter.get("/sections/:slug", (req, res) => {
  const sections = getSectionsForPage(req.params.slug);
  res.json(sections);
});

// Aktualizuje sekcję (po id) — tylko wybrane pola
apiRouter.put("/section/:id", (req, res) => {
  const id = req.params.id;
  const allowed = [
    "heading",
    "highlighted_word",
    "text",
    "image",
    "button_text",
    "button_url",
    "layout",
    "position",
    "is_visible",
    "meta",
  ];
  const updates = {};
  for (const f of allowed) {
    if (req.body[f] !== undefined) updates[f] = req.body[f];
  }

  // Pola opcjonalne (secondary_text, button2_text, button2_url, meta_description)
  // są pakowane do kolumny meta jako JSON
  const optionalFields = ["secondary_text", "button2_text", "button2_url", "meta_description"];
  const hasOptional = optionalFields.some((f) => req.body[f] !== undefined);
  if (hasOptional) {
    const existing = db.prepare("SELECT meta FROM sections WHERE id = ?").get(id);
    let metaObj = {};
    try { metaObj = JSON.parse(existing?.meta || "{}"); } catch {}
    for (const f of optionalFields) {
      if (req.body[f] !== undefined) metaObj[f] = req.body[f];
    }
    updates.meta = JSON.stringify(metaObj);
  }

  if (Object.keys(updates).length === 0) {
    return res.json({ message: "Nothing to update", section: db.prepare("SELECT * FROM sections WHERE id = ?").get(id) });
  }
  const setClauses = Object.keys(updates).map((k) => `${k} = ?`);
  const vals = Object.values(updates);
  db.prepare(
    `UPDATE sections SET ${setClauses.join(", ")}, updated_by = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(...vals, req.session?.userId ?? null, id);
  res.json({ message: "Section saved", section: db.prepare("SELECT * FROM sections WHERE id = ?").get(id) });
});

// Aktualizuje wiele sekcji naraz (po id) — wygodne dla editora strony
apiRouter.put("/sections/:slug", (req, res) => {
  const slug = req.params.slug;
  const page = db.prepare("SELECT id FROM pages WHERE slug = ?").get(slug);
  if (!page) return res.status(404).json({ error: "Page not found" });

  const updates = req.body?.sections ?? req.body ?? {};
  // updates może być tablicą [{id, ...fields}] lub obiektem {sectionKey: {id, ...fields}}
  const list = Array.isArray(updates) ? updates : Object.values(updates);

  const updateSection = db.prepare(
    `UPDATE sections SET heading = ?, highlighted_word = ?, text = ?, button_text = ?, button_url = ?, image = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?`
  );
  const updateComponent = db.prepare(
    `UPDATE components SET value = ?, label = ?, title = ?, text = ?, icon = ?, link_url = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?`
  );

  db.exec("BEGIN");
  try {
    for (const item of list) {
      if (!item.id) continue;
      // Sekcja
      if (item.heading !== undefined) {
        updateSection.run(
          item.heading ?? null,
          item.highlighted_word ?? null,
          item.text ?? null,
          item.button_text ?? null,
          item.button_url ?? null,
          item.image ?? null,
          req.session?.userId ?? null,
          item.id
        );
      }
      // Komponenty wewnątrz sekcji
      if (Array.isArray(item.components)) {
        for (const c of item.components) {
          if (!c.id) continue;
          updateComponent.run(
            c.value ?? null,
            c.label ?? null,
            c.title ?? null,
            c.text ?? null,
            c.icon ?? null,
            c.link_url ?? null,
            req.session?.userId ?? null,
            c.id
          );
        }
      }
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  res.json({ message: "Sections saved", sections: getSectionsForPage(slug) });
});

// ----- Components (pojedynczy) -----
apiRouter.put("/component/:id", (req, res) => {
  const id = req.params.id;
  const allowed = ["title", "text", "icon", "image", "value", "label", "link_url", "price", "duration_days", "position", "is_visible"];
  const updates = {};
  for (const f of allowed) {
    if (req.body[f] !== undefined) updates[f] = req.body[f];
  }
  if (Object.keys(updates).length === 0) {
    return res.json({ message: "Nothing to update", component: db.prepare("SELECT * FROM components WHERE id = ?").get(id) });
  }
  const setClauses = Object.keys(updates).map((k) => `${k} = ?`);
  const vals = Object.values(updates);
  db.prepare(
    `UPDATE components SET ${setClauses.join(", ")}, updated_by = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(...vals, req.session?.userId ?? null, id);
  res.json({ message: "Component saved", component: db.prepare("SELECT * FROM components WHERE id = ?").get(id) });
});

// ----- Contact messages -----
apiRouter.get("/messages", (_req, res) => {
  const rows = db
    .prepare(
      `SELECT id, name, phone, email, trip, message, is_read, created_at
       FROM contact_messages ORDER BY created_at DESC, id DESC`
    )
    .all();
  res.json(rows);
});

apiRouter.patch("/messages/:id/read", (req, res) => {
  db.prepare("UPDATE contact_messages SET is_read = ? WHERE id = ?").run(
    req.body?.is_read ? 1 : 0,
    req.params.id
  );
  res.json({ message: "Updated" });
});

apiRouter.delete("/messages/:id", (req, res) => {
  db.prepare("DELETE FROM contact_messages WHERE id = ?").run(req.params.id);
  res.json({ message: "Deleted" });
});

// ----- Newsletter subscribers -----
apiRouter.get("/subscribers", (_req, res) => {
  const rows = db
    .prepare("SELECT id, email, created_at FROM newsletter_subscribers ORDER BY created_at DESC")
    .all();
  res.json(rows);
});

apiRouter.delete("/subscribers/:id", (req, res) => {
  db.prepare("DELETE FROM newsletter_subscribers WHERE id = ?").run(req.params.id);
  res.json({ message: "Deleted" });
});

// ----- Dashboard stats -----
apiRouter.get("/stats", (_req, res) => {
  const count = (table) =>
    db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
  res.json({
    posts: count("posts"),
    published_posts: db.prepare("SELECT COUNT(*) AS n FROM posts WHERE is_published = 1").get().n,
    drafts: db.prepare("SELECT COUNT(*) AS n FROM posts WHERE is_published = 0").get().n,
    pages: count("pages"),
    messages: count("contact_messages"),
    unread_messages: db.prepare("SELECT COUNT(*) AS n FROM contact_messages WHERE is_read = 0").get().n,
    subscribers: count("newsletter_subscribers"),
    media: count("media"),
  });
});

// ----- Home editor -----
// Płaskie pola formularza → mapowanie na sekcję hero (position=100, layout=full)
// GET zwraca aktualne wartości (do prefill formularza w panelu)
apiRouter.get("/home", (_req, res) => {
  const page = db.prepare("SELECT id FROM pages WHERE slug = 'home'").get();
  if (!page) return res.status(404).json({ error: "Home page not found" });
  const hero = db
    .prepare(
      `SELECT * FROM sections WHERE page_id = ? AND position = 100 AND layout = 'full' LIMIT 1`
    )
    .get(page.id);
  res.json({
    hero_title: hero?.heading ?? "",
    hero_subtitle: hero?.text ?? "",
    cta_label: hero?.button_text ?? "",
    cta_link: hero?.button_url ?? "",
    hero_image: hero?.image ?? "",
  });
});

// PUT — aktualizuje sekcję hero płaskimi polami z formularza
apiRouter.put("/home", (req, res) => {
  const page = db.prepare("SELECT id FROM pages WHERE slug = 'home'").get();
  if (!page) return res.status(404).json({ error: "Home page not found" });
  const hero = db
    .prepare(
      `SELECT id FROM sections WHERE page_id = ? AND position = 100 AND layout = 'full' LIMIT 1`
    )
    .get(page.id);
  if (!hero) return res.status(404).json({ error: "Hero section not found" });

  const b = req.body ?? {};
  const updates = {};
  if (b.hero_title !== undefined) updates.heading = b.hero_title;
  if (b.hero_subtitle !== undefined) updates.text = b.hero_subtitle;
  if (b.cta_label !== undefined) updates.button_text = b.cta_label;
  if (b.cta_link !== undefined) updates.button_url = b.cta_link;
  if (b.hero_image !== undefined) updates.image = b.hero_image;

  if (Object.keys(updates).length === 0) {
    return res.json({ message: "Nothing to update" });
  }
  const setClauses = Object.keys(updates).map((k) => `${k} = ?`);
  db.prepare(
    `UPDATE sections SET ${setClauses.join(", ")}, updated_by = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(...Object.values(updates), req.session?.userId ?? null, hero.id);
  logActivity({ userId: req.session?.userId, userEmail: req.session?.email, action: "home_updated", entityType: "section", entityId: hero.id, entityTitle: "Hero" });
  res.json({ message: "Home saved" });
});

// ----- Posts CRUD -----
// GET /api/posts — lista (już zdefiniowana wyżej, tu zostawiam dla jasności)
apiRouter.get("/posts/list", (_req, res) => {
  const rows = db
    .prepare(
      `SELECT p.id, p.title, p.slug, p.author, p.image, p.excerpt, p.published_at, p.is_published, p.updated_at,
              pc.name AS category
       FROM posts p
       LEFT JOIN post_categories pc ON pc.id = p.category_id
       ORDER BY p.published_at DESC, p.id DESC`
    )
    .all();
  res.json(rows.map((r) => ({ ...r, is_published: Boolean(r.is_published) })));
});

apiRouter.get("/posts/:id", (req, res) => {
  const post = db.prepare("SELECT * FROM posts WHERE id = ?").get(req.params.id);
  if (!post) return res.status(404).json({ error: "Post not found" });
  return res.json({ ...post, is_published: Boolean(post.is_published) });
});

const slugify = (s) =>
  String(s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ł/g, "l")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

apiRouter.post("/posts", (req, res) => {
  const b = req.body ?? {};
  if (!b.title) return res.status(400).json({ error: "Title is required" });
  const slug = b.slug || slugify(b.title);
  // Ensure unique slug
  const existing = db.prepare("SELECT id FROM posts WHERE slug = ?").get(slug);
  if (existing) return res.status(409).json({ error: "Slug already exists" });
  // Map "status" from EditorShell (Published/Draft/Scheduled) → is_published
  let isPublished = b.is_published ? 1 : 0;
  if (b.status === "Published") isPublished = 1;
  if (b.status === "Draft" || b.status === "Scheduled") isPublished = 0;
  // publish_at (datetime-local "2024-01-01T10:00") → published_at ("2024-01-01 10:00:00")
  const publishedAt = b.publish_at
    ? String(b.publish_at).replace("T", " ").slice(0, 16) + ":00"
    : b.published_at || new Date().toISOString().slice(0, 19).replace("T", " ");
  const info = db
    .prepare(
      `INSERT INTO posts (title, slug, author, category_id, image, body, excerpt, button_text, button_url, published_at, is_published, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      b.title,
      slug,
      b.author || "Administrator",
      b.category_id || null,
      b.image || null,
      b.body || "",
      b.excerpt || "",
      b.button_text || null,
      b.button_url || null,
      publishedAt,
      isPublished,
      req.session?.userId ?? null,
      req.session?.userId ?? null
    );
  logActivity({ userId: req.session?.userId, userEmail: req.session?.email, action: "post_created", entityType: "post", entityId: info.lastInsertRowid, entityTitle: b.title });
  res.json({ message: "Post created", id: info.lastInsertRowid, slug, redirect: "/pages/blog" });
});

apiRouter.put("/posts/:id", (req, res) => {
  const id = req.params.id;
  const existing = db.prepare("SELECT * FROM posts WHERE id = ?").get(id);
  if (!existing) return res.status(404).json({ error: "Post not found" });
  const b = req.body ?? {};
  const allowed = [
    "title",
    "slug",
    "author",
    "category_id",
    "image",
    "body",
    "excerpt",
    "button_text",
    "button_url",
    "published_at",
    "is_published",
  ];
  const updates = {};
  for (const f of allowed) {
    if (b[f] !== undefined) {
      if (f === "is_published") updates[f] = b[f] ? 1 : 0;
      else if (f === "slug" && b[f]) updates[f] = slugify(b[f]);
      else updates[f] = b[f];
    }
  }
  // Map "status" from EditorShell → is_published
  if (b.status !== undefined) {
    if (b.status === "Published") updates.is_published = 1;
    else if (b.status === "Draft" || b.status === "Scheduled") updates.is_published = 0;
  }
  // publish_at (datetime-local) → published_at
  if (b.publish_at) {
    updates.published_at = String(b.publish_at).replace("T", " ").slice(0, 16) + ":00";
  }
  if (Object.keys(updates).length === 0) {
    return res.json({ message: "Nothing to update" });
  }
  // Sprawdź unikalność sluga jeśli zmieniany
  if (updates.slug && updates.slug !== existing.slug) {
    const conflict = db.prepare("SELECT id FROM posts WHERE slug = ? AND id != ?").get(updates.slug, id);
    if (conflict) return res.status(409).json({ error: "Slug already exists" });
  }
  const setClauses = Object.keys(updates).map((k) => `${k} = ?`);
  db.prepare(
    `UPDATE posts SET ${setClauses.join(", ")}, updated_by = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(...Object.values(updates), req.session?.userId ?? null, id);
  res.json({ message: "Post saved" });
});

apiRouter.delete("/posts/:id", (req, res) => {
  const p = db.prepare("SELECT title FROM posts WHERE id = ?").get(req.params.id);
  db.prepare("DELETE FROM posts WHERE id = ?").run(req.params.id);
  res.json({ message: "Post deleted" });
});

// ----- Post categories -----
apiRouter.get("/post-categories", (_req, res) => {
  res.json(db.prepare("SELECT id, name, slug FROM post_categories ORDER BY name").all());
});

// ----- Menu items CRUD -----
// GET /api/page-links — lista dostępnych stron dla dropdown w menu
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
  // Dodaj custom pages (modularne)
  const customPages = db
    .prepare("SELECT title, slug FROM pages WHERE slug NOT IN ('home','about','services','packages','gallery','blog','contact') AND is_published = 1 ORDER BY title")
    .all();
  for (const p of customPages) {
    links.push({ label: `${p.title} (custom)`, url: `/page/${p.slug}` });
  }
  // Dodaj static pages
  const staticPages = db
    .prepare("SELECT title, slug FROM pages WHERE is_published = 1 AND slug NOT IN ('home','about','services','packages','gallery','blog','contact') AND id NOT IN (SELECT id FROM pages WHERE slug NOT IN ('home','about','services','packages','gallery','blog','contact'))")
    .all();
  // (już dodane wyżej jako custom)
  res.json(links);
});

apiRouter.post("/menu/items", (req, res) => {
  const b = req.body ?? {};
  if (!b.label || !b.target_url) {
    return res.status(400).json({ error: "label and target_url are required" });
  }
  const menu = b.menu || "header";
  const position = b.position ?? db
    .prepare("SELECT COALESCE(MAX(position), 0) + 100 AS p FROM menu_items WHERE menu = ?")
    .get(menu).p;
  const info = db
    .prepare(
      `INSERT INTO menu_items (menu, label, target_url, position, is_visible, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(menu, b.label, b.target_url, position, b.is_visible === false ? 0 : 1, req.session?.userId ?? null, req.session?.userId ?? null);
  logActivity({ userId: req.session?.userId, userEmail: req.session?.email, action: "menu_created", entityType: "menu_item", entityId: info.lastInsertRowid, entityTitle: b.label });
  res.json({ message: "Menu item created", id: info.lastInsertRowid });
});

apiRouter.put("/menu/items/:id", (req, res) => {
  const id = req.params.id;
  const existing = db.prepare("SELECT * FROM menu_items WHERE id = ?").get(id);
  if (!existing) return res.status(404).json({ error: "Menu item not found" });
  const b = req.body ?? {};
  const allowed = ["menu", "label", "target_url", "position", "is_visible"];
  const updates = {};
  for (const f of allowed) {
    if (b[f] !== undefined) {
      if (f === "is_visible") updates[f] = b[f] ? 1 : 0;
      else updates[f] = b[f];
    }
  }
  if (Object.keys(updates).length === 0) return res.json({ message: "Nothing to update" });
  const setClauses = Object.keys(updates).map((k) => `${k} = ?`);
  db.prepare(
    `UPDATE menu_items SET ${setClauses.join(", ")}, updated_by = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(...Object.values(updates), req.session?.userId ?? null, id);
  res.json({ message: "Menu item saved" });
});

apiRouter.delete("/menu/items/:id", (req, res) => {
  db.prepare("DELETE FROM menu_items WHERE id = ?").run(req.params.id);
  res.json({ message: "Menu item deleted" });
});

// Reorder — przyjmuje { menu: 'header'|'footer', ids: [3, 1, 2] } w kolejności
apiRouter.put("/menu/reorder", (req, res) => {
  try {
    const { menu, ids } = req.body ?? {};
    if (!menu || !Array.isArray(ids)) {
      return res.status(400).json({ error: "menu and ids[] are required" });
    }
    const upd = db.prepare("UPDATE menu_items SET position = ?, updated_at = datetime('now') WHERE id = ? AND menu = ?");
    // Manual transaction (node:sqlite doesn't have db.transaction natively)
    db.exec("BEGIN");
    try {
      ids.forEach((id, i) => upd.run((i + 1) * 10, id, menu));
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
    res.json({ message: "Menu reordered" });
  } catch (err) {
    console.error("Menu reorder error:", err);
    res.status(500).json({ error: err.message || "Reorder failed" });
  }
});

// ----- Static pages CRUD (/p/:slug) -----
apiRouter.get("/static-pages", (_req, res) => {
  const rows = db
    .prepare(
      `SELECT id, title, slug, description, is_published, updated_at FROM pages WHERE slug NOT IN ('home','about','services','packages','gallery','blog','contact') ORDER BY id`
    )
    .all();
  res.json(rows.map((r) => ({ ...r, is_published: Boolean(r.is_published) })));
});

apiRouter.post("/static-pages", (req, res) => {
  const b = req.body ?? {};
  if (!b.title) return res.status(400).json({ error: "Title is required" });
  const slug = b.slug || slugify(b.title);
  const existing = db.prepare("SELECT id FROM pages WHERE slug = ?").get(slug);
  if (existing) return res.status(409).json({ error: "Slug already exists" });
  const info = db
    .prepare(
      `INSERT INTO pages (title, slug, description, is_published, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(b.title, slug, b.description || "", b.is_published === false ? 0 : 1, req.session?.userId ?? null, req.session?.userId ?? null);
  logActivity({ userId: req.session?.userId, userEmail: req.session?.email, action: "page_created", entityType: "page", entityId: info.lastInsertRowid, entityTitle: b.title });
  res.json({ message: "Page created", id: info.lastInsertRowid, slug, redirect: "/static-pages" });
});

apiRouter.put("/static-pages/:id", (req, res) => {
  const id = req.params.id;
  const existing = db.prepare("SELECT * FROM pages WHERE id = ?").get(id);
  if (!existing) return res.status(404).json({ error: "Page not found" });
  const b = req.body ?? {};
  const allowed = ["title", "slug", "description", "banner_image", "is_published"];
  const updates = {};
  for (const f of allowed) {
    if (b[f] !== undefined) {
      if (f === "is_published") updates[f] = b[f] ? 1 : 0;
      else if (f === "slug" && b[f]) updates[f] = slugify(b[f]);
      else updates[f] = b[f];
    }
  }
  if (Object.keys(updates).length === 0) return res.json({ message: "Nothing to update" });
  if (updates.slug && updates.slug !== existing.slug) {
    const conflict = db.prepare("SELECT id FROM pages WHERE slug = ? AND id != ?").get(updates.slug, id);
    if (conflict) return res.status(409).json({ error: "Slug already exists" });
  }
  const setClauses = Object.keys(updates).map((k) => `${k} = ?`);
  db.prepare(
    `UPDATE pages SET ${setClauses.join(", ")}, updated_by = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(...Object.values(updates), req.session?.userId ?? null, id);
  res.json({ message: "Page saved" });
});

apiRouter.delete("/static-pages/:id", (req, res) => {
  // Nie pozwól usunąć stron systemowych
  const page = db.prepare("SELECT slug FROM pages WHERE id = ?").get(req.params.id);
  if (!page) return res.status(404).json({ error: "Page not found" });
  if (["home", "about", "services", "packages", "gallery", "blog", "contact"].includes(page.slug)) {
    return res.status(400).json({ error: "Cannot delete system page" });
  }
  db.prepare("DELETE FROM pages WHERE id = ?").run(req.params.id);
  res.json({ message: "Page deleted" });
});

// ----- Media -----
apiRouter.get("/media", (_req, res) => {
  const rows = db
    .prepare(
      `SELECT id, filename, original_name, mime_type, size, alt, created_at FROM media ORDER BY created_at DESC, id DESC`
    )
    .all();
  res.json(rows.map((r) => ({ ...r, url: `/uploads/${r.filename}` })));
});

apiRouter.post("/media", upload.single("file"), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "No file uploaded" });
  const info = db
    .prepare(
      `INSERT INTO media (filename, original_name, mime_type, size, alt, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.file.filename,
      req.file.originalname,
      req.file.mimetype,
      req.file.size,
      req.body.alt || "",
      req.session?.userId ?? null
    );
  res.json({
    message: "File uploaded",
    id: info.lastInsertRowid,
    filename: req.file.filename,
    url: `/uploads/${req.file.filename}`,
  });
});

apiRouter.delete("/media/:id", (req, res) => {
  const m = db.prepare("SELECT filename FROM media WHERE id = ?").get(req.params.id);
  if (!m) return res.status(404).json({ error: "Media not found" });
  db.prepare("DELETE FROM media WHERE id = ?").run(req.params.id);
  res.json({ message: "Media deleted" });
});

// ----- Section full (section + components by category) -----
// GET /api/sections/:slug/full — zwraca sekcje dla strony z komponentami pogrupowanymi po kategorii
apiRouter.get("/sections/:slug/full", (req, res) => {
  const sections = getSectionsForPage(req.params.slug);
  // Dla każdej sekcji dodaj komponenty pogrupowane po kategorii
  const result = sections.map((s) => ({
    ...s,
    componentsByCategory: s.components.reduce((acc, c) => {
      const cat = c.category;
      if (!acc[cat]) acc[cat] = [];
      acc[cat].push(c);
      return acc;
    }, {}),
  }));
  res.json(result);
});

// GET /api/section/:id/full — pojedyncza sekcja z komponentami + unpacked meta fields
apiRouter.get("/section/:id/full", (req, res) => {
  const s = db.prepare("SELECT * FROM sections WHERE id = ?").get(req.params.id);
  if (!s) return res.status(404).json({ error: "Section not found" });
  // Unpack meta JSON
  let metaObj = {};
  try { metaObj = JSON.parse(s.meta || "{}"); } catch {}
  const components = db
    .prepare(
      `SELECT c.*, cc.name AS category_name
       FROM components c
       JOIN component_categories cc ON cc.id = c.category_id
       WHERE c.section_id = ?
       ORDER BY c.position, c.id`
    )
    .all(req.params.id);
  res.json({
    ...s,
    ...metaObj, // unpack optional fields (secondary_text, button2_text, etc.)
    is_visible: Boolean(s.is_visible),
    components: components.map((c) => ({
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
    })),
  });
});

// ----- Component CRUD -----
// POST /api/components — utwórz komponent (w sekcji, o kategorii)
apiRouter.post("/components", (req, res) => {
  const b = req.body ?? {};
  if (!b.section_id || !b.category_id) {
    return res.status(400).json({ error: "section_id and category_id are required" });
  }
  // Limit 16 kafelków na typ (kategoria) w sekcji
  const count = db
    .prepare("SELECT COUNT(*) AS n FROM components WHERE section_id = ? AND category_id = ?")
    .get(b.section_id, b.category_id).n;
  if (count >= 16) {
    return res.status(400).json({ error: "Limit of 16 tiles per type reached" });
  }
  // Pozycja: max + 10 (auto-renumeracja co 10)
  const maxPos = db
    .prepare("SELECT COALESCE(MAX(position), 0) AS p FROM components WHERE section_id = ? AND category_id = ?")
    .get(b.section_id, b.category_id).p;
  const position = b.position ?? (maxPos + 10);
  const cols = ["section_id", "category_id", "position", "is_visible", "created_by", "updated_by"];
  const vals = [b.section_id, b.category_id, position, b.is_visible === false ? 0 : 1, req.session?.userId ?? null, req.session?.userId ?? null];
  const allowedFields = ["title", "text", "icon", "image", "value", "label", "link_url", "price", "duration_days", "meta"];
  for (const f of allowedFields) {
    if (b[f] !== undefined) { cols.push(f); vals.push(b[f]); }
  }
  const placeholders = cols.map(() => "?").join(", ");
  const info = db.prepare(`INSERT INTO components (${cols.join(", ")}) VALUES (${placeholders})`).run(...vals);
  logActivity({ userId: req.session?.userId, userEmail: req.session?.email, action: "component_created", entityType: "component", entityId: info.lastInsertRowid, entityTitle: b.title || b.label || "", detail: `Created tile in section ${b.section_id}` });
  res.json({ message: "Component created", id: info.lastInsertRowid });
});

// PUT /api/components/:id — aktualizuj komponent
apiRouter.put("/components/:id", (req, res) => {
  const id = req.params.id;
  const existing = db.prepare("SELECT * FROM components WHERE id = ?").get(id);
  if (!existing) return res.status(404).json({ error: "Component not found" });
  const b = req.body ?? {};
  const allowed = ["title", "text", "icon", "image", "value", "label", "link_url", "price", "duration_days", "meta", "position", "is_visible"];
  const updates = {};
  for (const f of allowed) {
    if (b[f] !== undefined) {
      if (f === "is_visible") updates[f] = b[f] ? 1 : 0;
      else updates[f] = b[f];
    }
  }
  if (Object.keys(updates).length === 0) return res.json({ message: "Nothing to update" });
  const setClauses = Object.keys(updates).map((k) => `${k} = ?`);
  db.prepare(
    `UPDATE components SET ${setClauses.join(", ")}, updated_by = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(...Object.values(updates), req.session?.userId ?? null, id);
  logActivity({ userId: req.session?.userId, userEmail: req.session?.email, action: "component_updated", entityType: "component", entityId: Number(id), entityTitle: updates.title || existing.title || "" });
  res.json({ message: "Component saved" });
});

// DELETE /api/components/:id — usuń komponent
apiRouter.delete("/components/:id", (req, res) => {
  const c = db.prepare("SELECT title FROM components WHERE id = ?").get(req.params.id);
  if (!c) return res.status(404).json({ error: "Component not found" });
  db.prepare("DELETE FROM components WHERE id = ?").run(req.params.id);
  logActivity({ userId: req.session?.userId, userEmail: req.session?.email, action: "component_deleted", entityType: "component", entityId: Number(req.params.id), entityTitle: c.title || "" });
  res.json({ message: "Component deleted" });
});

// PUT /api/components/reorder — zmiana kolejności { section_id, category_id, ids: [3,1,2] }
// Auto-renumeracja co 10
apiRouter.put("/components/reorder", (req, res) => {
  const { section_id, category_id, ids } = req.body ?? {};
  if (!section_id || !category_id || !Array.isArray(ids)) {
    return res.status(400).json({ error: "section_id, category_id and ids[] are required" });
  }
  const upd = db.prepare("UPDATE components SET position = ?, updated_at = datetime('now') WHERE id = ? AND section_id = ? AND category_id = ?");
  db.exec("BEGIN");
  try {
    ids.forEach((id, i) => upd.run((i + 1) * 10, id, section_id, category_id));
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  res.json({ message: "Components reordered" });
});

// ----- Component categories -----
apiRouter.get("/component-categories", (_req, res) => {
  res.json(db.prepare("SELECT id, name FROM component_categories ORDER BY name").all());
});

// ----- Section CRUD (modularne strony) -----
// GET /api/pages/:slug/sections — lista wszystkich sekcji na stronie (z komponentami)
apiRouter.get("/pages/:slug/sections", (req, res) => {
  const page = db.prepare("SELECT id, title, slug FROM pages WHERE slug = ?").get(req.params.slug);
  if (!page) return res.status(404).json({ error: "Page not found" });
  const sections = db
    .prepare(
      `SELECT s.*, sc.name AS category_name
       FROM sections s
       JOIN section_categories sc ON sc.id = s.category_id
       WHERE s.page_id = ?
       ORDER BY s.position, s.id`
    )
    .all(page.id);
  const result = sections.map((s) => ({
    ...s,
    is_visible: Boolean(s.is_visible),
    category: s.category_name,
    components: db
      .prepare(
        `SELECT c.*, cc.name AS category_name
         FROM components c
         JOIN component_categories cc ON cc.id = c.category_id
         WHERE c.section_id = ?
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
        is_visible: Boolean(c.is_visible),
      })),
  }));
  res.json({ page, sections: result });
});

// POST /api/sections — utwórz nową sekcję na stronie
apiRouter.post("/sections", (req, res) => {
  const b = req.body ?? {};
  if (!b.page_id) return res.status(400).json({ error: "page_id is required" });
  // Domyślna kategoria: content (id=1)
  const catId = b.category_id ?? db.prepare("SELECT id FROM section_categories WHERE name = 'content'").get()?.id ?? 1;
  const maxPos = db.prepare("SELECT COALESCE(MAX(position), 0) + 100 AS p FROM sections WHERE page_id = ?").get(b.page_id).p;
  const cols = ["page_id", "category_id", "position", "is_visible", "created_by", "updated_by"];
  const vals = [b.page_id, catId, b.position ?? maxPos, b.is_visible === false ? 0 : 1, req.session?.userId ?? null, req.session?.userId ?? null];
  const allowedFields = ["layout", "heading", "highlighted_word", "text", "image", "button_text", "button_url"];
  for (const f of allowedFields) {
    if (b[f] !== undefined) { cols.push(f); vals.push(b[f]); }
  }
  const placeholders = cols.map(() => "?").join(", ");
  const info = db.prepare(`INSERT INTO sections (${cols.join(", ")}) VALUES (${placeholders})`).run(...vals);
  logActivity({ userId: req.session?.userId, userEmail: req.session?.email, action: "section_created", entityType: "section", entityId: info.lastInsertRowid, entityTitle: b.heading || "New section" });
  res.json({ message: "Section created", id: info.lastInsertRowid, redirect: `/pages/section/${info.lastInsertRowid}` });
});

// DELETE /api/section/:id — usuń sekcję ( cascade — usuwa też komponenty)
apiRouter.delete("/section/:id", (req, res) => {
  const s = db.prepare("SELECT heading FROM sections WHERE id = ?").get(req.params.id);
  if (!s) return res.status(404).json({ error: "Section not found" });
  db.prepare("DELETE FROM sections WHERE id = ?").run(req.params.id);
  logActivity({ userId: req.session?.userId, userEmail: req.session?.email, action: "section_deleted", entityType: "section", entityId: Number(req.params.id), entityTitle: s.heading || "" });
  res.json({ message: "Section deleted" });
});

// PUT /api/pages/:slug/sections/reorder — reorder sekcji { ids: [3,1,2] }
apiRouter.put("/pages/:slug/sections/reorder", (req, res) => {
  const page = db.prepare("SELECT id FROM pages WHERE slug = ?").get(req.params.slug);
  if (!page) return res.status(404).json({ error: "Page not found" });
  const { ids } = req.body ?? {};
  if (!Array.isArray(ids)) return res.status(400).json({ error: "ids[] is required" });
  const upd = db.prepare("UPDATE sections SET position = ?, updated_at = datetime('now') WHERE id = ? AND page_id = ?");
  db.exec("BEGIN");
  try {
    ids.forEach((id, i) => upd.run((i + 1) * 100, id, page.id));
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  res.json({ message: "Sections reordered" });
});

// ----- Custom pages CRUD (strony z sekcjami, nie tylko static) -----
// GET /api/pages/all — wszystkie strony (system + custom)
apiRouter.get("/pages/all", (_req, res) => {
  const rows = db
    .prepare(
      `SELECT p.id, p.title, p.slug, p.is_published, p.updated_at,
              (SELECT COUNT(*) FROM sections s WHERE s.page_id = p.id) AS section_count
       FROM pages p ORDER BY p.id`
    )
    .all();
  res.json(rows.map((r) => ({ ...r, is_published: Boolean(r.is_published) })));
});

// POST /api/pages — utwórz nową stronę (z pustymi sekcjami, do uzupełnienia w page builder)
apiRouter.post("/pages", (req, res) => {
  const b = req.body ?? {};
  if (!b.title) return res.status(400).json({ error: "Title is required" });
  const slug = b.slug || slugify(b.title);
  const existing = db.prepare("SELECT id FROM pages WHERE slug = ?").get(slug);
  if (existing) return res.status(409).json({ error: "Slug already exists" });
  const info = db
    .prepare(
      `INSERT INTO pages (title, slug, description, is_published, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(b.title, slug, b.description || "", b.is_published === false ? 0 : 1, req.session?.userId ?? null, req.session?.userId ?? null);
  // Jeśli strona ma być modularna (z sections), utwórz pierwszą pustą sekcję
  if (b.create_section !== false) {
    const catId = db.prepare("SELECT id FROM section_categories WHERE name = 'content'").get()?.id ?? 1;
    db.prepare(
      `INSERT INTO sections (page_id, category_id, layout, heading, position, is_visible, created_by, updated_by)
       VALUES (?, ?, 'full', ?, 100, 1, ?, ?)`
    ).run(info.lastInsertRowid, catId, b.title, req.session?.userId ?? null, req.session?.userId ?? null);
  }
  logActivity({ userId: req.session?.userId, userEmail: req.session?.email, action: "page_created", entityType: "page", entityId: info.lastInsertRowid, entityTitle: b.title });
  res.json({ message: "Page created", id: info.lastInsertRowid, slug, redirect: `/pages/edit/${slug}` });
});

// ----- Activity log -----
apiRouter.get("/activity", (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 50, 200);
  res.json(getActivity(limit));
});

// ----- Password reset (demo mode — token shown in response, no email) -----
apiRouter.post("/auth/forgot", (req, res) => {
  const { email } = req.body ?? {};
  if (!email) return res.status(400).json({ error: "Email is required" });
  const user = db.prepare("SELECT id, email, display_name FROM users WHERE email = ?").get(email);
  if (!user) {
    return res.json({ message: "If that email exists, a reset token has been generated.", token: null });
  }
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString().slice(0, 19).replace("T", " ");
  db.prepare(
    `INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)`
  ).run(user.id, tokenHash, expiresAt);
  logActivity({ userId: user.id, userEmail: user.email, action: "password_reset_requested", entityType: "user", entityId: user.id, entityTitle: user.email });
  res.json({
    message: "Reset token generated (demo mode — in production this would be emailed).",
    token,
    reset_url: `/reset/${token}`,
    expires_at: expiresAt,
  });
});

// POST /api/auth/reset — reset hasła z tokenem
apiRouter.post("/auth/reset", (req, res) => {
  const { token, password } = req.body ?? {};
  if (!token || !password) return res.status(400).json({ error: "token and password are required" });
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const reset = db.prepare("SELECT * FROM password_resets WHERE token_hash = ? AND used_at IS NULL AND expires_at > datetime('now')").get(tokenHash);
  if (!reset) return res.status(400).json({ error: "Invalid or expired token" });
  const hash = bcrypt.hashSync(password, 10);
  db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hash, reset.user_id);
  db.prepare("UPDATE password_resets SET used_at = datetime('now') WHERE id = ?").run(reset.id);
  logActivity({ userId: reset.user_id, action: "password_reset_completed", entityType: "user", entityId: reset.user_id });
  res.json({ message: "Password reset successfully", redirect: "/login" });
});
