// Każda strona panelu (poza logowaniem i resetem hasła) wymaga zalogowania.
// Sesję sprawdza backend; zalogowany użytkownik trafia do Astro.locals.user.
import { defineMiddleware } from "astro:middleware";
import { API_URL } from "./lib/api";

const PUBLIC_PATHS = ["/login", "/forgot-password", "/reset"];

export const onRequest = defineMiddleware(async (context, next) => {
  const path = context.url.pathname.replace(/\/+$/, "") || "/";
  if (PUBLIC_PATHS.includes(path) || path.startsWith("/_") || path === "/favicon.svg") return next();

  const res = await fetch(`${API_URL}/api/auth/me`, {
    headers: { cookie: context.request.headers.get("cookie") ?? "" },
  });
  if (res.status === 401) return context.redirect("/login");
  if (!res.ok) throw new Error(`Auth check failed: HTTP ${res.status} (is the API running at ${API_URL}?)`);
  context.locals.user = (await res.json()).user;
  return next();
});
