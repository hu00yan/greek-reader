// Vocabulary book: pure-localStorage known-words tracking (schema v1).
// Keyed by accent-stripped surface form (stripAccents output), with the
// best current lemma stored as info. Rendering hooks live in render.ts;
// this module owns storage, stats, bulk-confirm modal, the known-words
// review panel, and the toolbar controls. All DOM via textContent — never innerHTML.
import { glossLookup, loadGloss, stripAccents, type Gloss } from "./api";
import { openLexicon } from "./lexicon";

type El = HTMLElement;
const el = (tag: string, cls?: string, text?: string): El => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

const KEY = "greek-reader.vocab";

export type VocabMode = "highlight-unknown" | "off";

export type VocabLevel = 1 | 2 | 3; // 1 陌生/unknown, 2 学习中/learning, 3 熟悉/known

export interface VocabEntry {
  lemma?: string;
  ts: number;
  /** 1 unknown · 2 learning · 3 known (old entries without a level are 3). */
  level?: VocabLevel;
}

interface VocabData {
  v: 1;
  known: Record<string, VocabEntry>;
  settings: { mode: VocabMode };
}

function defaults(): VocabData {
  return { v: 1, known: {}, settings: { mode: "highlight-unknown" } };
}

let cache: VocabData | null = null;

function load(): VocabData {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw) as Partial<VocabData>;
      cache = {
        v: 1,
        known: d.known && typeof d.known === "object" ? d.known : {},
        settings: {
          mode:
            d.settings?.mode === "off" ? "off" : "highlight-unknown",
        },
      };
      return cache;
    }
  } catch {
    /* corrupted store -> reset */
  }
  cache = defaults();
  return cache;
}

function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(load()));
  } catch {
    /* private mode / quota — features degrade silently */
  }
}

export function isKnown(stripped: string): boolean {
  const e = load().known[stripped];
  return !!e && (e.level ?? 3) === 3;
}

export function isLearning(stripped: string): boolean {
  const e = load().known[stripped];
  return !!e && (e.level ?? 3) === 2;
}

export function getWordLevel(stripped: string): 1 | 2 | 3 {
  const e = load().known[stripped];
  if (!e) return 1;
  return (e.level ?? 3) as VocabLevel;
}

export function setWordLevel(stripped: string, level: VocabLevel, lemma?: string): void {
  const d = load();
  const prev = d.known[stripped];
  if (level === 1 && !lemma) {
    delete d.known[stripped];
  } else {
    d.known[stripped] = {
      lemma: lemma ?? prev?.lemma,
      ts: Date.now(),
      level,
    };
  }
  save();
}

export function markKnown(stripped: string, lemma?: string): void {
  setWordLevel(stripped, 3, lemma);
}

export function unmarkKnown(stripped: string): void {
  const d = load();
  delete d.known[stripped];
  save();
}

export function getMode(): VocabMode {
  return load().settings.mode;
}

export function setMode(mode: VocabMode): void {
  load().settings.mode = mode;
  save();
}

export function knownCount(): number {
  return Object.keys(load().known).length;
}

/** Serialize for export (About page download). */
export function exportJSON(): string {
  return JSON.stringify(load(), null, 1);
}

/** Merge an imported blob; returns unique forms added. */
export function importJSON(text: string): { added: number; bad: boolean } {
  let parsed: Partial<VocabData>;
  try {
    parsed = JSON.parse(text) as Partial<VocabData>;
  } catch {
    return { added: 0, bad: true };
  }
  if (!parsed || typeof parsed !== "object" ||
    typeof parsed.known !== "object" || parsed.known === null) {
    return { added: 0, bad: true };
  }
  const d = load();
  let added = 0;
  for (const [k, v] of Object.entries(parsed.known as Record<string, VocabEntry>)) {
    if (!k || k === "__proto__" || k === "constructor" || k === "prototype") continue;
    if (!Object.prototype.hasOwnProperty.call(d.known, k)) added += 1;
    d.known[k] = {
      lemma: typeof v?.lemma === "string" ? v.lemma : undefined,
      ts: typeof v?.ts === "number" ? v.ts : Date.now(),
    };
  }
  save();
  return { added, bad: false };
}

// ---- toolbar wiring -------------------------------------------------------

let chipEl: El | null = null;

/** Toolbar stats chip; render.ts creates it once per controls bar. */
export function attachChip(target: El): El {
  chipEl = el("span", "vocab-chip");
  chipEl.title = "Unknown / total word forms on this page";
  chipEl.setAttribute("aria-live", "polite");
  target.appendChild(chipEl);
  refreshChip();
  return chipEl;
}

/** Recompute the chip from the word spans currently on screen. */
export function refreshChip(): void {
  if (!chipEl) return;
  let total = 0;
  let unknown = 0;
  const mode = getMode();
  document
    .querySelectorAll<HTMLElement>(".greek-line .w:not(.speaker)")
    .forEach((sp) => {
      total += 1;
      if (mode === "off") return;
      const key = sp.dataset.stripped ?? "";
      if (!key || !isKnown(key)) unknown += 1;
    });
  if (!total) {
    chipEl.textContent = "";
    chipEl.hidden = true;
    return;
  }
  chipEl.hidden = false;
  chipEl.textContent = mode === "off"
    ? `${total} words · this page`
    : `unknown ${unknown} / ${total} · this page`;
}

/** Apply the current mode's dimming to every word span on screen.
 *  Spans carry data-stripped (set at render time). */
export function applyClasses(): void {
  const mode = getMode();
  // body-level state so CSS can gate dimming globally
  document.body.classList.toggle("vocab-highlight", mode === "highlight-unknown");
  document.querySelectorAll<HTMLElement>(".greek-line .w:not(.speaker)").forEach((sp) => {
    const key = sp.dataset.stripped ?? "";
    const known = !!key && isKnown(key);
    const learning = !!key && isLearning(key);
    sp.classList.toggle("vk", mode === "highlight-unknown" && known);
    sp.classList.toggle("vl", mode === "highlight-unknown" && learning);
    const group = sp.closest(".wgroup");
    group?.classList.toggle("is-known", known);
    group?.classList.toggle("is-learning", learning);
  });
  refreshChip();
}

/** Build the menu items for the compact Vocab drop-down (used by the
 *  reading toolbar). Returns the buttons to append to a .menu-pop body. */
export function vocabMenuItems(): El[] {
  const out: El[] = [];
  const hiBtn = el("button", "menu-item", "Highlight unknown") as HTMLButtonElement;
  hiBtn.type = "button";
  hiBtn.title = "Dim words you already know (V)";
  const paintMode = (): void => {
    hiBtn.setAttribute("aria-pressed", String(getMode() === "highlight-unknown"));
    hiBtn.classList.toggle("is-on", getMode() === "highlight-unknown");
  };
  hiBtn.addEventListener("click", () => {
    setMode(getMode() === "highlight-unknown" ? "off" : "highlight-unknown");
    paintMode();
    applyClasses();
  });
  paintMode();
  out.push(hiBtn);

  const markAll = el("button", "menu-item", "Mark page known") as HTMLButtonElement;
  markAll.type = "button";
  markAll.title = "Mark every word form on this page as known";
  markAll.addEventListener("click", () => {
    const forms = new Set<string>();
    document
      .querySelectorAll<HTMLElement>(".greek-line .w:not(.speaker)")
      .forEach((sp) => {
        const key = sp.dataset.stripped ?? "";
        if (key && !isKnown(key)) forms.add(key);
      });
    confirmModal(forms.size, () => {
      const prev: Record<string, VocabEntry | undefined> = {};
      for (const f of forms) {
        prev[f] = load().known[f] ? { ...load().known[f] } : undefined;
        markKnown(f, undefined);
      }
      applyClasses();
      showUndoToast(`${forms.size} word form${forms.size === 1 ? "" : "s"} marked known`, () => {
        const d = load();
        for (const f of forms) {
          if (prev[f]) d.known[f] = prev[f]!;
          else delete d.known[f];
        }
        save();
        applyClasses();
      });
    });
  });
  out.push(markAll);

  const listBtn = el("button", "menu-item", "Known list") as HTMLButtonElement;
  listBtn.type = "button";
  listBtn.title = "Review your known words";
  listBtn.addEventListener("click", openVocabPanel);
  out.push(listBtn);
  return out;
}

/** Toggle group + bulk helper button; returns the root to append. */
export function toolbarControls(): El {
  const group = el("span", "vocab-group");

  const label = el("span", "vocab-label", "Vocab:");
  group.appendChild(label);

  const offBtn = el("button", undefined, "Off") as HTMLButtonElement;
  const hiBtn = el("button", undefined, "Highlight unknown") as HTMLButtonElement;
  offBtn.type = hiBtn.type = "button";
  const paint = (): void => {
    const m = getMode();
    offBtn.setAttribute("aria-pressed", String(m === "off"));
    hiBtn.setAttribute("aria-pressed", String(m === "highlight-unknown"));
  };
  offBtn.addEventListener("click", () => {
    setMode("off");
    paint();
    applyClasses();
  });
  hiBtn.addEventListener("click", () => {
    setMode("highlight-unknown");
    paint();
    applyClasses();
  });
  paint();
  group.appendChild(offBtn);
  group.appendChild(hiBtn);

  const markAll = el("button", undefined, "Mark page known") as HTMLButtonElement;
  markAll.type = "button";
  markAll.title = "Mark every word form on this page as known";
  markAll.addEventListener("click", () => {
    const forms = new Set<string>();
    document
      .querySelectorAll<HTMLElement>(".greek-line .w:not(.speaker)")
      .forEach((sp) => {
        const key = sp.dataset.stripped ?? "";
        if (key && !isKnown(key)) forms.add(key);
      });
    confirmModal(
      forms.size,
      () => {
        const lemmaSample: string | undefined = undefined;
        for (const f of forms) markKnown(f, lemmaSample);
        applyClasses();
      },
    );
  });
  group.appendChild(markAll);

  const listBtn = el("button", undefined, "Known list") as HTMLButtonElement;
  listBtn.type = "button";
  listBtn.title = "Review your known words";
  listBtn.addEventListener("click", openVocabPanel);
  group.appendChild(listBtn);

  return group;
}

/** Review / manage panel for the known-words list (toolbar "Known list"). */
export function openVocabPanel(): void {
  document.querySelector(".vocab-panel")?.remove();
  const panel = el("div", "star-panel vocab-panel");
  const head = el("div", "star-panel-head");
  const title = el("strong");
  head.appendChild(title);
  const close = el("button", "close-btn", "×") as HTMLButtonElement;
  close.type = "button";
  close.setAttribute("aria-label", "Close known words");
  close.addEventListener("click", () => panel.remove());
  head.appendChild(close);
  panel.appendChild(head);
  const actions = el("div", "vocab-panel-actions");
  const ankiBtn = el("button", "vocab-anki-btn", "Export Anki CSV") as HTMLButtonElement;
  ankiBtn.type = "button";
  ankiBtn.title = "Download the learning/known list as a CSV for Anki import";
  ankiBtn.addEventListener("click", exportAnkiCsv);
  actions.appendChild(ankiBtn);
  panel.appendChild(actions);
  const note = el("p", "star-panel-empty");
  const filterInp = el("input", "vocab-filter") as HTMLInputElement;
  filterInp.type = "search";
  filterInp.placeholder = "Filter known words…";
  filterInp.setAttribute("aria-label", "Filter known words");
  filterInp.autocomplete = "off";
  filterInp.hidden = true;
  filterInp.addEventListener("input", () => renderAll());
  const listEl = el("ul", "star-list vocab-list");
  panel.appendChild(filterInp);
  panel.appendChild(note);
  panel.appendChild(listEl);

  const shown: Array<[string, VocabEntry]> = [];
  let renderSeq = 0;
  const renderAll = (): void => {
    const seq = ++renderSeq;
    const rawAll = Object.entries(load().known)
      .sort((a, b) => (b[1]?.ts ?? 0) - (a[1]?.ts ?? 0));
    const q = stripAccents(filterInp.value.trim());
    const all = q
      ? rawAll.filter(([k, e]) =>
          k.includes(q) || stripAccents(e.lemma ?? "").includes(q))
      : rawAll;
    filterInp.hidden = rawAll.length <= 8;
    title.textContent = q
      ? `Known words (${all.length} of ${rawAll.length})`
      : `Known words (${rawAll.length})`;
    listEl.replaceChildren();
    shown.length = 0;
    if (!rawAll.length) {
      note.hidden = false;
      note.textContent = "No known words yet — click a word and “Mark known ✓”, or use “Mark page known”.";
      return;
    }
    if (!all.length) {
      note.hidden = false;
      note.textContent = `No known words match “${filterInp.value.trim()}”.`;
      return;
    }
    note.hidden = true;
    for (const [key, entry] of all.slice(0, 300)) {
      shown.push([key, entry]);
      const li = el("li");
      const row = el("div", "vocab-row");
      const label = entry.lemma || key;
      const word = el("button", "vocab-word", label) as HTMLButtonElement;
      word.type = "button";
      word.title = "Look up in the lexicon";
      word.addEventListener("click", () => {
        panel.remove();
        openLexicon(label);
      });
      row.appendChild(word);
      const lvl = entry.level ?? 3;
      if (lvl === 2) row.appendChild(el("span", "vocab-lvl learning", "学习中"));
      const rm = el("button", "star-rm", "✕") as HTMLButtonElement;
      rm.type = "button";
      rm.title = "Remove from known words";
      rm.setAttribute("aria-label", `Remove ${label}`);
      rm.addEventListener("click", () => {
        unmarkKnown(key);
        applyClasses();
        renderAll();
      });
      row.appendChild(rm);
      li.appendChild(row);
      li.appendChild(el("div", "vocab-gloss"));
      listEl.appendChild(li);
    }
    if (all.length > shown.length) {
      listEl.appendChild(el("li", "vocab-more",
        `…and ${all.length - shown.length} more`));
    }
    // glosses for the listed lemmas load lazily (shards cached per letter)
    const lemmas = Array.from(new Set(shown
      .map(([, e]) => e.lemma).filter((l): l is string => !!l)));
    if (lemmas.length) {
      void loadGloss(lemmas).then((glosses) => {
        if (!panel.isConnected || seq !== renderSeq) return;
        const rows = listEl.querySelectorAll<HTMLElement>(".vocab-gloss");
        shown.forEach(([, e], i) => {
          const g: Gloss | undefined = e.lemma
            ? glossLookup(glosses, e.lemma) : undefined;
          if (g && rows[i]) rows[i].textContent = g.g;
        });
      }).catch(() => {});
    }
  };
  document.body.appendChild(panel);
  renderAll();
}

/** Explicit-click confirmation modal for bulk marking. */
let undoToastTimer = 0;
function showUndoToast(text: string, undo: () => void): void {
  document.querySelector(".vocab-undo")?.remove();
  const toast = el("div", "vocab-undo");
  toast.setAttribute("role", "status");
  toast.appendChild(el("span", undefined, text));
  const btn = el("button", "vocab-undo-btn", "Undo") as HTMLButtonElement;
  btn.type = "button";
  btn.addEventListener("click", () => {
    undo();
    toast.remove();
  });
  toast.appendChild(btn);
  document.body.appendChild(toast);
  window.clearTimeout(undoToastTimer);
  undoToastTimer = window.setTimeout(() => toast.remove(), 6000);
}

/** Download the vocabulary list as an Anki-friendly CSV (front, back). */
export function exportAnkiCsv(): void {
  const d = load();
  const rows: string[] = ["Front,Back"];
  for (const [form, e] of Object.entries(d.known)) {
    const level = e.level ?? 3;
    if (level < 2) continue;
    const front = form;
    const back = [e.lemma ? `lemma: ${e.lemma}` : "", level === 2 ? "status: learning" : "status: known"]
      .filter(Boolean).join(" · ");
    const esc = (v: string): string => `"${v.replace(/"/g, '""')}"`;
    rows.push(`${esc(front)},${esc(back)}`);
  }
  const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "greek-reader-vocab.csv";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function confirmModal(uniqueCount: number, onConfirm: () => void): void {
  if (uniqueCount === 0) return;
  const backdrop = el("div", "modal-backdrop");
  const card = el("div", "modal-card");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.appendChild(el("h3", undefined, "Mark whole page known?"));
  card.appendChild(el("p", "modal-text",
    `${uniqueCount} unknown word form${uniqueCount === 1 ? "" : "s"} on this ` +
    `page will be added to your vocabulary book.`,
  ));
  const row = el("div", "modal-row");
  const cancel = el("button", undefined, "Cancel") as HTMLButtonElement;
  cancel.type = "button";
  const ok = el("button", "modal-ok", `Mark ${uniqueCount} known`) as HTMLButtonElement;
  ok.type = "button";
  cancel.addEventListener("click", () => backdrop.remove());
  ok.addEventListener("click", () => {
    onConfirm();
    backdrop.remove();
  });
  row.appendChild(cancel);
  row.appendChild(ok);
  card.appendChild(row);
  backdrop.appendChild(card);
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) backdrop.remove();
  });
  document.body.appendChild(backdrop);
  ok.focus();
}
