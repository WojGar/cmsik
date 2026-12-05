// Auth routes — login/logout/me
import { Router } from "express";
import bcrypt from "bcryptjs";
import { db } from "../db.js";

export const authRouter = Router();

authRouter.post("/login", (req, res) => {
  const { email, password } = req.body ?? {};
  if (!email || !password) {
    return res.status(400).json({ error: "Email i hasło są wymagane" });
  }
  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: "Nieprawidłowy email lub hasło" });
  }
  db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(user.id);
  req.session.userId = user.id;
  req.session.email = user.email;
  return res.json({
    message: "Signed in",
    redirect: "/",
    user: { id: user.id, email: user.email, display_name: user.display_name },
  });
});

authRouter.post("/logout", (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("cmsik_sid");
    res.json({ message: "Signed out", redirect: "/login" });
  });
});

authRouter.get("/me", (req, res) => {
  if (!req.session?.userId) return res.status(401).json({ error: "Not authenticated" });
  const user = db
    .prepare("SELECT id, email, display_name, last_login_at FROM users WHERE id = ?")
    .get(req.session.userId);
  if (!user) return res.status(401).json({ error: "Not authenticated" });
  return res.json({ user });
});
