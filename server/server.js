// Express app — serwuje stronę publiczną (EJS) + JSON API + pliki statyczne TraveLand
import express from "express";
import session from "express-session";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { db } from "./db.js";
import { DB_PATH } from "./db.js";
import { authRouter } from "./routes/auth.js";
import { apiRouter } from "./routes/api.js";
import { publicRouter } from "./routes/public.js";
import { optionalAuth } from "./middleware/auth.js";
import { createServer } from "node:net";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = dirname(__dirname); // /home/z/my-project/cmsik

const app = express();
const PORT = process.env.PORT ?? 3000;

// Sesje
app.use(
  session({
    name: "cmsik_sid",
    secret: process.env.SESSION_SECRET ?? "cmsik-dev-secret-change-me",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      maxAge: 1000 * 60 * 60 * 24 * 7, // 7 dni
    },
  })
);

// Body parsers
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// EJS
app.set("view engine", "ejs");
app.set("views", join(__dirname, "views"));

// Uploady
app.use("/uploads", express.static(join(__dirname, "public", "uploads")));

// API (z optionalAuth — dostępne publicznie dla GET, modyfikacja wymaga sesji wewnątrz route'ów)
app.use("/api/auth", authRouter);
app.use("/api", optionalAuth, apiRouter);

// Publiczne strony (renderowane z bazy)
app.use("/", publicRouter);

// Statyczne pliki TraveLand (about.html, services.html, blog.html, /assets/*, …)
// — wszystkie oprócz /, które jest obsłużone przez publicRouter powyżej
app.use(express.static(join(ROOT, "traveland")));

// 404
app.use((req, res) => {
  res.status(404).send("Not found");
});

// Error handler
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: err.message ?? "Server error" });
});

// ----- Sprawdzenie czy port jest wolny przed startem -----
// Zapobiega crashowi "Assertion failed: (env) != nullptr" gdy stara instancja
// nadal trupa port i SQLite WAL lock.
function checkPortAvailable(port) {
  return new Promise((resolve) => {
    const tester = createServer();
    tester.once("error", (err) => {
      if (err.code === "EADDRINUSE") {
        resolve(false);
      } else {
        resolve(false);
      }
    });
    tester.once("listening", () => {
      tester.close(() => resolve(true));
    });
    tester.listen(port);
  });
}

// ----- Graceful shutdown -----
// Zamyka bazę SQLite przed exit, żeby nie zostawiać WAL/SHM w brudnym stanie.
let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n  ${signal} received — closing DB and exiting…`);
  try {
    db.close();
  } catch (e) {
    // już zamknięta
  }
  process.exit(0);
}
process.on("SIGINT", () => shutdown("SIGINT (Ctrl+C)"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGHUP", () => shutdown("SIGHUP"));

(async () => {
  const ok = await checkPortAvailable(PORT);
  if (!ok) {
    console.error(`\n  ✗ Port ${PORT} jest już zajęty — prawdopodobnie inna instancja serwera nadal działa.`);
    console.error(`    Linux/macOS:  pkill -f "node server.js"   albo   lsof -ti:${PORT} | xargs kill`);
    console.error(`    Windows:      taskkill /f /im node.exe`);
    console.error(`    Albo zmień port:  PORT=3001 npm start\n`);
    process.exit(1);
  }

  const users = db.prepare("SELECT COUNT(*) AS n FROM users").get().n;
  app.listen(PORT, () => {
    console.log(`\n  CMSik server → http://localhost:${PORT}`);
    console.log(`  DB: ${DB_PATH}`);
    console.log(`  Users in DB: ${users}`);
    if (users === 0) {
      console.log("  Run `npm run seed` first to create admin accounts.");
    }
    console.log("  Press Ctrl+C to stop (graceful shutdown).\n");
  });
})();
