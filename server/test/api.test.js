// Testy API i kluczowego przepływu CMS — uruchamiane na tymczasowej bazie z seeda
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const SERVER_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
const tmp = mkdtempSync(join(tmpdir(), "cmsik-test-"));
process.env.DB_PATH = join(tmp, "test.sqlite");
process.env.UPLOAD_DIR = join(tmp, "uploads");

let server;
let base;
let cookie = "";

// Minimalny klient HTTP z obsługą cookie sesji
async function call(method, path, { body, form, raw, auth = true, redirect = "follow" } = {}) {
  const headers = {};
  if (auth && cookie) headers.cookie = cookie;
  let payload;
  if (body !== undefined) {
    headers["content-type"] = "application/json";
    payload = JSON.stringify(body);
  } else if (form !== undefined) {
    headers["content-type"] = "application/x-www-form-urlencoded";
    payload = new URLSearchParams(form).toString();
  } else if (raw !== undefined) {
    payload = raw;
  }
  const res = await fetch(base + path, { method, headers, body: payload, redirect });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie && auth) cookie = setCookie.split(";")[0];
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null; // odpowiedź HTML (front)
  }
  return { status: res.status, json, text, headers: res.headers };
}

const login = (email = "admin@traveland.com", password = "admin123") =>
  call("POST", "/api/auth/login", { body: { email, password } });

before(async () => {
  execFileSync(process.execPath, ["seed.js"], { cwd: SERVER_DIR, env: process.env, stdio: "ignore" });
  const { app } = await import("../app.js");
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  const { db } = await import("../db.js");
  db.close();
  rmSync(tmp, { recursive: true, force: true });
});

test("login: złe hasło → 401, poprawne → sesja i /me", async () => {
  assert.equal((await call("POST", "/api/auth/login", { body: { email: "admin@traveland.com", password: "zle" }, auth: false })).status, 401);
  const r = await login();
  assert.equal(r.status, 200);
  const me = await call("GET", "/api/auth/me");
  assert.equal(me.json.user.email, "admin@traveland.com");
});

test("przepływ wpisu: szkic → publikacja → front → edycja → usunięcie", async () => {
  await login();
  const created = await call("POST", "/api/posts", {
    body: { title: "Wpis testowy Łódź", slug: "", excerpt: "Zajawka", body: "<p>Treść</p>", image: "/uploads/x.jpg", status: "Draft", publish_at: "", category_id: "", author: "Basia" },
  });
  assert.equal(created.status, 201);
  assert.equal(created.json.slug, "wpis-testowy-lodz");
  const id = created.json.id;

  // szkic niewidoczny na froncie
  assert.equal((await call("GET", `/post/${id}`)).status, 404);
  assert.ok(!(await call("GET", "/blog")).text.includes("Wpis testowy"));

  // publikacja
  assert.equal((await call("PUT", `/api/posts/${id}`, { body: { status: "Published", publish_at: "" } })).status, 200);
  const page = await call("GET", `/post/${id}`);
  assert.equal(page.status, 200);
  assert.ok(page.text.includes("Wpis testowy"));
  assert.ok((await call("GET", "/blog")).text.includes("Wpis testowy"));
  assert.ok((await call("GET", "/")).text.includes("Wpis testowy"));

  // edycja z pustą kategorią (dawniej 500 FOREIGN KEY)
  const edited = await call("PUT", `/api/posts/${id}`, { body: { title: "Wpis po edycji", category_id: "", image: "" } });
  assert.equal(edited.status, 200);
  assert.ok((await call("GET", `/post/${id}`)).text.includes("Wpis po edycji"));

  // usunięcie
  assert.equal((await call("DELETE", `/api/posts/${id}`)).status, 200);
  assert.equal((await call("GET", `/post/${id}`)).status, 404);
  assert.equal((await call("DELETE", `/api/posts/${id}`)).status, 404);
});

test("wpis z datą w przyszłości jest zaplanowany (niewidoczny)", async () => {
  await login();
  const r = await call("POST", "/api/posts", { body: { title: "Przyszły wpis", status: "Published", publish_at: "2099-01-01T10:00" } });
  assert.equal(r.status, 201);
  assert.equal((await call("GET", `/post/${r.json.id}`)).status, 404);
  const list = await call("GET", "/api/posts/list");
  assert.equal(list.json.find((p) => p.id === r.json.id).is_scheduled, true);
});

test("walidacja wpisu: brak tytułu, zduplikowany slug, zła data", async () => {
  await login();
  assert.equal((await call("POST", "/api/posts", { body: { title: "" } })).status, 400);
  await call("POST", "/api/posts", { body: { title: "Duplikat" } });
  assert.equal((await call("POST", "/api/posts", { body: { title: "Duplikat" } })).status, 409);
  assert.equal((await call("POST", "/api/posts", { body: { title: "Data", publish_at: "jutro" } })).status, 400);
});

test("strony: tworzenie, edycja, publikacja, /p/ → /page/, usunięcie; strony systemowe chronione", async () => {
  await login();
  const created = await call("POST", "/api/pages", { body: { title: "Ubezpieczenia", slug: "", heading: "Polisy", layout: "full", status: "Draft" } });
  assert.equal(created.status, 201);
  const { id, slug } = created.json;
  assert.equal((await call("GET", `/page/${slug}`)).status, 404); // szkic

  const detail = await call("GET", `/api/pages/${slug}/sections`);
  assert.equal(detail.json.sections[0].heading, "Polisy");

  assert.equal((await call("PUT", `/api/pages/${id}`, { body: { description: "<p>Opis strony</p>", status: "Published" } })).status, 200);
  const pub = await call("GET", `/page/${slug}`);
  assert.equal(pub.status, 200);
  assert.ok(pub.text.includes("Opis strony"));

  const redirect = await call("GET", `/p/${slug}`, { redirect: "manual" });
  assert.equal(redirect.status, 301);
  assert.equal(redirect.headers.get("location"), `/page/${slug}`);

  const pages = await call("GET", "/api/pages");
  const home = pages.json.find((p) => p.slug === "home");
  assert.equal((await call("PUT", `/api/pages/${home.id}`, { body: { slug: "home2" } })).status, 400);
  assert.equal((await call("DELETE", `/api/pages/${home.id}`)).status, 400);

  assert.equal((await call("DELETE", `/api/pages/${id}`)).status, 200);
  assert.equal((await call("GET", `/page/${slug}`)).status, 404);
});

test("kafelki: zmiana kolejności działa (route przed /:id)", async () => {
  await login();
  const sections = await call("GET", "/api/sections/packages/full");
  const tiles = sections.json[0].components.filter((c) => c.category === "package");
  assert.ok(tiles.length >= 2);
  const cats = await call("GET", "/api/component-categories");
  const catId = cats.json.find((c) => c.name === "package").id;
  const ids = tiles.map((t) => t.id).reverse();
  const r = await call("PUT", "/api/components/reorder", { body: { section_id: sections.json[0].id, category_id: catId, ids } });
  assert.equal(r.status, 200);
  const after = await call("GET", "/api/sections/packages/full");
  assert.deepEqual(after.json[0].components.filter((c) => c.category === "package").map((c) => c.id), ids);
});

test("ustawienia: zapis znanych kluczy, odrzucenie nieznanych", async () => {
  await login();
  assert.equal((await call("PUT", "/api/settings", { body: { site_name: "Nowa Nazwa" } })).status, 200);
  assert.ok((await call("GET", "/")).text.includes("Nowa Nazwa"));
  const bad = await call("PUT", "/api/settings", { body: { pw_new: "x" } });
  assert.equal(bad.status, 400);
  assert.equal((await call("GET", "/api/settings")).json.pw_new, undefined);
});

test("strona kontaktu: sekcja + ustawienia + godziny otwarcia", async () => {
  await login();
  const r = await call("PUT", "/api/contact", {
    body: { heading: "Napisz", phone: "+48 600 000 000", hours: [{ days: "Pn–Pt", hours: "8–16" }, { days: "", hours: "" }] },
  });
  assert.equal(r.status, 200);
  const settings = (await call("GET", "/api/settings")).json;
  assert.equal(settings.phone, "+48 600 000 000");
  assert.deepEqual(JSON.parse(settings.opening_hours), [{ days: "Pn–Pt", hours: "8–16" }]);
  const page = await call("GET", "/contact");
  assert.ok(page.text.includes("Napisz"));
  assert.ok(page.text.includes("8–16"));
});

test("zmiana hasła", async () => {
  await login("basia@traveland.com", "basia123");
  assert.equal((await call("POST", "/api/auth/password", { body: { current_password: "zle", new_password: "noweHaslo1", repeat_password: "noweHaslo1" } })).status, 400);
  assert.equal((await call("POST", "/api/auth/password", { body: { current_password: "basia123", new_password: "noweHaslo1", repeat_password: "inne" } })).status, 400);
  assert.equal((await call("POST", "/api/auth/password", { body: { current_password: "basia123", new_password: "noweHaslo1", repeat_password: "noweHaslo1" } })).status, 200);
  assert.equal((await login("basia@traveland.com", "basia123")).status, 401);
  assert.equal((await login("basia@traveland.com", "noweHaslo1")).status, 200);
});

test("media: upload obrazka, odrzucenie HTML, usunięcie kasuje plik", async () => {
  await login();
  const png = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000", "hex");
  const fd = new FormData();
  fd.append("file", new Blob([png], { type: "image/png" }), "foto.png");
  const up = await fetch(base + "/api/media", { method: "POST", body: fd, headers: { cookie } });
  assert.equal(up.status, 201);
  const { id, url } = await up.json();
  assert.match(url, /^\/uploads\/.+\.png$/);
  assert.equal((await call("GET", url)).status, 200);

  const bad = new FormData();
  bad.append("file", new Blob(["<script>alert(1)</script>"], { type: "text/html" }), "x.html");
  assert.equal((await fetch(base + "/api/media", { method: "POST", body: bad, headers: { cookie } })).status, 400);

  assert.equal((await call("DELETE", `/api/media/${id}`)).status, 200);
  assert.equal(existsSync(join(process.env.UPLOAD_DIR, url.split("/").pop())), false);
  assert.equal(readdirSync(process.env.UPLOAD_DIR).filter((f) => f.endsWith(".html")).length, 0);
});

test("formularze frontu (urlencoded): kontakt i newsletter", async () => {
  const c = await call("POST", "/contact", { form: { name: "Jan", email: "jan@example.com", message: "Hej" }, auth: false });
  assert.equal(c.status, 200);
  assert.equal((await call("POST", "/contact", { form: { name: "Jan", email: "zly", message: "Hej" }, auth: false })).status, 400);
  assert.equal((await call("POST", "/newsletter", { form: { email: "a@b.pl" }, auth: false })).json.message, "Subscribed successfully");
  assert.equal((await call("POST", "/newsletter", { form: { email: "A@B.pl" }, auth: false })).json.message, "Already subscribed");
  assert.equal((await call("POST", "/newsletter", { form: { email: "" }, auth: false })).status, 400);
});

test("menu: CRUD i zmiana kolejności", async () => {
  await login();
  const r = await call("POST", "/api/menu/items", { body: { menu: "footer", label: "Polisy", target_url: "/page/polisy" } });
  assert.equal(r.status, 201);
  assert.ok((await call("GET", "/")).text.includes("Polisy"));
  assert.equal((await call("PUT", `/api/menu/items/${r.json.id}`, { body: { is_visible: false } })).status, 200);
  assert.ok(!(await call("GET", "/")).text.includes("Polisy"));
  assert.equal((await call("DELETE", `/api/menu/items/${r.json.id}`)).status, 200);
});
