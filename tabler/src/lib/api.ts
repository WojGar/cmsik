// Dostęp do API Express z kodu SSR panelu.
// Przekazuje cookie sesji z requestu przeglądarki i rzuca błąd zamiast zwracać puste dane.
import type { AstroGlobal } from "astro";

// Czytane w runtime (process.env), żeby zbudowany panel dało się skonfigurować bez przebudowy
export const API_URL = process.env.API_URL || "http://localhost:3000";
export const PUBLIC_SITE_URL = process.env.PUBLIC_SITE_URL || "http://localhost:3000";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

export async function api<T = any>(Astro: AstroGlobal, path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    headers: { cookie: Astro.request.headers.get("cookie") ?? "" },
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(res.status, data.error ?? `API ${path} → HTTP ${res.status}`);
  }
  return res.json();
}

// Jak api(), ale 404 → null (np. edycja nieistniejącego wpisu)
export async function apiOrNull<T = any>(Astro: AstroGlobal, path: string): Promise<T | null> {
  try {
    return await api<T>(Astro, path);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}
