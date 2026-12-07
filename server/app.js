// Express app — strona publiczna (EJS) + JSON API + pliki statyczne TraveLand
import express from "express";
import session from "express-session";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { authRouter } from "./routes/auth.js";
import { apiRouter } from "./routes/api.js";
import { publicRouter } from "./routes/public.js";
import { optionalAuth } from "./middleware/auth.js";
import { UPLOAD_DIR } from "./middleware/upload.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = dirname(__dirname);

export const app = express();

app.use(
  session({
    name: "cmsik_sid",
    secret: process.env.SESSION_SECRET || "cmsik-dev-secret-change-me",
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: "lax", maxAge: 1000 * 60 * 60 * 24 * 7 },
  })
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.set("view engine", "ejs");
app.set("views", join(__dirname, "views"));

app.use("/uploads", express.static(UPLOAD_DIR));

app.use("/api/auth", authRouter);
app.use("/api", optionalAuth, apiRouter);

app.use("/", publicRouter);

// Zasoby szablonu TraveLand (/assets/*, package-details.html, blog-details.html)
app.use(express.static(join(ROOT, "traveland")));

app.use((req, res) => {
  res.status(404).send("Not found");
});

app.use((err, _req, res, _next) => {
  const status = err.status ?? (err.name === "MulterError" ? 400 : 500);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: err.message ?? "Server error" });
});
