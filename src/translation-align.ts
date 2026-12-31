// Pure translation-alignment grouping for the English translation drawer.
//
// Some translations are line-aligned (one English unit per Greek unit, e.g.
// Iliad 15,683 = 15,683); others are range-anchored prose blocks (Clouds 783
// English units for 1,656 Greek lines, Medea 501 for 1,399: a unit anchored
// at line 1 covers lines 1–4). Exact ref lookup alone left most Greek rows
// showing "No aligned translation". This module maps every Greek unit to a
// translation unit (exact ref, or in range-anchored works the preceding
// anchor) and groups consecutive Greek units that share one translation unit
// into a single block, so the drawer can show one English passage spanning
// several Greek lines instead of rows of placeholders.

export interface GreekRefUnit {
  ref?: string;
  occurrence?: number;
}

export interface TranslationBlock {
  /** Index into the translation units, or -1 when no translation covers it. */
  trIndex: number;
  /** Greek unit indices (into the passed greek array) in this block. */
  greekIndices: number[];
}

interface RefPart {
  n?: number;
  s?: string;
  suffix?: string;
}

function parseRefKey(ref: string): RefPart[] | null {
  if (!ref) return null;
  const parts = ref.split(".");
  const out: RefPart[] = [];
  for (const part of parts) {
    if (/^\d+$/.test(part)) {
      out.push({ n: Number(part), suffix: "" });
      continue;
    }
    const m = /^(\d+)([A-Za-z]+)$/.exec(part);
    if (m) {
      out.push({ n: Number(m[1]), suffix: m[2] });
      continue;
    }
    if (!/^[A-Za-z_]+$/.test(part)) return null;
    out.push({ s: part });
  }
  return out;
}

/** Numeric line component of a plain ("117") or scene-prefixed ("1.117",
 *  "4.1345") ref, ignoring any trailing letter suffix; null otherwise. */
function refLineNumber(ref: string): number | null {
  const parts = ref.split(".");
  const last = parts[parts.length - 1];
  const m = /^(\d+)[A-Za-z]*$/.exec(last);
  if (!m) return null;
  if (parts.length > 1 && !parts.slice(0, -1).every((p) => /^[A-Za-z0-9]+$/.test(p))) {
    return null;
  }
  return Number(m[1]);
}

/** Compare two refs in the same coordinate shape; null when not comparable. */
export function compareRefs(a: string, b: string): number | null {
  const ka = parseRefKey(a);
  const kb = parseRefKey(b);
  if (!ka || !kb || ka.length !== kb.length) return null;
  for (let i = 0; i < ka.length; i++) {
    const x = ka[i];
    const y = kb[i];
    if (x.n !== undefined && y.n !== undefined) {
      if ((x.suffix ?? "") !== (y.suffix ?? "")) return null;
      if (x.n !== y.n) return x.n < y.n ? -1 : 1;
    } else if (x.s !== undefined && y.s !== undefined) {
      if (x.s !== y.s) return null;
    } else {
      return null;
    }
  }
  return 0;
}

/** Ref label for a block: single ref, or "first–last" when it spans lines. */
export function blockRefLabel(refs: ReadonlyArray<string | undefined>): string {
  const valid = refs.filter((r): r is string => !!r);
  if (!valid.length) return "";
  const first = valid[0];
  const last = valid[valid.length - 1];
  return valid.length > 1 && first !== last ? `${first}–${last}` : first;
}

/**
 * Group Greek units into translation blocks.
 *
 * `trRefs` is the translation file's ref list (may be undefined entries).
 * `workUnitCount` is catalog unitCount (whole work) used only to detect
 * range-anchored translations.
 */
export function alignTranslationBlocks(
  greek: ReadonlyArray<GreekRefUnit>,
  trRefs: ReadonlyArray<string | undefined>,
  workUnitCount: number,
  detectGreek?: ReadonlyArray<GreekRefUnit>,
): { blocks: TranslationBlock[]; rangeMode: boolean } {
  // Range-vs-line mode must be a property of the work, not of whichever
  // page slice is passed in, so detection can use the full ref list.
  const whole = detectGreek && detectGreek.length ? detectGreek : greek;
  const exactByRef = new Map<string, number[]>();
  for (let j = 0; j < trRefs.length; j++) {
    const r = trRefs[j];
    if (!r) continue;
    const arr = exactByRef.get(r);
    if (arr) arr.push(j);
    else exactByRef.set(r, [j]);
  }
  let exactHits = 0;
  for (const gu of whole) {
    if (gu.ref && exactByRef.has(gu.ref)) exactHits += 1;
  }
  // Truly range-anchored verse translations carry roughly half as many or
  // fewer English units than Greek units (Clouds 783/1,656, Medea 501/1,399).
  // Merely missing a handful of lines (Rhesus .71, Joel .71, Agamemnon .63)
  // stays line-aligned so unaligned rows keep their honest placeholder.
  const sparse = workUnitCount >= 20 && trRefs.length < workUnitCount * 0.6;
  // Greek plays number lines plainly before the first scene change and with
  // "scene.line" ("1.100") afterwards; finding both shapes means the text is
  // a drama whose prose translation anchors cover line ranges, not 1:1 lines.
  const sceneMixed =
    whole.some((gu) => !!gu.ref && /^\d+\.\d+/.test(gu.ref)) &&
    whole.some((gu) => !!gu.ref && /^\d+$/.test(gu.ref));
  const exactRatio = whole.length ? exactHits / whole.length : 1;
  const rangeMode = sparse ||
    (whole.length > 0 && trRefs.length > 0 && exactRatio < 0.6) ||
    (sceneMixed && exactRatio < 0.9);

  // English translations of Greek plays mix "1.117" scene-prefixed anchors
  // with the Greek text's plain "117" refs (Antigone, Medea, Alcestis …).
  // Exact-shape lookup misses those and leaves whole scenes attached to an
  // older anchor, so fall back to comparing the trailing line number.
  const looseCompare = (a: string, b: string): number | null => {
    const exact = compareRefs(a, b);
    if (exact !== null) return exact;
    const na = refLineNumber(a);
    const nb = refLineNumber(b);
    if (na === null || nb === null) return null;
    return na === nb ? 0 : na < nb ? -1 : 1;
  };
  const looseByLine = new Map<number, number[]>();
  for (let j = 0; j < trRefs.length; j++) {
    const r = trRefs[j];
    if (!r) continue;
    const n = refLineNumber(r);
    if (n === null) continue;
    const arr = looseByLine.get(n);
    if (arr) arr.push(j);
    else looseByLine.set(n, [j]);
  }

  let trKeys: Array<RefPart[] | null> | null = null;
  const findPreceding = (ref: string): number => {
    if (!trKeys) trKeys = trRefs.map((r) => (r ? parseRefKey(r) : null));
    const key = parseRefKey(ref);
    if (!key) return -1;
    let best = -1;
    let bestRef = "";
    for (let j = 0; j < trRefs.length; j++) {
      const r = trRefs[j];
      const tk = trKeys[j];
      if (!r || !tk) continue;
      const cmp = looseCompare(r, ref);
      if (cmp === null || cmp > 0) continue;
      if (best < 0 || looseCompare(r, bestRef) === 1) {
        best = j;
        bestRef = r;
      }
    }
    return best;
  };

  const blocks: TranslationBlock[] = [];
  for (let i = 0; i < greek.length; i++) {
    const gu = greek[i];
    let j = -1;
    if (gu.ref) {
      const matches = exactByRef.get(gu.ref);
      if (matches) j = matches[gu.occurrence ?? 0] ?? -1;
      if (j < 0 && rangeMode) {
        const n = refLineNumber(gu.ref);
        const loose = n === null ? undefined : looseByLine.get(n);
        if (loose) j = loose[gu.occurrence ?? 0] ?? -1;
      }
    }
    if (j < 0 && rangeMode && gu.ref) j = findPreceding(gu.ref);
    const last = blocks[blocks.length - 1];
    if (j >= 0 && last && last.trIndex === j) {
      last.greekIndices.push(i);
    } else {
      blocks.push({ trIndex: j, greekIndices: [i] });
    }
  }
  return { blocks, rangeMode };
}
