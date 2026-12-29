// Work-wide find over the reader's units. DOM-free and import-free so it can
// be unit-tested under plain node (same shape as parse-rank.ts); the reader
// passes the work's fetched units and navigates to the matches itself.
//
// Matching is accent- and case-insensitive, final sigma folds, and light
// punctuation / apostrophe marks are dropped from both sides so a query typed
// in plain letters (αλλ) finds the elided form in the text (ἀλλ'). Multi-word
// queries match contiguous word runs inside ONE unit (a verse line or prose
// chunk), never across a unit boundary.

export interface TextMatch {
  /** Index into the units array. */
  unit: number;
  /** First word index inside the unit's `words`. */
  word: number;
  /** Number of words in the matched run. */
  len: number;
}

const COMBINING = /[\u0300-\u036f\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20f0\ufe20-\ufe2f]/g;
// Greek text tokens occasionally carry elision apostrophes or punctuation;
// fold them away on both the query and the token.
const PUNCT = /[.,·;:!?…"'’ʼʻʽ\-—()[\]«»]/g;

/** Normalize one word/token for comparison. Mirrors api.stripAccents (NFD,
 *  drop combining marks, lowercase, ς→σ) and additionally drops punctuation
 *  and elision apostrophes. */
export function findToken(word: string): string {
  const d = word.toLowerCase().normalize("NFD").replace(COMBINING, "");
  return d.replace(/ς/g, "σ").replace(PUNCT, "");
}

const normCache = new WeakMap<readonly string[], string[]>();

function normalizedWords(words: readonly string[]): string[] {
  let n = normCache.get(words);
  if (!n) {
    n = words.map(findToken);
    normCache.set(words, n);
  }
  return n;
}

/** All matches of `query` (a single word or contiguous phrase) in `units`.
 *  Results are in reading order. */
export function findMatches(
  units: ReadonlyArray<{ words: readonly string[] }>,
  query: string,
): TextMatch[] {
  const tokens = query.split(/\s+/).map(findToken).filter(Boolean);
  if (!tokens.length) return [];
  const out: TextMatch[] = [];
  units.forEach((unit, unitIdx) => {
    const words = normalizedWords(unit.words ?? []);
    const last = words.length - tokens.length;
    for (let i = 0; i <= last; i++) {
      let ok = true;
      for (let j = 0; j < tokens.length; j++) {
        if (words[i + j] !== tokens[j]) { ok = false; break; }
      }
      if (ok) out.push({ unit: unitIdx, word: i, len: tokens.length });
    }
  });
  return out;
}
