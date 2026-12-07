// Przekazuje request przeglądarki do backendu Express (API_URL) — w trybie dev robi to proxy Vite,
// w zbudowanym panelu (npm start) te endpointy.
import type { APIRoute } from "astro";
import { API_URL } from "./api";

export const proxy: APIRoute = async ({ request, url }) => {
  const headers = new Headers();
  for (const name of ["cookie", "content-type", "accept"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const hasBody = !["GET", "HEAD"].includes(request.method);
  const res = await fetch(`${API_URL}${url.pathname}${url.search}`, {
    method: request.method,
    headers,
    body: hasBody ? await request.arrayBuffer() : undefined,
    redirect: "manual",
  });
  const out = new Headers();
  for (const name of ["content-type", "set-cookie", "location", "cache-control", "last-modified", "etag"]) {
    const value = res.headers.get(name);
    if (value) out.set(name, value);
  }
  return new Response(res.body, { status: res.status, headers: out });
};
