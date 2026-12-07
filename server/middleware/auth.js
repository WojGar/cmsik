// Middleware autentykacji — sesja Express z cookie
import { db } from "../db.js";

export function requireAuth(req, res, next) {
  if (!req.session?.userId) {
    return res.status(401).json({ error: "Not authenticated" });
  }
  next();
}

export function optionalAuth(req, res, next) {
  if (req.session?.userId) {
    const user = db
      .prepare("SELECT id, email, display_name FROM users WHERE id = ?")
      .get(req.session.userId);
    if (user) req.user = user;
  }
  next();
}
