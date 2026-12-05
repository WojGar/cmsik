// Seed — tworzy dwóch adminów, domyślne ustawienia, strony, sekcje, komponenty, menu, 3 posty
import bcrypt from "bcryptjs";
import { db } from "./db.js";
import { DB_PATH } from "./db.js";

const hash = (s) => bcrypt.hashSync(s, 10);

// ---------- Users ----------
const adminId = db
  .prepare(
    `INSERT OR IGNORE INTO users (email, password_hash, display_name) VALUES (?, ?, ?)`
  )
  .run("admin@traveland.com", hash("admin123"), "Administrator").lastInsertRowid;
const editorId = db
  .prepare(
    `INSERT OR IGNORE INTO users (email, password_hash, display_name) VALUES (?, ?, ?)`
  )
  .run("editor@traveland.com", hash("editor123"), "Editor").lastInsertRowid;

// ---------- Section & component categories ----------
const cat = (name) =>
  db.prepare(`INSERT OR IGNORE INTO section_categories (name) VALUES (?)`).run(name)
    .lastInsertRowid;
const contentCat = cat("content");
const latestPostsCat = cat("latest_posts");
const contactFormCat = cat("contact_form");
const galleryCat = cat("gallery");

const ccat = (name) =>
  db.prepare(`INSERT OR IGNORE INTO component_categories (name) VALUES (?)`).run(name)
    .lastInsertRowid;
const counterCat = ccat("counter");
const serviceCat = ccat("service");
const packageCat = ccat("package");
const galleryItemCat = ccat("gallery_item");

// ---------- Settings ----------
const setSetting = (key, value, userId = adminId) =>
  db
    .prepare(
      `INSERT INTO settings (key, value, updated_by) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = datetime('now')`
    )
    .run(key, value, userId);

const settings = {
  site_name: "TraveLand",
  tagline: "Tour and Travel Agency",
  logo_url: "/assets/images/logo.svg",
  footer_text:
    "Lorem ipsum dolor sifsddt amet, conse tetur sadipscing elitr, sed diam onumy eirmod tempor invidunt ut labore et dolore magna aliquya.",
  accent_color: "#36c6c0",
  social_facebook: "https://facebook.com/",
  social_twitter: "https://twitter.com/",
  social_instagram: "https://instagram.com/",
  social_linkedin: "https://linkedin.com/",
  phone: "+1 234 567 890",
  contact_email: "hello@traveland.com",
  address: "25 Adventure Street, New York",
  whatsapp: "",
  city: "New York, USA",
  opening_hours: JSON.stringify([
    { days: "Monday – Friday", hours: "9:00 – 17:00" },
    { days: "Saturday", hours: "10:00 – 14:00" },
    { days: "Sunday", hours: "Closed" },
  ]),
  contact_form_recipient: "hello@traveland.com",
  contact_form_subject_prefix: "[Website] ",
  contact_form_success_message: "Thank you! We'll get back to you shortly.",
};
Object.entries(settings).forEach(([k, v]) => setSetting(k, v));

// ---------- Pages ----------
const page = (title, slug, isPublished = 1) => {
  const existing = db.prepare("SELECT id FROM pages WHERE slug = ?").get(slug);
  if (existing) return existing.id;
  return db
    .prepare(
      `INSERT INTO pages (title, slug, is_published, created_by, updated_by) VALUES (?, ?, ?, ?, ?)`
    )
    .run(title, slug, isPublished, adminId, adminId).lastInsertRowid;
};
const homePageId = page("Home", "home");
const aboutPageId = page("About", "about");
const servicesPageId = page("Services", "services");
const packagesPageId = page("Packages", "packages");
const galleryPageId = page("Gallery", "gallery");
const blogPageId = page("Blog", "blog");
const contactPageId = page("Contact", "contact");

// ---------- Sections ----------
// Uwaga: sekcja About jest REKORDEM WSPÓŁDZIELONYM między home a about landing page.
// W tej fazie przypisujemy ją do home, a about landing renderuje ten sam rekord przez API.
const section = (pageId, categoryId, fields, position = 100) => {
  const cols = ["page_id", "category_id", "position", "created_by", "updated_by"];
  const vals = [pageId, categoryId, position, adminId, adminId];
  for (const [k, v] of Object.entries(fields)) {
    cols.push(k);
    vals.push(v);
  }
  const placeholders = cols.map(() => "?").join(", ");
  const existing = db
    .prepare(
      `SELECT id FROM sections WHERE page_id = ? AND category_id = ? AND position = ?`
    )
    .get(pageId, categoryId, position);
  if (existing) {
    const updates = Object.entries(fields)
      .map(([k]) => `${k} = ?`)
      .join(", ");
    db.prepare(
      `UPDATE sections SET ${updates}, updated_by = ?, updated_at = datetime('now') WHERE id = ?`
    )
      .run(...Object.values(fields), adminId, existing.id);
    return existing.id;
  }
  return db
    .prepare(`INSERT INTO sections (${cols.join(", ")}) VALUES (${placeholders})`)
    .run(...vals).lastInsertRowid;
};

// HERO na home
const heroSectionId = section(
  homePageId,
  contentCat,
  {
    layout: "full",
    heading: "Explore The World with",
    highlighted_word: "TraveLand",
    text: "Lorem ipsum dolor amet, consetetur sadipscing elitr sed diam nonumy eirmod tempor invidun dolore.",
    button_text: "Book Now",
    button_url: "/contact.html",
    image: "/assets/images/hero-area.jpg",
  },
  100
);

// ABOUT (współdzielony rekord — na home i na about landing)
const aboutSectionId = section(
  homePageId,
  contentCat,
  {
    layout: "image_left",
    heading: "About Us / TraveLand in",
    highlighted_word: "Numbers",
    text: "Lorem ipsum dolor sit amet, consetetur sadipscing elitr, sed dianum eirmod tempor invidunt ut labore et dolore magna aliqyam era sed diam voluptua. At vero eos et accusam etjusto duo dolres etea reb. Stet clita kasd gubergren, no sea takimata sanctus est Lorem ipsum dolor sit amet.",
    button_text: "Read More",
    button_url: "/about.html",
    image: "/assets/images/about_image.jpg",
  },
  200
);

// SERVICES na home (heading + intro)
const servicesSectionId = section(
  homePageId,
  contentCat,
  {
    layout: "full",
    heading: "Service We Provide",
    text: "Lorem ipsum dolor sit amet, consetetur sadipscing elitr, sed dianum eirmod tempor invidunt ut labore et dolore magna.",
    button_text: "",
    button_url: "",
  },
  300
);

// BLOG na home
const blogSectionId = section(
  homePageId,
  latestPostsCat,
  {
    layout: "full",
    heading: "Recent Blog Post",
    text: "Lorem ipsum dolor sit amet, consetetur sadipscing elitr, sed dianum eirmod tempor invidunt ut labore et dolore magna.",
  },
  400
);

// CONTACT na home
const contactSectionId = section(
  homePageId,
  contactFormCat,
  {
    layout: "full",
    heading: "Get in Touch",
    text: "Lorem ipsum dolor sit amet, consetetur sadipscing elitr, sed dianum eirmod tempor invidunt ut labore et dolore magna.",
  },
  500
);

// ---------- Components ----------
const component = (sectionId, categoryId, fields, position = 100) => {
  const cols = ["section_id", "category_id", "position", "created_by", "updated_by"];
  const vals = [sectionId, categoryId, position, adminId, adminId];
  for (const [k, v] of Object.entries(fields)) {
    cols.push(k);
    vals.push(v);
  }
  const placeholders = cols.map(() => "?").join(", ");
  const existing = db
    .prepare(
      `SELECT id FROM components WHERE section_id = ? AND category_id = ? AND position = ?`
    )
    .get(sectionId, categoryId, position);
  if (existing) {
    const updates = Object.entries(fields)
      .map(([k]) => `${k} = ?`)
      .join(", ");
    db.prepare(
      `UPDATE components SET ${updates}, updated_by = ?, updated_at = datetime('now') WHERE id = ?`
    )
      .run(...Object.values(fields), adminId, existing.id);
    return existing.id;
  }
  return db
    .prepare(`INSERT INTO components (${cols.join(", ")}) VALUES (${placeholders})`)
    .run(...vals).lastInsertRowid;
};

// 4 liczniki (przypisane do sekcji ABOUT — współdzielonej)
const counters = [
  { value: "534", label: "Trips Done", position: 100 },
  { value: "424", label: "Corporate Clients", position: 200 },
  { value: "35", label: "Visited Countries", position: 300 },
  { value: "15", label: "Team Members", position: 400 },
];
for (const c of counters) {
  component(aboutSectionId, counterCat, { value: c.value, label: c.label }, c.position);
}

// 4 usługi (przypisane do sekcji SERVICES na home)
const services = [
  { icon: "lni-apartment", title: "Hotel Booking", text: "Lorem ipsum dolor sit amet, consetetur sadipscing elitr, sed dianum eirmod.", position: 100 },
  { icon: "lni-plane", title: "Flight Booking", text: "Lorem ipsum dolor sit amet, consetetur sadipscing elitr, sed dianum eirmod.", position: 200 },
  { icon: "lni-ship", title: "Ship Booking", text: "Lorem ipsum dolor sit amet, consetetur sadipscing elitr, sed dianum eirmod.", position: 300 },
  { icon: "lni-car-alt", title: "Car Booking", text: "Lorem ipsum dolor sit amet, consetetur sadipscing elitr, sed dianum eirmod.", position: 400 },
];
for (const s of services) {
  component(servicesSectionId, serviceCat, { icon: s.icon, title: s.title, text: s.text }, s.position);
}

// ---------- Packages page: sekcja intro + 3 pakiety ----------
const packagesIntroId = section(
  packagesPageId,
  contentCat,
  {
    layout: "full",
    heading: "Choose your next",
    highlighted_word: "adventure",
    text: "Carefully planned escapes with room to make them your own.",
    button_text: "",
    button_url: "",
  },
  100
);
const packages = [
  { title: "European Escape", text: "Historic cities, local flavours and easy-going days across three iconic destinations.", image: "/assets/images/hero-area.jpg", price: "$1,299", duration_days: 7, link_url: "/package-details.html", position: 100 },
  { title: "Island Discovery", text: "Slow mornings, turquoise water and memorable island-hopping experiences.", image: "/assets/images/about_image.jpg", price: "$1,899", duration_days: 10, link_url: "/packages.html", position: 200 },
  { title: "City Lights", text: "A compact cultural break with hand-picked stays, food tours and free time.", image: "/assets/images/blog-1.jpg", price: "$899", duration_days: 5, link_url: "/packages.html", position: 300 },
];
for (const p of packages) {
  component(packagesIntroId, packageCat, p, p.position);
}

// ---------- Gallery page: sekcja intro + 5 zdjęć ----------
const galleryIntroId = section(
  galleryPageId,
  contentCat,
  {
    layout: "full",
    heading: "A glimpse of",
    highlighted_word: "the journey",
    text: "Places, people and small moments worth travelling for.",
    button_text: "",
    button_url: "",
  },
  100
);
const galleryItems = [
  { title: "Mountain landscape", image: "/assets/images/hero-area.jpg", position: 100 },
  { title: "Travel planning", image: "/assets/images/about_image.jpg", position: 200 },
  { title: "Destination view", image: "/assets/images/blog-1.jpg", position: 300 },
  { title: "Local experience", image: "/assets/images/blog-2.jpg", position: 400 },
  { title: "City travel", image: "/assets/images/blog-3.jpg", position: 500 },
];
for (const g of galleryItems) {
  component(galleryIntroId, galleryItemCat, g, g.position);
}

// ---------- Contact page: sekcja intro ----------
section(
  contactPageId,
  contentCat,
  {
    layout: "full",
    heading: "Let's plan your",
    highlighted_word: "trip",
    text: "Share a few details and our travel experts will get back to you within one business day.",
    button_text: "",
    button_url: "",
  },
  100
);

// ---------- About page: dodatkowe sekcje modularne ----------
// Sekcja 1: Our story (image_left)
section(
  aboutPageId,
  contentCat,
  {
    layout: "image_left",
    heading: "We make every journey",
    highlighted_word: "meaningful",
    text: "TraveLand is a team of curious travellers who believe the best trips feel personal. We combine local knowledge, thoughtful planning and flexible support to help you discover more. From a first weekend away to a once-in-a-lifetime adventure, we take care of the details so you can focus on the moments that matter.",
    button_text: "Explore packages",
    button_url: "/packages.html",
    image: "/assets/images/about_image.jpg",
  },
  100
);

// Sekcja 2: Why choose us (full, z usługami)
const whyUsSectionId = section(
  aboutPageId,
  contentCat,
  {
    layout: "full",
    heading: "Why travel with",
    highlighted_word: "us",
    text: "We handle the details so you can enjoy the journey.",
    button_text: "",
    button_url: "",
  },
  200
);
component(whyUsSectionId, serviceCat, { icon: "lni-compass", title: "Local expert guides", text: "Every trip is led by someone who knows the region by heart." }, 100);
component(whyUsSectionId, serviceCat, { icon: "lni-shield", title: "Flexible bookings", text: "Change your dates up to 14 days before departure." }, 200);
component(whyUsSectionId, serviceCat, { icon: "lni-heart", title: "Small groups", text: "Never more than 12 travellers, so every trip feels personal." }, 300);

// ---------- Menu items ----------
const menuItem = (menu, label, targetUrl, position, createdBy = adminId) => {
  const existing = db
    .prepare("SELECT id FROM menu_items WHERE menu = ? AND label = ?")
    .get(menu, label);
  if (existing) {
    db.prepare(
      `UPDATE menu_items SET target_url = ?, position = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?`
    )
      .run(targetUrl, position, createdBy, existing.id);
    return existing.id;
  }
  return db
    .prepare(
      `INSERT INTO menu_items (menu, label, target_url, position, is_visible, created_by, updated_by) VALUES (?, ?, ?, ?, 1, ?, ?)`
    )
    .run(menu, label, targetUrl, position, createdBy, createdBy).lastInsertRowid;
};

// Header menu — 7 zakładek
menuItem("header", "Home", "#home", 100);
menuItem("header", "About", "/about.html", 200);
menuItem("header", "Packages", "/packages.html", 300);
menuItem("header", "Services", "/services.html", 400);
menuItem("header", "Gallery", "/gallery.html", 500);
menuItem("header", "Blog", "/blog.html", 600);
menuItem("header", "Contact", "/contact.html", 700);

// Footer quick links
menuItem("footer", "Home", "/", 100);
menuItem("footer", "About", "/about.html", 200);
menuItem("footer", "Trip Packages", "/packages.html", 300);
menuItem("footer", "Services", "/services.html", 400);
menuItem("footer", "Gallery", "/gallery.html", 500);

// ---------- Post categories ----------
const postCat = (name, slug) => {
  const existing = db
    .prepare("SELECT id FROM post_categories WHERE slug = ?")
    .get(slug);
  if (existing) return existing.id;
  return db
    .prepare(`INSERT INTO post_categories (name, slug) VALUES (?, ?)`)
    .run(name, slug).lastInsertRowid;
};
const tipsCat = postCat("Travel tips", "travel-tips");
const inspCat = postCat("Inspiration", "inspiration");
const guidesCat = postCat("Guides", "guides");

// ---------- Posts ----------
const post = (data) => {
  const existing = db.prepare("SELECT id FROM posts WHERE slug = ?").get(data.slug);
  if (existing) return existing.id;
  return db
    .prepare(
      `INSERT INTO posts (title, slug, author, category_id, image, body, excerpt, published_at, is_published, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
    )
    .run(
      data.title,
      data.slug,
      data.author,
      data.category_id,
      data.image,
      data.body,
      data.excerpt,
      data.published_at,
      adminId,
      adminId
    ).lastInsertRowid;
};

post({
  title: "How to plan a trip that feels like you",
  slug: "plan-trip-that-feels-like-you",
  author: "Michle Smith",
  category_id: tipsCat,
  image: "/assets/images/blog-1.jpg",
  excerpt:
    "Lorem ipsum dolor sit amet, sed diam nonumy eirmod tempor invidunt ut labore et dolore magna.",
  body: "Lorem ipsum dolor sit amet, consetetur sadipscing elitr, sed diam nonumy eirmod tempor invidunt ut labore et dolore magna aliquyam erat, sed diam voluptua.",
  published_at: "2023-06-14 10:00:00",
});
post({
  title: "The case for travelling a little slower",
  slug: "case-for-slow-travel",
  author: "Anna Nowak",
  category_id: inspCat,
  image: "/assets/images/blog-2.jpg",
  excerpt: "Lorem ipsum dolor sit amet, sed diam nonumy eirmod tempor.",
  body: "More time in one place can turn a checklist into a real connection.",
  published_at: "2023-05-02 09:00:00",
});
post({
  title: "Five simple ways to travel lighter",
  slug: "five-ways-to-travel-lighter",
  author: "Marek Lis",
  category_id: guidesCat,
  image: "/assets/images/blog-3.jpg",
  excerpt: "Lorem ipsum dolor sit amet, sed diam nonumy eirmod tempor.",
  body: "Pack less, notice more and leave room for the unexpected.",
  published_at: "2023-04-18 14:00:00",
});

console.log("✓ Seed complete");
console.log("  Admins: admin@traveland.com / admin123, editor@traveland.com / editor123");
console.log(`  DB: ${DB_PATH}`);

// Zamknij bazę przed exit, żeby uniknąć assertion error z native cleanup hooks
try { db.close(); } catch {}
process.exit(0);
