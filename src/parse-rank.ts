// Pure parse-candidate ranking. Kept DOM-free (like parse-merge.ts) so it can
// be unit-tested under node without touching render.ts (which uses `window` at
// import time).
//
// The score of a candidate parse comes from the precomputed priors that
// pipeline/build_priors.py ships in public/data/priors/<letter>.json:
//
//   surface (stripped) -> [[lemma (accents kept, no homonym digit), score], ...]
//
// A surface that has no entry (single-lemma surface, unknown word, a shard
// that failed to load, a pasted text) scores 0 for every candidate and falls
// back to Morpheus order.  The prose-register dialect penalty is applied after
// the prior and is the only other ranking signal.
import type { Parse } from "./api";

/** One prior entry: [lemma key (accents kept, lowercase, no homonym digit),
 *  integer score]. Higher wins. */
export type PriorEntry = readonly [lemma: string, score: number];
export type PriorList = ReadonlyArray<PriorEntry>;
export type PriorMap = Map<string, PriorList>;

export interface RankOptions {
  /** Priors for the surface forms in view (see api.loadPriors). */
  prior?: PriorMap;
  /** Author register hint: "prose" enables the dialect penalty. */
  genre?: string;
}

/** Dialect tags that mark a parse as off-register for classical prose. */
const PROSE_FOREIGN_DIALECTS = new Set([
  "epic", "homeric", "doric", "aeolic", "ionic",
]);

/** Dialect penalty in stored prior-score units: 5 raw points
 *  (pipeline/eval_priors.py::DIALECT_PENALTY) × build_priors.SCORE_SCALE (4).
 *  Keep the two in step or the evaluation stops describing the shipped ranker. */
const DIALECT_PENALTY = 20;

/** Lookup key for a surface form: lowercase, NFD, drop combining marks, fold
 *  final sigma.  This mirrors step for step `stripAccents` in api.ts (which
 *  cannot be imported here without pulling fetch/DOM code into node tests) and
 *  `strip_accents` in pipeline/betacode.py.  A test pins the two together. */
export function surfaceKey(word: string): string {
  const d = word.toLowerCase().normalize("NFD");
  let s = "";
  for (const c of d) {
    if (!isCombining(c)) s += c;
  }
  return s.replace(/ς/g, "σ");
}

function isCombining(c: string): boolean {
  const cp = c.codePointAt(0) ?? 0;
  return (cp >= 0x0300 && cp <= 0x036f) ||
    (cp >= 0x1ab0 && cp <= 0x1aff) ||
    (cp >= 0x1dc0 && cp <= 0x1dff) ||
    (cp >= 0x20d0 && cp <= 0x20f0) ||
    (cp >= 0xfe20 && cp <= 0xfe2f);
}

/** Prior lookup key for a surface: the surface key minus elision apostrophes
 *  (ἀλλ' -> αλλ).  AGDT drops the elision mark as a combining accent, so the
 *  prior shards key elided forms without it; keep in sync with
 *  api.loadPriors and pipeline/build_priors.py::surface_key. */
export function priorSurfaceKey(word: string): string {
  return surfaceKey(word).replace(/['’ʼʻʽ]/g, "");
}

/** Lookup key for a lemma: NFC, lowercased, final sigma folded, Morpheus'
 *  homonym number removed — but accents KEPT, so θυμός (spirit) and θύμος
 *  (thyme) stay distinct.  pipeline/build_priors.py::lemma_key does the same. */
export function lemmaKey(lemma: string): string {
  return lemma.toLowerCase().normalize("NFC").replace(/ς/g, "σ")
    .replace(/\d+$/, "");
}

/** Dialect tokens of a parse (x = dialects space-separated | stemtypes).
 *  Some shipped shard entries omit fields; stay defensive. */
function dialectTags(p: Parse): string[] {
  return ((p.x ?? "").split("|")[0] ?? "").split(/\s+/).filter(Boolean);
}

/** Prior score of one lemma for a surface, or 0 when the surface (or lemma)
 *  is not in the prior data. */
export function priorScore(
  surface: string,
  lemma: string,
  prior?: PriorMap,
): number {
  const list = prior?.get(priorSurfaceKey(surface));
  if (!list) return 0;
  const want = lemmaKey(lemma);
  for (const [l, s] of list) {
    if (l === want) return s;
  }
  return 0;
}

/** Pure ranking score for one candidate parse of `surface`. */
export function scoreParse(
  p: Parse,
  surface: string,
  opts: RankOptions = {},
): number {
  let s = priorScore(surface, p.l ?? "", opts.prior);
  if (
    opts.genre === "prose" &&
    dialectTags(p).some((d) => PROSE_FOREIGN_DIALECTS.has(d))
  ) {
    s -= DIALECT_PENALTY;
  }
  return s;
}

/** Indices into `parses`, best-ranked first. Stable tiebreak: original order. */
export function rankParses(
  parses: Parse[],
  surface: string,
  opts: RankOptions = {},
): number[] {
  return parses
    .map((p, i) => ({ i, s: scoreParse(p, surface, opts) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.i);
}
