// Lexicon drawer: one search box resolving ANY Greek input.
// Two lookup paths, results merged:
//   1. morph shards (accent-stripped form -> candidate lemma cards + glosses)
//   2. direct LSJ headword prefix scan over the gloss shard of the query's
//      first letter.
// Beta Code input is detected by TLG markers (* ) ( ) / \ = | +) and
// converted via fromBeta before lookup; raw input is always tried too.
// Keyboard: Enter focuses first result; ArrowUp/Down navigate; Esc closes.
import { fromBeta } from "./betacode";
import { attachDrawerResize } from "./drawer-resize";
import { fetchJSON, glossLookup, loadCatalog, loadMorph, loadGloss, loadPriors, stripAccents,
  type Gloss, type GlossSense, type Parse } from "./api";
import { lemmaKey, priorSurfaceKey, type PriorMap } from "./parse-rank";
import {
  mergeFeatures, morphClass, MORPH_CLASS_LABEL, splitByMorphClass,
} from "./parse-merge";
import { loadConcordance, type ConcordExample } from "./concordance";
import { markLayerClosed, markLayerOpen } from "./overlay-stack";

type El = HTMLElement;
const el = (tag: string, cls?: string, text?: string): El => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text; // never innerHTML
  return e;
};

// TLG Beta Code markers; also plain digits-as-homonym style like "o9eos"
const BETA_RE = /[*()\\\/+=|\d]/;

// ---- Homeric dictionaries: Autenrieth + Cunliffe ---------------------------
// Shards keyed by strip_accents(lemma) -> {u, g, src}; same first-letter
// sharding as gloss shards. Loaded ONLY while reading Homer.
export interface HomerEntry {
  u: string;
  g: string;
  src: string;
}

export const HOMER_DICTS = [
  { id: "autenrieth", label: "Autenrieth", dir: "data/dicts/homer" },
  { id: "cunliffe", label: "Cunliffe", dir: "data/dicts/cunliffe" },
] as const;

export type HomerDictId = (typeof HOMER_DICTS)[number]["id"];

let homerActiveCache: boolean | null = null;
const homerShards = new Map<string, Record<string, HomerEntry> | null>();
export let dictSource: "lsj" | HomerDictId = "lsj";

export function setDictSource(src: "lsj" | HomerDictId): void {
  dictSource = src;
}

function invalidateHomerContext(): void {
  homerActiveCache = null;
}
if (!(window as unknown as Record<string, unknown>).__homerCtxHook) {
  (window as unknown as Record<string, unknown>).__homerCtxHook = true;
  window.addEventListener("hashchange", invalidateHomerContext);
}

/** True when the CURRENT route is a work by Homer (catalog author check). */
export async function isHomerActive(): Promise<boolean> {
  if (homerActiveCache !== null) return homerActiveCache;
  const m = location.hash.replace(/^#\/?/, "")
    .match(/^(tlg\d{4})\/([^/?]+)/);
  let active = false;
  if (m) {
    try {
      const catalog = await loadCatalog();
      const author = catalog.authors.find((a) => a.tlg === m[1]);
      const work = author?.works.find((w) => w.id === m[2]);
      active = !!author && !!work && /homer/i.test(author.name);
    } catch { /* catalog unavailable — treat as non-Homer */ }
  }
  homerActiveCache = active;
  return active;
}

/** Lazy letter-shard fetch per Homeric dictionary. Non-Homer routes return
 *  an empty map WITHOUT any network request (letter-set skipped). */
export async function fetchHomerEntries(
  dictId: HomerDictId,
  lemmas: string[],
): Promise<Map<string, HomerEntry>> {
  const out = new Map<string, HomerEntry>();
  if (!(await isHomerActive())) return out;
  const dir = HOMER_DICTS.find((d) => d.id === dictId)!.dir;
  const letters = Array.from(new Set(
    lemmas.map((l) => firstBetaLetter(stripAccents(l)))
      .filter((l) => /^[a-z]$/.test(l)),
  ));
  await Promise.all(letters.map(async (letter) => {
    const cacheKey = `${dictId}:${letter}`;
    if (!homerShards.has(cacheKey)) {
      const shard = await fetchJSON<Record<string, HomerEntry> | null>(
        `${dir}/${letter}.json`,
      ).catch(() => null);
      homerShards.set(cacheKey, shard);
    }
  }));
  for (const lemma of lemmas) {
    const key = stripAccents(lemma);
    const letter = firstBetaLetter(key);
    const entry = homerShards.get(`${dictId}:${letter}`)?.[key];
    if (entry) out.set(key, entry);
  }
  return out;
}

let drawer: El | null = null;
let input: HTMLInputElement | null = null;
let hint: El | null = null;
let results: El | null = null;
let searchSeq = 0;
let srcFilter: El | null = null;
function ensureDrawer(): El {
  if (drawer) return drawer;
  drawer = el("aside", "drawer left hidden");
  drawer.setAttribute("aria-label", "Lexicon");

  const close = el("button", "close-btn", "×");
  close.setAttribute("aria-label", "Close lexicon");
  close.addEventListener("click", closeLexicon);
  drawer.appendChild(close);

  drawer.appendChild(el("h2", undefined, "Lexicon"));

  input = el("input", "lex-search") as HTMLInputElement;
  input.type = "search";  input.placeholder = "Greek or Beta Code — λόγος or lo/gos";
  input.setAttribute("aria-label", "Lexicon search");
  input.autocomplete = "off";
  input.spellcheck = false;
  drawer.appendChild(input);

  hint = el("p", "lex-beta-hint");
  hint.setAttribute("aria-live", "polite");
  drawer.appendChild(hint);

  // source filter [LSJ | Autenrieth | Cunliffe] — Homeric dicts only while
  // reading Homer
  srcFilter = el("div", "lex-src-filter");
  const lsjBtn = el("button", "lex-src-btn", "LSJ") as HTMLButtonElement;
  lsjBtn.type = "button";
  const paint = (): void => {
    lsjBtn.setAttribute("aria-pressed", String(dictSource === "lsj"));
    for (const d of HOMER_DICTS) {
      const btn = srcFilter!.querySelector<HTMLElement>(
        `.lex-src-btn[data-src="${d.id}"]`);
      btn?.setAttribute("aria-pressed", String(dictSource === d.id));
    }
  };
  lsjBtn.addEventListener("click", () => {
    setDictSource("lsj"); paint(); void runSearch();
  });
  srcFilter.appendChild(lsjBtn);
  const homButtons: HTMLButtonElement[] = [];
  for (const d of HOMER_DICTS) {
    const b = el("button", "lex-src-btn lex-src-homeric",
      d.label) as HTMLButtonElement;
    b.type = "button";
    b.dataset.src = d.id;
    b.classList.add("hidden"); // revealed by refreshSourceFilter()
    b.addEventListener("click", () => {
      if (b.classList.contains("hidden")) return;
      setDictSource(d.id); paint(); void runSearch();
    });
    srcFilter.appendChild(b);
    homButtons.push(b);
  }
  paint();
  drawer.appendChild(srcFilter);

  results = el("div", "lex-results");
  drawer.appendChild(results);

  input.addEventListener("input", () => void runSearch());
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      focusResult(0);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      moveFocus(e.key === "ArrowDown" ? 1 : -1);
    }
  });
  document.body.appendChild(drawer);
  attachDrawerResize(drawer, "left");
  return drawer;
}

async function refreshSourceFilter(): Promise<void> {
  const active = await isHomerActive();
  for (const d of HOMER_DICTS) {
    const btn = srcFilter?.querySelector<HTMLElement>(
      `.lex-src-btn[data-src="${d.id}"]`);
    if (!btn) continue;
    btn.classList.toggle("hidden", !active);
  }
  if (!active && dictSource !== "lsj") {
    setDictSource("lsj");
    void runSearch();
  }
}

export function openLexicon(prefill?: string): void {
  const d = ensureDrawer();
  d.classList.remove("hidden");
  document.body.classList.add("lexicon-open");
  markLayerOpen("lexicon");
  void refreshSourceFilter();
  if (prefill && input) {
    input.value = prefill;
  }
  if (input) {
    void runSearch();
    input.focus();
    input.select();
  }
}

export function closeLexicon(): void {
  drawer?.classList.add("hidden");
  document.body.classList.remove("lexicon-open");
  markLayerClosed("lexicon");
}

export function toggleLexicon(): void {
  if (!drawer || drawer.classList.contains("hidden")) openLexicon();
  else closeLexicon();
}

// Keyboard shortcut: L toggles the Lexicon drawer (when not typing). Escape
// is handled centrally in main.ts so it closes only the topmost overlay.
document.addEventListener("keydown", (e) => {
  if (e.key !== "l" && e.key !== "L") return;
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target as HTMLElement | null;
  if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" ||
    t.tagName === "SELECT" || t.isContentEditable)) return;
  e.preventDefault();
  toggleLexicon();
});

export function lexiconButton(label = "Lexicon"): El {
  const b = el("button", undefined, label) as HTMLButtonElement;
  b.type = "button";
  b.title = "Open or close the Lexicon (key: L)";
  b.addEventListener("click", () => toggleLexicon());
  return b;
}

/* ---------------- lookups ---------------- */

interface LemmaHit {
  lemma: string;       // Unicode lemma as stored
  parses: Parse[];
  gloss?: Gloss;
  src: "morph" | "lsj";
}

async function runSearch(): Promise<void> {
  const d = ensureDrawer();
  const raw = input?.value ?? "";
  const q = raw.trim();
  const seq = ++searchSeq;
  results!.replaceChildren();

  // beta-code conversion (raw input is always tried as well)
  let converted: string | null = null;
  if (q && BETA_RE.test(q)) {
    try {
      const u = fromBeta(q);
      if (u !== q) converted = u;
    } catch { /* fall back to raw only */ }
  }
  hint!.textContent =
    converted !== null ? "β-code detected" : "";

  if (!q) {
    results!.appendChild(
      el("p", "lex-hint-empty",
        "Type a Greek form (exact or accent-less) or an LSJ headword prefix."),
    );
    return;
  }

  if (dictSource !== "lsj") {
    const queries = Array.from(new Set(
      [
        q,
        converted ?? "",
        stripAccents(q),
        converted ? stripAccents(converted) : "",
      ].filter((x): x is string => !!x),
    ));
    let homerHits: Array<{ lemma: string; entry: HomerEntry }> = [];
    for (const qq of queries) {
      const stripped = stripAccents(qq);
      const letter = firstBetaLetter(stripped);
      const cacheKey = `${dictSource}:${letter}`;
      if (!/^[a-z]$/.test(letter)) continue;
      if (!homerShards.has(cacheKey)) {
        const dir = HOMER_DICTS.find((d) => d.id === dictSource)!.dir;
        const shard = await fetchJSON<Record<string, HomerEntry> | null>(
          `${dir}/${letter}.json`,
        ).catch(() => null);
        homerShards.set(cacheKey, shard);
      }
      const shard = homerShards.get(cacheKey);
      if (!shard) continue;
      for (const k of Object.keys(shard)
        .filter((k) => k.startsWith(stripped))
        .sort()
        .slice(0, 25)) {
        homerHits.push({ lemma: shard[k]?.u ?? k, entry: shard[k] });
      }
    }
    if (seq !== searchSeq) return;
    homerHits = homerHits.slice(0, 40);
    for (const h of homerHits) {
      const card = el("button", "lex-card") as HTMLButtonElement;
      card.type = "button";
      card.appendChild(el("span", "lex-src", "Homeric"));
      card.appendChild(el("div", "lemma", h.lemma || "?"));
      card.appendChild(el("div", "gloss", h.entry.g));
      results!.appendChild(card);
    }
    if (!homerHits.length) {
      results!.appendChild(
        el("p", "lex-hint-empty",
          `No Homeric dictionary matches for \u201c${converted ?? q}\u201d.`),
      );
    }
    return;
  }

  const queries = Array.from(new Set(
    [converted, q].filter((x): x is string => !!x),
  ));
  const hits = await Promise.all(queries.map(lookupAll));
  if (seq !== searchSeq) return; // stale keystroke
  const seen = new Set<string>();
  let shown = 0;
  for (const list of hits) {
    for (const h of list) {
      // accent-kept key: θέα and θεά are different lemmas, not duplicates
      const k = `${lemmaKey(h.lemma)}|${h.src}`;
      if (seen.has(k)) continue;
      seen.add(k);
      results!.appendChild(hitCard(h));
      shown += 1;
      if (shown >= 40) break;
    }
    if (shown >= 40) break;
  }
  if (!shown) {
    results!.appendChild(
      el("p", "lex-hint-empty",
        `No matches for “${converted ?? q}”.`),
    );
  }
  void d;
}

/** Morph-form lookup + LSJ headword prefix for one query string. */
async function lookupAll(q: string): Promise<LemmaHit[]> {
  const out: LemmaHit[] = [];
  const stripped = stripAccents(q);
  try {
    const morph = await loadMorph([q]);
    const parses = morph.get(stripped) ?? [];
    if (parses.length) {
      // Candidates in prior-ranked order: the most likely lemma first, same
      // order the reader's default card shows. The prior map is keyed by the
      // apostrophe-free surface, which is exactly the elided form here.
      const prior = await loadPriors([q]).catch(() => new Map() as PriorMap);
      const list = prior.get(priorSurfaceKey(q));
      const lemmaRank = (lemma: string): number => {
        if (!list) return 0;
        const want = lemmaKey(lemma);
        const at = list.findIndex(([l]) => l === want);
        return at < 0 ? 0 : list.length - at;
      };
      const lemmas = Array.from(new Set(parses.map((p) => p.l)))
        .sort((a, b) => lemmaRank(b) - lemmaRank(a));
      const glosses = await loadGloss(lemmas).catch(() =>
        new Map<string, Gloss>());
      for (const l of lemmas) {
        out.push({
          lemma: l,
          parses: parses.filter((p) => p.l === l),
          gloss: glossLookup(glosses, l),
          src: "morph",
        });
      }
    }
  } catch { /* shards missing — LSJ path may still answer */ }

  // LSJ headword prefix over the first-letter shard
  const letter = /^[a-z]$/.test(firstBetaLetter(stripped))
    ? firstBetaLetter(stripped)
    : null;
  if (letter) {
    const shard = await fetchJSON<Record<string, Gloss>>(
      `data/gloss/${letter}.json`,
    ).catch(() => null);
    if (shard) {
      // The shard holds both stripped fallback keys and accent-kept exact
      // keys (homograph groups), so match on the accent-folded key and
      // dedupe by headword instead of taking raw key order.
      const seenU = new Set<string>();
      const keys = Object.keys(shard)
        .filter((k) => stripAccents(k).startsWith(stripped))
        // shortest first so an exact headword (θεά / θέα) is not crowded out
        // by its longer derivatives before the 25-card cutoff.
        .sort((a, b) =>
          stripAccents(a).length - stripAccents(b).length ||
          stripAccents(a).localeCompare(stripAccents(b)) ||
          a.localeCompare(b));
      for (const k of keys) {
        if (seenU.size >= 25) break;
        const g = shard[k];
        if (!g) continue;
        const u = g.u ?? k;
        if (seenU.has(u)) continue;
        seenU.add(u);
        out.push({
          lemma: u,
          parses: [],
          gloss: g,
          src: "lsj",
        });
      }
    }
  }
  return out;
}

function firstBetaLetter(s: string): string {
  const BETA: Record<string, string> = {
    α: "a", β: "b", γ: "g", δ: "d", ε: "e", ζ: "z", η: "h", θ: "q",
    ι: "i", κ: "k", λ: "l", μ: "m", ν: "n", ξ: "c", ο: "o", π: "p",
    ρ: "r", σ: "s", τ: "t", υ: "u", φ: "f", χ: "x", ψ: "y", ω: "w",
  };
  for (const ch of s.replace(/ς/g, "σ")) {
    const b = BETA[ch];
    if (b) return b;
  }
  return "";
}

/** Lazy corpus concordance block under an expanded lexicon card. Uses the
 *  same public/data/concord shards as the reader's term dossier. */
async function fillLexConcord(host: El, h: LemmaHit): Promise<void> {
  const key = lemmaKey(h.lemma);
  if (!key) return;
  host.replaceChildren(el("p", "lex-hint-empty", "Loading occurrences…"));
  const entry = await loadConcordance(h.lemma, key);
  if (!host.isConnected) return;
  host.replaceChildren();
  if (!entry || !entry.total) {
    host.appendChild(el("p", "lex-hint-empty",
      "No corpus occurrences indexed for this lemma."));
    return;
  }
  host.appendChild(el("div", "concord-sub", `In the corpus ×${entry.total}`));
  const works = Object.entries(entry.works).sort((a, b) => b[1].n - a[1].n);
  const counts = works.slice(0, 6)
    .map(([wk, w]) => `${wk.replace("--", " ")} ${w.n}`).join(" · ");
  if (counts) host.appendChild(el("p", "concord-counts", `Top works: ${counts}`));
  const rows: Array<{ wk: string; ex: ConcordExample }> = [];
  for (const [wk, w] of works) {
    for (const ex of w.ex.slice(0, 2)) rows.push({ wk, ex });
  }
  if (!rows.length) {
    host.appendChild(el("p", "lex-hint-empty", "Counts only — no example lines indexed."));
    return;
  }
  for (const { wk, ex } of rows.slice(0, 8)) {
    const [tlg, id] = wk.split("--");
    const a = el("a", "concord-row lex-concord-row") as HTMLAnchorElement;
    a.href = tlg && id ? `#/${tlg}/${id}?ref=${encodeURIComponent(ex.ref)}` : "#/";
    a.title = `Open ${wk.replace("--", " ")} ${ex.ref}`;
    a.appendChild(el("span", "concord-ref", ex.ref));
    const ctx = el("span", "concord-ctx");
    ctx.lang = "grc";
    const k = typeof ex.k === "number" ? ex.k : -1;
    ex.ctx.forEach((w, i) => {
      if (i) ctx.appendChild(document.createTextNode(" "));
      if (i === k) ctx.appendChild(el("strong", "concord-hit", w));
      else ctx.appendChild(document.createTextNode(w));
    });
    a.appendChild(ctx);
    a.addEventListener("click", () => closeLexicon());
    host.appendChild(a);
  }
}

function hitCard(h: LemmaHit): El {
  const item = el("div", "lex-item");
  const card = el("button", "lex-card") as HTMLButtonElement;
  card.type = "button";
  card.appendChild(el("span", "lex-src",
    h.src === "morph" ? "form" : "LSJ"));
  const head = el("div");
  head.appendChild(el("span", "lemma", h.lemma || "?"));
  card.appendChild(head);
  if (h.parses.length) {
    card.appendChild(el("div", "feats",
      h.parses.slice(0, 2)
        .map((p) => [p.p, p.f].filter(Boolean).join(" "))
        .filter(Boolean)
        .join(" | ")));
  }
  if (h.gloss) card.appendChild(el("div", "gloss", h.gloss.g));

  // Full analysis + all senses on click, same merge the reader panel uses:
  // one row per lemma AND morph class (gender/number/case variants merge).
  const detail = el("div", "lex-detail");
  detail.hidden = true;
  if (h.parses.length) {
    for (const part of splitByMorphClass(h.parses)) {
      const row = el("div", "lex-parse");
      const cls = morphClass(part[0]);
      if (cls === "infinitive" || cls === "participle" || cls === "finite") {
        row.appendChild(el("span", "morph-class", MORPH_CLASS_LABEL[cls]));
      }
      const feats = mergeFeatures(part).join(" · ");
      if (feats) row.appendChild(el("span", "feats", feats));
      detail.appendChild(row);
    }
  }
  const extras: string[] = h.gloss?.senses?.length
    ? h.gloss.senses.slice(1).map((x: GlossSense) => x.n ? `${x.n}. ${x.text}` : x.text)
    : (h.gloss?.s ?? []);
  for (const extra of extras) {
    detail.appendChild(el("div", "gloss gloss-more", extra));
  }
  card.appendChild(detail);
  card.setAttribute("aria-expanded", "false");
  card.title = "Show all analyses, senses and corpus occurrences";

  // Corpus occurrences sit below the button (not inside it) so the example
  // links are real anchors and keyboard-accessible.
  const concord = el("div", "lex-concord");
  concord.hidden = true;
  let concordLoaded = false;
  card.addEventListener("click", () => {
    const open = detail.hidden;
    detail.hidden = !open;
    concord.hidden = !open;
    card.setAttribute("aria-expanded", String(open));
    card.title = open
      ? "Hide analyses, senses and corpus occurrences"
      : "Show all analyses, senses and corpus occurrences";
    if (open && !concordLoaded) {
      concordLoaded = true;
      void fillLexConcord(concord, h);
    }
  });
  item.append(card, concord);
  return item;
}

/* ---------------- keyboard navigation ---------------- */

function resultCards(): HTMLElement[] {
  return Array.from(
    results?.querySelectorAll<HTMLElement>(".lex-card") ?? [],
  );
}

function focusResult(i: number): void {
  const cards = resultCards();
  cards[i]?.focus();
}

function moveFocus(delta: number): void {
  const cards = resultCards();
  const cur = cards.indexOf(document.activeElement as HTMLElement);
  const next = cur < 0 ? 0 : Math.min(cards.length - 1,
    Math.max(0, cur + delta));
  cards[next]?.focus();
}
