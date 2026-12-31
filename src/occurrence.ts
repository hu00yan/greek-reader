// Per-occurrence sense choice and parse pinning.
// Bound to (work, line ref, word occurrence index) — NOT to the lemma, so a
// chosen sense in one line does not silently rewrite every other occurrence.

import { storage } from "./storage";

export interface OccurrenceChoice {
  /** Chosen lemma (accent-sensitive, as shown on the candidate row). */
  lemma?: string;
  /** Index into the lemma gloss's senses list (0 = first sense). */
  sense?: number;
  /** Pinned parse signature: lemma|morphClass|features. */
  parse?: string;
}

const KEY = "greek-reader.occurrence.v1";
type Store = Record<string, OccurrenceChoice>;

function load(): Store {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? parsed as Store : {};
  } catch {
    return {};
  }
}

let store: Store = load();
type Listener = () => void;
const listeners: Listener[] = [];

export function onOccurrenceChange(fn: Listener): void {
  listeners.push(fn);
}

function save(): void {
  try {
    storage.setItem(KEY, JSON.stringify(store));
  } catch { /* quota: preferences degrade silently */ }
  for (const fn of listeners) {
    try { fn(); } catch { /* ignore */ }
  }
}

export function occKey(workKey: string, ref: string, wordIndex: number): string {
  return `${workKey || "paste"}@${ref || "0"}#${wordIndex}`;
}

export function getOccurrence(workKey: string, ref: string, wordIndex: number): OccurrenceChoice | undefined {
  if (wordIndex < 0) return undefined;
  return store[occKey(workKey, ref, wordIndex)];
}

export function setOccurrence(
  workKey: string,
  ref: string,
  wordIndex: number,
  patch: OccurrenceChoice,
): OccurrenceChoice | undefined {
  if (wordIndex < 0) return undefined;
  const key = occKey(workKey, ref, wordIndex);
  const next: OccurrenceChoice = { ...(store[key] ?? {}) };
  for (const [k, v] of Object.entries(patch) as Array<[keyof OccurrenceChoice, unknown]>) {
    if (v === undefined || v === null) delete next[k];
    else (next as Record<string, unknown>)[k] = v;
  }
  if (Object.keys(next).length === 0) delete store[key];
  else store[key] = next;
  save();
  return store[key];
}

export function clearOccurrence(workKey: string, ref: string, wordIndex: number): void {
  const key = occKey(workKey, ref, wordIndex);
  if (!(key in store)) return;
  delete store[key];
  save();
}

/** Parse signature used to pin one candidate analysis. */
export function parseSignature(lemma: string, morphClass: string, feats: string): string {
  return `${lemma}|${morphClass}|${feats}`;
}
