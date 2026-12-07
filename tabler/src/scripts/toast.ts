const $ = (s: string) => document.querySelector<HTMLElement>(s);

// Powiadomienia w prawym dolnym rogu panelu
export function toast(msg: string, kind: "ok" | "info" | "error" = "ok") {
  const box = $("#toasts");
  if (!box) return;
  const el = document.createElement("div");
  el.className =
    "pointer-events-auto flex items-center gap-2.5 rounded-lg border border-line2 bg-[#172338] px-4 py-3 text-xs font-medium text-ink shadow-xl shadow-black/40";
  el.innerHTML = `<span class="size-1.5 rounded-full ${kind === "ok" ? "bg-ok" : kind === "error" ? "bg-danger" : "bg-accent"}"></span><span></span>`;
  (el.lastElementChild as HTMLElement).textContent = msg;
  box.appendChild(el);
  setTimeout(() => {
    el.style.transition = "opacity .3s";
    el.style.opacity = "0";
    setTimeout(() => el.remove(), 300);
  }, 3200);
}


// fetch do API panelu z JSON-em; rzuca Error z komunikatem z API
export async function apiFetch(url: string, method = "GET", body?: unknown) {
  const res = await fetch(url, {
    method,
    credentials: "include",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export const showError = (err: unknown) => toast(`Error: ${(err as Error).message}`, "error");
