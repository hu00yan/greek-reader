// Dependency relation labels (T4). Covers both the AGDT 2.1 relation tags
// used by public/data/syntax/ and the UD-style names listed in the roadmap.
const LABELS: Record<string, string> = {
  // AGDT 2.1
  PRED: "predicate (root)",
  SBJ: "subject",
  OBJ: "object",
  PNOM: "predicate nominal",
  ATR: "attributive modifier",
  ADV: "adverbial",
  ATV: "verbal modifier",
  AuxZ: "intensifier",
  AuxY: "discourse particle",
  AuxX: "punctuation",
  AuxK: "punctuation",
  AuxP: "preposition",
  AuxC: "complementizer",
  AuxV: "auxiliary verb",
  ExD: "extraposed dependent",
  APOS: "apposition",
  OBJ2: "second object",
  OCOMP: "object complement",
  ADVC: "adverbial clause",
  // UD relations (kept for compatibility / future UD conversion)
  root: "root",
  nsubj: "subject",
  obj: "object",
  iobj: "indirect object",
  obl: "oblique",
  advcl: "adverbial clause",
  acl: "clausal modifier",
  conj: "conjunct",
  cc: "coordinator",
  advmod: "adverbial modifier",
  aux: "auxiliary",
  cop: "copula",
  vocative: "vocative",
  discourse: "discourse marker",
  appos: "apposition",
  nmod: "nominal modifier",
  xcomp: "open complement",
  csubj: "clausal subject",
  mark: "marker",
  det: "determiner",
  amod: "adjectival modifier",
};

/** Short English label for a dependency relation tag. */
export function deprelLabel(tag: string | undefined | null): string {
  if (!tag) return "relation";
  return LABELS[tag] ?? LABELS[tag.toLowerCase()] ?? tag;
}
