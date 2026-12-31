// Hash routes own their asynchronous work. Only the current route may paint.
import "./style.css";
import { loadCatalog, loadPart, type CatalogAuthor, type CatalogWork, type Unit } from "./api";
import { findMatches, type TextMatch } from "./find-text";
import { genreFor, hidePanel, mergeCtx, prepare, refreshParses, renderControls, renderUnits,
  setProsodyWorkId, setMeterWorkKey, setConcordWorkKey, ensureScansionDOM, alignAllScansions,
  openAboutWork, type RenderCtx } from "./render";
import { createProsodyToggle, loadProsody } from "./prosody";
import { closeTranslation, openTranslation } from "./translation";
import { loadParticles } from "./particles";
import { loadMeters } from "./meters";
import { loadWorkCard, renderWorkCard } from "./workcard";
import { createSyntaxToggle, loadSyntax, setCurrentSyntax } from "./syntax";
import { applySentenceView, createSentenceViewToggle, isSentenceViewEnabled, setSentenceViewEnabled } from "./sentence-view";
import { applySceneView, createSceneViewToggle, hasSpeakerRows, isSceneViewEnabled, setSceneViewEnabled as setSceneViewOn } from "./scene-view";
import { loadNotes, setCurrentNotesWork } from "./notes";
import { initDrawerWidth } from "./drawer-resize";
import { closeLexicon, lexiconButton } from "./lexicon";
import { initPaste } from "./paste";
import { renderAbout } from "./about";
import { initLLM } from "./llm-panel";
import { initPWA } from "./pwa";
import { renderHome } from "./home";
import { continueReadingSection, saveRecent, setFocusedRef, setUnitContext } from "./bookmarks";
import { stopTTS } from "./tts";
import { topOpenLayer } from "./overlay-stack";
import { setHoldAll } from "./reading-prefs";
import { applyClasses, getMode, setMode } from "./vocab";

const app = document.getElementById("app")!;
const PAGE_SIZE = 30;
let routeVersion = 0;
let cleanup = (): void => {};
initDrawerWidth();

function node<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
  const item = document.createElement(tag);
  item.className = cls;
  item.textContent = text;
  return item;
}

function showError(message: string): void {
  const note = node("p", "reader-error", message);
  note.setAttribute("role", "alert");
  const retry = node("button", "", "Retry");
  retry.onclick = () => void go();
  const home = node("a", "", "Back to catalog");
  home.href = "#/";
  app.replaceChildren(note, retry, home);
}

async function go(): Promise<void> {
  const version = ++routeVersion;
  cleanup();
  cleanup = () => {};
  stopTTS();
  hidePanel();
  closeTranslation();
  closeLexicon();
  setProsodyWorkId(null);
  setCurrentSyntax(null);
  setCurrentNotesWork(null);
  setMeterWorkKey(null);
  setConcordWorkKey(null);
  setUnitContext(null, null);
  document.querySelector(".star-panel")?.remove();
  // Preserve shared chrome before replacing a reader that contains it.
  const gear = document.getElementById("ai-gear-wrap");
  if (gear) document.body.appendChild(gear);
  window.scrollTo(0, 0);
  document.title = "Greek Reader";
  const [route, query] = location.hash.replace(/^#\/?/, "").split("?");
  const current = () => version === routeVersion;
  if (route === "paste") { initPaste(app, () => { location.hash = "#/"; }); return; }
  if (route === "about") { renderAbout(app); return; }
  if (!route) {
    renderHome(app);
    const titles = new Map<string, string>();
    const sec = continueReadingSection(titles);
    if (!sec.hidden) app.querySelector(".starters")?.before(sec);
    void loadCatalog().then((catalog) => {
      if (!current()) return;
      for (const author of catalog.authors) for (const work of author.works)
        titles.set(`${author.tlg}/${work.id}`,
          work.titleZh && work.titleZh !== work.title
            ? `${work.titleZh} · ${work.title}` : work.title);
      sec.replaceWith(continueReadingSection(titles));
    }).catch(() => {});
    return;
  }
  app.replaceChildren(node("p", "reader-status", "Loading text…"));
  try {
    const catalog = await loadCatalog();
    if (!current()) return;
    const [tlg, id] = route.split("/");
    if (!/^tlg\d{4}$/.test(tlg)) {
      const author = catalog.authors.find((a) => a.works.some((w) => w.id === tlg));
      if (author) { location.hash = `#/${author.tlg}/${tlg}`; return; }
    }
    const author = catalog.authors.find((a) => a.tlg === tlg);
    const work = author?.works.find((w) => w.id === id);
    if (!author || !work) { showError("This work could not be found. Check the link or return to the catalog."); return; }
    document.title = `${work.title} · ${author.name} — Greek Reader`;
    setUnitContext(tlg, id);
    await reader(work, author, tlg, new URLSearchParams(query).get("ref"), current);
  } catch (error) {
    if (current()) showError(`Could not load this text: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function reader(work: CatalogWork, author: CatalogAuthor, tlg: string, ref: string | null, current: () => boolean): Promise<void> {
  const controls = renderControls(`${author.name}, ${work.title}`, () => { location.hash = "#/"; });
  // Bilingual H1 mirroring the home work card: Chinese primary + original
  // muted underneath (single title when no Chinese name ships).
  const heading = node("h1", "reader-title");
  const zhT = work.titleZh?.trim();
  const main = node("span", "reader-title-main", zhT || work.title);
  if (zhT) main.lang = "zh";
  heading.appendChild(main);
  if (zhT && zhT !== work.title) {
    heading.appendChild(node("span", "reader-title-orig", work.title));
  }
  const help = node("p", "reader-guide", "Read the Greek first; each word’s lemma, grammar and dictionary gloss stay underneath it. Select a word for details. + shows alternative analyses, not certainty.");
  heading.title = "About this work";
  heading.addEventListener("click", () => openAboutWork());
  const body = node("div", "reader-body");
  const status = node("p", "reader-error");
  status.setAttribute("role", "status");
  const pager = node("nav", "pager");
  pager.setAttribute("aria-label", "Text pages");
  const info = node("span", "pager-info");
  const prev = node("button", "", "← Prev");
  const next = node("button", "", "Next →");
  const jump = node("input");
  jump.type = "number"; jump.min = "1";
  jump.setAttribute("aria-label", "Jump to page");
  const refJump = node("input", "ref-jump") as HTMLInputElement;
  refJump.type = "text";
  refJump.placeholder = "Go to ref…";
  refJump.setAttribute("aria-label", "Jump to a reference (e.g. 1.24)");
  refJump.autocomplete = "off";
  refJump.spellcheck = false;
  const group = node("span", "pager-group");
  group.append(prev, jump, next);
  pager.append(info, group, refJump);
  const workCardSlot = node("div", "work-card-slot");
  app.replaceChildren(controls.root, heading, help, workCardSlot, body, status, pager);
  void loadWorkCard(tlg, work.id).then((card) => {
    if (current() && card) workCardSlot.replaceChildren(renderWorkCard(card));
  });

  // Paged accumulation: pages append forward and pop backward, so scroll-back,
  // find-in-page and the translation drawer keep working across turns while
  // the DOM stays bounded by how far the reader actually went.
  const units: Unit[] = []; // fetched (rendered or buffered), domRef pre-assigned
  const counts = new Map<string, number>();
  const chCounts = new Map<string, number>(); // chapter key -> units known
  const usedRefs = new Set<string>();
  let partIndex = 0;
  let rendered = 0; // exclusive end of loaded units; DOM shows the current window
  let pageRows: Array<{ children: number; units: number }> = []; // per rendered page
  let pageOffset = 0; // complete pages before the first painted page (deep-link jump)
  let busy = false;
  let atEnd = false;
  let kind: "verse" | "prose" = "verse";
  setMeterWorkKey(`${tlg}--${work.id}`);
  setConcordWorkKey(`${tlg}--${work.id}`);
  setCurrentNotesWork(`${tlg}--${work.id}`);
  const ctx: RenderCtx = {
    morph: new Map(), gloss: new Map(), prior: new Map(),
    genre: genreFor(tlg), tlg,
  };
  let translationWanted = false;
  let translationVersion = 0;
  const totalPages = () => Math.max(1, Math.ceil(work.unitCount / PAGE_SIZE));
  /** Absolute 1-based page number currently at the bottom of the painted
   *  window. For normal reading pageOffset is 0, so this is pageRows.length;
   *  a far ?ref= deep link paints only its own page window and sets offset. */
  const currentPage = () => pageOffset + pageRows.length;
  const windowStartUnit = () => pageOffset * PAGE_SIZE;
  jump.max = String(totalPages());
  const paintPager = () => {
    const shown = currentPage();
    const start = pageRows.length
      ? rendered - pageRows[pageRows.length - 1].units + 1 : 0;
    info.textContent = busy ? "Loading page…"
      : `Units ${start.toLocaleString()}–${rendered.toLocaleString()} of ` +
        `${work.unitCount.toLocaleString()} · Page ${shown} of ${totalPages()}`;
    controls.setRange(busy ? "…"
      : `${rendered ? start.toLocaleString() : 0}–${rendered.toLocaleString()} / ${work.unitCount.toLocaleString()}`);
    prev.disabled = busy || shown <= 1;
    next.disabled = busy || atEnd || rendered >= work.unitCount;
    jump.disabled = busy;
    chSel.disabled = busy;
    if (document.activeElement !== jump) jump.value = String(Math.max(1, shown));
    body.setAttribute("aria-busy", String(busy));
  };
  const trBtn = node("button", "tr-toggle", "English");
  trBtn.setAttribute("aria-pressed", "false");
  trBtn.title = "Toggle the English translation drawer (key: E)";
  const renderedUnits = (): Unit[] => units.slice(windowStartUnit(), rendered);
  const refreshTranslation = async () => {
    const token = ++translationVersion;
    if (!translationWanted) return;
    trBtn.disabled = true;
    try {
      const view = await openTranslation(work, renderedUnits, ctx, () => units);
      if (!current() || token !== translationVersion) return;
      trBtn.setAttribute("aria-pressed", String(!!view));
    } finally { if (current()) trBtn.disabled = false; }
  };
  const onTrClosed = () => {
    translationWanted = false;
    trBtn.setAttribute("aria-pressed", "false");
  };
  document.addEventListener("tr-closed", onTrClosed);
  trBtn.onclick = () => {
    if (translationWanted) closeTranslation();
    else { translationWanted = true; void refreshTranslation(); }
  };
  // Keyboard shortcuts while reading (ignored while typing in a field).
  // Escape is handled globally in main.ts. Hold Shift = temporarily show all.
  const typingTarget = (event: KeyboardEvent): boolean => {
    const t = event.target as HTMLElement | null;
    if (!t) return false;
    if (t.tagName === "TEXTAREA" || t.isContentEditable) return true;
    if (t.tagName === "SELECT") return true;
    if (t.tagName === "INPUT") {
      const type = (t as HTMLInputElement).type;
      return !["range", "checkbox", "radio", "button", "submit"].includes(type);
    }
    return false;
  };
  const clickControl = (id: string): void => {
    document.getElementById(id)?.click();
  };
  const onReaderKey = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (typingTarget(event)) return;
    if (event.key === "Shift") {
      if (!event.shiftKey) return;
      setHoldAll(true);
      return;
    }
    if (event.key === "g" || event.key === "G") {
      event.preventDefault(); clickControl("ctl-glosses"); return;
    }
    if (event.key === "m" || event.key === "M") {
      event.preventDefault(); clickControl("ctl-morphology"); return;
    }
    if (event.key === "s" || event.key === "S") {
      event.preventDefault(); clickControl("ctl-meter"); return;
    }
    if ((event.key === "e" || event.key === "E" || event.key === "t" || event.key === "T") && !event.shiftKey) {
      if (!trBtn.isConnected || trBtn.disabled) return;
      event.preventDefault();
      trBtn.click();
      return;
    }
    if (event.key === "v" || event.key === "V") {
      event.preventDefault();
      setMode(getMode() === "highlight-unknown" ? "off" : "highlight-unknown");
      applyClasses();
      return;
    }
    if (event.key === "f" || event.key === "F") {
      event.preventDefault();
      document.body.classList.toggle("focus-mode");
      return;
    }
    if (event.key === "/") {
      event.preventDefault();
      findInput.focus();
      findInput.select();
      return;
    }
    if (event.key === "ArrowLeft" || event.key === "PageUp") {
      event.preventDefault();
      void turnPage(-1);
      return;
    }
    if (event.key === "ArrowRight" || event.key === "PageDown") {
      event.preventDefault();
      void turnPage(1);
    }
  };
  const onReaderKeyUp = (event: KeyboardEvent): void => {
    if (event.key === "Shift") setHoldAll(false);
  };
  const onReaderBlur = (): void => setHoldAll(false);
  document.addEventListener("keydown", onReaderKey);
  document.addEventListener("keyup", onReaderKeyUp);
  window.addEventListener("blur", onReaderBlur);
  if (work.translation?.files.length || work.translations?.length) controls.addToggle(trBtn);

  /* ---------------- find in this work ---------------- */
  // Searches every fetched unit accent-insensitively (find-text.ts) and jumps
  // to a hit: pages forward until the unit is rendered, centers it, and
  // highlights the matched words in place. "Enter" steps through hits.
  const findWrap = node("span", "find-wrap");
  const findInput = node("input", "find-input") as HTMLInputElement;
  findInput.type = "search";
  findInput.placeholder = "Find in text…";
  findInput.setAttribute("aria-label", "Find in this work");
  findInput.autocomplete = "off";
  findInput.spellcheck = false;
  const findNext = node("button", "find-next", "Find") as HTMLButtonElement;
  findNext.type = "button";
  findNext.title = "Find in this work (Enter)";
  const findInfo = node("span", "find-info");
  findInfo.setAttribute("aria-live", "polite");
  findWrap.append(findInput, findNext, findInfo);
  controls.addSearch(findWrap);

  // Independent results list (does not lengthen the reading page): every hit
  // with its ref + Greek context; clicking a row jumps to that hit.
  const findPanel = node("div", "find-results") as HTMLElement;
  findPanel.hidden = true;
  findPanel.setAttribute("aria-label", "Search results");
  document.body.appendChild(findPanel);
  const closeFindPanel = (): void => { findPanel.hidden = true; };
  const paintFindPanel = (): void => {
    if (!matches.length) { findPanel.hidden = true; return; }
    findPanel.replaceChildren();
    const head = node("div", "find-results-head");
    head.appendChild(node("span", "", `${matches.length} match${matches.length === 1 ? "" : "es"} in this work`));
    const close = node("button", "close-btn", "×");
    close.type = "button";
    close.setAttribute("aria-label", "Close search results");
    close.addEventListener("click", closeFindPanel);
    head.appendChild(close);
    findPanel.appendChild(head);
    const list = node("div", "find-results-list");
    matches.slice(0, 120).forEach((m, i) => {
      const row = node("button", "find-result" + (i === matchAt ? " is-current" : "")) as HTMLButtonElement;
      row.type = "button";
      const u = units[m.unit];
      const ref = node("span", "find-result-ref", u?.domRef ?? u?.ref ?? String(m.unit + 1));
      const words = u?.words ?? [];
      const ctx = words.slice(Math.max(0, m.word - 3), m.word + m.len + 4).join(" ");
      const ctxEl = node("span", "find-result-ctx", ctx);
      ctxEl.lang = "grc";
      row.append(ref, ctxEl);
      row.addEventListener("click", () => { void jumpToMatch(i); });
      list.appendChild(row);
    });
    if (matches.length > 120) {
      list.appendChild(node("p", "find-results-more", `+${matches.length - 120} more — use Next`));
    }
    findPanel.appendChild(list);
    findPanel.hidden = false;
  };

  let matches: TextMatch[] = [];
  let matchAt = 0;
  let findSeq = 0;
  const clearFindMarks = (): void => {
    for (const el of Array.from(body.querySelectorAll<HTMLElement>(".find-hit"))) {
      el.classList.remove("find-hit", "find-hit-current");
    }
  };
  const markWord = (unitIdx: number, wordIdx: number, current: boolean): HTMLElement | null => {
    const row = body.querySelector<HTMLElement>(`[data-idx="${unitIdx}"]`);
    if (!row) return null;
    // Every word span in the line, in unit.words order (speaker labels come
    // first and keep class "w", so the index lines up exactly with the match).
    const words = Array.from(row.querySelectorAll<HTMLElement>(".greek-line .w"));
    const span = words[wordIdx] ?? null;
    if (!span) return null;
    span.classList.add("find-hit");
    if (current) span.classList.add("find-hit-current");
    return span;
  };
  const landMatch = (m: TextMatch, current: boolean): HTMLElement | null => {
    let first: HTMLElement | null = null;
    for (let i = 0; i < m.len; i++) {
      const span = markWord(m.unit, m.word + i, current);
      if (!first) first = span;
    }
    return first;
  };
  const paintFindInfo = (): void => {
    if (!findInput.value.trim()) { findInfo.textContent = ""; return; }
    if (!matches.length) { findInfo.textContent = "No matches"; return; }
    findInfo.textContent = `${matchAt + 1} / ${matches.length}`;
  };
  const jumpToMatch = async (idx: number): Promise<void> => {
    if (!matches.length || busy || !current()) return;
    matchAt = ((idx % matches.length) + matches.length) % matches.length;
    const m = matches[matchAt];
    if (!findPanel.hidden) {
      findPanel.querySelectorAll<HTMLElement>(".find-result").forEach((r, i) => {
        r.classList.toggle("is-current", i === matchAt);
      });
    }
    const row = body.querySelector<HTMLElement>(`[data-idx="${m.unit}"]`);
    clearFindMarks();
    if (!row) {
      // The hit may be outside the painted window: page forward to it, or
      // reopen at its unit when it lies before a deep-linked window.
      const targetPage = Math.floor(m.unit / PAGE_SIZE) + 1;
      if (targetPage <= pageOffset) {
        const u = units[m.unit];
        if (u) location.hash = `#/${tlg}/${work.id}?ref=${encodeURIComponent(u.domRef ?? u.ref)}`;
        return;
      }
      if (targetPage > currentPage()) {
        await turnPage(targetPage - currentPage());
      }
      if (!current()) return;
    }
    let span = landMatch(m, true);
    if (!span) {
      // unit exists in memory but its row may not be painted yet (e.g. after
      // a page jump that was capped): step one page at a time until visible.
      let guard = 0;
      while (!span && !atEnd && guard < 40 && current()) {
        busy = true; paintPager();
        await loadNextPage();
        busy = false; paintPager();
        span = landMatch(m, true);
        guard += 1;
      }
    }
    if (!span || !current()) return;
    span.scrollIntoView({ block: "center" });
    span.classList.add("ref-flash");
    window.setTimeout(() => span.classList.remove("ref-flash"), 2400);
    savePosition(units[m.unit]?.domRef);
    paintFindInfo();
  };
  const runFind = async (next = false): Promise<void> => {
    const q = findInput.value.trim();
    if (!q) {
      matches = [];
      findInfo.textContent = "";
      clearFindMarks();
      paintFindPanel();
      return;
    }
    if (next && matches.length) {
      // the query has not changed: just step to the following hit
      await jumpToMatch(matchAt + 1);
      return;
    }
    const seq = ++findSeq;
    matches = [];
    matchAt = 0;
    findInfo.textContent = "Searching…";
    clearFindMarks();
    await scanChapters(); // ensure the whole work is fetched (single-part: done)
    if (seq !== findSeq || !current()) return;
    matches = findMatches(units, q);
    if (!matches.length) {
      paintFindInfo();
      paintFindPanel();
      return;
    }
    paintFindPanel();
    await jumpToMatch(0);
  };
  const submitFind = (): void => {
    const q = findInput.value.trim();
    // Enter/Find searches when the query changed, otherwise steps to the next hit
    const changed = findInput.dataset.lastQuery !== q;
    findInput.dataset.lastQuery = q;
    if (changed) {
      matches = [];
      matchAt = 0;
    }
    void runFind(!changed);
  };
  findNext.onclick = submitFind;
  findInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      submitFind();
    } else if (e.key === "Escape") {
      const had = !!findInput.value || matches.length > 0 || !!findInput.dataset.lastQuery;
      findInput.value = "";
      findInput.dataset.lastQuery = "";
      matches = [];
      findInfo.textContent = "";
      clearFindMarks();
      // First Escape clears the Find box; only an empty box lets Escape close
      // the topmost panel/drawer.
      if (had) e.stopPropagation();
    }
  });
  findInput.addEventListener("input", () => {
    if (!findInput.value.trim()) {
      findSeq++;
      matches = [];
      findInfo.textContent = "";
      findInput.dataset.lastQuery = "";
      clearFindMarks();
      paintFindPanel();
    }
  });

  /* ---------------- chapter navigation ---------------- */
  // Chapter key: ref up to the first dot, keeping letter prefixes
  // ("steph.1.1" → "steph.1", "1.2.3" → "1", "260.2" → "260").
  function chapterKey(ref: string): string {
    const out: string[] = [];
    for (const seg of (ref || "").split(".")) {
      out.push(seg);
      if (!/^[A-Za-z]+$/.test(seg)) break;
    }
    return out.join(".");
  }
  interface Chapter { key: string; label: string; start: number }
  /** Chapters in unit order. Long digit runs (continuous line numbers of
   *  plays/hymns) collapse into hundred-blocks; citable keys (books,
   *  Stephanus pages, sections) always stay individual. */
  function buildChapters(): Chapter[] {
    const raw: Array<{ key: string; start: number }> = [];
    units.forEach((u, i) => {
      const k = u.chapter ?? "";
      if (!k) return;
      if (!raw.length || raw[raw.length - 1].key !== k) raw.push({ key: k, start: i });
    });
    const out: Chapter[] = [];
    let i = 0;
    while (i < raw.length) {
      let j = i;
      while (j < raw.length && /^\d+$/.test(raw[j].key)) j++;
      if (j - i > 40) {
        // NOTE: bucket id starts null, never -1: ref "0" (Agamemnon's first
        // line) buckets to -1 and must open its own group, not index an
        // empty array (TypeError crash).
        let b: number | null = null;
        let lo = "";
        for (let k = i; k < j; k++) {
          const nb = Math.floor((Number(raw[k].key) - 1) / 100);
          if (nb !== b) {
            b = nb; lo = raw[k].key;
            out.push({ key: lo, label: lo, start: raw[k].start });
          } else {
            out[out.length - 1].label = `${lo}–${raw[k].key}`;
          }
        }
      } else {
        for (let k = i; k < j; k++) {
          out.push({ key: raw[k].key, label: raw[k].key, start: raw[k].start });
        }
      }
      if (j === i) { // non-digit key: its own entry
        out.push({ key: raw[i].key, label: raw[i].key, start: raw[i].start });
        j = i + 1;
      }
      i = j;
    }
    return out;
  }
  const chSel = node("select");
  chSel.className = "chapter-jump";
  chSel.setAttribute("aria-label", "Jump to chapter");
  chSel.hidden = true;
  pager.appendChild(chSel);
  let chapters: Chapter[] = [];
  /** Rebuild the menu from fetched units; shown only for long, sectioned works. */
  const rebuildChapters = () => {
    if (!current()) return;
    chapters = buildChapters();
    const show = chapters.length >= 3 && totalPages() >= 3;
    chSel.hidden = !show;
    if (!show) return;
    const keep = chSel.value;
    chSel.replaceChildren();
    const ph = document.createElement("option");
    ph.value = "";
    ph.textContent = "Chapter…";
    chSel.appendChild(ph);
    for (const c of chapters) {
      const o = document.createElement("option");
      o.value = String(c.start);
      o.textContent = c.label;
      chSel.appendChild(o);
    }
    if (keep) chSel.value = keep;
    chSel.disabled = busy;
  };
  chSel.onchange = () => {
    if (chSel.value === "") return;
    const start = Number(chSel.value);
    chSel.value = "";
    if (!Number.isInteger(start) || !units[start]) return;
    const ref = units[start].domRef;
    // Already on screen: just center it. Otherwise page there, then center.
    const target = Math.floor(start / PAGE_SIZE) + 1;
    const land = () => {
      if (!current() || !ref) return;
      const row = body.querySelector<HTMLElement>(`[data-ref="${CSS.escape(ref)}"]`);
      if (!row) return;
      savePosition(ref);
      row.scrollIntoView({ block: "center" });
      row.classList.add("ref-flash");
      window.setTimeout(() => row.classList.remove("ref-flash"), 2400);
    };
    if (target <= pageOffset) {
      const u = units[start];
      if (u?.domRef) {
        location.hash = `#/${tlg}/${work.id}?ref=${encodeURIComponent(u.domRef)}`;
      }
      return;
    }
    void goToPage(target).then(() => land());
  };
  // Fetch remaining parts quietly so the menu covers the whole work.
  // Single-part works (733/755) already hold everything after page 1.
  // One shared promise: the chapter scan and the in-text find both wait on it,
  // so part files are fetched once and never twice in parallel.
  let scanPromise: Promise<void> | null = null;
  const scanChapters = (): Promise<void> => {
    if (!scanPromise) {
      scanPromise = (async () => {
        try {
          while (partIndex < work.files.length && current()) await fetchPart();
          if (current()) rebuildChapters();
        } catch { /* menu stays partial; paging still extends it */ }
      })();
    }
    return scanPromise;
  };
  const chapterDivider = (label: string): HTMLElement => {
    const d = node("div", "chapter-div");
    d.setAttribute("aria-hidden", "true"); // decorative kicker; refs stay on rows
    d.appendChild(node("span", "chapter-div-label", label));
    return d;
  };

  // Consume a part only after successful decoding. Retry never skips text.
  const fetchPart = async () => {
    const part = await loadPart(work.files[partIndex]);
    if (!current()) return;
    if (kind !== "prose" && part.kind === "prose") kind = "prose";
    for (const unit of part.units) {
      const occurrence = counts.get(unit.ref) ?? 0;
      counts.set(unit.ref, occurrence + 1);
      let domRef = occurrence === 0 ? unit.ref : occurrence <= 26
        ? `${unit.ref}${String.fromCharCode(96 + occurrence)}` : `${unit.ref}${occurrence}`;
      while (usedRefs.has(domRef)) domRef += "~";
      usedRefs.add(domRef);
      const chapter = chapterKey(unit.ref);
      chCounts.set(chapter, (chCounts.get(chapter) ?? 0) + 1);
      units.push({ ...unit, domRef, occurrence, chapter });
    }
    partIndex++;
  };
  const savePosition = (value: string | undefined) => {
    if (!value || !current()) return;
    setFocusedRef(value);
    saveRecent(tlg, work.id, value);
  };
  /** Render exactly one more page (fetching as needed), appended to the view.
   *  Two stages: Greek text paints immediately from the fetched part, then
   *  the morphology/dictionary shards fill the parse cards in place. The
   *  shards dwarf the text (~55MB morph + ~10MB gloss for a typical page-1
   *  letter spread vs <1MB of text), so blocking the first paint on them
   *  was the white-screen delay. */
  const loadNextPage = async (): Promise<void> => {
    let batch: Unit[] = [];
    try {
      while (rendered + PAGE_SIZE > units.length && partIndex < work.files.length && current()) {
        await fetchPart();
      }
      if (!current()) return;
      batch = units.slice(rendered, rendered + PAGE_SIZE);
      if (!batch.length) { atEnd = true; return; }
      // Stage 1: paint Greek at once with whatever analyses are already
      // cached (page 1: mostly "—" placeholders). Never awaits the network.
      chapters = buildChapters();
      const chEligible = chapters.length >= 3 && totalPages() >= 3;
      const labelByStart = new Map(chapters.map((c) => [c.start, c.label]));
      const before = body.childElementCount;
      let off = 0;
      while (off < batch.length) {
        let end = off + 1;
        while (end < batch.length && batch[end].chapter === batch[off].chapter) end++;
        const ch = batch[off].chapter;
        const isFirst = rendered === 0 && off === 0;
        const prevCh = off === 0
          ? (rendered > 0 ? units[rendered - 1].chapter : undefined)
          : batch[off - 1].chapter;
        if (!isFirst && ch && ch !== prevCh && chEligible && (chCounts.get(ch) ?? 0) >= 4) {
          body.appendChild(chapterDivider(
            labelByStart.get(rendered + off) ?? ch));
        }
        renderUnits(body, batch.slice(off, end), ctx, kind, rendered + off);
        off = end;
      }
      rendered += batch.length;
      pageRows.push({ children: body.childElementCount - before, units: batch.length });
      rebuildChapters();
      savePosition(batch[0].domRef);
      body.classList.add("parses-pending");
      paintPager();
      if (translationWanted) void refreshTranslation();
      applySentenceView();
      applySceneView();
    } catch (error) {
      if (!current()) return;
      status.textContent =
        `Could not load page ${pageRows.length + 1}: ${error instanceof Error ? error.message : String(error)} `;
      const retry = node("button", "", "Retry page");
      retry.onclick = () => { status.replaceChildren(); void turnPage(1); };
      status.appendChild(retry);
      return;
    }
    // Stage 2: fetch analyses, then fill the cards in place.
    try {
      status.textContent = "Loading word analyses…";
      const fresh = await prepare(batch, (done, total) => {
        if (current()) status.textContent = `Loading word analyses… ${done}/${total}`;
      });
      if (!current()) return;
      mergeCtx(ctx, fresh.morph, fresh.gloss, fresh.prior);
      refreshParses(batch.flatMap((u) => u.words));
      if (current()) status.replaceChildren();
    } catch (error) {
      if (!current()) return;
      status.textContent =
        `Greek text is shown; word analyses failed: ${error instanceof Error ? error.message : String(error)} `;
      const retry = node("button", "", "Retry analyses");
      retry.onclick = () => {
        status.replaceChildren();
        void (async () => {
          try {
            const fresh = await prepare(batch);
            if (!current()) return;
            mergeCtx(ctx, fresh.morph, fresh.gloss, fresh.prior);
            refreshParses(batch.flatMap((u) => u.words));
          } catch (e) {
            if (current()) status.textContent = `Still failing: ${e instanceof Error ? e.message : String(e)}`;
          } finally {
            if (current()) body.classList.remove("parses-pending");
          }
        })();
      };
      status.appendChild(retry);
    } finally {
      if (current()) body.classList.remove("parses-pending");
    }
  };
  /** Remove the last rendered page from screen (data stays cached for re-entry). */
  const popPage = (): void => {
    const page = pageRows.pop();
    if (!page) return;
    for (let i = 0; i < page.children; i++) body.lastElementChild?.remove();
    rendered -= page.units;
    if (translationWanted) void refreshTranslation();
  };
  /** Navigate to an absolute page, using a fresh deep-link window when the
   *  target lies far beyond (or before) the painted window. */
  const goToPage = async (target: number): Promise<void> => {
    if (busy || !current()) return;
    const clamped = Math.max(1, Math.min(totalPages(), target));
    const here = currentPage();
    if (clamped === here) return;
    if (clamped <= pageOffset) {
      const u = units[(clamped - 1) * PAGE_SIZE];
      if (u?.domRef) {
        location.hash = `#/${tlg}/${work.id}?ref=${encodeURIComponent(u.domRef)}`;
      }
      return;
    }
    if (clamped > here &&
        (clamped - here > 50 || (pageOffset > 0 && clamped - here > 5))) {
      const idx = (clamped - 1) * PAGE_SIZE;
      while (units.length <= idx && partIndex < work.files.length && current()) {
        try { await fetchPart(); } catch { return; }
      }
      const u = units[idx];
      if (u?.domRef) {
        location.hash = `#/${tlg}/${work.id}?ref=${encodeURIComponent(u.domRef)}`;
        return;
      }
    }
    await turnPage(clamped - here);
  };

  /** Page turning: delta ±1 steps or a jump to an absolute page number. */
  const turnPage = async (delta: number): Promise<void> => {
    if (busy || !delta || !current()) return;
    const from = currentPage();
    const target = Math.max(1, Math.min(totalPages(), from + delta));
    if (target === from) return;
    if (target <= pageOffset) {
      const u = units[(target - 1) * PAGE_SIZE];
      if (u?.domRef) {
        location.hash = `#/${tlg}/${work.id}?ref=${encodeURIComponent(u.domRef)}`;
      }
      return;
    }
    busy = true; status.replaceChildren(); paintPager();
    try {
      if (target > from) {
        while (currentPage() < target && !atEnd && current()) {
          await loadNextPage();
          paintPager(); // progress feedback on long multi-page jumps
        }
      } else {
        while (currentPage() > target && pageRows.length > 1) popPage();
      }
      stopTTS(); hidePanel();
      window.scrollTo({ top: 0 });
    } finally { busy = false; if (current()) paintPager(); }
  };
  const findUnitIndexByRef = (targetRef: string): number =>
    units.findIndex((u) => u.domRef === targetRef || u.ref === targetRef);
  /** Make sure a unit ref is painted, reopening the window when needed, then
   *  center it. Far deep links are already positioned by the init window. */
  const jumpToRef = async (targetRef: string): Promise<void> => {
    const find = (): HTMLElement | null =>
      body.querySelector<HTMLElement>(`[data-ref="${CSS.escape(targetRef)}"]`);
    let target = find();
    if (!target && current()) {
      let idx = findUnitIndexByRef(targetRef);
      while (idx < 0 && partIndex < work.files.length && current()) {
        try { await fetchPart(); } catch { break; }
        idx = findUnitIndexByRef(targetRef);
      }
      if (idx < 0 || !current()) return;
      const targetPage = Math.floor(idx / PAGE_SIZE) + 1;
      if (targetPage <= pageOffset) {
        const u = units[idx];
        if (u?.domRef) {
          location.hash = `#/${tlg}/${work.id}?ref=${encodeURIComponent(u.domRef)}`;
        }
        return;
      }
      await goToPage(targetPage);
      target = find();
    }
    if (!target || !current()) return;
    savePosition(targetRef);
    target.scrollIntoView({ block: "center" });
    target.classList.add("ref-flash");
    window.setTimeout(() => target!.classList.remove("ref-flash"), 2400);
  };
  prev.onclick = () => void turnPage(-1);
  next.onclick = () => void turnPage(1);
  jump.onkeydown = (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      const value = Number(jump.value);
      if (Number.isInteger(value) && value >= 1) void goToPage(value);
    }
  };
  refJump.onkeydown = (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const target = refJump.value.trim();
    if (!target) return;
    location.hash = `#/${tlg}/${work.id}?ref=${encodeURIComponent(target)}`;
  };

  // Clicking the range ("1–30 / 1,399") in the toolbar opens a jump box so the
  // reader never has to scroll to the bottom pager to move to a line.
  const openJumpBox = (): void => {
    document.querySelector(".jump-modal-backdrop")?.remove();
    const backdrop = node("div", "ai-modal-backdrop jump-modal-backdrop");
    const card = node("div", "ai-modal jump-modal");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", "Jump to line");
    card.appendChild(node("h2", "", "Jump to line"));
    const hint = node("p", "ai-hint", `Reference (e.g. 1.24) — up to ${work.unitCount.toLocaleString()} units`);
    card.appendChild(hint);
    const inp = node("input", "jump-modal-input") as HTMLInputElement;
    inp.type = "text";
    inp.placeholder = "1.24";
    inp.autocomplete = "off";
    inp.spellcheck = false;
    inp.setAttribute("aria-label", "Line reference");
    card.appendChild(inp);
    const row = node("div", "ai-btn-row");
    const go = node("button", "ai-primary", "Go") as HTMLButtonElement;
    go.type = "button";
    const cancel = node("button", "ai-secondary", "Close") as HTMLButtonElement;
    cancel.type = "button";
    row.append(go, cancel);
    card.appendChild(row);
    backdrop.appendChild(card);
    document.body.appendChild(backdrop);
    const submit = (): void => {
      const v = inp.value.trim();
      if (!v) return;
      backdrop.remove();
      location.hash = `#/${tlg}/${work.id}?ref=${encodeURIComponent(v)}`;
    };
    go.addEventListener("click", submit);
    cancel.addEventListener("click", () => backdrop.remove());
    backdrop.addEventListener("mousedown", (ev) => { if (ev.target === backdrop) backdrop.remove(); });
    inp.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") { ev.preventDefault(); submit(); }
    });
    inp.focus();
  };
  controls.root.querySelector<HTMLElement>(".range-label")?.addEventListener("click", (ev) => {
    ev.stopPropagation();
    openJumpBox();
  });
  let saveTimer = 0;
  const onScroll = () => {
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      if (!current()) return;
      const toolbarBottom = controls.root.getBoundingClientRect().bottom;
      const row = Array.from(body.querySelectorAll<HTMLElement>("[data-ref]"))
        .find((item) => item.getBoundingClientRect().bottom > Math.max(0, toolbarBottom));
      savePosition(row?.dataset.ref);
      // Keep the chapter menu honest about reading position.
      const idx = Number(row?.dataset.idx);
      if (!chSel.hidden && Number.isInteger(idx)) {
        let v = "";
        for (const c of chapters) {
          if (c.start <= idx) v = String(c.start);
          else break;
        }
        if (v && chSel.querySelector(`option[value="${v}"]`)) chSel.value = v;
      }
    }, 500);
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  const onCompactScroll = (): void => {
    document.body.classList.toggle("toolbar-compact", window.scrollY > 70);
  };
  window.addEventListener("scroll", onCompactScroll, { passive: true });
  cleanup = () => {
    clearTimeout(saveTimer);
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("scroll", onCompactScroll);
    window.removeEventListener("blur", onReaderBlur);
    document.body.classList.remove("toolbar-compact", "focus-mode");
    document.removeEventListener("tr-closed", onTrClosed);
    document.removeEventListener("keydown", onReaderKey);
    document.removeEventListener("keyup", onReaderKeyUp);
    setHoldAll(false);
    findPanel.remove();
    translationVersion++;
  };
  await Promise.all([loadParticles().catch(() => {}), loadMeters().catch(() => {}), loadNotes(tlg, work.id).catch(() => null)]);
  // Deep-link windowing: a ref far into a long work locates its unit first
  // and paints only the page containing it (shallow refs within 5 pages keep
  // the normal page-1 start so scrolling back stays seamless).
  if (ref) {
    let idx = findUnitIndexByRef(ref);
    while (idx < 0 && partIndex < work.files.length && current()) {
      try { await fetchPart(); } catch { break; }
      idx = findUnitIndexByRef(ref);
    }
    if (idx >= 0) {
      const startPage = Math.floor(idx / PAGE_SIZE) + 1;
      if (startPage > 5) {
        pageOffset = startPage - 1;
        rendered = windowStartUnit();
      }
    }
  }
  await loadNextPage();
  if (!current()) return;
  paintPager();
  rebuildChapters();
  void scanChapters(); // complete the chapter menu quietly in the background
  // resume: honor an explicit ?ref= deep link; a bogus ref falls back to
  // page 1 with an explanatory note.
  if (ref) {
    if (!body.querySelector(`[data-ref="${CSS.escape(ref)}"]`)) await jumpToRef(ref);
    else {
      savePosition(ref);
      const target = body.querySelector<HTMLElement>(`[data-ref="${CSS.escape(ref)}"]`);
      target?.scrollIntoView({ block: "center" });
      target?.classList.add("ref-flash");
    }
    if (current() && !body.querySelector(`[data-ref="${CSS.escape(ref)}"]`)) {
      status.textContent = `Reference “${ref}” was not found. Showing the beginning instead.`;
    }
  }
  if (!current() || kind !== "verse") return;
  setProsodyWorkId(`${tlg}--${work.id}`);
  const [patterns, syntax] = await Promise.all([
    loadProsody(work.id, tlg),
    loadSyntax(tlg, work.id),
  ]);
  if (!current()) return;
  if (syntax?.units) {
    setCurrentSyntax(syntax);
    controls.addMenuItem(createSyntaxToggle());
    controls.addMenuItem(createSentenceViewToggle());
    if (isSentenceViewEnabled()) setSentenceViewEnabled(true);
  } else {
    setCurrentSyntax(null);
    applySentenceView();
  }
  if (hasSpeakerRows()) controls.addMenuItem(createSceneViewToggle());
  if (isSceneViewEnabled()) setSceneViewOn(true);
  if (!patterns?.size) return;
  controls.addToggle(createProsodyToggle(work.id, tlg));
  const practiceBtn = node("button", "menu-item", "Practice scansion (hide marks)") as HTMLButtonElement;
  practiceBtn.type = "button";
  practiceBtn.title = "Hide the scansion marks; click each syllable to reveal and check it";
  practiceBtn.setAttribute("aria-pressed", "false");
  practiceBtn.addEventListener("click", () => {
    const on = document.body.classList.toggle("scansion-practice");
    practiceBtn.setAttribute("aria-pressed", String(on));
    practiceBtn.classList.toggle("is-on", on);
    document.querySelectorAll(".scan-u.revealed").forEach((n) => n.classList.remove("revealed"));
    if (on) { controls.root.querySelector<HTMLButtonElement>("#ctl-meter")?.click(); }
  });
  controls.addMenuItem(practiceBtn);
  // rows painted before data arrived (page 1) get their scans now
  ensureScansionDOM();
  requestAnimationFrame(() => alignAllScansions());
}

window.addEventListener("hashchange", () => void go());
// Single Escape dispatcher: close exactly one overlay per keypress — the most
// recently opened still-open layer (word panel / translation / lexicon).
// Modals keep their own Escape handlers and take precedence while present.
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || event.defaultPrevented) return;
  const jumpModal = document.querySelector<HTMLElement>(".jump-modal-backdrop");
  if (jumpModal) { jumpModal.remove(); return; }
  const findRes = document.querySelector<HTMLElement>(".find-results");
  if (findRes && !findRes.hidden) { findRes.hidden = true; return; }
  if (document.querySelector(".ai-modal-backdrop")) return;
  const plainModal = document.querySelector<HTMLElement>(".modal-backdrop");
  if (plainModal) { plainModal.remove(); return; }
  const star = document.querySelector<HTMLElement>(".star-panel");
  if (star) { star.remove(); return; }
  const layer = topOpenLayer();
  if (layer === "panel") { hidePanel(); return; }
  if (layer === "translation") { closeTranslation(); return; }
  if (layer === "lexicon") { closeLexicon(); return; }
  // Fallback for any layer opened before the stack was initialised.
  const tr = document.getElementById("tr-drawer");
  if (tr && !tr.classList.contains("hidden")) { closeTranslation(); return; }
  const lex = document.querySelector(".drawer.left:not(.hidden)");
  if (lex) closeLexicon();
});
initLLM();
initPWA();
const lexFab = lexiconButton("Lexicon");
lexFab.className = "lex-fab";
document.body.appendChild(lexFab);
void go();
