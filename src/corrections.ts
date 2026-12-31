// Curated correction table (provenance: editor). A small, explicit list of
// high-frequency cases where Morpheus' automated analysis or LSJ lookup gets
// the contextual reading wrong. Entries can reorder an existing candidate,
// add a missing lemma (εἴθε is absent from the Morpheus shard for εἴθ'),
// or override the displayed gloss for one occurrence.
//
// Keyed by accent-folded surface; `work` / `ref` restrict an entry to one
// occurrence so a reading correct here never rewrites the word everywhere.

export interface Correction {
  /** Accent-folded surface form (lowercase, no accents, final sigma → σ). */
  surface: string;
  /** Optional work key ("tlg0006--medea") and line ref for context-only fixes. */
  work?: string;
  ref?: string;
  lemma: string;
  pos?: string;
  feats?: string;
  /** Replaces the dictionary primary gloss when present. */
  gloss?: string;
  /** Short human explanation shown in the card title. */
  note: string;
}

export const CORRECTIONS: Correction[] = [
  {
    surface: "ειθ'",
    lemma: "εἴθε",
    pos: "G",
    feats: "indeclform particle",
    gloss: "would that! (introducing an unreal wish)",
    note: "εἴθε 'would that' — not εἶτα 'then'. Editor-curated occurrence fix.",
  },
  {
    surface: "αργουσ",
    work: "tlg0006--medea",
    ref: "1",
    lemma: "Ἀργώ",
    note: "Ἀργώ (Argo, Jason's ship) — not Ἄργος (the city). Editor-curated occurrence fix.",
  },
  {
    surface: "σκαφοσ",
    work: "tlg0006--medea",
    ref: "1",
    lemma: "σκάφος",
    gloss: "hull, boat, ship-body",
    note: "σκάφος 'hull, ship' in this line — LSJ's first sense (digging/hoeing) is the other noun. Editor-curated occurrence fix.",
  },
];

function fold(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Mn}+/gu, "")
    .replace(/ς/g, "σ")
    .replace(/'/g, "'");
}

/** Find a correction for this occurrence. A work/ref entry wins over a
 *  surface-global entry; entries without work/ref apply everywhere. */
export function findCorrection(
  surface: string,
  work: string,
  ref: string,
): Correction | null {
  const s = fold(surface);
  let global: Correction | null = null;
  for (const c of CORRECTIONS) {
    if (c.surface !== s) continue;
    if (c.work || c.ref) {
      if ((!c.work || c.work === work) && (!c.ref || c.ref === ref)) return c;
    } else {
      global = c;
    }
  }
  return global;
}
