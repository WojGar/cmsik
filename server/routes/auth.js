// Auth routes — logowanie, wylogowanie, bieżący użytkownik, zmiana i reset hasła
import { Router } from "express";
import bcrypt from "bcryptjs";
import { randomBytes, createHash } from "node:crypto";
import { db, logActivity } from "../db.js";
import { requireAuth } from "../middleware/auth.js";

export const authRouter = Router();

export const MIN_PASSWORD_LENGTH = 8;

authRouter.post("/login", (req, res) => {
  const { email, password } = req.body ?? {};
  if (!email || !password) return res.status(400).json({ error: "Email i hasło są wymagane" });
  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(String(email).trim().toLowerCase());
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: "Nieprawidłowy email lub hasło" });
  }
  db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(user.id);
  req.session.userId = user.id;
  req.session.email = user.email;
  res.json({ message: "Signed in", redirect: "/", user: { id: user.id, email: user.email, display_name: user.display_name } });
});

authRouter.post("/logout", (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie("cmsik_sid");
    res.json({ message: "Signed out", redirect: "/login" });
  });
});

authRouter.get("/me", (req, res) => {
  if (!req.session?.userId) return res.status(401).json({ error: "Not authenticated" });
  const user = db.prepare("SELECT id, email, display_name, last_login_at FROM users WHERE id = ?").get(req.session.userId);
  if (!user) return res.status(401).json({ error: "Not authenticated" });
  res.json({ user });
});

// Zmiana własnego hasła (zalogowany użytkownik)
authRouter.post("/password", requireAuth, (req, res) => {
  const { current_password, new_password, repeat_password } = req.body ?? {};
  if (!current_password || !new_password) return res.status(400).json({ error: "Current and new password are required" });
  if (new_password !== repeat_password) return res.status(400).json({ error: "New passwords do not match" });
  if (String(new_password).length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({ error: `New password must have at least ${MIN_PASSWORD_LENGTH} characters` });
  }
  const user = db.prepare("SELECT id, email, password_hash FROM users WHERE id = ?").get(req.session.userId);
  if (!bcrypt.compareSync(current_password, user.password_hash)) {
    return res.status(400).json({ error: "Current password is incorrect" });
  }
  db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(bcrypt.hashSync(new_password, 10), user.id);
  logActivity({ userId: user.id, userEmail: user.email, action: "password_changed", entityType: "user", entityId: user.id, entityTitle: user.email });
  res.json({ message: "Password changed" });
});

// Reset hasła — tryb demo: brak wysyłki maili, więc link resetu jest pokazywany na ekranie
authRouter.post("/forgot", (req, res) => {
  const { email } = req.body ?? {};
  if (!email) return res.status(400).json({ error: "Email is required" });
  const user = db.prepare("SELECT id, email FROM users WHERE email = ?").get(String(email).trim().toLowerCase());
  if (!user) return res.json({ message: "If that email exists, a reset link has been generated.", token: null });
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString().slice(0, 19).replace("T", " ");
  db.prepare("INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)").run(user.id, tokenHash, expiresAt);
  logActivity({ userId: user.id, userEmail: user.email, action: "password_reset_requested", entityType: "user", entityId: user.id, entityTitle: user.email });
  res.json({ message: "Reset link generated (demo mode — no email is sent).", token, reset_url: `/reset?token=${token}`, expires_at: expiresAt });
});

authRouter.post("/reset", (req, res) => {
  const { token, password, password_confirm } = req.body ?? {};
  if (!token || !password) return res.status(400).json({ error: "token and password are required" });
  if (password_confirm !== undefined && password_confirm !== password) return res.status(400).json({ error: "Passwords do not match" });
  if (String(password).length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({ error: `Password must have at least ${MIN_PASSWORD_LENGTH} characters` });
  }
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const reset = db
    .prepare("SELECT * FROM password_resets WHERE token_hash = ? AND used_at IS NULL AND expires_at > datetime('now')")
    .get(tokenHash);
  if (!reset) return res.status(400).json({ error: "Invalid or expired token" });
  db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(bcrypt.hashSync(password, 10), reset.user_id);
  db.prepare("UPDATE password_resets SET used_at = datetime('now') WHERE id = ?").run(reset.id);
  logActivity({ userId: reset.user_id, action: "password_reset_completed", entityType: "user", entityId: reset.user_id });
  res.json({ message: "Password reset successfully", redirect: "/login" });
});
