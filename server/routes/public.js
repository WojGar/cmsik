// Public routes — renderuje stronę główną z bazy
import { Router } from "express";
import { db, getSettings, getMenu, getSectionsForPage, getRecentPosts, logActivity } from "../db.js";

export const publicRouter = Router();

// Home page — render EJS z bazy
publicRouter.get("/", (req, res) => {
  const settings = getSettings();
  const menu = getMenu();
  const sections = getSectionsForPage("home");

  // Rozdziel sekcje wg pozycji (bezpieczne fallbacki)
  const findSection = (predicate, fallback = null) =>
    sections.find(predicate) ?? fallback ?? {
      heading: "",
      highlighted_word: "",
      text: "",
      image: "",
      button_text: "",
      button_url: "",
      components: [],
    };

  const hero = findSection((s) => s.layout === "full" && s.position === 100, sections[0]);
  const about = findSection((s) => s.layout === "image_left");
  const servicesSection = findSection(
    (s) => s.position === 300 && (s.category === "content" || s.layout === "full")
  );
  const blogSection = findSection((s) => s.category === "latest_posts");
  const contactSection = findSection((s) => s.category === "contact_form");
  const recentPosts = getRecentPosts(3);

  // Liczniki i usługi z komponentów
  const counters = about?.components?.filter((c) => c.category === "counter") ?? [];
  const services = servicesSection?.components?.filter((c) => c.category === "service") ?? [];

  // Aktywny element menu
  const currentPath = req.path === "/" ? "/" : req.path;
  const enhance = (items) =>
    items.map((it) => ({
      ...it,
      is_active:
        it.target_url === "#home" && currentPath === "/"
          ? true
          : it.target_url !== "#home" && currentPath === it.target_url,
    }));

  res.render("public/index", {
    settings,
    menu: { header: enhance(menu.header), footer: enhance(menu.footer) },
    hero,
    about,
    counters,
    servicesSection,
    services,
    blogSection,
    contactSection,
    recentPosts,
    currentPath,
    // funkcja pomocnicza do etykiet dat
    formatDate: (s) => {
      if (!s) return "";
      const d = new Date(s.replace(" ", "T"));
      return d.toLocaleDateString("en-US", {
        day: "numeric",
        month: "long",
        year: "numeric",
      });
    },
  });
});

// Lista postów — /blog i /blog.html (oba renderowane z bazy)
const renderBlogList = (req, res) => {
  const settings = getSettings();
  const menu = getMenu();
  const posts = db
    .prepare(
      `SELECT p.id, p.title, p.slug, p.author, p.image, p.excerpt, p.published_at,
              pc.name AS category
       FROM posts p
       LEFT JOIN post_categories pc ON pc.id = p.category_id
       WHERE p.is_published = 1
       ORDER BY p.published_at DESC, p.id DESC`
    )
    .all();
  const currentPath = "/blog.html";
  res.render("public/blog", {
    settings,
    menu: {
      header: menu.header.map((it) => ({ ...it, is_active: it.target_url === "/blog.html" })),
      footer: menu.footer,
    },
    posts,
    currentPath,
    formatDate: (s) => {
      if (!s) return "";
      const d = new Date(s.replace(" ", "T"));
      return d.toLocaleDateString("en-US", {
        day: "numeric",
        month: "long",
        year: "numeric",
      });
    },
  });
};
publicRouter.get("/blog", renderBlogList);
publicRouter.get("/blog.html", renderBlogList);

// Helper: znajdź sekcję na stronie po slug + jej komponenty
const getSectionWithComponents = (pageSlug, layoutFilter = null) => {
  const page = db.prepare("SELECT id FROM pages WHERE slug = ?").get(pageSlug);
  if (!page) return null;
  let section = db
    .prepare(
      `SELECT s.* FROM sections s WHERE s.page_id = ? AND s.is_visible = 1 ${layoutFilter ? "AND s.layout = ?" : ""} ORDER BY s.position LIMIT 1`
    )
    .get(page.id, ...(layoutFilter ? [layoutFilter] : []));
  if (!section) {
    section = db.prepare("SELECT * FROM sections WHERE page_id = ? AND is_visible = 1 ORDER BY position LIMIT 1").get(page.id);
  }
  if (!section) return null;
  const components = db
    .prepare(
      `SELECT c.*, cc.name AS category_name
       FROM components c
       JOIN component_categories cc ON cc.id = c.category_id
       WHERE c.section_id = ? AND c.is_visible = 1
       ORDER BY c.position, c.id`
    )
    .all(section.id)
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
    }));
  return { ...section, components };
};

// About landing page — renderuje współdzieloną sekcję About (z home page) + dodatkowe sekcje modularne
const renderAbout = (req, res) => {
  const settings = getSettings();
  const menu = getMenu();
  // 1. Współdzielona sekcja About z home (id=2 — rekord współdzielony)
  const sharedAbout = db.prepare("SELECT * FROM sections WHERE id = 2").get();
  // 2. Wszystkie sekcje z About page (page_id=2)
  const page = db.prepare("SELECT id FROM pages WHERE slug = 'about'").get();
  const extraSections = page
    ? db
        .prepare(
          `SELECT s.*, sc.name AS category_name
           FROM sections s
           JOIN section_categories sc ON sc.id = s.category_id
           WHERE s.page_id = ? AND s.is_visible = 1
           ORDER BY s.position, s.id`
        )
        .all(page.id)
        .map((s) => ({
          ...s,
          category: s.category_name,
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
            })),
        }))
    : [];
  // Policz współdzieloną sekcję jako pierwszą
  const allSections = sharedAbout
    ? [
        {
          ...sharedAbout,
          category: "content",
          components: db
            .prepare(
              `SELECT c.value, c.label, c.title, c.text, c.icon, c.image, c.link_url, cc.name AS category_name
               FROM components c
               JOIN component_categories cc ON cc.id = c.category_id
               WHERE c.section_id = ? AND c.is_visible = 1
               ORDER BY c.position, c.id`
            )
            .all(sharedAbout.id)
            .map((c) => ({
              id: c.id,
              category: c.category_name,
              value: c.value ?? "",
              label: c.label ?? "",
              title: c.title ?? "",
              text: c.text ?? "",
              icon: c.icon ?? "",
              image: c.image ?? "",
              link_url: c.link_url ?? "",
            })),
        },
        ...extraSections,
      ]
    : extraSections;
  res.render("public/page", {
    settings,
    menu: {
      header: menu.header.map((it) => ({ ...it, is_active: it.target_url === "/about.html" })),
      footer: menu.footer,
    },
    page: { title: `About ${settings.site_name}`, slug: "about" },
    sections: allSections,
    currentPath: "/about.html",
  });
};
publicRouter.get("/about", renderAbout);
publicRouter.get("/about.html", renderAbout);

// Services landing page
const renderServices = (req, res) => {
  const settings = getSettings();
  const menu = getMenu();
  // Sekcja Services na home (id=3)
  const servicesSection = db.prepare("SELECT * FROM sections WHERE id = 3").get();
  if (!servicesSection) return res.status(404).send("Services section not found");
  const services = db
    .prepare(
      `SELECT c.title, c.text, c.icon FROM components c
       JOIN component_categories cc ON cc.id = c.category_id
       WHERE c.section_id = ? AND cc.name = 'service' AND c.is_visible = 1
       ORDER BY c.position`
    )
    .all(servicesSection.id);
  res.render("public/services", {
    settings,
    menu: {
      header: menu.header.map((it) => ({ ...it, is_active: it.target_url === "/services.html" })),
      footer: menu.footer,
    },
    servicesSection,
    services,
    currentPath: "/services.html",
  });
};
publicRouter.get("/services", renderServices);
publicRouter.get("/services.html", renderServices);

// Packages landing page
const renderPackages = (req, res) => {
  const settings = getSettings();
  const menu = getMenu();
  const data = getSectionWithComponents("packages");
  if (!data) return res.status(404).send("Packages page not found");
  const packages = data.components.filter((c) => c.category === "package");
  res.render("public/packages", {
    settings,
    menu: {
      header: menu.header.map((it) => ({ ...it, is_active: it.target_url === "/packages.html" })),
      footer: menu.footer,
    },
    pkgSection: data,
    packages,
    currentPath: "/packages.html",
  });
};
publicRouter.get("/packages", renderPackages);
publicRouter.get("/packages.html", renderPackages);

// Gallery landing page
const renderGallery = (req, res) => {
  const settings = getSettings();
  const menu = getMenu();
  const data = getSectionWithComponents("gallery");
  if (!data) return res.status(404).send("Gallery page not found");
  const galleryItems = data.components.filter((c) => c.category === "gallery_item");
  res.render("public/gallery", {
    settings,
    menu: {
      header: menu.header.map((it) => ({ ...it, is_active: it.target_url === "/gallery.html" })),
      footer: menu.footer,
    },
    galSection: data,
    galleryItems,
    currentPath: "/gallery.html",
  });
};
publicRouter.get("/gallery", renderGallery);
publicRouter.get("/gallery.html", renderGallery);

// Contact landing page
const renderContact = (req, res) => {
  const settings = getSettings();
  const menu = getMenu();
  const data = getSectionWithComponents("contact");
  let openingHours = [];
  try { openingHours = JSON.parse(settings.opening_hours || "[]"); } catch {}
  res.render("public/contact", {
    settings,
    menu: {
      header: menu.header.map((it) => ({ ...it, is_active: it.target_url === "/contact.html" })),
      footer: menu.footer,
    },
    contactSection: data,
    openingHours,
    currentPath: "/contact.html",
  });
};
publicRouter.get("/contact", renderContact);
publicRouter.get("/contact.html", renderContact);

// Modular page — renderuje dowolną stronę po slug z wszystkimi sekcjami
publicRouter.get("/page/:slug", (req, res) => {
  const settings = getSettings();
  const menu = getMenu();
  const page = db.prepare("SELECT * FROM pages WHERE slug = ? AND is_published = 1").get(req.params.slug);
  if (!page) return res.status(404).send("Page not found");
  const sections = db
    .prepare(
      `SELECT s.*, sc.name AS category_name
       FROM sections s
       JOIN section_categories sc ON sc.id = s.category_id
       WHERE s.page_id = ? AND s.is_visible = 1
       ORDER BY s.position, s.id`
    )
    .all(page.id)
    .map((s) => ({
      ...s,
      category: s.category_name,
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
        })),
    }));
  res.render("public/page", {
    settings,
    menu: {
      header: menu.header.map((it) => ({ ...it, is_active: it.target_url === `/page/${page.slug}` })),
      footer: menu.footer,
    },
    page,
    sections,
    currentPath: `/page/${page.slug}`,
  });
});

// Pełny wpis bloga
publicRouter.get("/post/:id", (req, res) => {
  const post = db.prepare("SELECT * FROM posts WHERE id = ? AND is_published = 1").get(
    req.params.id
  );
  if (!post) return res.status(404).send("Post not found");
  const settings = getSettings();
  const menu = getMenu();
  res.render("public/post", {
    settings,
    menu,
    post,
    currentPath: `/post/${req.params.id}`,
    formatDate: (s) => {
      if (!s) return "";
      const d = new Date(s.replace(" ", "T"));
      return d.toLocaleDateString("en-US", {
        day: "numeric",
        month: "long",
        year: "numeric",
      });
    },
  });
});

// Strony statyczne /p/:slug
publicRouter.get("/p/:slug", (req, res) => {
  const page = db
    .prepare("SELECT * FROM pages WHERE slug = ? AND is_published = 1")
    .get(req.params.slug);
  if (!page) return res.status(404).send("Page not found");
  const settings = getSettings();
  const menu = getMenu();
  res.render("public/static", { settings, menu, page, currentPath: `/p/${req.params.slug}` });
});

// Formularz kontaktowy — POST
publicRouter.post("/contact", (req, res) => {
  const { name, phone, email, country, message } = req.body ?? {};
  if (!name || !email || !message) {
    return res.status(400).json({ error: "Imię, e-mail i wiadomość są wymagane" });
  }
  db.prepare(
    `INSERT INTO contact_messages (name, phone, email, trip, message) VALUES (?, ?, ?, ?, ?)`
  ).run(name, phone ?? "", email, country ?? "", message);
  logActivity({ action: "message_received", entityType: "contact_message", entityId: info.lastInsertRowid, entityTitle: name, detail: email });
  return res.json({ message: "Thank you! We'll get back to you shortly." });
});

// Newsletter — POST
publicRouter.post("/newsletter", (req, res) => {
  const { email } = req.body ?? {};
  if (!email) return res.status(400).json({ error: "Email jest wymagany" });
  try {
    db.prepare("INSERT INTO newsletter_subscribers (email) VALUES (?)").run(email);
    return res.json({ message: "Subscribed successfully" });
  } catch (e) {
    if (String(e).includes("UNIQUE")) {
      return res.json({ message: "Already subscribed" });
    }
    return res.status(500).json({ error: "Server error" });
  }
});
