// Cała interaktywność interfejsu (bez logiki backendu): zakładki, formularze, toasty, repeatery itd.
// Wszystko działa na delegacji zdarzeń i atrybutach data-*, więc łatwo to później podmienić / rozbudować.

type El = HTMLElement;
const $ = (s: string, r: ParentNode = document) => r.querySelector<El>(s);
const $$ = (s: string, r: ParentNode = document) => Array.from(r.querySelectorAll<El>(s));

/* ---------- Toast ---------- */
export function toast(msg: string, kind: "ok" | "info" = "ok") {
  const box = $("#toasts");
  if (!box) return;
  const el = document.createElement("div");
  el.className =
    "pointer-events-auto flex items-center gap-2.5 rounded-lg border border-line2 bg-[#172338] px-4 py-3 text-xs font-medium text-ink shadow-xl shadow-black/40";
  el.innerHTML = `<span class="size-1.5 rounded-full ${kind === "ok" ? "bg-ok" : "bg-accent"}"></span><span></span>`;
  (el.lastElementChild as El).textContent = msg;
  box.appendChild(el);
  setTimeout(() => {
    el.style.transition = "opacity .3s";
    el.style.opacity = "0";
    setTimeout(() => el.remove(), 300);
  }, 3200);
}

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

/* ---------- Image fields ---------- */
function renderImages(input: HTMLInputElement) {
  const root = input.closest<El>("[data-image-field]")!;
  const box = $("[data-image-preview]", root)!;
  box.innerHTML = "";
  Array.from(input.files ?? []).forEach((f) => {
    const d = document.createElement("div");
    d.className = "group relative aspect-video overflow-hidden rounded-lg border border-line";
    d.innerHTML = `<img alt="" class="size-full object-cover"><button type="button" data-image-clear class="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-md bg-black/60 text-white opacity-0 transition group-hover:opacity-100" aria-label="Remove">×</button>`;
    (d.querySelector("img") as HTMLImageElement).src = URL.createObjectURL(f);
    box.appendChild(d);
  });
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

/* ---------- Modal potwierdzenia ---------- */
let pendingName = "";
function confirmModal(open: boolean, name = "") {
  const m = $("#confirm-modal");
  if (!m) return;
  m.classList.toggle("hidden", !open);
  m.classList.toggle("flex", open);
  if (open) {
    pendingName = name;
    const t = $("#confirm-text");
    if (t) t.textContent = `“${name}” will be permanently deleted. This action cannot be undone.`;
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

  // obrazy
  const ic = t.closest<El>("[data-image-clear]");
  if (ic) {
    e.preventDefault();
    const root = ic.closest<El>("[data-image-field]")!;
    ($("[data-image-input]", root) as HTMLInputElement).value = "";
    $("[data-image-preview]", root)!.innerHTML = "";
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
  if (cf) confirmModal(true, cf.dataset.confirm!);
  if (t.closest("[data-confirm-cancel]") || t.id === "confirm-modal") confirmModal(false);
  if (t.closest("[data-confirm-ok]")) {
    confirmModal(false);
    toast(`“${pendingName}” deleted (demo – nothing was removed)`);
  }

  // kopiowanie
  const cp = t.closest<El>("[data-copy]");
  if (cp) {
    navigator.clipboard?.writeText(cp.dataset.copy!).catch(() => {});
    toast("Copied to clipboard", "info");
  }

  // biblioteka mediów
  const mi = t.closest<El>("[data-media-item]");
  if (mi) {
    $$("[data-media-item]").forEach((i) => (i.dataset.selected = String(i === mi)));
    $("[data-media-empty]")?.setAttribute("hidden", "");
    $("[data-media-detail]")?.removeAttribute("hidden");
    $$("[data-media-field]").forEach((f) => {
      const v = mi.dataset[f.dataset.mediaField!] ?? "";
      if (f instanceof HTMLInputElement || f instanceof HTMLTextAreaElement) f.value = v;
      else f.textContent = v;
    });
    const prev = $("[data-media-preview]");
    if (prev) prev.style.cssText = mi.dataset.tile ?? "";
    const c = $("[data-media-copy]");
    if (c) c.dataset.copy = mi.dataset.url ?? "";
  }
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

  if (t.matches("[data-rt-editor]")) {
    const root = t.closest<El>("[data-rt]")!;
    ($("[data-rt-input]", root) as HTMLInputElement).value = t.innerHTML;
  }
});

document.addEventListener("change", (e) => {
  const t = e.target as HTMLInputElement;
  if (t.matches("[data-image-input]")) renderImages(t);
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

/* ---------- Drag & drop obrazów ---------- */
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
  const input = $("[data-image-input]", dz) as HTMLInputElement;
  if (e.dataTransfer?.files.length) {
    input.files = e.dataTransfer.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }
});

/* ---------- Wysyłka formularzy ---------- */
// Formularze z atrybutem data-api wysyłają dane do backendu Express.
// Pozostałe (data-demo) tylko pokazują toast.
document.addEventListener("submit", async (e) => {
  const f = e.target as HTMLFormElement;
  const api = f.dataset.api;

  // Backend mode
  if (api) {
    e.preventDefault();

    // Jeśli kliknięty przycisk ma atrybut data-set-status,
    // ustaw pole "status" w formularzu przed wysłaniem
    const submitter = e.submitter as HTMLElement | null;
    const setStatus = submitter?.dataset.setStatus;
    if (setStatus) {
      const statusField = f.querySelector<HTMLElement>('[name="status"]');
      if (statusField instanceof HTMLSelectElement) {
        statusField.value = setStatus;
      } else if (statusField instanceof HTMLInputElement) {
        statusField.value = setStatus;
      } else {
        // Dodaj ukryty input, bo pole może nie istnieć (np. w formularzu bez aside)
        const hidden = document.createElement("input");
        hidden.type = "hidden";
        hidden.name = "status";
        hidden.value = setStatus;
        f.appendChild(hidden);
      }
    }

    const fd = new FormData(f);
    const hasFiles = Array.from(
      f.querySelectorAll<HTMLInputElement>('input[type="file"]')
    ).some((i) => (i.files?.length ?? 0) > 0);

    const method = (f.dataset.method ?? "POST").toUpperCase();
    const init: RequestInit = {
      method,
      credentials: "include",
    };
    if (hasFiles) {
      init.body = fd;
    } else {
      init.headers = { "Content-Type": "application/json" };
      // Dla PUT/POST bez plików — wyślij jako JSON
      const obj: Record<string, unknown> = {};
      fd.forEach((v, k) => {
        // Powtarzalne pola (np. featured[]) — zbierz w tablicę
        if (k.endsWith("[]")) {
          const key = k.slice(0, -2);
          if (!obj[key]) obj[key] = [];
          (obj[key] as unknown[]).push(v);
        } else if (obj[k] !== undefined) {
          // Drugi wystąpek tej samej nazwy → zamień w tablicę
          if (!Array.isArray(obj[k])) obj[k] = [obj[k]];
          (obj[k] as unknown[]).push(v);
        } else {
          obj[k] = v;
        }
      });
      // Pola repeaterów typu highlights[icon] → highlights: [{icon, ...}]
      const nested: Record<string, Record<string, string>> = {};
      for (const k of Object.keys(obj)) {
        const m = k.match(/^([^\[]+)\[([^\]]+)\]$/);
        if (m) {
          const [, root, field] = m;
          if (!nested[root]) nested[root] = {};
          nested[root][field] = String(obj[k]);
          delete obj[k];
        }
      }
      Object.assign(obj, nested);
      init.body = JSON.stringify(obj);
    }

    try {
      const res = await fetch(api, init);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      toast(data.message || "Saved");
      const redirect = f.dataset.redirect || data.redirect;
      if (redirect) location.href = redirect;
    } catch (err) {
      toast(`Error: ${(err as Error).message}`, "info");
    }
    return;
  }

  // Demo mode
  if (f.matches("form[data-demo]")) {
    e.preventDefault();
    const msg = (e.submitter as El | null)?.dataset.msg ?? f.dataset.demo ?? "Saved";
    toast(`${msg} (demo mode – backend not connected yet)`);
  }
});

/* ---------- Inicjalizacja ---------- */
function init() {
  $$("[data-repeater]").forEach((rep) => {
    let prefill: Record<string, string>[] = [];
    try {
      prefill = JSON.parse(rep.dataset.prefill ?? "[]");
    } catch {}
    const n = prefill.length || Number(rep.dataset.initial ?? 1);
    for (let i = 0; i < n; i++) addRow(rep, prefill[i]);
  });
  $$("[data-chips]").forEach((c) => (c.dataset.values ?? "").split(",").forEach((v) => addChip(c, v)));
  $$("[data-max]").forEach((i) => updateCounter(i as HTMLInputElement));
  $$("form").forEach(updateSeo);
  $$("[data-filter]").forEach(applyFilter);

  $$("[data-tabs]").forEach((root) => {
    const id = location.hash.slice(1);
    if (id && $(`[data-tab="${id}"]`, root)) activateTab(root, id);
  });

  const g = $("[data-greeting]");
  if (g) {
    const h = new Date().getHours();
    const part = h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
    g.textContent = `${part}, Administrator`;
  }
}
init();
