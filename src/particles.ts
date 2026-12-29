// Greek particles and discourse markers (T5).
// Data: public/data/particles.json — 36 entries written for this project
// (no Denniston text copied), with functions, common combinations and
// corpus-verified example refs. Matching is surface-only: accents and
// punctuation are folded, so δ' / δέ / δέ all resolve to δέ, and ordinary
// content words are never matched because only listed particle forms are in
// the table.
import { fetchJSON, stripAccents } from "./api";

export interface ParticleFunction {
  label: string;
  gloss: string;
  note: string;
}
export interface ParticleExample {
  work: string; // "<tlg>--<workId>"
  ref: string;
  form?: string;
}
export interface Particle {
  form: string;
  lemma: string;
  pos: string;
  functions: ParticleFunction[];
  combos: string[];
  exampleRefs: ParticleExample[];
  /** Extra surface variants (e.g. elided or unaccented forms), optional. */
  match?: string[];
}

let entries: Particle[] = [];
let loaded = false;
const byKey = new Map<string, Particle>();

/** Fold accents, final sigma, apostrophes and punctuation to a bare key. */
export function particleKey(word: string): string {
  const s = stripAccents(word);
  let out = "";
  for (const ch of s) {
    if (ch >= "α" && ch <= "ω") out += ch;
    else if (ch >= "ἀ" && ch <= "ῼ") out += ch;
  }
  return out;
}

export async function loadParticles(): Promise<void> {
  if (loaded) return;
  loaded = true;
  try {
    const data = await fetchJSON<Particle[]>("data/particles.json");
    if (Array.isArray(data)) entries = data;
  } catch {
    entries = [];
  }
  for (const p of entries) {
    const keys = new Set<string>();
    for (const f of [p.form, ...(p.match ?? [])]) {
      const k = particleKey(f);
      if (k) keys.add(k);
    }
    for (const k of keys) if (!byKey.has(k)) byKey.set(k, p);
  }
}

/** Particle entry for a token surface, or undefined for ordinary words. */
export function particleFor(word: string): Particle | undefined {
  const k = particleKey(word);
  return k ? byKey.get(k) : undefined;
}

/** Route for an example ref stored as "<tlg>--<workId>". */
export function particleRefHref(work: string, ref: string): string {
  const [tlg, id] = work.split("--");
  if (!tlg || !id) return "#/";
  return `#/${tlg}/${id}?ref=${encodeURIComponent(ref)}`;
}
