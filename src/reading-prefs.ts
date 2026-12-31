// Reading-assistance density (Glosses / Morphology, 0..5, independent).
// Applied as body dataset attributes so the CSS can reveal card layers and
// the renderer only re-renders candidate lists when the morphology level
// crosses the "show all candidates" threshold (4+).

import { storage } from "./storage";

const GLOSS_KEY = "greek-reader.prefs.gloss-density";
const MORPH_KEY = "greek-reader.prefs.morph-density";
const HIDE_GLOSS_COMPAT = "greek-reader.prefs.hide-gloss";
const HIDE_PARSES_COMPAT = "greek-reader.prefs.hide-parses";

export const DEFAULT_GLOSS_DENSITY = 2;
export const DEFAULT_MORPH_DENSITY = 3;
export const EXPANDED_MORPH_LEVEL = 4;

function clamp(n: number): number {
  return Number.isFinite(n) ? Math.max(0, Math.min(5, Math.round(n))) : 0;
}

function readLevel(key: string, compatHidKey: string, fallback: number): number {
  const raw = storage.getItem(key);
  if (raw !== null && raw !== "") {
    const n = parseInt(raw, 10);
    if (Number.isFinite(n)) return clamp(n);
  }
  if (storage.getItem(compatHidKey) === "1") return 0;
  return fallback;
}

let glossLevel = readLevel(GLOSS_KEY, HIDE_GLOSS_COMPAT, DEFAULT_GLOSS_DENSITY);
let morphLevel = readLevel(MORPH_KEY, HIDE_PARSES_COMPAT, DEFAULT_MORPH_DENSITY);
let holdAll = false;

type Listener = () => void;
const listeners: Listener[] = [];

export function onDensityChange(fn: Listener): void {
  listeners.push(fn);
}

function notify(): void {
  for (const fn of listeners) {
    try { fn(); } catch { /* listener errors must not break reading */ }
  }
}

export function glossDensity(): number {
  return glossLevel;
}

export function morphDensity(): number {
  return morphLevel;
}

export function showAllHeld(): boolean {
  return holdAll;
}

/** True when candidate lists should be shown in full (all lemmas / parses). */
export function wantsExpandedCandidates(): boolean {
  return holdAll || morphLevel >= EXPANDED_MORPH_LEVEL;
}

export function applyDensity(): void {
  const b = document.body;
  b.dataset.gloss = String(glossLevel);
  b.dataset.morph = String(morphLevel);
  // backwards-compatible body classes used by older CSS / tests
  b.classList.toggle("hide-gloss", glossLevel === 0);
  b.classList.toggle("hide-parses", morphLevel === 0);
  b.classList.toggle("show-all", holdAll);
}

export function setGlossDensity(level: number): void {
  const next = clamp(level);
  if (next === glossLevel) return;
  glossLevel = next;
  storage.setItem(GLOSS_KEY, String(next));
  storage.setItem(HIDE_GLOSS_COMPAT, next === 0 ? "1" : "0");
  applyDensity();
  notify();
}

export function setMorphDensity(level: number): void {
  const next = clamp(level);
  if (next === morphLevel) return;
  morphLevel = next;
  storage.setItem(MORPH_KEY, String(next));
  storage.setItem(HIDE_PARSES_COMPAT, next === 0 ? "1" : "0");
  applyDensity();
  notify();
}

export function toggleGlosses(): void {
  setGlossDensity(glossLevel > 0 ? 0 : DEFAULT_GLOSS_DENSITY);
}

export function toggleMorphology(): void {
  setMorphDensity(morphLevel > 0 ? 0 : DEFAULT_MORPH_DENSITY);
}

/** Hold-Shift "show everything" temporary override (does not persist). */
export function setHoldAll(on: boolean): void {
  if (on === holdAll) return;
  holdAll = on;
  applyDensity();
  notify();
}

/** Temporary full reveal without mutating the persisted levels. Used by
 *  tests and by the Shift-held overlay. */
export function revealAll(): void {
  setHoldAll(true);
}

applyDensity();
