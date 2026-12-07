// Multer — upload obrazków do server/public/uploads
import multer from "multer";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { mkdirSync } from "node:fs";

const __dirname = dirname(fileURLToPath(import.meta.url));
export const UPLOAD_DIR = process.env.UPLOAD_DIR || join(__dirname, "..", "public", "uploads");
mkdirSync(UPLOAD_DIR, { recursive: true });

// Rozszerzenie wynika z typu MIME, nie z nazwy pliku od klienta
const EXT_BY_MIME = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
    cb(null, `${unique}${EXT_BY_MIME[file.mimetype]}`);
  },
});

export const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (EXT_BY_MIME[file.mimetype]) return cb(null, true);
    const err = new Error("Only JPG, PNG, WebP and GIF images are allowed");
    err.status = 400;
    cb(err);
  },
});
