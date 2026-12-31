// Home page: catalog of authors and works with a live search filter.
// Matching is a case- and accent-insensitive substring test over author
// names and work titles (stripAccents is the betacode-style normalizer
// shared with the morphology index). "/" focuses the search box.
import { loadCatalog, fetchJSON, stripAccents, type CatalogAuthor } from "./api";
import { fromBeta } from "./betacode";
import { lexiconButton } from "./lexicon";
import { themeControl } from "./theme";
import { aboutLink } from "./about";
import { storage } from "./storage";
import { findConcordance } from "./concordance";

const GUIDE_KEY = "greek-reader.guide.dismissed";

const GUIDE_HIDE_MS = 7 * 24 * 60 * 60 * 1000;

/** Compact how-to-read card. Dismiss hides it for 7 days (not forever) and
 *  the footer link “How to read” brings it back at any time. */
function guideCard(): HTMLElement {
  const card = el("div", "card guide-card");
  const dismissed = Number(storage.getItem(GUIDE_KEY) ?? "0");
  if (dismissed && Date.now() - dismissed < GUIDE_HIDE_MS) card.hidden = true;
  const head = el("div", "guide-head");
  head.appendChild(el("div", "title", "How to read"));
  const x = el("button", "guide-x", "×") as HTMLButtonElement;
  x.type = "button";
  x.setAttribute("aria-label", "Dismiss guide");
  x.title = "Hide for 7 days (re-open from the “How to read” link in the footer)";
  x.addEventListener("click", () => {
    storage.setItem(GUIDE_KEY, String(Date.now()));
    card.hidden = true;
  });
  head.appendChild(x);
  card.appendChild(head);
  const ol = el("ol", "guide-steps") as HTMLOListElement;
  for (const [a, b] of [
    ["Pick a work below", "755 works from Homer to Plutarch, the New Testament and the Septuagint."],
    ["Click any word", "full analysis plus dictionary entry; + shows alternative parses."],
    ["Listen and compare", "🔊 reads the reconstructed ancient sound; English opens a parallel translation."],
  ] as Array<[string, string]>) {
    const li = el("li");
    li.appendChild(el("strong", undefined, a));
    li.appendChild(document.createTextNode(` — ${b}`));
    ol.appendChild(li);
  }
  card.appendChild(ol);
  return card;
}

const el = (tag: string, cls?: string, text?: string): HTMLElement => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text; // never innerHTML
  return e;
};

/** Defensive titleZh reader: catalog.json gains the field concurrently;
 *  absent / non-string / whitespace-only all yield "" → original title only. */
function zhTitleOf(w: unknown): string {
  const zh = (w as { titleZh?: unknown } | null)?.titleZh;
  return typeof zh === "string" ? zh.trim() : "";
}

export function renderHome(app: HTMLElement): void {
  app.replaceChildren();
  const heading = el("h1", undefined, "Greek Reader");
  app.appendChild(heading);
  const current = () => heading.isConnected;
  app.appendChild(
    el("p", "subtitle",
      "Read Ancient Greek, one word at a time. Explore the classical corpus with " +
      "word-aligned grammar, dictionary glosses and English translations."),
  );

  // ---- prominent search box + header controls ----
  const searchWrap = el("div", "home-search");
  const input = el("input") as HTMLInputElement;
  input.type = "search";
  input.placeholder = "Search authors & works…";
  input.setAttribute("aria-label", "Filter catalog by author or work");
  input.autocomplete = "off";
  input.spellcheck = false;
  searchWrap.appendChild(input);
  const pasteLink = el("a", "home-nav-link", "Paste & Parse") as HTMLAnchorElement;
  pasteLink.href = "#/paste";
  pasteLink.title = "Analyse any Greek text you paste";
  searchWrap.appendChild(pasteLink);
  searchWrap.appendChild(themeControl());
  searchWrap.appendChild(lexiconButton());
  // no visible "/" button here — the shortcut lives in the document
  // keydown listener below; a chip invited pointless clicking.
  app.appendChild(searchWrap);

  // ---- starter suggestions (routes verified against catalog.json) ----
  const startLink = (text: string, hash: string): HTMLAnchorElement => {
    const a = el("a", "starter-link", text) as HTMLAnchorElement;
    a.href = hash;
    return a;
  };
  const starters = el("p", "starters");
  starters.append("Not sure where to start? Try the ");
  starters.appendChild(startLink("Iliad", "#/tlg0012/iliad"));
  starters.append(", Xenophon’s ");
  starters.appendChild(startLink("Anabasis", "#/tlg0032/anabasis"));
  starters.append(", or Plato’s ");
  starters.appendChild(startLink("Symposium", "#/tlg0059/symposium"));
  starters.append(".");
  app.appendChild(starters);

  // ---- first-run guide: three steps, dismissible (remembered per browser) ----
  app.appendChild(guideCard());

  // "/" focuses search (until the home view is torn down)
  const onKey = (e: KeyboardEvent): void => {
    if (!input.isConnected) {
      document.removeEventListener("keydown", onKey);
      return;
    }
    if (e.key !== "/") return;
    const t = e.target as HTMLElement | null;
    const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" ||
      t.isContentEditable);
    if (!typing) {
      e.preventDefault();
      input.focus();
      input.select();
    }
  };
  document.addEventListener("keydown", onKey);

  // ---- result count ----
  const count = el("p", "search-count");
  count.setAttribute("aria-live", "polite");
  app.appendChild(count);

  // footer: how-to-read (re-opens the guide) / about · sources & licenses
  const footer = el("p", "about-footer");
  const guideLink = el("button", "guide-reopen", "How to read") as HTMLButtonElement;
  guideLink.type = "button";
  guideLink.title = "Show the three-step reading guide again";
  guideLink.addEventListener("click", () => {
    storage.setItem(GUIDE_KEY, "0");
    const g = app.querySelector<HTMLElement>(".guide-card");
    if (g) g.hidden = false;
  });
  footer.appendChild(guideLink);
  footer.appendChild(document.createTextNode(" · "));
  footer.appendChild(aboutLink());
  app.appendChild(footer);

  // ---- catalog ----
  let catalogAuthors: CatalogAuthor[] = [];
  loadCatalog().then((catalog) => {
    if (!current()) return;
    catalogAuthors = [...catalog.authors].sort((a, b) =>
      a.name.localeCompare(b.name));
    for (const author of catalogAuthors) app.appendChild(authorBlock(author));
    applyFilter();
  }).catch((e: Error) => {
    if (!current()) return;
    app.appendChild(el("p", "unparsed-note",
      `Could not load catalog.json: ${e.message}`));
  });

  /** One author section: heading + its work links. */
  function authorBlock(author: CatalogAuthor): HTMLElement {
    const block = el("section", "author-block");
    block.dataset.authorName = stripAccents(`${author.name} ${author.nameZh ?? ""}`);
    const head = el("h2", undefined, author.nameZh ? `${author.nameZh} · ${author.name}` : author.name);
    head.id = author.tlg;
    block.appendChild(head);
    const list = el("div", "work-list");
    for (const w of sortedWorks(author)) {
      const link = el("a", "work-link") as HTMLAnchorElement;
      link.href = `#/${author.tlg}/${w.id}`;
      link.dataset.title = stripAccents(w.title);
      // Bilingual card: titleZh (when the catalog ships it) is primary,
      // original title small + muted underneath; else original only.
      const zh = zhTitleOf(w);
      if (zh) {
        link.dataset.titleZh = zh; // raw zh — search filter target
        const titles = el("span", "work-titles");
        const zhEl = el("span", "work-title-zh", zh);
        zhEl.lang = "zh";
        titles.appendChild(zhEl);
        titles.appendChild(el("span", "work-title-orig", w.title));
        link.appendChild(titles);
      } else {
        link.appendChild(el("span", "work-title", w.title));
      }
      link.appendChild(el("span", "work-meta",
        `${w.unitCount.toLocaleString()} units`));
      link.title = w.license;
      list.appendChild(link);
    }
    block.appendChild(list);
    return block;
  }

  /** Natural sort so Iliad book parts / oration numbers read in order. */
  function sortedWorks(author: CatalogAuthor) {
    return [...author.works].sort((a, b) =>
      a.title.localeCompare(b.title, undefined, { numeric: true }));
  }

  /** Live filter: substring match on author name OR work title, plus a
   *  lazy full-text pass over the translation corpus (search-index.json,
   *  built by scripts/build-search-index.py). */
  function applyFilter(): void {
    const q = stripAccents(input.value.trim());
    let nAuthors = 0;
    let nWorks = 0;
    for (const block of Array.from(
      app.querySelectorAll<HTMLElement>(".author-block"),
    )) {
      const authorHit = !q || block.dataset.authorName!.includes(q);
      let shownInBlock = 0;
      for (const link of Array.from(
        block.querySelectorAll<HTMLAnchorElement>(".work-link"),
      )) {
        // match original title AND Chinese title (plain substring; zh needs
        // no accent folding, and the query is already lowercased)
        const hit = authorHit || !q ||
          link.dataset.title!.includes(q) ||
          (!!link.dataset.titleZh && link.dataset.titleZh.includes(q));
        link.hidden = !hit;
        if (hit) shownInBlock += 1;
      }
      block.hidden = shownInBlock === 0;
      if (!block.hidden) {
        nAuthors += 1;
        nWorks += shownInBlock;
      }
    }
    count.textContent = q
      ? `${nAuthors} author${nAuthors === 1 ? "" : "s"} · ` +
        `${nWorks} work${nWorks === 1 ? "" : "s"} matching “${input.value.trim()}”`
      : `${nAuthors} authors · ${nWorks} works`;
    void updateTextHits(q);
    void updateGrcHits(input.value);
    void updateConcordHits(input.value);
  }

  let debounce = 0;
  const scheduleFilter = (): void => {
    window.clearTimeout(debounce);
    debounce = window.setTimeout(applyFilter, 60);
  };
  input.addEventListener("input", scheduleFilter);
  // IME composition (Chinese/Japanese) and the native search-clear button
  // do not always deliver a plain input event in every browser.
  input.addEventListener("compositionend", scheduleFilter);
  input.addEventListener("search", scheduleFilter);
  input.addEventListener("change", scheduleFilter);

  // ---- full-text search over translations (lazy, build-time index) ----
  // Index shape (scripts/build-search-index.py):
  //   {v:1, w:["1-corinthians",...], e:[[widIdx,"10.1","snippet"], ...]}
  // Snippets are pre-normalized (lowercase, punctuation -> space), so the
  // query is normalized identically and substring-matched. Loaded ONCE on
  // the first qualifying search (query length > 3); filtering is a plain
  // array scan over ~40k snippets.
  interface SearchIndex {
    v: number;
    w: string[];
    e: Array<[number, string, string]>;
  }
  let idxPromise: Promise<SearchIndex | null> | null = null;
  let hitsToken = 0;
  const hits = el("div", "text-hits");
  hits.hidden = true;
  const catalogTitles = new Map<string, string>();
  const normEn = (s: string): string =>
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}_\s]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  const workTlg = new Map<string, string>();
  loadCatalog().then((catalog) => {
    for (const author of catalog.authors) {
      for (const w of author.works) {
        workTlg.set(`${author.tlg}--${w.id}`, author.tlg);
        catalogTitles.set(`${author.tlg}--${w.id}`, w.titleZh || w.title);
        if (!workTlg.has(w.id)) {
          workTlg.set(w.id, author.tlg);
          catalogTitles.set(w.id, w.titleZh || w.title);
        }
      }
    }
  }).catch(() => {});

  function ensureIndex(): Promise<SearchIndex | null> {
    if (!idxPromise) {
      idxPromise = fetchJSON<SearchIndex>("data/search-index.json").catch(
        () => null,
      );
    }
    return idxPromise;
  }

  /** Render up to 8 "In translations:" hits below the catalog matches. */
  async function updateTextHits(q: string): Promise<void> {
    const token = ++hitsToken;
    const nq = normEn(q);
    if (nq.length <= 3) {
      hits.hidden = true;
      hits.replaceChildren();
      return;
    }
    const idx = await ensureIndex();
    if (token !== hitsToken || !current()) return;
    if (!idx) {
      app.appendChild(hits);
      hits.replaceChildren(
        el("p", "text-hits-note", "Text search unavailable."),
      );
      hits.hidden = false;
      return;
    }
    const found: Array<{ wid: string; ref: string; snip: string }> = [];
    let total = 0;
    for (const [wi, ref, sn] of idx.e) {
      const at = sn.indexOf(nq);
      if (at < 0) continue;
      total += 1;
      if (found.length < 8) {
        const wid = idx.w[wi];
        if (!workTlg.has(wid)) continue;
        found.push({ wid, ref, snip: window_(sn, at, nq.length) });
      }
    }
    hits.replaceChildren();
    if (!total) {
      hits.hidden = true;
      return;
    }
    const head = el("h3", "text-hits-head",
      `In translations: ${total.toLocaleString()} passage` +
      `${total === 1 ? "" : "s"} containing “${input.value.trim()}”`);
    head.title = "Full-text matches in translation corpus";
    hits.appendChild(head);
    const list = el("div", "text-hits-list");
    for (const f of found) {
      const tlg = workTlg.get(f.wid)!;
      const a = el("a", "text-hit") as HTMLAnchorElement;
      a.href = `#/${tlg}/${f.wid.replace(/^tlg\d{4}--/, "")}?ref=${encodeURIComponent(f.ref)}`;
      const title = catalogTitles.get(f.wid) ?? f.wid;
      a.appendChild(el("span", "hit-title", title));
      a.appendChild(el("span", "hit-ref", ` ${f.ref}`));
      a.appendChild(el("span", "hit-snippet", f.snip));
      list.appendChild(a);
    }
    hits.appendChild(list);
    app.appendChild(hits); // force bottom-most position, below work matches
    hits.hidden = false;
  }
  /** ±60-char context window around the first match. */
  function window_(sn: string, at: number, len: number): string {
    const start = Math.max(0, at - 55);
    const end = Math.min(sn.length, at + len + 65);
    const body = sn.slice(start, end);
    return (start > 0 ? "…" : "") + body + (end < sn.length ? "…" : "");
  }

  // ---- Greek full-text WORK search (build-time inverted index) ----
  // Index (scripts/build_grc_index.py):
  //   {v,g:[tlg...],w:[workId...],e:{ "<norm>": [totalN, [[widIdx,"ref"]..]] }}
  // Keys are stripAccents-normalized with final sigma folded (ς→σ). Input may
  // be Unicode Greek OR betacode (lo/gos, qeo/s) — converted via fromBeta.
  interface GrcIndex {
    v: number;
    g: string[];
    w: string[];
    e: Record<string, [number, Array<[number, string]>]>;
  }
  let grcIdxPromise: Promise<GrcIndex | null> | null = null;
  let grcToken = 0;
  let concordToken = 0;
  const grcHits = el("div", "text-hits grc-hits");
  grcHits.hidden = true;
  const concordHits = el("div", "text-hits concord-hits");
  concordHits.hidden = true;
  const GRC_RE = /[\u0370-\u03ff\u1f00-\u1fff]/;
  // ascii letters adjacent to betacode diacritic markers (postfix / \ = | : ?
  // or prefix ( ) * capital marker)
  const BETACODE_MARK_RE = /[a-z][/\\=|:?]|[(*][a-z]/i;

  const greekQuery = (rawQ: string): string => {
    let q = rawQ.trim();
    if (!q) return "";
    if (!GRC_RE.test(q)) {
      // try betacode → unicode when ascii diacritic markers present
      if (BETACODE_MARK_RE.test(q)) q = fromBeta(q);
      if (!GRC_RE.test(q)) return "";
    }
    return q;
  };

  function ensureGrcIndex(): Promise<GrcIndex | null> {
    if (!grcIdxPromise) {
      grcIdxPromise = fetchJSON<GrcIndex>("data/search-index-grc.json").catch(
        () => null,
      );
    }
    return grcIdxPromise;
  }

  /** Keep the lemma-concordance block immediately after the surface hits. */
  function placeGrcHits(): void {
    app.appendChild(grcHits);
    if (concordHits.isConnected) app.appendChild(concordHits);
  }

  async function updateGrcHits(rawQ: string): Promise<void> {
    const token = ++grcToken;
    const q = greekQuery(rawQ);
    if (!q) {
      grcHits.hidden = true;
      grcHits.replaceChildren();
      return;
    }
    // stripAccents folds accents AND final sigma (λόγος → λογοσ)
    const nq = stripAccents(q);
    const idx = await ensureGrcIndex();
    if (token !== grcToken || !current()) return;
    if (!idx) {
      placeGrcHits();
      grcHits.replaceChildren(
        el("p", "text-hits-note", "Greek text search unavailable."),
      );
      grcHits.hidden = false;
      return;
    }
    // exact match first, then final-sigma-stripped variant
    let hit = idx.e[nq];
    if (!hit && nq.endsWith("σ")) hit = idx.e[nq.slice(0, -1)];
    if (!hit) hit = idx.e[`${nq}σ`];
    grcHits.replaceChildren();
    placeGrcHits(); // keep below the English "In translations" hits
    if (!hit || !hit[1].length) {
      grcHits.hidden = true;
      return;
    }
    const shown = Math.min(8, hit[1].length);
    const head = el("h3", "text-hits-head",
      `In Greek texts: ${hit[1].length.toLocaleString()} work${hit[1].length === 1 ? "" : "s"} containing “${rawQ.trim()}”`);
    head.title = `≈${hit[0].toLocaleString()} total occurrences`;
    grcHits.appendChild(head);
    const list = el("div", "text-hits-list");
    for (const [widIdx, ref] of hit[1].slice(0, shown)) {
      // The grc index stores work ids only; the TLG comes from the catalog
      // (first author wins on duplicate slugs — same rule as home links).
      const wid = typeof idx.w[widIdx] === "string"
        ? (idx.w[widIdx] as string).replace(/^tlg\d{4}--/, "") : "";
      const tlg = wid ? workTlg.get(wid) : undefined;
      if (!wid || !tlg) continue;
      const a = el("a", "text-hit grc-hit") as HTMLAnchorElement;
      a.href = `#/${tlg}/${wid}?ref=${encodeURIComponent(ref)}`;
      a.appendChild(el("span", "hit-title",
        catalogTitles.get(`${tlg}--${wid}`) ?? catalogTitles.get(wid) ?? wid));
      a.appendChild(el("span", "hit-ref",
        ref ? ` — first seen at ${ref}` : ""));
      list.appendChild(a);
    }
    grcHits.appendChild(list);
    grcHits.hidden = false;
  }

  /** Lemma-level corpus lookup: unlike the surface-form Greek search above,
   *  this resolves the query as a lemma against public/data/concord and shows
   *  exact counts plus clickable example lines. */
  async function updateConcordHits(rawQ: string): Promise<void> {
    const token = ++concordToken;
    const q = greekQuery(rawQ);
    if (!q) {
      concordHits.hidden = true;
      concordHits.replaceChildren();
      return;
    }
    const found = await findConcordance(q);
    if (token !== concordToken || !current()) return;
    concordHits.replaceChildren();
    if (!found || !found.entry.total) {
      concordHits.hidden = true;
      return;
    }
    const entry = found.entry;
    const works = Object.entries(entry.works).sort((a, b) => b[1].n - a[1].n);
    const label = found.key.replace(/σ$/, "ς");
    const head = el("h3", "text-hits-head",
      `Lemma concordance: “${label}” — ×${entry.total.toLocaleString()} ` +
      `in the corpus`);
    head.title = "Exact lemma count across the corpus, with clickable example lines";
    concordHits.appendChild(head);
    const counts = works.slice(0, 8)
      .map(([wk, w]) => `${wk.replace("--", " ")} ${w.n}`).join(" · ");
    if (counts) {
      concordHits.appendChild(el("p", "concord-counts",
        `Top works: ${counts}${entry.moreWorks ? " · + more works" : ""}`));
    }
    const list = el("div", "text-hits-list");
    let shown = 0;
    for (const [wk, w] of works) {
      const [tlg, id] = wk.split("--");
      if (!tlg || !id) continue;
      for (const ex of w.ex.slice(0, 2)) {
        if (shown >= 8) break;
        const a = el("a", "text-hit concord-hit") as HTMLAnchorElement;
        a.href = `#/${tlg}/${id}?ref=${encodeURIComponent(ex.ref)}`;
        a.appendChild(el("span", "hit-title",
          catalogTitles.get(`${tlg}--${id}`) ?? catalogTitles.get(id) ?? id));
        a.appendChild(el("span", "hit-ref", ` ${ex.ref}`));
        const ctx = el("span", "hit-snippet");
        ctx.lang = "grc";
        const k = typeof ex.k === "number" ? ex.k : -1;
        ex.ctx.forEach((word, idx) => {
          if (idx) ctx.appendChild(document.createTextNode(" "));
          if (idx === k) ctx.appendChild(el("strong", "concord-hit", word));
          else ctx.appendChild(document.createTextNode(word));
        });
        a.appendChild(ctx);
        list.appendChild(a);
        shown += 1;
      }
      if (shown >= 8) break;
    }
    if (shown) concordHits.appendChild(list);
    else concordHits.appendChild(el("p", "text-hits-note",
      "Counts only — no example lines indexed."));
    if (grcHits.isConnected) grcHits.after(concordHits);
    else app.appendChild(concordHits);
    concordHits.hidden = false;
  }
}
