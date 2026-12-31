// Links from parse features to Herbert Weir Smyth's "Greek Grammar" (1920),
// whose numbered sections are the standard citation in Greek pedagogy.
// Perseus hosts the full text; sections are stable so links stay valid.

const SMYTH_TEXT =
  "https://www.perseus.tufts.edu/hopper/text?doc=Perseus%3Atext%3A1999.04.0007%3Asection%3D";
const SMYTH_HOME =
  "https://www.perseus.tufts.edu/hopper/text?doc=Perseus:text:1999.04.0007";

export interface SmythEntry {
  term: string;
  label: string;
  section?: number;
}

/** Well-known Smyth sections (cases are stable and widely cited; the rest
 *  resolve to the Smyth table of contents with a descriptive label). */
export const SMYTH_MAP: Record<string, SmythEntry> = {
  nom: { term: "nominative", label: "Nominative", section: 376 },
  gen: { term: "genitive", label: "Genitive", section: 377 },
  dat: { term: "dative", label: "Dative", section: 378 },
  acc: { term: "accusative", label: "Accusative", section: 379 },
  voc: { term: "vocative", label: "Vocative", section: 380 },
  pres: { term: "present", label: "Present tense" },
  imperf: { term: "imperfect", label: "Imperfect" },
  fut: { term: "future", label: "Future" },
  aor: { term: "aorist", label: "Aorist" },
  perf: { term: "perfect", label: "Perfect" },
  plup: { term: "pluperfect", label: "Pluperfect" },
  act: { term: "active voice", label: "Active voice" },
  mid: { term: "middle voice", label: "Middle voice" },
  pass: { term: "passive voice", label: "Passive voice" },
  ind: { term: "indicative", label: "Indicative" },
  subj: { term: "subjunctive", label: "Subjunctive" },
  opt: { term: "optative", label: "Optative" },
  imperat: { term: "imperative", label: "Imperative" },
  inf: { term: "infinitive", label: "Infinitive" },
  part: { term: "participle", label: "Participle" },
};

export function smythHref(entry: SmythEntry): string {
  return entry.section ? `${SMYTH_TEXT}${entry.section}` : SMYTH_HOME;
}

/** Every Smyth reference for the tokens in a feat string ("aor ind act 3rd sg"). */
export function smythEntriesFor(feats: string): SmythEntry[] {
  const seen = new Set<string>();
  const out: SmythEntry[] = [];
  for (const tok of feats.split(/[\s·,|]+/)) {
    const e = SMYTH_MAP[tok];
    if (!e || seen.has(tok)) continue;
    seen.add(tok);
    out.push(e);
  }
  return out;
}

/** Build a compact row of Smyth links for one parse card / panel entry. */
export function smythLinks(feats: string): HTMLElement | null {
  const entries = smythEntriesFor(feats);
  if (!entries.length) return null;
  const row = document.createElement("span");
  row.className = "smyth-links";
  const lead = document.createElement("span");
  lead.className = "smyth-lead";
  lead.textContent = "Smyth:";
  row.appendChild(lead);
  for (const e of entries) {
    const a = document.createElement("a");
    a.href = smythHref(e);
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.className = "smyth-link";
    a.textContent = e.section ? `§${e.section} ${e.label}` : e.label;
    a.title = `Smyth, Greek Grammar — ${e.label}` + (e.section ? ` (§${e.section})` : " (Perseus text)");
    row.appendChild(a);
  }
  return row;
}
