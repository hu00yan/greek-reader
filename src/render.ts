// Shared interlinear rendering: Greek units (verse lines or prose chunks)
// with per-word parse cards, controls bar, and the click-for-details panel.
import { glossLookup, loadCatalog, loadGloss, loadInitialPriors, loadMorph, loadPriors, stripAccents,
  type Catalog, type Gloss, type GlossSense, type Parse, type Unit } from "./api";
import {
  diffTokens, lemmaCount, mergeFeatures, morphClass, splitByMorphClass,
  MORPH_CLASS_LABEL,
} from "./parse-merge";
import { lemmaKey, priorSurfaceKey, rankParses, scoreParse, type PriorMap } from "./parse-rank";
import { particleFor, particleRefHref, type Particle } from "./particles";
import { isLyricMeter, meterFor } from "./meters";
import { meterNote } from "./meter-notes";
import { loadConcordance, type ConcordEntry, type ConcordExample } from "./concordance";
import { summarizeWordInWork, translationSnippet } from "./dossier";
import {
  currentSyntax, isSyntaxEnabled, loadSyntax, onSyntaxToggle, sentenceUnits,
  setCurrentSyntax, syntaxSubtree, syntaxWordInfo,
} from "./syntax";
import { deprelLabel } from "./deprel";
import {
  generateNotesForUnit, noteForUnit, type NotesFile,
  type NotesPassage,
} from "./notes";
export { diffTokens, lemmaCount, mergeFeatures };
export type { Gloss };
import { applyClasses, attachChip, getWordLevel, isKnown, markKnown, setWordLevel, vocabMenuItems, unmarkKnown } from "./vocab";
import { copyLinkButtonFor, openStarPanel, starButtonFor } from "./bookmarks";
import { fetchHomerEntries, HOMER_DICTS, isHomerActive, openLexicon,
  lexiconButton } from "./lexicon";
import { themeControl } from "./theme";
import { readerAppearanceControls } from "./appearance";
import { speakGreek, stopTTS, pauseTTS, resumeTTS, speakQueue, onTTSStatus, getTTSStatus, isUnitActive, stopUnit, getTtsRate, setTtsRate, TTS_RATES } from "./tts";
import {
  getProsodyRaw, isProsodyEnabled, scansionForUnit, onProsodyToggle, syllabify,
} from "./prosody";
import { storage } from "./storage";
import {
  applyDensity, glossDensity, morphDensity, onDensityChange, setGlossDensity,
  setMorphDensity, toggleGlosses, toggleMorphology, wantsExpandedCandidates,
  setHoldAll, showAllHeld, readingMode, setReadingMode, onReadingModeChange,
  type ReadingMode,
} from "./reading-prefs";
import {
  clearOccurrence, getOccurrence, onOccurrenceChange, parseSignature,
  setOccurrence, type OccurrenceChoice,
} from "./occurrence";
import {
  featureHighlightControl, getFeatureSelection, onFeatureHighlightChange,
  parseHasFeature,
} from "./feature-highlight";
import { createAiAssistBlock, openAiActionMenu } from "./ai-assist";
import { findCorrection, type Correction } from "./corrections";
import { smythLinks } from "./smyth";
import { explainCodes, featsTitle, POS_LEGEND } from "./morph-help";
import { openGrammarHelp } from "./grammar-help";
import { markLayerClosed, markLayerOpen } from "./overlay-stack";
import { getNote, hasNote, setNote } from "./unit-notes";

type El = HTMLElement;
const el = (tag: string, cls?: string, text?: string): El => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text; // never innerHTML
  return e;
};

export interface RenderCtx {
  morph: Map<string, Parse[]>;
  gloss: Map<string, Gloss>;
  /** Accent-stripped forms known to be unanalysable (paste live pass). */
  unknown?: Set<string>;
  /** Parse-ranking priors (data/priors, pipeline/build_priors.py): stripped
   *  surface -> [stripped lemma, score] pairs. Absent surface = Morpheus order. */
  prior: PriorMap;
  /** Sentence-initial positional priors (data/priors-initial). */
  priorInitial?: PriorMap;
  /** Author register hint: "prose" enables the dialect penalty in the
   *  parse ranking; anything else is neutral. */
  genre?: string;
  /** Author TLG id when known (reader routes). Gates speaker coloring to
   *  dialogue works — undefined (e.g. paste view) means never color. */
  tlg?: string;
}

/* ---------------- persisted reader preferences ---------------- */

const PREF_GREEK_SIZE = "greek-reader.prefs.greek-size";

function applyStoredPrefs(): void {
  applyDensity();
  const size = parseFloat(storage.getItem(PREF_GREEK_SIZE) ?? "");
  if (Number.isFinite(size) && size >= 0.9 && size <= 2.4) {
    document.documentElement.style.setProperty("--greek-size", `${size.toFixed(2)}rem`);
  }
}
applyStoredPrefs();

/* ---------------- parse ranking ---------------- */

/** Dialect tags that mark a parse as off-register for classical prose. */
const PROSE_FOREIGN_DIALECTS = new Set([
  "epic", "homeric", "doric", "aeolic", "ionic",
]);

/** Authors whose works are classical/Koine PROSE (TLG id -> register).
 *  Poets and dramatists stay neutral; Herodotus writes Ionic prose, so
 *  he is deliberately not listed. Extend as new authors ship. */
const GENRE_BY_TLG: Record<string, string> = {
  tlg0003: "prose", // Thucydides
  tlg0007: "prose", // Plutarch
  tlg0010: "prose", // Isocrates
  tlg0014: "prose", // Demosthenes
  tlg0018: "prose", // Philo Judaeus
  tlg0026: "prose", // Aeschines
  tlg0027: "prose", // Andocides
  tlg0028: "prose", // Antiphon
  tlg0029: "prose", // Dinarchus
  tlg0030: "prose", // Hyperides
  tlg0031: "prose", // New Testament
  tlg0032: "prose", // Xenophon
  tlg0034: "prose", // Lycurgus
  tlg0059: "prose", // Plato
  tlg0060: "prose", // Diodorus Siculus
  tlg0062: "prose", // Lucian
  tlg0074: "prose", // Arrian
  tlg0081: "prose", // Dionysius of Halicarnassus
  tlg0086: "prose", // Aristotle
  tlg0093: "prose", // Theophrastus
  tlg0099: "prose", // Strabo
  tlg0284: "prose", // Aelius Aristides
  tlg0525: "prose", // Pausanias
  tlg0527: "prose", // Septuaginta
  tlg0532: "prose", // Achilles Tatius
  tlg0537: "prose", // Epicurus
  tlg0540: "prose", // Lysias
  tlg0543: "prose", // Polybius
  tlg0545: "prose", // Aelian
  tlg0548: "prose", // Apollodorus
  tlg0557: "prose", // Epictetus
  tlg0560: "prose", // Longinus
  tlg0561: "prose", // Longus
  tlg0562: "prose", // Marcus Aurelius
  tlg0612: "prose", // Dio Chrysostom
  tlg0627: "prose", // Hippocrates
};

/** Register for a catalog author; "" when neutral. */
export function genreFor(tlg: string): string {
  return GENRE_BY_TLG[tlg] ?? "";
}

/* expansion state persists per word-form while one work view is on screen.
 * All columns of the same form expand/collapse together: a live registry
 * keeps every rendered column in sync with the set (common words like
 * "ὅτι" appear many times per view). */
let expandedView: El | null = null;
const expandedForms = new Set<string>();
const colsByForm = new Map<string, Array<{ col: El; word: string }>>();
let currentCtx: RenderCtx | null = null;

function resetExpansion(container: El): void {
  if (expandedView !== container) {
    expandedView = container;
    expandedForms.clear();
    colsByForm.clear();
  }
}

/** Re-render every live parse column against the expansion set. */
function rerenderAll(only?: Set<string>): void {
  if (!currentCtx) return;
  // Stale columns are dropped here rather than at registration: by the time
  // a re-render happens, a disconnected column is genuinely gone.
  pruneCols();
  for (const [key, arr] of colsByForm) {
    if (only && !only.has(key)) continue;
    for (const entry of arr) {
      if (entry.col.isConnected) fillParseCol(entry.col, entry.word, currentCtx);
    }
  }
}

/** True when any word in the current view is showing all its candidates. */
export function isAnyExpanded(): boolean {
  return expandedForms.size > 0;
}

/** Notified whenever expand/collapse-all changes state, so the toolbar
 *  button can repaint itself (it can also be driven by the E key). */
let expansionListeners: Array<() => void> = [];
export function onExpansionChange(fn: () => void): void {
  expansionListeners.push(fn);
}
function notifyExpansion(): void {
  for (const fn of expansionListeners) fn();
}

/** Expand every word that has more than one candidate LEMMA in the view. */
export function expandAll(): void {
  if (!currentCtx || !expandedView?.isConnected) return;
  // Prune first: this runs long after the render pass, so isConnected now
  // means "still on the page" and stale entries can be dropped safely.
  pruneCols();
  for (const [key] of colsByForm) {
    const parses = currentCtx.morph.get(key) ?? [];
    if (lemmaCount(parses) > 1) expandedForms.add(key);
  }
  rerenderAll();
  notifyExpansion();
}

/** Collapse everything back to best-parse cards. */
export function collapseAll(): void {
  if (!expandedForms.size) return;
  expandedForms.clear();
  rerenderAll();
  notifyExpansion();
}

/** Expand-all keyboard shortcut moved off "E" (now English) to Shift+E. */
function onGlobalKey(e: KeyboardEvent): void {
  if (e.key !== "E" || !e.shiftKey) return;
  const t = e.target as HTMLElement | null;
  if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" ||
    t.isContentEditable)) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (!currentCtx || !expandedView?.isConnected) return;
  e.preventDefault();
  if (expandedForms.size) collapseAll();
  else expandAll();
}
document.addEventListener("keydown", onGlobalKey);

function registerCol(key: string, col: El, word: string, ctx: RenderCtx): void {
  let arr = colsByForm.get(key);
  if (!arr) colsByForm.set(key, (arr = []));
  arr.push({ col, word });
  // No pruning here. parseCards() runs BEFORE the column is appended, so a
  // column registered during this render pass is not connected yet — a prune
  // based on isConnected would discard live columns. A very common word (καὶ
  // occurs 228x on one page) lost columns that way, and Expand all left them
  // collapsed while the toolbar said "Collapse all". pruneCols() runs at
  // re-render time, when every live column is connected and isConnected is
  // finally a valid test for "left the document".
}

/** Drop registry entries whose column left the document.
 *  Only safe once the current render pass has finished, i.e. from
 *  rerenderAll() — never during registration. */
function pruneCols(): void {
  for (const [key, arr] of colsByForm) {
    const kept = arr.filter((e) => e.col.isConnected);
    if (!kept.length) colsByForm.delete(key);
    else if (kept.length !== arr.length) colsByForm.set(key, kept);
  }
}

/** Flip expansion for one word-form and re-render every live column. */
function toggleExpanded(word: string, ctx: RenderCtx): void {
  const key = stripAccents(word);
  if (!expandedForms.delete(key)) expandedForms.add(key);
  for (const entry of colsByForm.get(key) ?? []) {
    if (!entry.col.isConnected) continue;
    fillParseCol(entry.col, entry.word, ctx);
  }
}

/** Merge freshly loaded shards into an accumulating context. */
export function mergeCtx(
  ctx: RenderCtx,
  morph: Map<string, Parse[]>,
  gloss: Map<string, Gloss>,
  prior: PriorMap,
  priorInitial?: PriorMap,
): RenderCtx {
  for (const [k, v] of morph) if (!ctx.morph.has(k)) ctx.morph.set(k, v);
  for (const [k, v] of gloss) if (!ctx.gloss.has(k)) ctx.gloss.set(k, v);
  for (const [k, v] of prior) if (!ctx.prior.has(k)) ctx.prior.set(k, v);
  if (priorInitial) {
    if (!ctx.priorInitial) ctx.priorInitial = new Map();
    for (const [k, v] of priorInitial) {
      if (!ctx.priorInitial.has(k)) ctx.priorInitial.set(k, v);
    }
  }
  return ctx;
}

/** Morpheus numbers homonymous lemmas: λέγω1, δέω2, πλοῦτοσ2. The dictionary
 *  is keyed by the bare headword, so a numbered lemma gets no entry and the
 *  card renders an empty gloss — 323 such lemmas exist in the shipped morph
 *  data and 313 of them resolve once the number is dropped. Ask for both. */
function glossKeys(lemma: string): string[] {
  const bare = lemma.replace(/\d+$/, "");
  const keys = bare && bare !== lemma ? [lemma, bare] : [lemma];
  // Morpheus aorist-middle lemmas end in -αμαι; LSJ heads the verb in -ομαι.
  const alt = bare.replace(/αμαι$/u, "ομαι");
  if (alt !== bare) keys.push(alt);
  return keys;
}

/** Load every analysis + gloss needed for these units (shards cached).
 *  onProgress reports completed/total across the morph pass then the gloss
 *  pass, so the reader can show "dictionary 3/21" instead of a dead page. */
export async function prepare(units: Unit[], onProgress?: (done: number, total: number) => void): Promise<RenderCtx> {
  const forms = units.flatMap((u) => u.words);
  let morphTotal = 1;
  const morph = await loadMorph(forms, (d, t) => {
    morphTotal = t;
    onProgress?.(d, t);
  });
  const lemmas: string[] = [];
  for (const w of new Set(forms)) {
    for (const p of morph.get(stripAccents(w)) ?? []) {
      lemmas.push(...glossKeys(p.l));
    }
  }
  const [gloss, prior, priorInitial] = await Promise.all([
    loadGloss(lemmas, (d, t) => onProgress?.(morphTotal + d, morphTotal + t)),
    loadPriors(forms),
    loadInitialPriors(forms),
  ]);
  return { morph, gloss, prior, priorInitial };
}

/** Re-render live parse columns against the current context.
 *  Pass the just-loaded batch's words to refill only those columns — older
 *  pages keep their cards and skip a redundant re-render per page turn.
 *  Also refreshes vocab dimming for the new cards. */
export function refreshParses(words?: string[]): void {
  if (!words) {
    rerenderAll();
  } else {
    const keys = new Set(words.map(stripAccents));
    rerenderAll(keys);
  }
  applyClasses();
  applyFeatureHighlight();
}

function parseCards(word: string, ctx: RenderCtx, occ: OccCtx | null = null): El {
  const col = el("div", "pcol");
  if (occ) {
    col.dataset.occWk = occ.wk;
    col.dataset.occRef = occ.ref;
    col.dataset.occWi = String(occ.wi);
  }
  registerCol(stripAccents(word), col, word, ctx);
  fillParseCol(col, word, ctx);
  return col;
}

interface OccCtx { wk: string; ref: string; wi: number }

function occOf(col: El): OccCtx | null {
  const wk = col.dataset.occWk;
  const ref = col.dataset.occRef;
  const wi = Number(col.dataset.occWi);
  if (wk === undefined || ref === undefined || !Number.isInteger(wi) || wi < 0) return null;
  return { wk, ref, wi };
}

/** Grouping key for candidate rows: exact lemma (accents KEPT, case folded)
 *  so θυμός (spirit) and θύμος (thyme) never merge into one card, while
 *  Πόλις/πόλις stay one row. */
function lemmaGroupKey(lemma: string | undefined): string {
  const raw = lemma ?? "";
  return lemmaKey(raw) || stripAccents(raw);
}

/** Display lemma for a same-lemma group: prefer a lowercase-initial sibling
 *  so Morpheus' occasional capitalized variant (Πόλις vs πόλις) is not what
 *  the collapsed card shows. */
export function displayLemma(parses: Parse[]): string {
  for (const p of parses) {
    if (p.l && p.l[0] === p.l[0].toLowerCase()) return p.l;
  }
  return parses[0]?.l || "?";
}

const POS_LABEL: Record<string, string> = Object.fromEntries(POS_LEGEND);

function posTag(p: Parse): El | null {
  const label = POS_LABEL[p.p] ?? "";
  if (!label) return null;
  const span = el("span", "pos-tag", label);
  span.title = `part of speech: ${label}`;
  return span;
}

/** Stable per-candidate signature used to pin one analysis to an occurrence. */
function groupSignature(group: Parse[]): string {
  return parseSignature(
    displayLemma(group),
    morphClass(group[0]),
    mergeFeatures(group).join(" · "),
  );
}

/** Lead with the occurrence's chosen lemma / pinned parse (if any). */
function applyOccurrenceOrder(
  groups: Parse[][],
  choice: OccurrenceChoice | undefined,
): Parse[][] {
  if (!choice || groups.length < 2) return groups;
  let idx = -1;
  if (choice.parse) {
    idx = groups.findIndex((g) => groupSignature(g) === choice.parse);
  }
  if (idx < 0 && choice.lemma) {
    const target = lemmaGroupKey(choice.lemma);
    idx = groups.findIndex((g) =>
      lemmaGroupKey(g[0].l) === target || lemmaGroupKey(displayLemma(g)) === target);
  }
  if (idx <= 0) return groups;
  const out = groups.slice();
  const [picked] = out.splice(idx, 1);
  out.unshift(picked);
  return out;
}

/** (Re)render one word's parse column per expansion state + occurrence pin. */
function fillParseCol(col: El, word: string, ctx: RenderCtx): void {
  col.replaceChildren();
  const key = stripAccents(word);
  const occ = occOf(col);
  const choice = occ ? getOccurrence(occ.wk, occ.ref, occ.wi) : undefined;
  const parses = ctx.morph.get(key);
  if (!parses || parses.length === 0) {
    if (ctx.unknown?.has(key)) {
      // confirmed unknown after both index and live lookup
      col.appendChild(el("div", "pcard pcard-unknown", "—"));
    } else {
      col.appendChild(el("span", "noparse", "—"));
    }
    return;
  }

  const order = rankParses(parses, key, ctx);
  // Group by LEMMA first, then split each lemma by MORPH CLASS. Same-class
  // parses (the gender/number/case variants Morpheus ships) are one word and
  // merge into a single card; an infinitive and a participle of the same verb
  // are different words spelled alike and get a row each.
  const byLemma = new Map<string, Parse[]>();
  for (const i of order) {
    const k = lemmaGroupKey(parses[i].l);
    const arr = byLemma.get(k);
    if (arr) arr.push(parses[i]);
    else byLemma.set(k, [parses[i]]);
  }
  const groups: Parse[][] = [];
  for (const [, arr] of byLemma) {
    for (const part of splitByMorphClass(arr)) groups.push(part);
  }
  // Keep the best-ranked lemma first so the collapsed card still leads.
  // Every parse in a group shares one lemma, so they share one score.
  groups.sort((a, b) => scoreParse(b[0], key, ctx) - scoreParse(a[0], key, ctx));
  // Sentence-initial positional prior: when the reader starts a line at this
  // word and the treebank shows a different line-initial preference, use it.
  if (occ && occ.wi === 0 && ctx.priorInitial) {
    const list = ctx.priorInitial.get(priorSurfaceKey(word));
    if (list && list.length) {
      const scoreOf = (g: Parse[]): number => {
        let best = 0;
        for (const p of g) {
          const want = lemmaKey(p.l ?? "");
          for (const [l, s] of list) if (l === want && s > best) best = s;
        }
        return best;
      };
      groups.sort((a, b) => scoreOf(b) - scoreOf(a));
    }
  }
  let lemmaOrder = applyOccurrenceOrder(groups, choice);
  // Curated editor correction (provenance: editor) — reorder to the known
  // contextual reading, or add the heading when Morpheus lacks it.
  const corr = findCorrection(word, occ?.wk ?? "", occ?.ref ?? "");
  if (corr) {
    const target = lemmaGroupKey(corr.lemma);
    const idx = lemmaOrder.findIndex((g) =>
      lemmaGroupKey(g[0].l) === target || lemmaGroupKey(displayLemma(g)) === target);
    if (idx > 0) {
      const out = lemmaOrder.slice();
      const [picked] = out.splice(idx, 1);
      out.unshift(picked);
      lemmaOrder = out;
    } else if (idx < 0) {
      const synth: Parse = { l: corr.lemma, p: corr.pos ?? "", f: corr.feats ?? "", x: "" };
      lemmaOrder = [[synth], ...lemmaOrder];
    }
  }

  // Collapsed is the DEFAULT for every word, whether or not there is more
  // than one candidate: it shows the best lemma, its first sense only, and a
  // "+N" chip when alternatives exist. Morphology density 4+ (or hold-Shift)
  // expands every column into all candidates.
  if (!wantsExpandedCandidates() && !expandedForms.has(key)) {
    parseCard(lemmaOrder[0], ctx, col, occ, choice, corr);
    const n = lemmaOrder.length - 1;
    if (n > 0) {
      const chip = el("button", "more-chip", `+${n}`) as HTMLButtonElement;
      chip.type = "button";
      chip.title = `${lemmaOrder.length} possible analyses — click to compare`;
      chip.setAttribute("aria-label",
        `${lemmaOrder.length} possible analyses for ${word}; click to show all`);
      chip.addEventListener("click", (ev) => {
        ev.stopPropagation();
        toggleExpanded(word, ctx);
      });
      col.appendChild(chip);
    }
    return;
  }

  // expanded: one card per analysis, features merged.
  // The class badge is only worth showing when this column actually splits a
  // lemma across classes — otherwise every row would carry "inf." noise.
  const showClass = lemmaOrder.length > new Set(
    lemmaOrder.map((g) => lemmaGroupKey(g[0].l))).size;
  for (const group of lemmaOrder) {
    for (const node of candidateRow(group, ctx, showClass, occ, choice, corr)) {
      col.appendChild(node);
    }
  }
}

/** One LSJ sense line with its number when LSJ numbers it ("I.2. …"). */
export function senseLine(sense: GlossSense): string {
  return sense.n ? `${sense.n}. ${sense.text}` : sense.text;
}

/** Extra senses beyond the short first gloss (g): numbered when the shard
 *  ships `senses`, else the legacy `s` list. */
function extraSenses(g: Gloss): string[] {
  if (g.senses?.length) return g.senses.slice(1).map(senseLine);
  return g.s ?? [];
}

/** All sense strings for a gloss, primary first. */
function allSenses(g: Gloss): string[] {
  if (g.senses?.length) return g.senses.map(senseLine);
  return [g.g, ...(g.s ?? [])];
}

/** Gloss layers for one card: the primary sense plus compact / extended
 *  layers that CSS reveals by gloss density. When the reader chose a sense
 *  for this occurrence, that sense leads and can be cleared.
 *  `lemma` is the group's lemma (choice applies only to the matching lemma). */
function glossNodes(
  g: Gloss | undefined,
  lemma: string,
  occ: OccCtx | null,
  choice?: OccurrenceChoice,
): El[] {
  if (!g) return [];
  const senses = allSenses(g);
  const matchLemma = !!choice?.lemma &&
    lemmaGroupKey(choice.lemma) === lemmaGroupKey(lemma);
  const chosen = matchLemma && choice?.sense != null &&
    choice.sense >= 0 && choice.sense < senses.length
    ? choice.sense : -1;
  const out: El[] = [];
  const primaryText = chosen >= 0 ? senses[chosen] : g.g;
  if (chosen >= 0 && occ) {
    const first = el("button", "gloss g-first gloss-chosen", primaryText) as HTMLButtonElement;
    first.type = "button";
    first.title = "Your chosen sense for this occurrence — click to clear";
    first.addEventListener("click", (ev) => {
      ev.stopPropagation();
      setOccurrence(occ.wk, occ.ref, occ.wi, { sense: undefined });
    });
    out.push(first);
  } else {
    out.push(el("div", "gloss g-first", primaryText));
  }
  const extras: Array<{ text: string; idx: number }> = [];
  senses.forEach((text, idx) => {
    if (idx !== 0 && idx !== chosen) extras.push({ text, idx });
  });
  if (extras.length) {
    const compactText = extras.slice(0, 5).map((e) => e.text).join(" · ") +
      (extras.length > 5 ? ` · +${extras.length - 5} senses` : "");
    out.push(el("div", "gloss gloss-compact", compactText));
    const full = el("div", "gloss-full");
    for (const ex of extras.slice(0, 12)) {
      if (occ) {
        const b = el("button", "gloss gloss-more sense-pick", ex.text) as HTMLButtonElement;
        b.type = "button";
        b.title = "Use this sense for this occurrence";
        b.addEventListener("click", (ev) => {
          ev.stopPropagation();
          setOccurrence(occ.wk, occ.ref, occ.wi, { lemma, sense: ex.idx });
        });
        full.appendChild(b);
      } else {
        full.appendChild(el("div", "gloss gloss-more", ex.text));
      }
    }
    if (extras.length > 12) {
      full.appendChild(el("div", "gloss gloss-more", `+${extras.length - 12} more senses`));
    }
    out.push(full);
  }
  return out;
}

/**
 * One expanded candidate: lemma, morph class, merged features, gloss layers,
 * and a Pin button that binds this parse to the current occurrence only.
 */
function candidateRow(
  group: Parse[],
  ctx: RenderCtx,
  showClass = false,
  occ: OccCtx | null = null,
  choice?: OccurrenceChoice,
  corr?: Correction | null,
): El[] {
  const p = group[0];
  const row = el("div", "pcard cand-row");
  const sig = groupSignature(group);
  const pinned = !!choice?.parse && choice.parse === sig;
  if (pinned) row.classList.add("is-pinned");
  const head = el("div", "cand-head");
  head.appendChild(el("span", "lemma", displayLemma(group)));
  const pt = posTag(p);
  if (pt) head.appendChild(pt);
  if (corr && lemmaGroupKey(displayLemma(group)) === lemmaGroupKey(corr.lemma)) {
    const badge = el("span", "prov-badge editor", "✎ editor");
    badge.title = corr.note;
    head.appendChild(badge);
  }
  // When the same lemma appears on another row in a different word class,
  // name the class so the two rows are not read as a duplicate.
  if (showClass) {
    const c = morphClass(p);
    if (MORPH_CLASS_LABEL[c]) {
      head.appendChild(el("span", "morph-class", MORPH_CLASS_LABEL[c]));
    }
  }
  // When the group's parses still disagree on a feature, badge the
  // disagreement so the reader can see what is uncertain.
  if (group.length > 1) {
    for (let i = 0; i < group.length; i++) {
      for (const tok of diffTokens(group.map((g) => g.f), i)) {
        head.appendChild(el("span", "diff-badge", tok));
      }
    }
  }
  if (occ) {
    const pin = el("button", "pin-btn" + (pinned ? " is-on" : ""),
      pinned ? "📌 Pinned" : "Pin") as HTMLButtonElement;
    pin.type = "button";
    pin.title = pinned
      ? "Pinned for this occurrence — click to unpin"
      : "Pin this parse for this occurrence";
    pin.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (pinned) setOccurrence(occ.wk, occ.ref, occ.wi, { parse: undefined });
      else setOccurrence(occ.wk, occ.ref, occ.wi, { parse: sig, lemma: displayLemma(group) });
    });
    head.appendChild(pin);
  }
  row.appendChild(head);
  const feats = mergeFeatures(group).join(" · ");
  if (feats) {
    const featsEl = el("div", "feats", feats);
    featsEl.title = featsTitle(feats);
    row.appendChild(featsEl);
  }
  let g = glossLookup(ctx.gloss, p.l);
  if (corr?.gloss && lemmaGroupKey(displayLemma(group)) === lemmaGroupKey(corr.lemma)) {
    g = { u: corr.lemma, g: corr.gloss, senses: [{ n: "", text: corr.gloss }] };
  }
  row.append(...glossNodes(g, p.l, occ, choice));
  return [row];
}

/** Inline particle chips for one unit (T5): one chip per distinct particle
 *  surface in the line; clicking opens its functions/combos/examples. */
function particleRow(words: string[]): El | null {
  const seen = new Set<string>();
  const row = el("div", "particle-row");
  for (const w of words) {
    const p = particleFor(w);
    if (!p || seen.has(p.form)) continue;
    seen.add(p.form);
    const chip = el("button", "particle-chip", w) as HTMLButtonElement;
    chip.type = "button";
    chip.title = `Particle: ${p.form} — ${p.functions[0]?.gloss ?? p.pos}`;
    chip.addEventListener("click", (ev) => {
      ev.stopPropagation();
      openParticlePanel(p);
    });
    row.appendChild(chip);
  }
  return row.childElementCount ? row : null;
}

function parseCard(
  group: Parse[],
  ctx: RenderCtx,
  col: El,
  occ: OccCtx | null = null,
  choice?: OccurrenceChoice,
  corr?: Correction | null,
): void {
  const p = group[0];
  const card = el("div", "pcard");
  const sig = groupSignature(group);
  if (choice?.parse && choice.parse === sig) card.classList.add("is-pinned");
  const head = el("div", "cand-head");
  head.appendChild(el("span", "lemma", displayLemma(group)));
  const pt = posTag(p);
  if (pt) head.appendChild(pt);
  if (corr && lemmaGroupKey(displayLemma(group)) === lemmaGroupKey(corr.lemma)) {
    const badge = el("span", "prov-badge editor", "✎ editor");
    badge.title = corr.note;
    head.appendChild(badge);
  }
  card.appendChild(head);
  const feats = mergeFeatures(group).join(" · ");
  if (feats) {
    const featsEl = el("div", "feats", feats);
    featsEl.title = featsTitle(feats);
    card.appendChild(featsEl);
  }
  let g = glossLookup(ctx.gloss, p.l);
  if (corr?.gloss && lemmaGroupKey(displayLemma(group)) === lemmaGroupKey(corr.lemma)) {
    g = { u: corr.lemma, g: corr.gloss, senses: [{ n: "", text: corr.gloss }] };
  }
  const nodes = glossNodes(g, p.l, occ, choice);
  // Always emit a gloss node so the hide-gloss density and the card height
  // stay predictable; only the displayed layers are conditional.
  if (nodes.length) card.append(...nodes);
  else card.appendChild(el("div", "gloss gloss-missing", ""));
  col.appendChild(card);
}

/** Render interlinear units into container.
 *  kind "verse": one row per unit — ref label, Greek line, cards beneath.
 *  kind "prose": ref badge + flowing paragraph of words, cards beneath.
 *  baseIndex: cumulative unit offset (prose refs show every 5th chunk).
 *  Refs render VERBATIM — Stephanus/Bekker/book.line strings as shipped.
 *  Header fix: every unit gets a deterministic .unit-head with ref + grouped
 *  actions (TTS 🔊 + AI). Buttons are inline flex gap at header end (right-aligned),
 *  never between greek lines and parse rows. No MutationObserver mid-unit. */
/* Per-unit TTS: ONE 🔊 button, state machine per unit —
 * click 1: synthesize+play, row highlights, button flips to small ⏹;
 * click 2 on the ACTIVE unit: STOP immediately (espeak cancel via
 * stopUnit → stopTTS generation bump; NO re-synthesis, no double-speak);
 * clicking ANOTHER unit while one plays: stops current, starts new;
 * global toolbar Play/Pause cancels the unit and vice versa. The
 * currently-spoken row keeps .tts-speaking. */
function markSpeaking(row: El, on: boolean): void {
  row.classList.toggle("tts-speaking", on);
  if (on) row.setAttribute("data-tts-active", "1");
  else row.removeAttribute("data-tts-active");
}
// one global listener clears stale highlights whenever TTS stops/pauses/errors
let ttsHighlightBound = false;
function bindTTSHighlightClear(): void {
  if (ttsHighlightBound) return;
  ttsHighlightBound = true;
  onTTSStatus((s) => {
    if (s === "playing" || s === "loading") return;
    document
      .querySelectorAll<HTMLElement>(".tts-speaking")
      .forEach((r) => markSpeaking(r, false));
  });
}

function ttsButtonForUnit(unit: Unit, row: El, token: string, domRef?: string | null): El {
  const b = el("button", "tts-unit-btn", "🔊") as HTMLButtonElement;
  b.type = "button";
  const idleTitle = "Play this line from the start (espeak-ng grc, reconstructed)";
  b.title = idleTitle;
  b.setAttribute("aria-label", `Play ${domRef || unit.ref || "unit"} in Ancient Greek`);
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    // second click while THIS unit is active → STOP, never re-synthesize
    if (isUnitActive(token)) {
      stopUnit(token); // generation bump discards in-flight WAV work
      markSpeaking(row, false);
      b.textContent = "🔊";
      b.classList.remove("tts-loading");
      b.title = idleTitle;
      return;
    }
    // EXACT unit text — never a joined neighborhood or cached queue slice
    const text = unit.words.join(" ").trim();
    if (!text.trim()) return;
    stopTTS(); // clicking another unit's 🔊 (or re-start) stops the previous
    bindTTSHighlightClear();
    markSpeaking(row, true);
    b.classList.add("tts-loading");
    b.textContent = "⏹";
    b.title = "Stop";
    void speakGreek(text, token)
      .catch(() => { /* status handled via onTTSStatus */ })
      .finally(() => {
        if (!isUnitActive(token)) {
          markSpeaking(row, false);
          b.textContent = "🔊";
          b.classList.remove("tts-loading");
          b.title = idleTitle;
        }
      });
  });
  return b;
}

function aiButtonForUnit(unit: Unit): El {
  const b = el("button", "ai-btn ai-btn-line", "AI") as HTMLButtonElement;
  b.type = "button";
  b.title = "AI Translate this line";
  b.setAttribute("aria-label", `AI translate ${unit.ref || "unit"}`);
  // Handler bound by llm-panel's attachRowButtons (deterministic header placement)
  // No direct listener here to avoid duplicate binding; sweeper will attach via data-ai-bound
  return b;
}

function notesButtonForUnit(unit: Unit, ctx: RenderCtx): El {
  const b = el("button", "ai-btn notes-btn", "❖ Notes") as HTMLButtonElement;
  b.type = "button";
  b.title = "Close-reading notes for this unit";
  b.setAttribute("aria-label", `Notes for ${unit.ref || "unit"}`);
  const [tlg, wid] = (currentConcordWorkKey ?? "").split("--");
  const noteRef = unit.domRef || unit.ref || "";
  if (tlg && wid && noteRef && hasNote(tlg, wid, noteRef)) {
    b.textContent = "❖ Notes •";
    b.classList.add("has-note");
    b.title = "Close-reading notes for this unit (personal note saved)";
  }
  b.addEventListener("click", (ev) => {
    ev.stopPropagation();
    openNotesPanel(unit, ctx);
  });
  return b;
}

let currentProsodyWorkId: string | null = null;
let currentMeterKey: string | null = null;
let currentConcordWorkKey: string | null = null;

export function setConcordWorkKey(key: string | null): void {
  currentConcordWorkKey = key;
}

export function setProsodyWorkId(id: string | null): void {
  currentProsodyWorkId = id;
}

export function setMeterWorkKey(key: string | null): void {
  currentMeterKey = key;
}

/** Shipped data refs repeat when an edition chunks one verse into several
 *  units (Mark 1.2 → 4 daṇḍa chunks; baseline bug 5b). DOM refs must be
 *  unique for deep links / resume tracking, so the first occurrence keeps
 *  the verbatim ref and repeats get letter suffixes: 1.2a, 1.2b, …
 *  Counts are keyed per container (one reader view = one work), so
 *  pagination continues the sequence and route changes reset it.
 *  unit.ref itself is NEVER mutated — translation alignment matches on it. */
const refCountsByRoot = new WeakMap<El, Map<string, number>>();
/** Last meter label emitted in a container, so the meter tag + explanation
 *  show once per metrical run instead of on every single line. */
const lastMeterByRoot = new WeakMap<El, string>();

export function uniqueDomRef(container: El, ref: string): string {
  let counts = refCountsByRoot.get(container);
  if (!counts) {
    counts = new Map();
    refCountsByRoot.set(container, counts);
  }
  const n = counts.get(ref) ?? 0;
  counts.set(ref, n + 1);
  if (n === 0) return ref;
  return n <= 26 ? `${ref}${String.fromCharCode(96 + n)}` : `${ref}${n}`;
}

let toastTimer = 0;
function showToast(text: string): void {
  let toast = document.querySelector<HTMLElement>(".reader-toast");
  if (!toast) {
    toast = el("div", "reader-toast");
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    document.body.appendChild(toast);
  }
  toast.textContent = text;
  toast.classList.add("is-visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast!.classList.remove("is-visible"), 1600);
}

function fallbackCopy(text: string): void {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand("copy"); } catch { /* no clipboard */ }
  ta.remove();
}

function copyWord(text: string): void {
  if (!text) return;
  if (navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(text).then(
      () => showToast(`Copied “${text}”`),
      () => { fallbackCopy(text); showToast(`Copied “${text}”`); },
    );
  } else {
    fallbackCopy(text);
    showToast(`Copied “${text}”`);
  }
}

export function renderUnits(
  container: El,
  units: Unit[],
  ctx: RenderCtx,
  kind: "verse" | "prose" = "verse",
  baseIndex = 0,
): void {
  resetExpansion(container);
  currentCtx = ctx;
  if (baseIndex === 0) lastMeterByRoot.delete(container);
  units.forEach((unit, uIdx) => {
    const row = el("div", kind === "prose" ? "unit prose-unit" : "line");
    // unique per-work DOM ref (repeated verse chunks get letter suffixes);
    // unit.ref stays verbatim for translation alignment
    const domRef = unit.domRef ?? (unit.ref ? uniqueDomRef(container, unit.ref) : null);
    if (domRef) row.dataset.ref = domRef; // deep-link / resume target
    row.dataset.unitRef = unit.ref ?? ""; // verbatim ref for meter lookups
    row.dataset.idx = String(baseIndex + uIdx); // global unit index (chapter sync)
    if (unit.chapter) row.dataset.chapter = unit.chapter;
    // Deterministic header: ref + right-aligned grouped actions (TTS + AI)
    const head = el("div", "unit-head");
    // prose-head alias for backward compat + styling
    if (kind === "prose") head.classList.add("prose-head");
    const showRef = kind === "verse" ? !!unit.ref : !!(unit.ref && (baseIndex + uIdx) % 5 === 0);
    if (showRef && domRef) {
      const refEl = el("span", kind === "verse" ? "ref-label" : "ref-badge", domRef);
      if (kind === "verse") refEl.title = `ref ${domRef} — tap to show line actions`;
      refEl.classList.add("ref-tap");
      refEl.addEventListener("click", (ev) => {
        ev.stopPropagation();
        row.classList.toggle("actions-open");
      });
      head.appendChild(refEl);
    }
    const meter = kind === "verse" && currentMeterKey
      ? meterFor(currentMeterKey, unit.ref) : null;
    const prevMeter = lastMeterByRoot.get(container) ?? "";
    const showMeterHeader = !!meter && meter !== prevMeter;
    if (meter) lastMeterByRoot.set(container, meter);
    if (showMeterHeader && meter) {
      const tag = el("span", "meter-tag", meter);
      tag.title = meterNote(meter);
      head.appendChild(tag);
    }
    const actions = el("div", "unit-actions");
    actions.appendChild(ttsButtonForUnit(unit, row, `u${baseIndex + uIdx}`, domRef));
    const star = starButtonFor(domRef ?? unit.ref);
    if (star) actions.appendChild(star);
    const copy = copyLinkButtonFor(domRef ?? unit.ref);
    if (copy) actions.appendChild(copy);
    actions.appendChild(notesButtonForUnit(unit, ctx));
    actions.appendChild(aiButtonForUnit(unit));
    head.appendChild(actions);
    row.appendChild(head);

    // Word groups: Greek word + parse card + gloss are ONE flex item so a
    // column can never be orphaned on the next row (see style.css).
    const greek = el("div", "greek-line word-groups");
    greek.setAttribute("lang", "grc");

    // unit-initial person name => speaker label (first 1-2 TitleCase pers words)
    // Render speakerSpan as colored label with hashColor, EXCLUDE from parse lookup
    const spkCount = speakerSpanCount(unit, ctx);
    const speakerWords = unit.words.slice(0, spkCount);
    const restWords = unit.words.slice(spkCount);
    if (speakerWords.length) {
      speakerWords.forEach((w) => {
        const parses = ctx.morph.get(stripAccents(w)) ?? [];
        const hit = parses.find((p) => isPersonParse(p));
        const canonical = stripAccents(hit?.l || w);
        const col = hashColor(canonical);
        // include `w` for compatibility with existing selector tests, but
        // speaker is NOT given a parse card and is not interactive as normal word
        const label = el("span", `w speaker spk-${col}`, w);
        label.title = `speaker (inferred from a leading name): ${hit?.l || w}`;
        const sgroup = el("span", "wgroup speaker-group");
        sgroup.appendChild(label);
        greek.appendChild(sgroup);
      });
      // In editions that set a speaker on its OWN unit — Aeschylus' Agamemnon
      // opens with the bare "Φύλαξ" and the first line of his speech as the
      // next unit — the label sits alone above the text with no parse card
      // under it, so it reads as a stray word. Name it out loud.
      if (speakerWords.length && !restWords.length) {
        const sr = el("span", "speaker-role", "— speaker");
        sr.title = "inferred from a leading name — the edition has no speaker tags";
        greek.appendChild(sr);
      }
    }

    const wordOffset = unit.words.length - restWords.length;
    const wk = currentConcordWorkKey ?? "";
    restWords.forEach((w, i) => {
      const tokenIdx = wordOffset + i;
      const parses = ctx.morph.get(stripAccents(w)) ?? [];
      const group = el("span", "wgroup");
      group.dataset.wi = String(tokenIdx);
      const span = el("span", "w", w);
      span.tabIndex = 0;
      span.setAttribute("role", "button");
      span.setAttribute("aria-label", `Word details: ${w}`);
      span.dataset.stripped = stripAccents(w); // vocab book key
      const occ: OccCtx = { wk, ref: unit.ref ?? "", wi: tokenIdx };
      const col = parseCards(w, ctx, occ);
      col.lang = "en";
      const card = el("span", "wcard parse-row");
      card.appendChild(col);
      group.appendChild(span);
      group.appendChild(card);
      const lemmaEl = col.querySelector(".lemma");
      if (lemmaEl?.textContent) group.dataset.lemma = lemmaEl.textContent;
      // Expand on click only when the LEMMAS differ — a word with four
      // gender-split parses of one lemma has nothing to compare.
      const many = lemmaCount(parses) > 1;
      span.addEventListener("click", () => {
        // word click: full side panel (all analyses + LSJ) — acceptance
        // behaviour — and, when several candidates exist, also expand the
        // inline candidate list in place.
        highlightSyntax(unit.ref ?? "", tokenIdx);
        openPanel(span, w, ctx, unit.ref ?? "", tokenIdx);
        if (many) toggleExpanded(w, ctx);
      });
      span.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          highlightSyntax(unit.ref ?? "", tokenIdx);
          openPanel(span, w, ctx, unit.ref ?? "", tokenIdx);
          if (many) toggleExpanded(w, ctx);
        }
      });
      // double-click copies the surface word (with a small toast)
      span.addEventListener("dblclick", (ev) => {
        ev.preventDefault();
        copyWord(w);
      });
      // touch long-press (~550 ms) copies the word instead of opening the panel
      let pressTimer = 0;
      let longPressed = false;
      span.addEventListener("touchstart", () => {
        longPressed = false;
        window.clearTimeout(pressTimer);
        pressTimer = window.setTimeout(() => {
          longPressed = true;
          copyWord(w);
        }, 550);
      }, { passive: true });
      const cancelPress = (): void => { window.clearTimeout(pressTimer); };
      span.addEventListener("touchend", cancelPress);
      span.addEventListener("touchmove", cancelPress);
      span.addEventListener("touchcancel", cancelPress);
      span.addEventListener("click", (ev) => {
        if (longPressed) {
          longPressed = false;
          ev.preventDefault();
          ev.stopPropagation();
        }
      }, true);
      greek.appendChild(group);
    });

    row.appendChild(greek);
    const pchips = particleRow(unit.words);
    if (pchips) row.appendChild(pchips);

    // prosody: syllable-aligned scansion under each verse Greek line (toggle
    // via toolbar). Precise rows pin every symbol to its syllable's measured
    // box; approximate rows (≈) group symbols per word in symbol order.
    if (kind === "verse" && currentProsodyWorkId) {
      if (meter && isLyricMeter(meter)) {
        if (showMeterHeader) {
          const note = el("div", "scansion-note meter-note", meterNote(meter));
          note.dataset.meter = "lyric";
          row.appendChild(note);
        }
      } else {
        const globalIdx = baseIndex + uIdx;
        const raw = getProsodyRaw(currentProsodyWorkId, unit.ref, globalIdx);
        if (raw) {
          const scan = scansionForUnit(greek, unit.words, raw, unit.ref);
          // visibility controlled by body.show-prosody; alignment deferred to
          // the prosody-toggle/observer passes (element is display:none now)
          if (scan) attachScansionToGroups(row, scan);
        }
        if (showMeterHeader && meter) {
          const note = el("div", "scansion-note meter-note", meterNote(meter));
          row.appendChild(note);
        }
      }
    }

    container.appendChild(row);
  });
  applyClasses(); // vocab dimming + stats chip for the freshly rendered page
  if (isProsodyEnabled()) {
    requestAnimationFrame(() => alignAllScansions());
  }
}

/* ---------------- scansion alignment ----------------
 * Precise rows (per-syllable .scan-u with data-sy): pin each symbol to its
 * syllable's measured box (width := syllable width, centered text) and tile
 * consecutive spans edge-to-edge using measured gaps — the scansion row then
 * wraps at exactly the Greek wrap points, and every symbol sits under its
 * own syllable. Approximate rows (≈, word spans without data-sy): legacy
 * word-box pinning, order-correct only. Runs only while rows are visible
 * (display:none under body:not(.show-prosody)); re-run on toggle, font
 * resize, and web-font load. */

function alignScansionContainer(scan: El, greek: El): boolean {
  const sus = Array.from(scan.querySelectorAll<HTMLElement>(".scan-u"));
  if (!sus.length) return false;
  // hidden rows can't be measured — flag for the next pass instead
  if (!scan.isConnected || scan.getClientRects().length === 0) return false;
  if (sus[0].hasAttribute("data-sy")) {
    const boxBySy = new Map<string, DOMRect>();
    greek.querySelectorAll<HTMLElement>(".syl").forEach((s) => {
      const k = s.dataset.sy ?? "";
      if (!boxBySy.has(k)) boxBySy.set(k, s.getBoundingClientRect());
    });
    let prevBox: DOMRect | null = null;
    let prevSu: HTMLElement | null = null;
    for (const su of sus) {
      const box = boxBySy.get(su.dataset.sy ?? "");
      if (!box) continue; // unmatched: leave unpinned, never misplace
      su.style.width = `${box.width}px`;
      if (prevSu && prevBox) {
        prevSu.style.marginRight = `${Math.max(0, box.left - prevBox.right)}px`;
      }
      prevBox = box;
      prevSu = su;
    }
    if (prevSu) prevSu.style.marginRight = "0px";
  } else {
    const ws = Array.from(greek.querySelectorAll<HTMLElement>(".w"));
    if (ws.length < sus.length) return false;
    for (let i = 0; i < sus.length; i++) {
      const w = ws[i];
      const su = sus[i];
      const wr = w.getBoundingClientRect();
      su.style.width = `${wr.width}px`;
      if (i < sus.length - 1) {
        const wn = ws[i + 1].getBoundingClientRect();
        su.style.marginRight = `${Math.max(0, wn.left - wr.right)}px`;
      } else {
        su.style.marginRight = "0px";
      }
    }
  }
  scan.removeAttribute("data-needs-align");
  return true;
}

/** Distribute one unit's scansion symbols into its word groups so each
 *  word carries its own quantity marks (wrapping follows the flex layout). */
function attachScansionToGroups(row: El, scan: El): void {
  const groups = Array.from(row.querySelectorAll<HTMLElement>(".wgroup"));
  if (!groups.length) { row.appendChild(scan); return; }
  const syms = Array.from(scan.querySelectorAll<HTMLElement>(".scan-u, .scan-pipe"));
  if (!syms.length) { row.appendChild(scan); return; }
  const byWord = new Map<number, HTMLElement[]>();
  for (const su of syms) {
    const w = Number(su.dataset.w ?? su.dataset.wi ?? -1);
    const arr = byWord.get(w);
    if (arr) arr.push(su);
    else byWord.set(w, [su]);
  }
  const approx = scan.dataset.approx === "1";
  for (const [w, arr] of byWord) {
    const group = groups[w];
    if (!group) continue;
    let ws = group.querySelector<HTMLElement>(":scope > .wscan");
    if (!ws) {
      ws = el("span", "wscan");
      const card = group.querySelector<HTMLElement>(":scope > .wcard");
      group.insertBefore(ws, card);
    }
    if (approx) ws.dataset.approx = "1";
    for (const su of arr) ws.appendChild(su);
  }
  scan.remove();
}

/** Pin each syllable symbol to its syllable's measured box inside the group. */
export function alignAllScansions(): void {
  document.querySelectorAll<HTMLElement>(".line, .prose-unit").forEach((row) => {
    // new word-group layout: scansion lives inside each group
    row.querySelectorAll<HTMLElement>(".wgroup > .wscan").forEach((ws) => {
      const group = ws.parentElement as HTMLElement;
      const w = group.querySelector<HTMLElement>(":scope > .w");
      if (!w || ws.getClientRects().length === 0) return;
      const syms = Array.from(ws.querySelectorAll<HTMLElement>(".scan-u"));
      if (!syms.length) return;
      if (syms[0].hasAttribute("data-sy")) {
        const boxes = new Map<string, DOMRect>();
        w.querySelectorAll<HTMLElement>(".syl").forEach((sy) => {
          if (sy.dataset.sy) boxes.set(sy.dataset.sy, sy.getBoundingClientRect());
        });
        for (const su of syms) {
          const box = boxes.get(su.dataset.sy ?? "");
          if (box) su.style.width = `${box.width}px`;
        }
      } else {
        const wr = w.getBoundingClientRect();
        for (const su of syms) su.style.width = `${wr.width}px`;
      }
    });
    const scan = row.querySelector<HTMLElement>(":scope > .scansion");
    if (scan) {
      const greek = row.querySelector<HTMLElement>(":scope > .greek-line");
      if (greek) alignScansionContainer(scan, greek);
    }
    // legacy reflowed rows: one scansion per visual-line block
    row.querySelectorAll<HTMLElement>(".vline").forEach((b) => {
      const scanB = b.querySelector<HTMLElement>(":scope > .scansion");
      const greekB = b.querySelector<HTMLElement>(":scope > .greek-line");
      if (scanB && greekB) alignScansionContainer(scanB, greekB);
    });
  });
}

// keep alignment fresh: prosody toggle, viewport resize / font-size buttons,
// web-font swap. (renderUnits batches call it directly after append.)
let scansionHooksBound = false;
function bindScansionHooks(): void {
  if (scansionHooksBound) return;
  scansionHooksBound = true;
  onProsodyToggle(() => {
    if (isProsodyEnabled()) ensureScansionDOM();
    requestAnimationFrame(() => requestAnimationFrame(alignAllScansions));
  });
}
bindScansionHooks();

/** Inject missing scansion marks into already-rendered verse rows. */
export function ensureScansionDOM(): void {
  if (!currentProsodyWorkId || !isProsodyEnabled()) return;
  document.querySelectorAll<HTMLElement>(".line").forEach((row, idx) => {
    if (row.querySelector(".wscan") || row.querySelector(".scansion")) return;
    if (row.querySelector(".vline")) unsplitRow(row);
    const greek = row.querySelector<HTMLElement>(":scope > .greek-line");
    if (!greek) return;
    const ref = row.dataset.ref ?? "";
    const unitRef = row.dataset.unitRef || ref;
    const meter = currentMeterKey ? meterFor(currentMeterKey, unitRef) : null;
    const addMeterNote = (): void => {
      if (!meter || row.querySelector(".meter-note")) return;
      // Only the run-start row (the one carrying the meter tag) repeats the
      // explanation — never every line.
      if (!row.querySelector(".meter-tag")) return;
      const note = el("div", "scansion-note meter-note", meterNote(meter));
      if (isLyricMeter(meter)) note.dataset.meter = "lyric";
      if (greek.nextSibling) greek.parentNode?.insertBefore(note, greek.nextSibling);
      else greek.parentNode?.appendChild(note);
    };
    if (meter && isLyricMeter(meter)) {
      addMeterNote();
      return;
    }
    const raw = getProsodyRaw(currentProsodyWorkId!, unitRef, idx);
    if (!raw) return;
    const words = Array.from(greek.querySelectorAll<HTMLElement>(".w"))
      .map((s) => s.textContent ?? "");
    if (!words.length) return;
    const scan = scansionForUnit(greek, words, raw, ref);
    if (!scan) return;
    attachScansionToGroups(row, scan);
    addMeterNote();
  });
}

/* ---------------- speaker labels ---------------- */

/** Proper-name speaker lexicon: the ONLY words that may ever render as a
 *  colored speaker label. Extend as dialogue works ship. */
export const SPEAKER_LEMMAS = new Set<string>([
  // Platonic cast
  "σωκρατησ", "πλατων", "φαιδρος", "γλαυκων", "αδειμαντοσ",
  "θρασυμαχοσ", "πολεμαρχοσ", "κεφαλοσ", "λυσις", "μενοξενοσ",
  "χαρμιδησ", "ιππιας", "πρωταγορας", "μενων", "κριτιας", "τιμαιοσ",
  "ερμογονης", "απολλοδωρος", "παμφιλος", "εικρατης", "ιων",
  "κριτων", "κεβεισ", "σιμμιασ", "ευθυφρων", "κριτωνα", "κεβεισοσ",
  // include stripped variants without accents for robustness (stripAccents lower)
  "σωκρατεσ", "κριτωνοσ",
  // MSS speaker abbreviations used by dialogue editions (ΣΩ, ΙΩΝ, ΚΡ)
  // ευθ = Euthyphro, μελητοσ = Meletus — unit-initial in Plato's Euthyphro;
  // without ευθ every ΕΥΘ unit fell through and only ΣΩ ever colored,
  // collapsing the whole dialogue to a single speaker hue (baseline bug 5).
  "σω", "σοκ", "κρ", "κρι", "ευθ", "μελητοσ",
  // NT / LXX frequent actors
  "ιησους", "πετρος", "παυλος", "ιωαννησ", "μωυσησ", "πιλατος",
  "ηρως", "δαβιδ", "αβρααμ",
  // ---- Aeschylus, Agamemnon -------------------------------------------
  // Curated from the shipped text rather than from memory: of the 42
  // capitalised tokens that begin a unit in this edition, only two are
  // speaker labels. Both occupy a unit ALONE — the Watchman at ref 0, and
  // Aegisthus at 1407. Every other one (Πριάμου, Τροίαν, Διὸς, Μοῖρ',
  // Ἀτρέως, Ἄπολλον …) is an ordinary proper noun inside the verse, and
  // adding those would paint half the play as if it were a name-list.
  //
  // The chorus has no label unit in this edition: its lines are spliced
  // into the verse, so Χορός never appears unit-initial and is not listed.
  "φυλαξ", "αιγισθοσ", "αιγισθ",
  // ---- speaker labels found by scanning every dialogue work ------------
  // Each of these OCCUPIES A UNIT BY ITSELF and is followed by a line of
  // speech or vocative, which is what distinguishes a speaker label from an
  // ordinary proper noun that merely happens to start a verse. Judged from
  // the next line, not from memory — e.g. Δικαιόπολι is followed by
  // "τίς ἔστι τί με βωστρεῖς" (a question addressed to him), whereas
  // Κιθαιρὼν is followed by a place-name and Κιθαιρών.
  "δικαιοπολι",                                     // Acharnians
  "μετων", "τελεου",                                // Birds
  "ποσειδον",                                        // Frogs
  "αγορακριτοσ",                                     // Knights
  "λυσιστρατη", "ιηιον",                            // Lysistrata
  "αρτεμισια",                                      // Thesmophoriazusae
  "ηρακλεισ", "ηρακλεις",                           // Wealth
  "φερσεφασσα",                                      // Helen
  "ιππολυτον",                                       // Hippolytus
  "ορεστα",                                          // Iphigenia in Tauris
  "φοιβοσ",                                          // Rhesus
  "φοιβω",                                           // Ion — the iota
  // subscript keeps this a SEPARATE key from "φοιβοσ" (NFD does not fold
  // it), so the dative has to be listed in its own right.
  "αμμωνιαδασ",                                      // Alcestis (chorus)
  "σαμιοσ",                                          // Cataplus
  // NOTE, deliberately NOT added — same shape, but the following line is
  // narration rather than speech:
  //   Κιθαιρὼν (Mount Cythera), Ἀργείων (the Argives, collectively),
  //   Μεγαρικά ("the Megarian things"), Ἰήιον (Ionia, a place),
  //   Δαρειογενὴς (the race of Darius), Εὐριπίδη (Euripides himself),
  //   Κύκλω (Polyphemus), Ζεὺς (Zeus). Colouring these would paint whole
  //   scenes as if a person were speaking.
]);

/** Works whose editions carry REAL speaker labels (dramatic dialogues).
 *  Speaker coloring is gated to these: in epistles, histories and scripture
 *  a leading proper name is the narrator's subject or a vocative addressee
 *  ("ΠΑΥΛΟΣ…", ἀδελφοί), never the voice speaking. */
const DIALOGUE_TLGS = new Set([
  "tlg0006", // Euripides
  "tlg0011", // Sophocles
  "tlg0019", // Aristophanes
  "tlg0059", // Plato
  "tlg0062", // Lucian
  "tlg0085", // Aeschylus
]);

/** Morpheus marks person names with a "pers" feature token; used only to
 *  resolve a canonical lemma/label once a word already passed the lexicon
 *  gate — it no longer qualifies a word on its own. */
export function isPersonParse(p: Parse): boolean {
  return (
    /\bpers\b/.test(p.f ?? "") ||
    /\bpers\b/.test(p.x ?? "") ||
    SPEAKER_LEMMAS.has(stripAccents(p.l ?? ""))
  );
}

function isTitleCase(word: string): boolean {
  if (!word) return false;
  const first = word[0];
  const rest = word.slice(1);
  const isUpper = first !== first.toLowerCase() && first === first.toUpperCase();
  if (!isUpper) return false;
  // rest lowercase or empty (allows ΙΩΝ all-caps to be handled separately)
  return rest === rest.toLowerCase();
}
function isAllCapsGreek(word: string): boolean {
  return word.length >= 2 && word === word.toUpperCase() && word !== word.toLowerCase();
}

/**
 * Speaker test, tightened after false positives in 1 Corinthians:
 * the form must LOOK like a speaker label (TitleCase name or all-caps MSS
 * abbreviation such as ΣΩ / ΙΩΝ / ΚΡ) AND its accent-stripped form must be
 * in the SPEAKER_LEMMAS proper-name lexicon. Previously ANY all-caps token
 * (ΚΑΙ, ΔΕ…) or any parse carrying a "pers" tag qualified — which coloured
 * epistle openings like ΠΑΥΛΟΣ κλητὸς ἀπόστολος as a "speaker".
 */
function isSpeakerWord(word: string): boolean {
  const stripped = stripAccents(word);
  return (
    (isTitleCase(word) || isAllCapsGreek(word)) &&
    SPEAKER_LEMMAS.has(stripped)
  );
}

/** How many LEADING words are person names (cap 2). Genre-gated: coloring
 *  only happens for known dialogue works. */
export function speakerSpanCount(unit: Unit, ctx: RenderCtx): number {
  if (!ctx.tlg || !DIALOGUE_TLGS.has(ctx.tlg)) return 0;
  const n = Math.min(2, unit.words.length);
  let count = 0;
  for (let i = 0; i < n; i++) {
    if (isSpeakerWord(unit.words[i])) count += 1;
    else break;
  }
  return count;
}

export function hashColor(s: string): number {
  let h = 0;
  for (const ch of s) h = (h * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  return h % 10;
}

/** Speaker color for a unit (first leading person name), or null. */
export function getSpeakerColor(unit: Unit, ctx: RenderCtx): number | null {
  const n = speakerSpanCount(unit, ctx);
  if (n === 0) return null;
  const w = unit.words[0];
  const parses = ctx.morph.get(stripAccents(w)) ?? [];
  const hit = parses.find((p) => isPersonParse(p));
  // fallback canonical is the stripped word itself when pers missing
  const canonical = stripAccents(hit?.l || w);
  return hashColor(canonical);
}

/** Canonical speaker lemma / form for label, or null. */
export function getSpeakerLabel(unit: Unit, ctx: RenderCtx): string | null {
  const n = speakerSpanCount(unit, ctx);
  if (n === 0) return null;
  const w = unit.words[0];
  const parses = ctx.morph.get(stripAccents(w)) ?? [];
  const hit = parses.find((p) => isPersonParse(p));
  return hit?.l || w;
}

/** Style one word span as a speaker label with a stable per-name color. */
function markSpeaker(span: El, w: string, parses: Parse[]): void {
  const hit = parses.find((p) => isPersonParse(p));
  const canonical = stripAccents(hit?.l || w);
  span.classList.add("speaker", `spk-${hashColor(canonical)}`);
  span.title = `speaker (inferred from a leading name): ${hit?.l || w}`;
}

/* ---------------- parse-area cap ---------------- */

/* ---------------- viewport-width interlinear reflow ----------------
 * Greek text wraps naturally in the browser; once a row is near the
 * viewport we READ the browser's own wrap points (word-span offsetTop
 * groups) and restructure the DOM so every VISUAL line gets its parse
 * cards directly beneath it — NoDictionaries-style. Repacked on
 * container resize (debounced), font-size change, and web-font load.
 * Only rows within ~1 screen ahead are processed. */

interface ReflowEntry {
  row: El;
  done: boolean;
}
const reflowRows = new Set<ReflowEntry>();
let reflowIO: IntersectionObserver | null = null;
let resizeTimer = 0;
let appRO: ResizeObserver | null = null;

/** Repack when the CONTENT CONTAINER changes WIDTH — drawer open/close,
 *  side panel, or a font-size change all shift wrap points without a
 *  window resize event (baseline bugs 1/3: stale packs under the drawer).
 *  Width-only: re-packing changes the container HEIGHT, so a naive
 *  observer would repack-loop forever and never let the page settle. */
function ensureAppResizeObserver(): void {
  if (appRO || typeof ResizeObserver === "undefined") return;
  const app = document.getElementById("app");
  if (!app) return;
  let lastW = app.getBoundingClientRect().width;
  appRO = new ResizeObserver((ents) => {
    const w = ents[0]?.contentRect.width ?? app.getBoundingClientRect().width;
    if (Math.abs(w - lastW) < 0.5) return; // height-only change → ignore
    lastW = w;
    onReflowResize();
  });
  appRO.observe(app);
}

function registerForReflow(row: El): void {
  // drop rows from torn-down views (route changes)
  for (const e of reflowRows) {
    if (!e.row.isConnected) reflowRows.delete(e);
  }
  const entry: ReflowEntry = { row, done: false };
  reflowRows.add(entry);
  ensureReflowObserver().observe(row);
}

function ensureReflowObserver(): IntersectionObserver {
  if (reflowIO) return reflowIO;
  reflowIO = new IntersectionObserver(
    (ents) => {
      for (const e of ents) {
        if (!e.isIntersecting) continue;
        for (const entry of reflowRows) {
          if (entry.row === e.target && !entry.done) {
            entry.done = true;
            requestAnimationFrame(() => reflowRow(entry));
          }
        }
      }
    },
    { rootMargin: "100% 0px" }, // ~one screen ahead
  );
  // web fonts change every width — repack when they settle
  document.fonts?.ready.then(() => {
    repackAll();
    alignAllScansions();
  }).catch(() => {});
  window.addEventListener("resize", onReflowResize);
  ensureAppResizeObserver();
  return reflowIO;
}

function onReflowResize(): void {
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    repackAll();
    alignAllScansions(); // glyph widths changed → re-pin scansion columns
  }, 150);
}

/** Undo all splits and re-run the wrap-point pass from scratch. */
export function repackAll(): void {
  for (const entry of reflowRows) {
    unsplitRow(entry.row);
    entry.done = false;
    reflowIO?.unobserve(entry.row);
    reflowIO?.observe(entry.row);
  }
}

/** Restore the flat one-paragraph layout (pre-split). */
function unsplitRow(row: El): void {
  const blocks = Array.from(row.querySelectorAll(".vline"));
  if (!blocks.length) return;
  const head = row.querySelector(".unit-head");
  const aiOut = row.querySelector(":scope > .ai-out") as El | null;
  // gather word-aligned scansion spans back in word order
  // (.scan-pipe markers travel with them via the same query)
  const scanUs: HTMLElement[] = [];
  for (const b of blocks) {
    b.querySelectorAll<HTMLElement>(".scansion .scan-u, .scansion .scan-pipe")
      .forEach((s) => scanUs.push(s));
  }
  const greek = el("div", "greek-line");
  greek.setAttribute("lang", "grc");
  const parseRow = el("div", "parse-row");
  for (const b of blocks) {
    const gl = b.querySelector(".greek-line");
    const pr = b.querySelector(".parse-row");
    while (gl?.firstChild) greek.appendChild(gl.firstChild);
    while (pr?.firstChild) parseRow.appendChild(pr.firstChild);
    b.remove();
  }
  row.replaceChildren();
  if (head) row.appendChild(head);
  row.appendChild(greek);
  if (scanUs.length) {
    const scan = el("div", "scansion");
    for (const s of scanUs) scan.appendChild(s);
    row.appendChild(scan);
    requestAnimationFrame(() => alignAllScansions());
  }
  row.appendChild(parseRow);
  if (aiOut) row.appendChild(aiOut);
}

/** Split one rendered row into per-visual-line blocks using the
 *  browser's own wrap points (offsetTop of the word spans).
 *  Baseline bug 1 root cause: speaker labels are `.w` spans but carry NO
 *  parse-card column — grouping by ALL `.w` spans shifted every card one
 *  slot left per speaker and orphaned the row's last cards. Only
 *  card-bearing words are grouped; speaker labels ride in the first block. */
function reflowRow(entry: ReflowEntry): void {
  const { row } = entry;
  // Word-group layout (flex-wrap) wraps by itself; no reflow splitting.
  if (row.querySelector(".word-groups")) return;
  const greek = row.querySelector(":scope > .greek-line") as El | null;
  const parseRow = row.querySelector(":scope > .parse-row") as El | null;
  if (!greek || !parseRow || row.querySelector(".vline")) return;
  const spans = Array.from(
    greek.querySelectorAll<HTMLElement>(".w:not(.speaker)"),
  );
  if (spans.length < 2) return;

  // group card-word indices by visual line via offsetTop
  const groups: number[][] = [[]];
  let top = spans[0].offsetTop;
  spans.forEach((s, i) => {
    if (s.offsetTop !== top) {
      groups.push([]);
      top = s.offsetTop;
    }
    groups[groups.length - 1].push(i);
  });
  if (groups.length < 2) return; // single visual line

  // bucket every child node under its CARD word: a `.w:not(.speaker)` span
  // opens its own bucket; speaker labels, spaces and ref-labels attach to
  // the current (preceding) word — bucket 0 while still leading the unit.
  const buckets: Node[][] = spans.map(() => []);
  // scansion spans are per unit.words (ALL words, speakers included) — keep
  // a card-index → all-word-index map so scan symbols follow their word
  const cardToAll: number[] = [];
  let wi = 0;
  let allWi = 0;
  for (const n of Array.from(greek.childNodes)) {
    const isW = n.nodeType === 1 && (n as Element).classList.contains("w");
    const isCardWord = isW &&
      !(n as Element).classList.contains("speaker");
    if (isCardWord) {
      buckets[Math.min(wi, spans.length - 1)].push(n);
      cardToAll[wi] = allWi;
      wi += 1;
    } else {
      buckets[Math.max(0, wi - 1)].push(n);
    }
    if (isW) allWi += 1;
  }

  const head = row.querySelector(".unit-head");
  // Preserve AI output if present (should stay outside vlines, at row end)
  const aiOut = row.querySelector(":scope > .ai-out") as El | null;
  // scansion spans travel with their word: group consecutive spans by word
  // (precise rows: data-w; approximate rows: data-wi — both are all-word
  // indexes into unit.words, speakers included)
  const scanRow = row.querySelector(":scope > .scansion") as El | null;
  const scanUs = scanRow
    ? Array.from(scanRow.querySelectorAll<HTMLElement>(".scan-u, .scan-pipe"))
    : [];
  const scanGroups = new Map<number, HTMLElement[]>();
  for (const su of scanUs) {
    const w = Number(su.dataset.w ?? su.dataset.wi ?? -1);
    const arr = scanGroups.get(w);
    if (arr) arr.push(su);
    else scanGroups.set(w, [su]);
  }
  // all-word indexes that own a parse column (speaker labels don't)
  const cardSet = new Set(cardToAll);
  const frag = document.createDocumentFragment();
  // measure container width explicitly to pack correctly (prose paragraphs)
  void row.clientWidth;
  void greek.clientWidth;
  // speaker/extra symbol groups ride the first visual block (same as Greek)
  const extraGroups: HTMLElement[][] = [];
  for (const [w, arr] of scanGroups) {
    if (!cardSet.has(w)) extraGroups.push(arr);
  }
  for (const g of groups) {
    const block = el("div", "vline");
    const gl = el("div", "greek-line");
    gl.setAttribute("lang", "grc");
    const pr = el("div", "parse-row");
    let bScan: El | null = scanUs.length ? el("div", "scansion") : null;
    if (bScan && scanRow) {
      bScan.dataset.raw = scanRow.dataset.raw ?? "";
      if (scanRow.dataset.approx) bScan.dataset.approx = "1";
    }
    if (bScan && g === groups[0]) {
      for (const arr of extraGroups) {
        for (const su of arr) bScan.appendChild(su);
      }
    }
    // pack every word index in this visual line
    for (const idx of g) {
      for (const n of buckets[idx] ?? []) gl.appendChild(n);
      const all = cardToAll[idx] ?? idx;
      for (const su of scanGroups.get(all) ?? []) {
        if (su && bScan) bScan.appendChild(su); // scansion follows its word's line
      }
    }
    // every visual Greek line gets exactly its parse row beneath
    for (let k = 0; k < g.length; k++) {
      const col = parseRow.firstElementChild;
      if (!col) break;
      pr.appendChild(col);
    }
    block.appendChild(gl);
    if (bScan && bScan.childElementCount) block.appendChild(bScan);
    block.appendChild(pr);
    frag.appendChild(block);
  }
  row.replaceChildren();
  if (head) row.appendChild(head);
  row.appendChild(frag);
  if (aiOut) row.appendChild(aiOut);
  requestAnimationFrame(() => alignAllScansions());
}

/** Back-compat alias used by the paste page. */
export const renderLines = renderUnits;

/* ---------------- controls ---------------- */

export interface Controls {
  root: El;
  addToggle(btn: HTMLElement): void;
  addSearch(node: HTMLElement): void;
  addMenuItem(node: HTMLElement): void;
  setRange(text: string): void;
  shadowSlot: El;
}

/** This bar's TTS status subscription (re-bound per renderControls call). */
let ttsUiUnsub: (() => void) | null = null;

/* ---------------- bilingual (Chinese) work titles ---------------- */

/** Defensive titleZh reader: catalog.json gains the field concurrently;
 *  absent / non-string / whitespace-only all yield "" so callers render
 *  the original title alone. */
export function zhTitleOf(work: unknown): string {
  const zh = (work as { titleZh?: unknown } | null)?.titleZh;
  return typeof zh === "string" ? zh.trim() : "";
}

/**
 * Reader-header upgrade: swap the flat crumb ("Author, Title") for the
 * compact bilingual composition used across the app — "中文 · Original" in
 * one line. No-op when the route changed mid-load or the bar was torn down.
 */
function upgradeCrumbs(crumbs: El, catalog: Catalog): void {
  const hashAtCall = location.hash;
  const m = hashAtCall.replace(/^#\/?/, "").match(/^(tlg\d{4})\/([^/?#]+)/);
  if (!m) return;
  let wid = m[2];
  try { wid = decodeURIComponent(wid); } catch { /* raw slug */ }
  const author = catalog.authors.find((a) => a.tlg === m[1]);
  const work = author?.works.find((w) => w.id === wid);
  if (!author || !work) return;
  if (!crumbs.isConnected || location.hash !== hashAtCall) return;
  crumbs.classList.add("bilingual");
  const a = author.nameZh ? `${author.nameZh} · ${author.name}` : author.name;
  const zh = zhTitleOf(work);
  const w = zh && zh !== work.title ? `${zh} · ${work.title}` : work.title;
  crumbs.replaceChildren(
    el("span", "crumb-zh", a),
    document.createTextNode(" / "),
    el("span", "crumb-orig", w),
  );
}

/* ---- compact toolbar primitives ---- */

function closeAllMenus(except?: HTMLElement): void {
  document.querySelectorAll<HTMLElement>(".controls .menu-pop").forEach((p) => {
    if (p === except) return;
    p.hidden = true;
  });
  document.querySelectorAll<HTMLButtonElement>(".controls .menu-btn").forEach((b) => {
    const pop = b.parentElement?.querySelector<HTMLElement>(":scope > .menu-pop");
    if (pop && pop !== except) b.setAttribute("aria-expanded", "false");
  });
}

function menuWrap(
  label: string,
  cls = "",
  opts: { id?: string; title?: string } = {},
): { wrap: El; btn: HTMLButtonElement; pop: El } {
  const wrap = el("div", `menu-wrap ${cls}`.trim());
  const btn = el("button", "menu-btn", label) as HTMLButtonElement;
  btn.type = "button";
  btn.setAttribute("aria-haspopup", "true");
  btn.setAttribute("aria-expanded", "false");
  if (opts.id) btn.id = opts.id;
  if (opts.title) btn.title = opts.title;
  const pop = el("div", "menu-pop");
  pop.hidden = true;
  btn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    const open = pop.hidden;
    closeAllMenus(open ? pop : undefined);
    pop.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    if (open) {
      const first = pop.querySelector<HTMLElement>("button, input, select");
      first?.focus({ preventScroll: true });
    }
  });
  pop.addEventListener("click", (ev) => ev.stopPropagation());
  wrap.append(btn, pop);
  return { wrap, btn, pop };
}

function openInfoModal(title: string, body: El): void {
  document.querySelector(".modal-backdrop")?.remove();
  const backdrop = el("div", "modal-backdrop");
  const card = el("div", "modal-card info-modal-card");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-label", title);
  const h = el("h3", "info-modal-title", title);
  const close = el("button", "close-btn info-modal-close", "×") as HTMLButtonElement;
  close.type = "button";
  close.setAttribute("aria-label", "Close");
  const dismiss = (): void => { backdrop.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = (ev: KeyboardEvent): void => { if (ev.key === "Escape") { ev.preventDefault(); dismiss(); } };
  close.addEventListener("click", dismiss);
  backdrop.addEventListener("mousedown", (ev) => { if (ev.target === backdrop) dismiss(); });
  document.addEventListener("keydown", onKey);
  const content = el("div", "info-modal-body");
  content.appendChild(body);
  card.append(h, close, content);
  backdrop.appendChild(card);
  document.body.appendChild(backdrop);
}

export function openAboutWork(): void {
  const slot = document.querySelector<HTMLElement>(".work-card-slot");
  const card = slot?.firstElementChild;
  const body = el("div", "about-work-body");
  if (card) {
    const clone = card.cloneNode(true) as HTMLElement;
    clone.setAttribute("open", "");
    body.appendChild(clone);
  } else {
    body.appendChild(el("p", "info-modal-p", "The work card for this text has not loaded yet."));
  }
  openInfoModal("About this work", body);
}

const SHORTCUTS: Array<[string, string]> = [
  ["G", "Glosses on / off"],
  ["M", "Morphology on / off"],
  ["S", "Meter / scansion on / off"],
  ["E", "English translation drawer"],
  ["V", "Highlight unknown words"],
  ["F", "Focus mode"],
  ["/", "Search in this work"],
  ["← / →", "Previous / next page"],
  ["Shift", "Hold to reveal everything"],
  ["Esc", "Close the top panel or menu"],
];

function shortcutsBody(): El {
  const list = el("dl", "shortcut-list");
  for (const [key, desc] of SHORTCUTS) {
    list.appendChild(el("dt", "shortcut-key", key));
    list.appendChild(el("dd", "shortcut-desc", desc));
  }
  return list;
}

export function renderControls(crumbsText: string, onBack: () => void): Controls {
  const bar = el("nav", "controls");
  bar.setAttribute("aria-label", "Reader controls");

  /* ---- row 1: navigation, crumbs, pager range, search, menus ---- */
  const rowMain = el("div", "controls-row controls-row-main");
  const back = el("button", "ctl-back", "← Library") as HTMLButtonElement;
  back.type = "button";
  back.title = "Back to the library (catalog)";
  back.addEventListener("click", onBack);
  rowMain.appendChild(back);
  rowMain.appendChild(el("span", "crumbs", crumbsText));
  const range = el("span", "range-label");
  range.setAttribute("aria-live", "off");
  rowMain.appendChild(range);
  const spacer = el("span", "spacer");
  rowMain.appendChild(spacer);
  const findSlot = el("span", "find-slot");
  rowMain.appendChild(findSlot);

  // Aa menu: text size + theme
  const greekSize = () =>
    parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue("--greek-size"),
    ) || 1.5;
  const setGreekSize = (rem: number): void => {
    const clamped = Math.min(2.4, Math.max(0.9, rem));
    document.documentElement.style.setProperty("--greek-size", `${clamped.toFixed(2)}rem`);
    storage.setItem(PREF_GREEK_SIZE, clamped.toFixed(2));
    onReflowResize();
  };
  const aa = menuWrap("Aa", "aa-menu", { title: "Text size and theme" });
  const sizeRow = el("div", "menu-row menu-size-row");
  const minus = el("button", "menu-item menu-size", "A−") as HTMLButtonElement;
  const plus = el("button", "menu-item menu-size", "A+") as HTMLButtonElement;
  minus.type = plus.type = "button";
  minus.title = "Smaller Greek text";
  plus.title = "Larger Greek text";
  minus.addEventListener("click", () => setGreekSize(greekSize() - 0.15));
  plus.addEventListener("click", () => setGreekSize(greekSize() + 0.15));
  sizeRow.append(minus, plus);
  aa.pop.append(sizeRow, themeControl(), readerAppearanceControls());

  // Vocab menu
  const vocab = menuWrap("Vocab", "vocab-menu", { title: "Known-word tools" });
  for (const item of vocabMenuItems()) vocab.pop.appendChild(item);

  // Help menu
  const help = menuWrap("Help", "help-menu", { title: "Help and grammar" });
  const grammarBtn = el("button", "menu-item code-help-btn", "Grammar ?") as HTMLButtonElement;
  grammarBtn.type = "button";
  grammarBtn.title = "Explain the grammar abbreviations under each word";
  grammarBtn.addEventListener("click", () => { closeAllMenus(); openGrammarHelp(); });
  const aboutBtn = el("button", "menu-item", "About this work") as HTMLButtonElement;
  aboutBtn.type = "button";
  aboutBtn.title = "Open the work card for this text";
  aboutBtn.addEventListener("click", () => { closeAllMenus(); openAboutWork(); });
  const howBtn = el("button", "menu-item", "How to read") as HTMLButtonElement;
  howBtn.type = "button";
  howBtn.addEventListener("click", () => {
    closeAllMenus();
    const p = el("p", "info-modal-p",
      "Read the Greek first; each word's lemma, grammar and dictionary gloss stay underneath it. " +
      "Select a word for details. + shows alternative analyses, not certainty. " +
      "Hover any word to see its lemma, parse and gloss highlighted together. " +
      "Use the Density sliders to control how much gloss and morphology text shows.");
    openInfoModal("How to read", p);
  });
  const keysBtn = el("button", "menu-item", "Keyboard shortcuts") as HTMLButtonElement;
  keysBtn.type = "button";
  keysBtn.addEventListener("click", () => { closeAllMenus(); openInfoModal("Keyboard shortcuts", shortcutsBody()); });
  help.pop.append(grammarBtn, aboutBtn, howBtn, keysBtn);

  // AI menu: the settings gear + profile selector are placed into aiSlot by llm-panel
  const ai = menuWrap("AI", "ai-menu", { title: "AI settings" });
  const aiSlot = el("div", "ai-menu-slot");
  const aiHint = el("p", "menu-hint",
    "Optional: word / sentence disambiguation, syntax notes and passage translation with your own key.");
  ai.pop.append(aiSlot, aiHint);

  // More menu: expand all + slots for syntax/lexicon
  const more = menuWrap("⋯", "more-menu", { title: "More tools" });
  const expToggle = el("button", "menu-item", "Expand all") as HTMLButtonElement;
  expToggle.type = "button";
  expToggle.id = "ctl-expand";
  expToggle.title = "Show every candidate parse (Shift+E)";
  const paintExpand = (): void => {
    const on = isAnyExpanded();
    expToggle.textContent = on ? "Collapse all" : "Expand all";
    expToggle.setAttribute("aria-pressed", String(on));
    expToggle.classList.toggle("is-on", on);
  };
  expToggle.addEventListener("click", () => {
    if (isAnyExpanded()) collapseAll();
    else expandAll();
    paintExpand();
  });
  onExpansionChange(paintExpand);
  paintExpand();
  const lexItem = lexiconButton("Lexicon");
  lexItem.className = "menu-item";
  more.pop.append(expToggle, lexItem);

  rowMain.append(aa.wrap, vocab.wrap, help.wrap, ai.wrap, more.wrap);

  /* ---- row 2: reading-assistance toggles (fixed labels) ---- */
  const rowToggles = el("div", "controls-row controls-row-toggles");

  const glossTog = el("button", "ctl-toggle", "Glosses") as HTMLButtonElement;
  glossTog.type = "button";
  glossTog.id = "ctl-glosses";
  glossTog.title = "Toggle glosses (G)";
  const paintGloss = (): void => {
    const on = glossDensity() > 0;
    glossTog.setAttribute("aria-pressed", String(on));
    glossTog.classList.toggle("is-on", on);
  };
  glossTog.addEventListener("click", () => { toggleGlosses(); paintGloss(); });
  paintGloss();

  const morphTog = el("button", "ctl-toggle", "Morphology") as HTMLButtonElement;
  morphTog.type = "button";
  morphTog.id = "ctl-morphology";
  morphTog.title = "Toggle morphology cards (M)";
  const paintMorph = (): void => {
    const on = morphDensity() > 0;
    morphTog.setAttribute("aria-pressed", String(on));
    morphTog.classList.toggle("is-on", on);
  };
  morphTog.addEventListener("click", () => { toggleMorphology(); paintMorph(); });
  paintMorph();
  onDensityChange(() => { paintGloss(); paintMorph(); });

  const toggleSlot = el("span", "toggle-slot");
  const ttsStatus = el("span", "tts-status");
  ttsStatus.setAttribute("aria-live", "polite");
  const ttsToggle = el("button", "ctl-toggle", "Play") as HTMLButtonElement;
  ttsToggle.type = "button";
  ttsToggle.id = "ctl-play";
  const paintPlay = (): void => {
    const s = getTTSStatus();
    const on = s === "playing" || s === "loading";
    ttsToggle.setAttribute("aria-pressed", String(on));
    ttsToggle.classList.toggle("is-on", on);
    if (s === "loading") {
      ttsToggle.disabled = true;
      ttsStatus.textContent = "loading voice…";
      ttsToggle.title = "Loading voice…";
    } else if (s === "error") {
      ttsToggle.disabled = false;
      ttsStatus.textContent = "TTS error";
      ttsToggle.title = "Play all visible Greek (espeak-ng grc)";
    } else if (s === "playing") {
      ttsToggle.disabled = false;
      ttsStatus.textContent = "playing…";
      ttsToggle.title = "Pause playback";
    } else if (s === "paused") {
      ttsToggle.disabled = false;
      ttsStatus.textContent = "paused";
      ttsToggle.title = "Resume playback";
    } else {
      ttsToggle.disabled = false;
      ttsStatus.textContent = "";
      ttsToggle.title = "Play all visible Greek (espeak-ng grc, reconstr. ancient)";
    }
  };
  ttsUiUnsub?.();
  ttsUiUnsub = onTTSStatus((s, msg) => {
    if (s === "error" && msg) ttsStatus.textContent = msg.slice(0, 40);
    paintPlay();
  });
  ttsToggle.addEventListener("click", () => {
    const s = getTTSStatus();
    if (s === "playing") { pauseTTS(); return; }
    if (s === "paused") { resumeTTS(); return; }
    if (s === "loading") return;
    document.querySelectorAll<HTMLElement>(".tts-speaking").forEach((r) => markSpeaking(r, false));
    document.querySelectorAll<HTMLButtonElement>(".tts-unit-btn").forEach((b) => {
      if (b.textContent === "⏹") { b.textContent = "🔊"; b.classList.remove("tts-loading"); }
    });
    const rows = Array.from(document.querySelectorAll<HTMLElement>(".line, .prose-unit"));
    const texts: string[] = [];
    for (const r of rows) {
      const ws = Array.from(r.querySelectorAll<HTMLElement>(".w"))
        .map((n) => n.textContent ?? "")
        .filter(Boolean)
        .join(" ")
        .trim();
      if (ws) texts.push(ws);
    }
    if (!texts.length) { ttsStatus.textContent = "No Greek to speak"; return; }
    void speakQueue(texts).catch(() => {});
  });
  paintPlay();

  // Density menu: two independent 0..5 sliders
  const dens = menuWrap("Density", "density-menu", { title: "Gloss and morphology density" });
  dens.pop.classList.add("density-pop");
  const makeSlider = (
    label: string,
    get: () => number,
    set: (n: number) => void,
  ): { row: El; input: HTMLInputElement; out: El; sync: () => void } => {
    const row = el("label", "density-row");
    const name = el("span", "density-name", label);
    const input = el("input", "density-range") as HTMLInputElement;
    input.type = "range";
    input.min = "0";
    input.max = "5";
    input.step = "1";
    input.setAttribute("aria-label", `${label} density`);
    const out = el("span", "density-val", String(get()));
    const sync = (): void => {
      input.value = String(get());
      out.textContent = String(get());
    };
    input.addEventListener("input", () => {
      set(Number(input.value));
      out.textContent = input.value;
    });
    row.append(name, input, out);
    return { row, input, out, sync };
  };
  const gSlider = makeSlider("Glosses", glossDensity, (n) => setGlossDensity(n));
  const mSlider = makeSlider("Morphology", morphDensity, (n) => setMorphDensity(n));
  dens.pop.append(gSlider.row, mSlider.row);
  const legend = el("p", "density-legend",
    "0 off · 1 unknown only · 2 basic · 3 compact senses · 4 all · 5 full");
  dens.pop.appendChild(legend);
  onDensityChange(() => { gSlider.sync(); mSlider.sync(); });

  const chipHost = el("span", "chip-host");
  attachChip(chipHost);

  const starsBtn = el("button", "ctl-btn ctl-saved", "★ Saved") as HTMLButtonElement;
  starsBtn.type = "button";
  starsBtn.title = "Bookmarked lines";
  const starTitles = new Map<string, string>();
  loadCatalog().then((catalog) => {
    for (const author of catalog.authors) {
      for (const w of author.works) {
        starTitles.set(`${author.tlg}/${w.id}`, w.title);
        starTitles.set(`${author.tlg}--${w.id}`, w.title);
        if (!starTitles.has(w.id)) starTitles.set(w.id, w.title);
      }
    }
    upgradeCrumbs(bar.querySelector<HTMLElement>(".crumbs")!, catalog);
  }).catch(() => {});
  starsBtn.addEventListener("click", () => openStarPanel(starTitles));

  // Reading-mode switch: progressive disclosure presets (Reading / Assisted /
  // Study). Each mode applies its density preset and exposes only the controls
  // that make sense at that level (see CSS body[data-mode=…]).
  const modeSwitch = el("span", "mode-switch");
  modeSwitch.setAttribute("role", "group");
  modeSwitch.setAttribute("aria-label", "Reading mode");
  const modeDefs: Array<[ReadingMode, string, string]> = [
    ["reading", "Reading", "Greek only — click a word to look it up"],
    ["assisted", "Assisted", "Greek + short gloss and best parse"],
    ["study", "Study", "All parses, all senses, all controls"],
  ];
  const modeBtns: HTMLButtonElement[] = [];
  for (const [m, label, title] of modeDefs) {
    const b = el("button", "mode-btn", label) as HTMLButtonElement;
    b.type = "button";
    b.dataset.mode = m;
    b.title = title;
    b.addEventListener("click", () => setReadingMode(m));
    modeBtns.push(b);
    modeSwitch.appendChild(b);
  }
  const paintModes = (): void => {
    for (const b of modeBtns) {
      const on = b.dataset.mode === readingMode();
      b.classList.toggle("is-on", on);
      b.setAttribute("aria-pressed", String(on));
    }
  };
  paintModes();
  onReadingModeChange(paintModes);

  rowToggles.append(modeSwitch, glossTog, morphTog, toggleSlot, ttsToggle, ttsStatus,
    dens.wrap, featureHighlightControl(), chipHost, starsBtn);

  bar.append(rowMain, rowToggles);
  document.addEventListener("click", () => closeAllMenus());

  const controls: Controls = {
    root: bar,
    addToggle(btn: HTMLElement): void {
      btn.classList.add("ctl-toggle");
      toggleSlot.appendChild(btn);
    },
    addSearch(node: HTMLElement): void {
      findSlot.appendChild(node);
    },
    addMenuItem(node: HTMLElement): void {
      node.classList.add("menu-item");
      more.pop.appendChild(node);
    },
    setRange(text: string): void {
      range.textContent = text;
    },
    shadowSlot: toggleSlot,
  };
  return controls;
}

/* ---------------- interactive scansion explanation ---------------- */

const LONG_VOWELS = /[ηω]|[αεηιουω][ιυ]/;
const DIPHTHONG_LETTERS = /(αι|ει|οι|υι|αυ|ευ|ου|ηυ)/;

function explainSyllable(sylText: string, symbol: string, word: string): string {
  const t = sylText.normalize("NFD").replace(/\p{Mn}+/gu, "").toLowerCase();
  const sym = symbol.trim();
  const mark = sym === "¯" ? "long (—)" : sym === "∪" ? "short (⏑)" : sym === "×" ? "anceps (×)" : sym;
  let why = "";
  if (sym === "×") {
    why = "a final syllable: anceps, either long or short in metre";
  } else if (sym === "¯") {
    if (LONG_VOWELS.test(t) || DIPHTHONG_LETTERS.test(t)) {
      why = "long by nature — its vowel is long or a diphthong";
    } else {
      why = "long by position — the syllable is closed (ends in a consonant or consonant pair)";
    }
  } else if (sym === "∪") {
    why = "short — open syllable with a short vowel";
  }
  return `“${sylText || word}” in ${word}: ${mark}${why ? " — " + why : ""}`;
}

function explainWordRun(word: string, symbolRun: string, sylText: string): string {
  const parts = syllabify(word);
  const syms = Array.from(symbolRun.trim());
  if (parts.length === syms.length && parts.length > 1) {
    const bits = parts.map((syl, i) => {
      const sym = syms[i];
      const kind = sym === "¯" ? "long" : sym === "∪" ? "short" : sym === "×" ? "anceps" : sym;
      return `${syl} ${sym} (${kind})`;
    });
    return `${word}: ${bits.join(" · ")}`;
  }
  return explainSyllable(sylText, symbolRun, word);
}

document.addEventListener("click", (ev) => {
  const su = (ev.target as HTMLElement | null)?.closest?.<HTMLElement>(".wscan .scan-u");
  if (!su) return;
  const group = su.closest<HTMLElement>(".wgroup");
  const word = group?.querySelector<HTMLElement>(".w")?.textContent ?? "";
  let sylText = word;
  const sy = su.dataset.sy;
  if (sy !== undefined && group) {
    const syl = group.querySelector<HTMLElement>(`.syl[data-sy="${sy}"]`);
    if (syl?.textContent) sylText = syl.textContent;
  } else if (word) {
    // approximate row: one symbol run per word — use the whole word
    sylText = word;
  }
  if (document.body.classList.contains("scansion-practice")) {
    su.classList.toggle("revealed");
  }
  const run = su.textContent ?? "";
  showToast(Array.from(run.trim()).length > 1
    ? explainWordRun(word, run, sylText)
    : explainSyllable(sylText, run, word));
});

/* ---------------- hover linkage & feature highlighting ---------------- */

let hoveredGroup: HTMLElement | null = null;

function setHoveredGroup(group: HTMLElement | null): void {
  if (group === hoveredGroup) return;
  document.querySelectorAll(".wgroup.hl").forEach((g) => g.classList.remove("hl"));
  document.querySelectorAll(".wgroup.same-lemma").forEach((g) => g.classList.remove("same-lemma"));
  hoveredGroup = group;
  if (!group) return;
  group.classList.add("hl");
  const lemma = group.dataset.lemma;
  if (!lemma) return;
  document.querySelectorAll<HTMLElement>(".wgroup").forEach((g) => {
    if (g !== group && g.dataset.lemma === lemma) g.classList.add("same-lemma");
  });
}

document.addEventListener("mouseover", (ev) => {
  const t = ev.target as HTMLElement | null;
  const group = t?.closest?.<HTMLElement>(".wgroup") ?? null;
  if (group) setHoveredGroup(group);
});
document.addEventListener("mouseout", (ev) => {
  const t = ev.target as HTMLElement | null;
  const group = t?.closest?.<HTMLElement>(".wgroup");
  if (!group) return;
  const to = (ev as MouseEvent).relatedTarget as HTMLElement | null;
  if (to && group.contains(to)) return;
  const nextGroup = to?.closest?.<HTMLElement>(".wgroup") ?? null;
  if (nextGroup) setHoveredGroup(nextGroup);
  else if (hoveredGroup === group) setHoveredGroup(null);
});

function clearFeatureHighlight(): void {
  document.querySelectorAll(".wgroup.fh-hit, .wgroup.fh-ambig")
    .forEach((g) => g.classList.remove("fh-hit", "fh-ambig"));
  document.querySelectorAll(".feats.fh-feat")
    .forEach((g) => g.classList.remove("fh-feat"));
}

/** Mark every loaded word whose top parse (solid) or a lower-ranked candidate
 *  (dashed) carries the selected feature. */
export function applyFeatureHighlight(): void {
  clearFeatureHighlight();
  const sel = getFeatureSelection();
  if (!sel || !currentCtx) return;
  const ctx = currentCtx;
  document.querySelectorAll<HTMLElement>(".wgroup").forEach((group) => {
    const w = group.querySelector<HTMLElement>(":scope > .w:not(.speaker)");
    if (!w) return;
    const key = w.dataset.stripped ?? "";
    const parses = ctx.morph.get(key);
    if (!parses?.length) return;
    const order = rankParses(parses, key, ctx);
    const top = parses[order[0]];
    const rest = order.slice(1).map((i) => parses[i]);
    if (top && parseHasFeature(top, sel)) group.classList.add("fh-hit");
    else if (rest.some((p) => parseHasFeature(p, sel))) group.classList.add("fh-ambig");
    if (sel.kind !== "pos") {
      group.querySelectorAll<HTMLElement>(".feats").forEach((fe) => {
        const toks = (fe.textContent ?? "").split(/[\s·]+/);
        if (toks.includes(sel.value)) fe.classList.add("fh-feat");
      });
    }
  });
}

onFeatureHighlightChange(() => applyFeatureHighlight());
onDensityChange(() => {
  if (currentCtx) rerenderAll();
  applyFeatureHighlight();
});
onOccurrenceChange(() => {
  if (currentCtx) rerenderAll();
});

/* ---------------- side panel ---------------- */

let panel: El | null = null;

function ensurePanel(): El {
  if (panel) return panel;
  panel = el("aside", "side-panel hidden");
  panel.setAttribute("aria-label", "Word details");
  const close = el("button", "close-btn", "×");
  close.setAttribute("aria-label", "Close details");
  close.addEventListener("click", hidePanel);
  panel.appendChild(close);
  const body = el("div", "panel-body");
  panel.appendChild(body);
  document.body.appendChild(panel);
  return panel;
}

export function hidePanel(): void {
  const focusedInside = !!panel?.contains(document.activeElement);
  const active = document.querySelector<HTMLElement>(".w.active");
  if (panel) panel.classList.add("hidden");
  document.body.classList.remove("panel-open");
  document.querySelectorAll(".w.active").forEach((n) => n.classList.remove("active"));
  markLayerClosed("panel");
  if (focusedInside && active?.isConnected) active.focus();
}

// Escape is dispatched once by main.ts (topmost overlay only) so the word
// panel, translation drawer and lexicon do not all close on one keypress.

function particleBody(body: El, p: Particle): void {
  const pos = el("p", "word-form", `${p.form} · ${p.pos}${p.lemma !== p.form ? ` · lemma ${p.lemma}` : ""}`);
  body.appendChild(pos);
  for (const fn of p.functions) {
    const entry = el("div", "entry");
    entry.appendChild(el("span", "lemma", fn.label));
    entry.appendChild(el("div", "dict-gloss", fn.gloss));
    if (fn.note) entry.appendChild(el("div", "dict-gloss dict-gloss-more", fn.note));
    body.appendChild(entry);
  }
  if (p.combos.length) {
    body.appendChild(el("h3", undefined, "Combinations"));
    body.appendChild(el("p", "word-form", p.combos.join(" · ")));
  }
  if (p.exampleRefs.length) {
    body.appendChild(el("h3", undefined, "In the corpus"));
    for (const ex of p.exampleRefs.slice(0, 4)) {
      const b = el("button", "particle-example",
        `${ex.form ?? p.form} — ${ex.work.replace("--", " ")} ${ex.ref}`) as HTMLButtonElement;
      b.type = "button";
      b.addEventListener("click", () => {
        location.hash = particleRefHref(ex.work, ex.ref);
        hidePanel();
      });
      body.appendChild(b);
    }
  }
}

function openParticlePanel(p: Particle): void {
  const panelEl = ensurePanel();
  const body = panelEl.querySelector(".panel-body") as El;
  body.replaceChildren();
  document.querySelectorAll(".w.active").forEach((n) => n.classList.remove("active"));
  body.appendChild(el("h2", undefined, p.form)).lang = "grc";
  particleBody(body, p);
  panelEl.classList.remove("hidden");
  document.body.classList.add("panel-open");
  markLayerOpen("panel");
  panelEl.querySelector<HTMLButtonElement>(".close-btn")?.focus();
}

/* ---------------- T4 syntax highlighting ---------------- */

function clearSyntaxHighlight(): void {
  document.querySelectorAll(".w.syn-hl, .w.syn-active").forEach((n) =>
    n.classList.remove("syn-hl", "syn-active"));
}

/** Highlight the dependency subtree of the clicked word, across every line of
 *  the same treebank sentence that is currently painted. */
function highlightSyntax(ref: string, idx: number): void {
  clearSyntaxHighlight();
  if (!isSyntaxEnabled()) return;
  const sub = syntaxSubtree(ref, idx);
  if (!sub) return;
  const sid = sub.sid;
  for (const unit of sentenceUnits(sid)) {
    const rows = Array.from(document.querySelectorAll<HTMLElement>(
      `#app [data-unit-ref="${CSS.escape(unit.ref)}"]`));
    for (const row of rows) {
      const spans = Array.from(row.querySelectorAll<HTMLElement>(
        ".greek-line .w"));
      unit.tokens.forEach((tok, i) => {
        const span = spans[i];
        if (!span) return;
        if (tokenIsActive(tok, ref, idx, unit.ref)) span.classList.add("syn-active");
        else if (sub.ids.has(tok.i)) span.classList.add("syn-hl");
      });
    }
  }
}

function tokenIsActive(tok: { i: number }, ref: string, idx: number, unitRef: string): boolean {
  // active word is the clicked span, marked through the DOM after highlighting
  const unit = currentSyntax()?.units?.[unitRef];
  if (!unit || unitRef !== ref) return false;
  const t = unit.tokens[idx];
  return !!t && t.i === tok.i;
}

function bindSyntaxToggleHooks(): void {
  onSyntaxToggle(() => {
    if (!isSyntaxEnabled()) clearSyntaxHighlight();
  });
}
bindSyntaxToggleHooks();

/** Jump to a concordance example: same-work rows scroll if already painted,
 *  otherwise route to the work/ref deep link. */
function jumpToConcordExample(workKey: string, ref: string): void {
  const [tlg, id] = workKey.split("--");
  if (!tlg || !id) return;
  if (workKey === currentConcordWorkKey) {
    const row = document.querySelector<HTMLElement>(
      `#app [data-unit-ref="${CSS.escape(ref)}"]`);
    if (row) {
      row.scrollIntoView({ block: "center" });
      row.classList.add("ref-flash");
      setTimeout(() => row.classList.remove("ref-flash"), 1200);
      hidePanel();
      return;
    }
  }
  location.hash = `#/${tlg}/${id}?ref=${encodeURIComponent(ref)}`;
  hidePanel();
}

function concordCtxEl(ex: ConcordExample): El {
  const span = el("span", "concord-ctx");
  span.lang = "grc";
  const k = typeof ex.k === "number" ? ex.k : -1;
  ex.ctx.forEach((w, i) => {
    if (i) span.appendChild(document.createTextNode(" "));
    if (i === k) span.appendChild(el("strong", "concord-hit", w));
    else span.appendChild(document.createTextNode(w));
  });
  return span;
}

function concordExampleRow(workKey: string, ex: ConcordExample): El {
  const row = el("button", "concord-row") as HTMLButtonElement;
  row.type = "button";
  row.title = `Open ${workKey.replace("--", " ")} ${ex.ref}`;
  row.appendChild(el("span", "concord-ref", ex.ref));
  row.appendChild(concordCtxEl(ex));
  row.addEventListener("click", () => jumpToConcordExample(workKey, ex.ref));
  return row;
}

function concordBlock(lemma: string, entry: ConcordEntry, ctx: RenderCtx): El {
  const block = el("div", "concord-block");
  block.appendChild(el("h3", undefined, `Term dossier & concordance — ${lemma} (corpus ×${entry.total})`));
  const wk = currentConcordWorkKey;
  const keyExact = lemmaKey(lemma);
  const keyFolded = stripAccents(keyExact);
  // All occurrences in the current work from the aligned AGDT treebank (T10):
  // complete for the 13 syntax-covered works, independent of the capped
  // concordance examples.
  const synOcc: Array<{ ref: string; form: string; dep: string }> = [];
  for (const [ref, unit] of Object.entries(currentSyntax()?.units ?? {})) {
    for (const t of unit.tokens) {
      const k = lemmaKey(t.lemma || "");
      if (k === keyExact || stripAccents(k) === keyFolded) {
        synOcc.push({ ref, form: t.form, dep: t.dep });
      }
    }
  }
  const inWorkExamples: string[] = [];
  const concW = wk ? entry.works[wk] : undefined;
  const inWorkCount = concW?.n ?? synOcc.length;
  if (wk && inWorkCount > 0) {
    const w = concW ?? { n: synOcc.length, more: false, ex: [] };
    block.appendChild(el("div", "concord-sub", concW
      ? `In this work ×${w.n}`
      : `In this work ×${synOcc.length} (treebank-aligned)`));
    if (w.ex.length) {
      for (const ex of w.ex.slice(0, 3)) {
        const row = concordExampleRow(wk, ex);
        block.appendChild(row);
        inWorkExamples.push(`${ex.ref}: ${ex.ctx.join(" ")}`);
        void translationSnippet(wk, ex.ref).then((txt) => {
          if (!txt || !row.isConnected) return;
          row.appendChild(el("div", "dossier-tr", `“${txt}”`));
        });
      }
    } else if (!synOcc.length) {
      block.appendChild(el("p", "word-form", "No example line indexed for this work."));
    }
    if (synOcc.length) {
      const partial = !!concW && synOcc.length < concW.n;
      const occIdle = partial
        ? `List treebank-aligned occurrences: ×${synOcc.length} of ${concW!.n}`
        : `List all in this work (treebank): ×${synOcc.length}`;
      const occBtn = el("button", "dossier-occ-btn", occIdle) as HTMLButtonElement;
      occBtn.type = "button";
      if (partial) {
        occBtn.title = "AGDT aligns only part of this work; the unaligned lines are not in this list";
      }
      const list = el("div", "dossier-occ-list hidden");
      let built = false;
      occBtn.addEventListener("click", () => {
        if (!built) {
          built = true;
          const cap = 120;
          for (const occ of synOcc.slice(0, cap)) {
            const row = el("button", "concord-row dossier-occ-row") as HTMLButtonElement;
            row.type = "button";
            row.title = `Jump to ${wk.replace("--", " ")} ${occ.ref}`;
            row.appendChild(el("span", "concord-ref", occ.ref));
            const formSpan = el("span", "concord-ctx", occ.form);
            formSpan.lang = "grc";
            row.appendChild(formSpan);
            row.appendChild(el("span", "concord-work", deprelLabel(occ.dep)));
            row.addEventListener("click", () => jumpToConcordExample(wk, occ.ref));
            list.appendChild(row);
          }
          if (synOcc.length > cap) {
            list.appendChild(el("p", "concord-counts",
              `+${synOcc.length - cap} more occurrences (showing first ${cap})`));
          }
        }
        const show = list.classList.contains("hidden");
        list.classList.toggle("hidden", !show);
        occBtn.textContent = show
          ? (partial
            ? `List treebank-aligned occurrences: ×${synOcc.length} of ${concW!.n}`
            : `List all in this work (treebank): ×${synOcc.length}`)
          : (partial
            ? `Hide occurrences (×${synOcc.length} of ${concW!.n})`
            : `Hide occurrences (×${synOcc.length})`);
      });
      block.appendChild(occBtn);
      block.appendChild(list);
      // seed the AI summary with up to 10 real occurrence lines from treebank
      for (const occ of synOcc.slice(0, 10)) {
        inWorkExamples.push(`${occ.ref}: ${occ.form}`);
      }
    }
    // T10: AI usage summary (single click, BYOK, cached per work+lemma)
    const aiBtn = el("button", "dossier-ai-btn", "AI: usage in this work") as HTMLButtonElement;
    aiBtn.type = "button";
    aiBtn.title = "Summarise how this word is used here (single AI call, BYOK)";
    const out = el("div", "dossier-out");
    aiBtn.addEventListener("click", () => {
      aiBtn.disabled = true;
      out.textContent = "Generating…";
      const gl = glossLookup(ctx.gloss, lemma);
      void summarizeWordInWork(wk, lemma, gl?.g ?? "", inWorkCount, inWorkExamples)
        .then((text) => { out.textContent = text; })
        .catch((e) => { out.textContent = `AI summary failed: ${(e as Error).message}`; })
        .finally(() => { aiBtn.disabled = false; });
    });
    block.appendChild(aiBtn);
    block.appendChild(out);
  }
  const others: Array<{ wk: string; ex: ConcordExample }> = [];
  for (const [workKey, w] of Object.entries(entry.works)) {
    if (workKey === wk) continue;
    for (const ex of w.ex) others.push({ wk: workKey, ex });
  }
  if (others.length) {
    block.appendChild(el("div", "concord-sub", "Elsewhere in the corpus"));
    for (const { wk: workKey, ex } of others.slice(0, 8)) {
      const row = concordExampleRow(workKey, ex);
      row.prepend(el("span", "concord-work", workKey.replace("--", " ")));
      block.appendChild(row);
    }
  }
  const counts = Object.entries(entry.works)
    .filter(([k]) => k !== wk)
    .sort((a, b) => b[1].n - a[1].n)
    .slice(0, 5)
    .map(([k, w]) => `${k.split("--").pop()} ${w.n}`)
    .join(" · ");
  if (counts) block.appendChild(el("p", "concord-counts", `Top works: ${counts}`));
  return block;
}

/** Render the tabs + evidence of a close-reading notes passage into body. */
function notesPassageBody(
  body: El,
  file: NotesFile,
  passage: NotesPassage,
  noteCtx?: { tlg: string; wid: string; ref: string },
): void {
  const isAuto = /^(local evidence|auto)/.test(file.model);
  if (isAuto) {
    const badge = el("span", "notes-badge candidate", "Auto-assembled · local evidence");
    badge.title = "Every word, gloss, syntax relation and translation is taken directly from shipped local data; no model or human prose review.";
    body.appendChild(badge);
  } else if (!file.reviewed) {
    const badge = el("span", "notes-badge", "Evidence-gated · prose draft");
    badge.title = `Structured facts pass pipeline/build_notes.py --check (forms, lemmas, LSJ labels, meter, treebank, line refs); prose is editorial. model: ${file.model}`;
    body.appendChild(badge);
  }
  const tabs = el("div", "notes-tabs");
  const panel = el("div", "notes-content");
  const panes: Array<{ id: string; label: string; build: () => El }> = [
    {
      id: "says", label: "What it says", build: () => {
        const c = el("div");
        c.appendChild(el("h4", undefined, "Literal (word order kept)"));
        c.appendChild(el("p", "notes-text", passage.literal));
        c.appendChild(el("h4", undefined, "Reading"));
        c.appendChild(el("p", "notes-text", passage.reading));
        if (passage.syntax?.length) {
          c.appendChild(el("h4", undefined, "Syntax"));
          const ul = el("ul", "notes-list");
          for (const s of passage.syntax) ul.appendChild(el("li", undefined, s));
          c.appendChild(ul);
        }
        if (passage.words?.length) {
          c.appendChild(el("h4", undefined, "Words"));
          for (const w of passage.words) {
            const d = el("div", "notes-word");
            d.appendChild(el("strong", undefined, w.form));
            d.appendChild(document.createTextNode(` — ${w.lemma}: ${w.sense}. ${w.note}`));
            c.appendChild(d);
          }
        }
        return c;
      },
    },
    {
      id: "form", label: "How it says it", build: () => {
        const c = el("div");
        if (passage.form?.length) {
          const ul = el("ul", "notes-list");
          for (const s of passage.form) ul.appendChild(el("li", undefined, s));
          c.appendChild(ul);
        } else {
          c.appendChild(el("p", "notes-muted", "No form notes in this draft."));
        }
        if (passage.questions?.length) {
          c.appendChild(el("h4", undefined, "Questions to test"));
          const ul = el("ul", "notes-list");
          for (const q of passage.questions) ul.appendChild(el("li", undefined, q));
          c.appendChild(ul);
        }
        return c;
      },
    },
    {
      id: "debate", label: "Where scholars differ", build: () => {
        const c = el("div");
        if (!passage.debate?.length) {
          c.appendChild(el("p", "notes-muted",
            "No verified scholarly positions curated in this draft."));
          return c;
        }
        for (const d of passage.debate) {
          c.appendChild(el("p", "notes-text", d.text));
          for (const pos of d.positions ?? []) {
            c.appendChild(el("div", "notes-word",
              `${pos.who}${pos.year ? ` (${pos.year})` : ""}: ${pos.claim} — ${pos.source}`));
          }
        }
        return c;
      },
    },
    {
      id: "reception", label: "Afterlife", build: () => {
        const c = el("div");
        if (!passage.reception?.length) {
          c.appendChild(el("p", "notes-muted", "No verified reception notes curated in this draft."));
          return c;
        }
        const ul = el("ul", "notes-list");
        for (const r of passage.reception) ul.appendChild(el("li", undefined, r));
        c.appendChild(ul);
        return c;
      },
    },
  ];
  if (noteCtx) {
    panes.push({
      id: "mine", label: "My note", build: () => {
        const c = el("div");
        const noteIntro = el("p", "notes-muted",
          "Private note for this line — saved only in this browser; export it from About.");
        const ta = document.createElement("textarea");
        ta.className = "unit-note-text";
        ta.rows = 6;
        ta.placeholder = "Write your own note for this passage…";
        ta.setAttribute("aria-label", "Personal note for this unit");
        ta.value = getNote(noteCtx.tlg, noteCtx.wid, noteCtx.ref);
        const row = el("div", "unit-note-row");
        const status = el("span", "unit-note-status");
        const saveBtn = el("button", "unit-note-save", "Save note") as HTMLButtonElement;
        saveBtn.type = "button";
        let timer = 0;
        const commit = (): void => {
          setNote(noteCtx.tlg, noteCtx.wid, noteCtx.ref, ta.value);
          const has = hasNote(noteCtx.tlg, noteCtx.wid, noteCtx.ref);
          status.textContent = has ? "Saved in this browser." : "Note cleared.";
          const rowEl = document.querySelector<HTMLElement>(
            `[data-ref="${CSS.escape(noteCtx.ref)}"]`);
          const btn = rowEl?.querySelector<HTMLElement>(".notes-btn");
          if (btn) {
            btn.textContent = has ? "❖ Notes •" : "❖ Notes";
            btn.classList.toggle("has-note", has);
            btn.title = has
              ? "Close-reading notes for this unit (personal note saved)"
              : "Close-reading notes for this unit";
          }
        };
        ta.addEventListener("input", () => {
          status.textContent = "Saving…";
          window.clearTimeout(timer);
          timer = window.setTimeout(commit, 500);
        });
        saveBtn.addEventListener("click", () => {
          window.clearTimeout(timer);
          commit();
        });
        row.append(saveBtn, status);
        c.append(noteIntro, ta, row);
        return c;
      },
    });
  }
  let active = panes[0].id;
  const paint = (): void => {
    panel.replaceChildren();
    const cur = panes.find((p) => p.id === active) ?? panes[0];
    panel.appendChild(cur.build());
    for (const btn of Array.from(tabs.querySelectorAll<HTMLButtonElement>("button"))) {
      btn.classList.toggle("active", btn.dataset.tab === active);
      btn.setAttribute("aria-pressed", String(btn.dataset.tab === active));
    }
  };
  for (const p of panes) {
    const btn = el("button", "notes-tab", p.label) as HTMLButtonElement;
    btn.type = "button";
    btn.dataset.tab = p.id;
    btn.addEventListener("click", () => { active = p.id; paint(); });
    tabs.appendChild(btn);
  }
  body.appendChild(tabs);
  body.appendChild(panel);
  paint();

  if (passage.evidence?.length) {
    body.appendChild(el("h4", undefined, "Evidence"));
    const ul = el("ul", "notes-evidence");
    for (const e of passage.evidence) ul.appendChild(el("li", undefined, `[${e.type}] ${e.ref}`));
    body.appendChild(ul);
  }
  if (passage.uncertain?.length) {
    body.appendChild(el("h4", undefined, "Uncertain / limits"));
    const ul = el("ul", "notes-uncertain");
    for (const u of passage.uncertain) ul.appendChild(el("li", undefined, u));
    body.appendChild(ul);
  }
}

/** Deterministic client-side note assembly for units without curated notes.
 *  Uses only shipped evidence (ranked parse/gloss lookup, AGDT relations,
 *  particles, meters, aligned translation) — zero model calls, zero invented
 *  claims; debate/reception stay explicitly empty. */
async function assembleAutoNotes(unit: Unit, ctx: RenderCtx): Promise<{ file: NotesFile; passage: NotesPassage }> {
  const ref = unit.ref ?? "";
  const workKey = currentConcordWorkKey ?? "";
  // Stage-1 rendering paints rows before analyses arrive; make sure this
  // unit's parses/glosses are actually in ctx before assembling evidence.
  const ready = unit.words.every((w) => {
    const k = stripAccents(w);
    return ctx.morph.has(k) || ctx.unknown?.has(k);
  });
  if (!ready) {
    try {
      const fresh = await prepare([unit]);
      mergeCtx(ctx, fresh.morph, fresh.gloss, fresh.prior);
    } catch { /* fall through with available data */ }
  }
  // Syntax data loads after the first paint; wait for it so aligned tokens
  // use the AGDT treebank lemma instead of the prior's top-1 guess.
  if (!currentSyntax() && workKey.includes("--")) {
    const [tlg, wid] = workKey.split("--");
    try {
      const syn = await loadSyntax(tlg, wid);
      if (syn) setCurrentSyntax(syn);
    } catch { /* no syntax data */ }
  }
  const words: NotesPassage["words"] = [];
  const seen = new Set<string>();
  const wordBits: string[] = [];
  const synEarly = currentSyntax()?.units?.[ref];
  const synAligned = synEarly && synEarly.tokens.length === unit.words.length
    ? synEarly.tokens : null;
  if (synAligned) {
    const needGloss = Array.from(new Set(
      synAligned.map((t) => t.lemma).filter((l) => l && !glossLookup(ctx.gloss, l)),
    ));
    if (needGloss.length) {
      try {
        const got = await loadGloss(needGloss);
        for (const [k, v] of got) if (!ctx.gloss.has(k)) ctx.gloss.set(k, v);
      } catch { /* gloss stays missing -> uncertain */ }
    }
  }
  for (let wi = 0; wi < unit.words.length; wi++) {
    const w = unit.words[wi];
    const ps = ctx.morph.get(stripAccents(w)) ?? [];
    const gold = synAligned?.[wi]?.lemma ?? "";
    const lemma = gold || (ps.length ? ps[rankParses(ps, stripAccents(w), ctx)[0]]?.l ?? "" : "");
    if (!lemma) continue;
    const key = lemmaKey(lemma);
    const gl = glossLookup(ctx.gloss, lemma);
    if (!key || seen.has(key)) {
      wordBits.push(w);
      continue;
    }
    seen.add(key);
    wordBits.push(gl ? `${w}=${lemma}: ${gl.g}` : `${w}=${lemma}`);
    if (words.length < 12) {
      words.push({
        form: w,
        lemma,
        sense: gl ? `${gl.g} (shipped LSJ, s.v. ${gl.u})` : "no gloss loaded (uncertain)",
        note: gold ? "AGDT treebank lemma for this aligned token; gloss verbatim from the shipped LSJ index."
          : "top ranked parse for this form; gloss verbatim from the shipped LSJ index.",
      });
    }
  }
  const literal = "Word-order evidence: " + (wordBits.length ? wordBits.join("; ") : "(no parsed words)");
  const trans = workKey ? await translationSnippet(workKey, ref).catch(() => null) : null;
  const reading = trans ?? "(No aligned published translation for this unit; see the word-order evidence and word list below.)";
  const syntax: string[] = [];
  const syn = currentSyntax();
  const synUnit = syn?.units?.[ref];
  if (synUnit && synUnit.tokens.length === unit.words.length) {
    const byId = new Map(synUnit.tokens.map((t) => [t.i, t]));
    for (const t of synUnit.tokens.slice(0, 10)) {
      const head = byId.get(t.head);
      syntax.push(`${t.form} (${t.lemma}) — ${deprelLabel(t.dep)} → ${head ? `${head.form} (${deprelLabel(head.dep)})` : "root"}`);
    }
  }
  if (!syntax.length) {
    syntax.push("No aligned AGDT treebank for this unit; see the word panel for morphology.");
  }
  const parts: string[] = [];
  for (const w of unit.words) {
    const p = particleFor(w);
    if (p && !parts.includes(p.form)) parts.push(p.form);
  }
  const meter = currentMeterKey ? meterFor(currentMeterKey, ref) : null;
  const form: string[] = [];
  if (parts.length) form.push("Particles present: " + parts.join(", ") + ".");
  if (meter) form.push("Meter: " + meter + ".");
  if (!form.length) form.push("No particle or meter metadata matched this unit.");
  const evidence: NotesPassage["evidence"] = [
    { type: "text", ref: ref ? `${workKey} ${ref}` : workKey },
  ];
  if (words.length) {
    evidence.push({ type: "lsj", ref: "shipped LSJ glosses, s.v. " + words.map((w) => w.lemma).join(", ") });
  }
  if (synUnit) evidence.push({ type: "treebank", ref: "AGDT 2.1 aligned unit" });
  if (trans) evidence.push({ type: "translation", ref: "shipped public-domain translation" });
  const uncertain = [
    "Auto-assembled from local evidence at read time (no model call, no human prose review).",
    "Scholarly debate and reception notes are not included in auto-assembly.",
  ];
  if (!trans) uncertain.push("No aligned English translation available for this unit.");
  if (!synUnit) uncertain.push("No AGDT treebank unit aligned for this unit.");
  const passage: NotesPassage = {
    ref, units: [ref], literal, reading, syntax, words, form,
    debate: [], reception: [], questions: [], evidence, uncertain,
    quoteCheck: "pass",
  };
  const file: NotesFile = {
    schema: 1, work: workKey, promptVersion: "auto-evidence-v1",
    model: "local evidence (deterministic)", reviewed: false, passages: [passage],
  };
  return { file, passage };
}

function openNotesPanel(unit: Unit, ctx: RenderCtx): void {
  const panelEl = ensurePanel();
  const body = panelEl.querySelector(".panel-body") as El;
  body.replaceChildren();
  document.querySelectorAll(".w.active").forEach((n) => n.classList.remove("active"));
  body.appendChild(el("h2", undefined, `Notes — ${unit.ref || "unit"}`));
  const [noteTlg, noteWid] = (currentConcordWorkKey ?? "").split("--");
  const noteRef = unit.domRef || unit.ref || "";
  const noteCtx = noteTlg && noteWid && noteRef
    ? { tlg: noteTlg, wid: noteWid, ref: noteRef } : undefined;
  const found = noteForUnit(unit.ref ?? "");
  if (found) {
    notesPassageBody(body, found.file, found.passage, noteCtx);
  } else {
    const autoHost = el("div", "notes-auto");
    autoHost.appendChild(el("p", "notes-muted", "Assembling notes from local evidence…"));
    body.appendChild(autoHost);
    const wantRef = unit.ref || "unit";
    void assembleAutoNotes(unit, ctx).then(({ file, passage }) => {
      if (!panelEl || panelEl.classList.contains("hidden")) return;
      if ((body.querySelector("h2")?.textContent ?? "") !== `Notes — ${wantRef}`) return;
      autoHost.replaceChildren();
      notesPassageBody(autoHost, file, passage, noteCtx);
      const btn = el("button", "notes-gen-btn", "Generate richer notes (BYOK)") as HTMLButtonElement;
      btn.type = "button";
      btn.title = "Optional single AI call; local-evidence notes above need no model or review.";
      btn.addEventListener("click", () => {
        btn.disabled = true;
        btn.textContent = "Generating…";
        const extras: string[] = [];
        for (const w of unit.words) {
          const ps = ctx.morph.get(stripAccents(w)) ?? [];
          if (ps.length) extras.push(`${w}: ${ps.slice(0, 3).map((p) => p.l).join(", ")}`);
        }
        const route = location.hash.replace(/^#\//, "").split("?")[0];
        const workKey = route.replace("/", "--");
        void generateNotesForUnit(workKey, unit.ref ?? "", unit.words, extras)
          .then(({ file: f2, passage: p2 }) => {
            if (!panelEl || panelEl.classList.contains("hidden")) return;
            body.replaceChildren();
            body.appendChild(el("h2", undefined, `Notes — ${wantRef}`));
            notesPassageBody(body, f2, p2, noteCtx);
          })
          .catch((e) => {
            btn.disabled = false;
            btn.textContent = "Generate richer notes (BYOK)";
            autoHost.prepend(el("p", "notes-muted", `Generation failed: ${(e as Error).message}`));
          });
      });
      autoHost.appendChild(btn);
    }).catch(() => {
      autoHost.replaceChildren(el("p", "notes-muted",
        "Could not assemble local evidence notes for this unit."));
    });
  }
  panelEl.classList.remove("hidden");
  document.body.classList.add("panel-open");
  markLayerOpen("panel");
  panelEl.querySelector<HTMLButtonElement>(".close-btn")?.focus();
}

function openPanel(span: El, word: string, ctx: RenderCtx, unitRef = "", wordIdx = -1): void {
  const p = ensurePanel();
  const body = p.querySelector(".panel-body") as El;
  body.replaceChildren();

  document.querySelectorAll(".w.active").forEach((n) => n.classList.remove("active"));
  span.classList.add("active");

  body.appendChild(el("h2", undefined, word));
  body.querySelector("h2")!.lang = "grc";
  const parses = ctx.morph.get(stripAccents(word)) ?? [];

  // vocabulary book: mark/unmark this form (stores stripped key + best lemma)
  const stripped = stripAccents(word);
  const vrow = el("p", "panel-vocab");
  const vbtn = el("button", "panel-vocab-btn") as HTMLButtonElement;
  vbtn.type = "button";
  const paintV = (): void => {
    const knownNow = isKnown(stripped);
    vbtn.textContent = knownNow ? "Unmark" : "Mark known ✓";
    vbtn.classList.toggle("marked", knownNow);
    if (knownNow) span.classList.add("vk");
    else span.classList.remove("vk");
    vbtn.title = knownNow
      ? `Remove ${stripped} from your vocabulary`
      : `Remember ${stripped} (dim it while reading)`;
  };
  vbtn.addEventListener("click", () => {
    if (isKnown(stripped)) unmarkKnown(stripped);
    else {
      const bestLemma = parses.length
        ? parses[rankParses(parses, stripped, ctx)[0]].l
        : undefined;
      markKnown(stripped, bestLemma);
    }
    paintV();
    paintLevels();
    applyClasses();
  });
  paintV();
  vrow.appendChild(vbtn);

  // Three-level vocabulary state: 陌生 (1) · 学习中 (2) · 熟悉 (3).
  // Learning shows in the known-incidence UI and is exported to Anki.
  const lvlWrap = el("span", "vocab-levels");
  const lvlBtns: Array<[1 | 2 | 3, string]> = [
    [1, "陌生"], [2, "学习中"], [3, "熟悉"],
  ];
  const bestLemmaFor = (): string | undefined => parses.length
    ? parses[rankParses(parses, stripped, ctx)[0]].l : undefined;
  const paintLevels = (): void => {
    const cur = getWordLevel(stripped);
    lvlBtns.forEach(([lv], i) => {
      const b = lvlBtns[i];
      void b;
      const btn = lvlWrap.children[i] as HTMLButtonElement;
      const on = cur === lv;
      btn.classList.toggle("is-on", on);
      btn.setAttribute("aria-pressed", String(on));
    });
  };
  for (const [lv, label] of lvlBtns) {
    const b = el("button", "vocab-level-btn", label) as HTMLButtonElement;
    b.type = "button";
    b.title = lv === 1 ? "Unknown — show all glosses and parses"
      : lv === 2 ? "Learning — still show glosses, listed for Anki export"
      : "Known — dim this word (highlight mode) and hide it at unknown-only density";
    b.addEventListener("click", () => {
      setWordLevel(stripped, lv, lv === 1 ? undefined : bestLemmaFor());
      paintV();
      paintLevels();
      applyClasses();
    });
    lvlWrap.appendChild(b);
  }
  paintLevels();
  vrow.appendChild(lvlWrap);

  // Per-word pronunciation (the reader already has per-line TTS; a single
  // word needs its own button for checking an unfamiliar form on its own).
  const hearBtn = el("button", "panel-hear-btn", "🔊 Hear word") as HTMLButtonElement;
  hearBtn.type = "button";
  hearBtn.title = "Hear this word (espeak-ng grc, reconstructed)";
  hearBtn.setAttribute("aria-label", `Hear ${word}`);
  const wordToken = `word:${stripped}`;
  hearBtn.addEventListener("click", () => {
    if (isUnitActive(wordToken)) {
      stopUnit(wordToken);
      hearBtn.textContent = "🔊 Hear word";
      return;
    }
    stopTTS();
    hearBtn.textContent = "⏹ Stop";
    void speakGreek(word, wordToken)
      .catch(() => { /* TTS error is reported through the global status bus */ })
      .finally(() => {
        if (hearBtn.isConnected) hearBtn.textContent = "🔊 Hear word";
      });
  });
  vrow.appendChild(hearBtn);
  body.appendChild(vrow);

  const particle = particleFor(word);
  if (particle) {
    body.appendChild(el("h3", undefined, "Particle"));
    particleBody(body, particle);
  }

  if (unitRef && wordIdx >= 0 && isSyntaxEnabled()) {
    const info = syntaxWordInfo(unitRef, wordIdx);
    if (info) {
      body.appendChild(el("h3", undefined, "Syntax"));
      const entry = el("div", "entry syntax-entry");
      entry.appendChild(el("span", "lemma", info.token.lemma || info.token.form));
      entry.appendChild(el("span", "morph-class", deprelLabel(info.token.dep)));
      entry.appendChild(el("div", "dict-gloss",
        `${info.token.form} (${info.token.upos}) — ${deprelLabel(info.token.dep)}`));
      const headLine = info.head
        ? `Head: ${info.head.form} (${info.head.lemma}) — ${deprelLabel(info.head.dep)}`
        : "Head: root of the sentence";
      entry.appendChild(el("div", "dict-gloss dict-gloss-more", headLine));
      if (info.dependents.length) {
        entry.appendChild(el("div", "dict-gloss dict-gloss-more",
          "Dependents: " + info.dependents.map((d) => `${d.form} (${deprelLabel(d.dep)})`).join(", ")));
      }
      body.appendChild(entry);
    }
  }

  const panelCorr = findCorrection(word, currentConcordWorkKey ?? "", unitRef);
  if (parses.length === 0 && !panelCorr) {
    body.appendChild(el("p", "word-form", "No analyses available for this form."));
  } else {
    body.appendChild(
      el("p", "word-form",
        `${parses.length} ${parses.length === 1 ? "analysis" : "analyses"}`),
    );
    const prov = el("p", "prov-badges");
    const addProv = (label: string, title: string, cls = ""): void => {
      const b = el("span", `prov-badge ${cls}`.trim(), label);
      b.title = title;
      prov.appendChild(b);
    };
    addProv("machine · Morpheus", "Morphological analysis generated by the Morpheus analyser (Perseus).");
    if (panelCorr) addProv("✎ editor", panelCorr.note, "editor");
    addProv("gloss · LSJ", "Dictionary sense from the Liddell–Scott–Jones lexicon (Perseus).");
    const help = el("button", "code-help-link", "What do these codes mean?") as HTMLButtonElement;
    help.type = "button";
    help.addEventListener("click", () => {
      const now = parses
        .slice(0, 2)
        .map((parse) => explainCodes([parse.p, parse.f, parse.x].filter(Boolean).join(" ")))
        .filter(Boolean)
        .join(" | ");
      openGrammarHelp(now);
    });
    body.appendChild(help);
    // Group by lemma: Morpheus ships one parse per gender/number, so a word
    // like κοινόν yields four rows that are really one analysis. Merge the
    // group's features and show it once.
    const byLemma = new Map<string, Parse[]>();
    // Ranked first so each group starts with its best-scoring parse and the
    // rows below follow the same order as the inline card.
    for (const i of rankParses(parses, stripped, ctx)) {
      const parse = parses[i];
      const k = lemmaGroupKey(parse.l);
      const arr = byLemma.get(k);
      if (arr) arr.push(parse);
      else byLemma.set(k, [parse]);
    }
    // One row per lemma AND morph class: gender/number/case variants of one
    // word merge, an infinitive and a participle of the same verb do not.
    const classes: Parse[][] = [];
    for (const group of byLemma.values()) {
      for (const part of splitByMorphClass(group)) classes.push(part);
    }
    // Same order as the inline card: strongest candidate first.
    classes.sort((a, b) =>
      scoreParse(b[0], stripped, ctx) - scoreParse(a[0], stripped, ctx));
    // Curated correction (if any) leads the list in the panel too.
    if (panelCorr) {
      const target = lemmaGroupKey(panelCorr.lemma);
      const idx = classes.findIndex((g) =>
        lemmaGroupKey(g[0].l) === target || lemmaGroupKey(displayLemma(g)) === target);
      if (idx > 0) {
        const [picked] = classes.splice(idx, 1);
        classes.unshift(picked);
      } else if (idx < 0) {
        classes.unshift([{ l: panelCorr.lemma, p: panelCorr.pos ?? "", f: panelCorr.feats ?? "", x: "" }]);
      }
    }
    if (classes.length > 1) {
      const amb = el("span", "prov-badge ambiguous", `ambiguous · ${classes.length} parses`);
      amb.title = "More than one analysis is possible for this form; the first is the preferred guess, not a certainty.";
      prov.appendChild(amb);
    }
    body.appendChild(prov);
    body.appendChild(el("h3", "panel-layer-label", "In this line"));
    classes.forEach((group, gi) => {
      const entry = el("div", "entry" + (gi === 0 ? " entry-top" : ""));
      entry.appendChild(el("span", "lemma", displayLemma(group)));
      const cls = morphClass(group[0]);
      if (cls === "infinitive" || cls === "participle" || cls === "finite") {
        entry.appendChild(el("span", "morph-class",
          MORPH_CLASS_LABEL[cls]));
      }
      if (gi === 0 && panelCorr &&
          lemmaGroupKey(displayLemma(group)) === lemmaGroupKey(panelCorr.lemma)) {
        const badge = el("span", "prov-badge editor", "✎ editor");
        badge.title = panelCorr.note;
        entry.appendChild(badge);
      }
      const feats = mergeFeatures(group).join(" · ");
      if (feats) {
        const featsEl = el("span", "feats", feats);
        featsEl.title = featsTitle(feats);
        entry.appendChild(featsEl);
        const explanation = explainCodes(feats);
        if (explanation) entry.appendChild(el("div", "feats-explain", explanation));
        const sm = smythLinks(feats);
        if (sm) entry.appendChild(sm);
      }
      const gl = glossLookup(ctx.gloss, group[0].l);
      if (gl) {
        entry.appendChild(el("div", "panel-layer-mini", "Core meaning"));
        entry.appendChild(el("div", "dict-gloss", `${gl.u}: ${gl.g}`));
        const extras = extraSenses(gl);
        if (extras.length) {
          entry.appendChild(el("div", "panel-layer-mini", "Full LSJ"));
          for (const extra of extras.slice(0, 4)) {
            entry.appendChild(el("div", "dict-gloss dict-gloss-more", extra));
          }
        }
      } else if (panelCorr?.gloss &&
                 lemmaGroupKey(displayLemma(group)) === lemmaGroupKey(panelCorr.lemma)) {
        entry.appendChild(el("div", "panel-layer-mini", "Contextual meaning · editor"));
        entry.appendChild(el("div", "dict-gloss", `${panelCorr.lemma}: ${panelCorr.gloss}`));
      }
      body.appendChild(entry);
    });
  }

  // full dictionary entries for each distinct lemma of this form
  const dictEntries: Gloss[] = [];
  for (const parse of parses) {
    const gl = glossLookup(ctx.gloss, parse.l);
    if (gl && !dictEntries.some((d) => d.u === gl.u)) dictEntries.push(gl);
  }
  if (dictEntries.length) {
    body.appendChild(el("h3", undefined, "LSJ"));
    for (const d of dictEntries) {
      const entry = el("div", "entry");
      entry.appendChild(el("span", "lemma", d.u));
      entry.appendChild(el("div", "dict-gloss", d.g));
      for (const extra of extraSenses(d).slice(0, 4)) {
        entry.appendChild(el("div", "dict-gloss dict-gloss-more", extra));
      }
      body.appendChild(entry);
    }
  }

  // Concordance (T3/T10): corpus counts + in-work examples, lazily loaded
  // from the lemma's shard; stale responses for a closed/switched panel drop.
  if (parses.length) {
    const wantWord = word;
    const seenKeys = new Set<string>();
    const concordLemmas: Array<{ lemma: string; key: string }> = [];
    for (const i of rankParses(parses, stripped, ctx)) {
      const l = parses[i].l;
      const k = lemmaKey(l || "");
      if (!l || !k || seenKeys.has(k)) continue;
      seenKeys.add(k);
      concordLemmas.push({ lemma: l, key: k });
      if (concordLemmas.length >= 2) break;
    }
    if (concordLemmas.length) {
      const host = el("div", "concord-host");
      body.appendChild(host);
      void (async () => {
        if (!currentSyntax() && currentConcordWorkKey?.includes("--")) {
          const [tlg, wid] = currentConcordWorkKey.split("--");
          try {
            const syn = await loadSyntax(tlg, wid);
            if (syn) setCurrentSyntax(syn);
          } catch { /* no treebank for this work */ }
        }
        const blocks: El[] = [];
        for (const { lemma, key } of concordLemmas) {
          const entry = await loadConcordance(lemma, key);
          if (entry) blocks.push(concordBlock(lemma, entry, ctx));
        }
        if (!panel || panel.classList.contains("hidden")) return;
        if ((body.querySelector("h2")?.textContent ?? "") !== wantWord) return;
        for (const b of blocks) host.appendChild(b);
        if (!host.childElementCount) host.remove();
      })();
    }
  }

  // Homeric dictionaries below LSJ — Autenrieth first, then Cunliffe.
  // Only while reading Homer; lazy letter shards per dictionary; each
  // section hidden when the lemma has no entry there.
  if (parses.length) {
    const bestForDict = parses[rankParses(parses, stripped, ctx)[0]];
    const wantWord = word;
    void (async () => {
      if (!(await isHomerActive())) return;
      if (!bestForDict.l) return;
      const openWord = wantWord;
      for (const d of HOMER_DICTS) {
        const entries = await fetchHomerEntries(d.id, [bestForDict.l]);
        const entry = entries.get(stripAccents(bestForDict.l));
        if (!entry || !panel || panel.classList.contains("hidden")) continue;
        if ((body.querySelector("h2")?.textContent ?? "") !== openWord) return;
        body.appendChild(el("h3", "autenrieth-head",
          `${d.label} (Homeric)`));
        const entryDiv = el("div", "entry autenrieth-entry");
        entryDiv.appendChild(el("span", "lemma", entry.u));
        entryDiv.appendChild(el("div", "dict-gloss", entry.g));
        body.appendChild(entryDiv);
      }
    })();
  }

  // deep-link into the lexicon drawer, prefilled with the best lemma
  if (parses.length) {
    const best = parses[rankParses(parses, stripped, ctx)[0]];
    if (best.l) {
      const jump = el("button", undefined, "Open in Lexicon ↗") as HTMLButtonElement;
      jump.type = "button";
      jump.addEventListener("click", () => openLexicon(best.l));
      body.appendChild(jump);
      const ext = el("a", "ext-link", "Open in Logeion ↗") as HTMLAnchorElement;
      ext.href = `https://logeion.uchicago.edu/${encodeURIComponent(best.l)}`;
      ext.target = "_blank";
      ext.rel = "noopener noreferrer";
      body.appendChild(ext);
    }
  }

  p.classList.remove("hidden");
  document.body.classList.add("panel-open"); // squeeze #app so controls stay clickable
  markLayerOpen("panel");
  p.querySelector<HTMLButtonElement>(".close-btn")?.focus();
}
