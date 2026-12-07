// Interaktywność panelu: zakładki, formularze (zapis do API), toasty, repeatery, usuwanie, upload obrazków.
// Wszystko działa na delegacji zdarzeń i atrybutach data-*.

type El = HTMLElement;
const $ = (s: string, r: ParentNode = document) => r.querySelector<El>(s);
const $$ = (s: string, r: ParentNode = document) => Array.from(r.querySelectorAll<El>(s));

import { toast } from "./toast";

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ł/g, "l")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/* ---------- Sidebar (mobile) ---------- */
function sidebar(open: boolean) {
  $("#sidebar")?.classList.toggle("-translate-x-full", !open);
  $("#sidebar-overlay")?.toggleAttribute("hidden", !open);
}

/* ---------- Tabs ---------- */
function activateTab(root: El, id: string) {
  $$("[data-tab]", root).forEach((t) => (t.dataset.active = String(t.dataset.tab === id)));
  $$("[data-panel]", root).forEach((p) => p.toggleAttribute("hidden", p.dataset.panel !== id));
}

/* ---------- Repeater ---------- */
function renumber(rep: El) {
  $$("[data-repeater-item]", rep).forEach((it, i) => {
    const n = $("[data-repeater-index]", it);
    if (n) n.textContent = String(i + 1);
  });
}
function addRow(rep: El, values?: Record<string, string>) {
  const tpl = rep.querySelector("template") as HTMLTemplateElement;
  const list = $("[data-repeater-list]", rep)!;
  list.appendChild(tpl.content.cloneNode(true));
  const row = list.lastElementChild as El;
  if (values) {
    Object.entries(values).forEach(([k, v]) => {
      const f = row.querySelector<HTMLInputElement>(`[name$="[${k}]"]`);
      if (f) f.value = v;
    });
  }
  renumber(rep);
}

/* ---------- Chips / tagi ---------- */
function syncChips(root: El) {
  const hidden = $("[data-chips-value]", root) as HTMLInputElement;
  hidden.value = $$("[data-chip]", root)
    .map((c) => c.dataset.chip)
    .join(",");
}
function addChip(root: El, raw: string) {
  const v = raw.trim().replace(/,$/, "");
  if (!v) return;
  const list = $("[data-chips-list]", root)!;
  if ($$("[data-chip]", list).some((c) => c.dataset.chip?.toLowerCase() === v.toLowerCase())) return;
  const c = document.createElement("span");
  c.dataset.chip = v;
  c.className = "inline-flex items-center gap-1 rounded-md bg-accent/15 px-2 py-1 text-xs font-medium text-accent-soft";
  c.innerHTML = `<span></span><button type="button" data-chip-remove class="text-accent-soft/70 hover:text-white" aria-label="Remove">×</button>`;
  (c.firstElementChild as El).textContent = v;
  list.appendChild(c);
  syncChips(root);
}

/* ---------- Pola obrazków: URL + upload do biblioteki mediów ---------- */
function updateImagePreview(root: El) {
  const input = $("[data-image-url]", root) as HTMLInputElement;
  const img = $("[data-image-preview]", root) as HTMLImageElement;
  img.src = input.value;
  img.toggleAttribute("hidden", !input.value);
}

async function uploadImage(file: File): Promise<string> {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch("/api/media", { method: "POST", body: fd, credentials: "include" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data.url;
}

/* ---------- Filtrowanie list ---------- */
function applyFilter(root: El) {
  const q = (($("[data-filter-input]", root) as HTMLInputElement | null)?.value ?? "").toLowerCase().trim();
  const active = $("[data-filter-status][data-active=true]", root)?.dataset.filterStatus ?? "All";
  let shown = 0;
  $$("[data-row]", root).forEach((r) => {
    const ok = (!q || (r.dataset.text ?? "").includes(q)) && (active === "All" || r.dataset.status === active);
    r.toggleAttribute("hidden", !ok);
    if (ok) shown++;
  });
  $("[data-empty]", root)?.toggleAttribute("hidden", shown > 0);
}

/* ---------- Licznik znaków ---------- */
function updateCounter(input: HTMLInputElement | HTMLTextAreaElement) {
  const max = Number(input.dataset.max);
  const out = input.closest("label")?.querySelector<El>("[data-counter]");
  if (!out || !max) return;
  out.textContent = `${input.value.length}/${max}`;
  out.classList.toggle("text-warn", input.value.length > max);
  out.classList.toggle("text-muted", input.value.length <= max);
}

/* ---------- Podgląd SEO ---------- */
function updateSeo(form: El) {
  const t = $("[data-seo-title]", form) as HTMLInputElement | null;
  const d = $("[data-seo-desc]", form) as HTMLTextAreaElement | null;
  const pt = $("[data-seo-preview-title]", form);
  const pd = $("[data-seo-preview-desc]", form);
  if (t && pt) pt.textContent = t.value || pt.dataset.default || "";
  if (d && pd) pd.textContent = d.value || pd.dataset.default || "";
}

/* ---------- Modal potwierdzenia usuwania ---------- */
// Przycisk z data-confirm="nazwa" i data-delete-url="/api/..." → po potwierdzeniu DELETE i przeładowanie
// (albo przejście pod data-delete-redirect).
let pendingDelete: El | null = null;
function confirmModal(open: boolean, trigger: El | null = null) {
  const m = $("#confirm-modal");
  if (!m) return;
  m.classList.toggle("hidden", !open);
  m.classList.toggle("flex", open);
  pendingDelete = open ? trigger : null;
  if (open && trigger) {
    const t = $("#confirm-text");
    if (t) t.textContent = `“${trigger.dataset.confirm}” will be permanently deleted. This action cannot be undone.`;
  }
}

async function runPendingDelete() {
  const trigger = pendingDelete;
  confirmModal(false);
  const url = trigger?.dataset.deleteUrl;
  if (!trigger || !url) return;
  try {
    const res = await fetch(url, { method: "DELETE", credentials: "include" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    const redirect = trigger.dataset.deleteRedirect;
    if (redirect) location.href = redirect;
    else location.reload();
  } catch (err) {
    toast(`Error: ${(err as Error).message}`, "error");
  }
}

/* ---------- Klik (delegacja) ---------- */
document.addEventListener("click", (e) => {
  const t = e.target as El;

  if (t.closest("[data-sidebar-open]")) sidebar(true);
  if (t.closest("[data-sidebar-close]")) sidebar(false);

  const ct = t.closest<El>("[data-collapse-toggle]");
  if (ct) {
    const open = ct.getAttribute("aria-expanded") === "true";
    ct.setAttribute("aria-expanded", String(!open));
    document.getElementById(ct.dataset.collapseToggle!)?.toggleAttribute("hidden", open);
  }

  // dropdowny
  const dd = t.closest<El>("[data-dropdown]");
  $$("[data-dropdown]").forEach((d) => {
    if (d !== dd) $("[data-dropdown-menu]", d)?.setAttribute("hidden", "");
  });
  if (dd && t.closest("[data-dropdown-btn]")) {
    const menu = $("[data-dropdown-menu]", dd)!;
    menu.toggleAttribute("hidden");
  }

  // zakładki
  const tab = t.closest<El>("[data-tab]");
  if (tab) {
    const root = tab.closest<El>("[data-tabs]")!;
    activateTab(root, tab.dataset.tab!);
    history.replaceState(null, "", `#${tab.dataset.tab}`);
  }

  // toast
  const ts = t.closest<El>("[data-toast]");
  if (ts) {
    e.preventDefault();
    toast(ts.dataset.toast!, "info");
  }

  // repeater
  const add = t.closest<El>("[data-repeater-add]");
  if (add) addRow(add.closest<El>("[data-repeater]")!);
  const rm = t.closest<El>("[data-repeater-remove]");
  if (rm) {
    const rep = rm.closest<El>("[data-repeater]")!;
    rm.closest("[data-repeater-item]")?.remove();
    renumber(rep);
  }

  // chips
  const cr = t.closest<El>("[data-chip-remove]");
  if (cr) {
    const root = cr.closest<El>("[data-chips]")!;
    cr.closest("[data-chip]")?.remove();
    syncChips(root);
  }

  // obrazy: wyczyść pole
  const ic = t.closest<El>("[data-image-clear]");
  if (ic) {
    const root = ic.closest<El>("[data-image-field]")!;
    ($("[data-image-url]", root) as HTMLInputElement).value = "";
    updateImagePreview(root);
  }

  // rich text
  const rt = t.closest<El>("[data-rt-cmd]");
  if (rt) {
    const root = rt.closest<El>("[data-rt]")!;
    const ed = $("[data-rt-editor]", root)!;
    ed.focus();
    const cmd = rt.dataset.rtCmd!;
    if (cmd === "createLink") {
      const url = window.prompt("Link URL", "https://");
      if (url) document.execCommand(cmd, false, url);
    } else {
      document.execCommand(cmd, false, rt.dataset.value);
    }
    ($("[data-rt-input]", root) as HTMLInputElement).value = ed.innerHTML;
  }

  // filtry
  const fs = t.closest<El>("[data-filter-status]");
  if (fs) {
    const root = fs.closest<El>("[data-filter]")!;
    $$("[data-filter-status]", root).forEach((b) => (b.dataset.active = String(b === fs)));
    applyFilter(root);
  }

  // modal usuwania
  const cf = t.closest<El>("[data-confirm]");
  if (cf) confirmModal(true, cf);
  if (t.closest("[data-confirm-cancel]") || t.id === "confirm-modal") confirmModal(false);
  if (t.closest("[data-confirm-ok]")) runPendingDelete();

  // kopiowanie
  const cp = t.closest<El>("[data-copy]");
  if (cp) {
    navigator.clipboard
      .writeText(cp.dataset.copy!)
      .then(() => toast("Copied to clipboard", "info"))
      .catch(() => toast("Could not access the clipboard", "error"));
  }
});

// Przyciski paska edytora nie zabierają fokusu z edytowanego tekstu
document.addEventListener("mousedown", (e) => {
  if ((e.target as El).closest("[data-rt-cmd]")) e.preventDefault();
});

/* ---------- Input / change ---------- */
document.addEventListener("input", (e) => {
  const t = e.target as HTMLInputElement;
  if (t.matches("[data-max]")) updateCounter(t);
  if (t.matches("[data-filter-input]")) applyFilter(t.closest<El>("[data-filter]")!);

  const form = t.closest<El>("form");
  if (form && t.matches("[data-seo-title],[data-seo-desc]")) updateSeo(form);

  // slug z tytułu
  if (t.dataset.slugSrc && form) {
    const dst = form.querySelector<HTMLInputElement>(`[data-slug-dst="${t.dataset.slugSrc}"]`);
    if (dst && dst.dataset.touched !== "1") dst.value = slugify(t.value);
  }
  if (t.dataset.slugDst) t.dataset.touched = "1";

  if (t.matches("[data-image-url]")) updateImagePreview(t.closest<El>("[data-image-field]")!);

  if (t.matches("[data-rt-editor]")) {
    const root = t.closest<El>("[data-rt]")!;
    ($("[data-rt-input]", root) as HTMLInputElement).value = t.innerHTML;
  }
});

document.addEventListener("change", async (e) => {
  const t = e.target as HTMLInputElement;
  if (!t.matches("[data-image-upload]") || !t.files?.length) return;
  const root = t.closest<El>("[data-image-field]")!;
  const status = $("[data-image-status]", root);
  if (status) status.textContent = "Uploading…";
  try {
    const url = await uploadImage(t.files[0]);
    ($("[data-image-url]", root) as HTMLInputElement).value = url;
    updateImagePreview(root);
    toast("Image uploaded to the media library");
  } catch (err) {
    toast(`Upload failed: ${(err as Error).message}`, "error");
  } finally {
    t.value = "";
    if (status) status.textContent = "";
  }
});

/* ---------- Klawiatura ---------- */
document.addEventListener("keydown", (e) => {
  const t = e.target as HTMLInputElement;
  if (t.matches?.("[data-chips-input]")) {
    const root = t.closest<El>("[data-chips]")!;
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      addChip(root, t.value);
      t.value = "";
    } else if (e.key === "Backspace" && !t.value) {
      $$("[data-chip]", root).pop()?.remove();
      syncChips(root);
    }
  }
  if (e.key === "Escape") {
    confirmModal(false);
    sidebar(false);
    $$("[data-dropdown-menu]").forEach((m) => m.setAttribute("hidden", ""));
  }
});

/* ---------- Drag & drop obrazów na pole obrazka ---------- */
document.addEventListener("dragover", (e) => {
  const dz = (e.target as El).closest<El>("[data-dropzone]");
  if (dz) {
    e.preventDefault();
    dz.dataset.drag = "true";
  }
});
document.addEventListener("dragleave", (e) => {
  (e.target as El).closest<El>("[data-dropzone]")?.removeAttribute("data-drag");
});
document.addEventListener("drop", (e) => {
  const dz = (e.target as El).closest<El>("[data-dropzone]");
  if (!dz) return;
  e.preventDefault();
  dz.removeAttribute("data-drag");
  const input = $("[data-image-upload]", dz) as HTMLInputElement;
  if (e.dataTransfer?.files.length) {
    input.files = e.dataTransfer.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }
});

/* ---------- Wysyłka formularzy ---------- */
// Zamienia formularz na JSON:
// - checkbox z nazwą → true/false (także odznaczony),
// - pola "x[]" → tablica wartości,
// - pola repeatera "x[pole]" → tablica obiektów [{pole: ...}, ...] w kolejności wierszy.
export function formToJson(f: HTMLFormElement): Record<string, unknown> {
  const obj: Record<string, unknown> = {};
  const rows: Record<string, Record<string, string[]>> = {};
  // Repeatery z nazwą zawsze trafiają do JSON-a — także jako pusta lista
  $$("[data-repeater][data-name]", f).forEach((rep) => (obj[rep.dataset.name!] = []));
  const els = Array.from(f.elements) as HTMLInputElement[];
  for (const el of els) {
    if (!el.name || el.disabled || el.type === "file" || el.type === "submit" || el.type === "button") continue;
    if (el.type === "checkbox" && !el.name.endsWith("[]")) {
      obj[el.name] = el.checked;
      continue;
    }
    if ((el.type === "checkbox" || el.type === "radio") && !el.checked) continue;
    const nested = el.name.match(/^([^[]+)\[([^\]]+)\]$/);
    if (nested) {
      const [, root, field] = nested;
      rows[root] ??= {};
      (rows[root][field] ??= []).push(el.value);
    } else if (el.name.endsWith("[]")) {
      const key = el.name.slice(0, -2);
      ((obj[key] as string[]) ??= []).push(el.value);
    } else {
      obj[el.name] = el.value;
    }
  }
  for (const [root, fields] of Object.entries(rows)) {
    const count = Math.max(...Object.values(fields).map((v) => v.length));
    obj[root] = Array.from({ length: count }, (_, i) =>
      Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v[i] ?? ""]))
    );
  }
  return obj;
}

document.addEventListener("submit", async (e) => {
  const f = e.target as HTMLFormElement;
  const api = f.dataset.api;
  if (!api) return;
  e.preventDefault();

  // Przycisk z data-set-status ustawia pole "status" (np. "Save draft" / "Publish")
  const submitter = e.submitter as HTMLButtonElement | null;
  const setStatus = submitter?.dataset.setStatus;
  if (setStatus) {
    const statusField = f.querySelector<HTMLInputElement | HTMLSelectElement>('[name="status"]');
    if (statusField) statusField.value = setStatus;
  }

  // Edytory rich text — zsynchronizuj HTML do ukrytych pól
  $$("[data-rt]", f).forEach((root) => {
    ($("[data-rt-input]", root) as HTMLInputElement).value = $("[data-rt-editor]", root)!.innerHTML;
  });

  if (submitter) submitter.disabled = true;
  try {
    const res = await fetch(api, {
      method: (f.dataset.method ?? "POST").toUpperCase(),
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(formToJson(f)),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    toast(data.message || "Saved");
    const redirect = f.dataset.redirect || data.redirect;
    if (redirect) location.href = redirect;
    else if (f.dataset.reload !== undefined) location.reload();
    else if (f.dataset.reset !== undefined) f.reset();
  } catch (err) {
    toast(`Error: ${(err as Error).message}`, "error");
  } finally {
    if (submitter) submitter.disabled = false;
  }
});

/* ---------- Inicjalizacja ---------- */
function init() {
  $$("[data-repeater]").forEach((rep) => {
    let prefill: Record<string, string>[] = [];
    prefill = JSON.parse(rep.dataset.prefill ?? "[]");
    const n = prefill.length || Number(rep.dataset.initial ?? 1);
    for (let i = 0; i < n; i++) addRow(rep, prefill[i]);
  });
  $$("[data-chips]").forEach((c) => (c.dataset.values ?? "").split(",").forEach((v) => addChip(c, v)));
  $$("[data-max]").forEach((i) => updateCounter(i as HTMLInputElement));
  $$("form").forEach(updateSeo);
  $$("[data-filter]").forEach(applyFilter);

  $$("[data-image-field]").forEach(updateImagePreview);

  $$("[data-tabs]").forEach((root) => {
    const id = location.hash.slice(1);
    if (id && $(`[data-tab="${id}"]`, root)) activateTab(root, id);
  });

}
init();
