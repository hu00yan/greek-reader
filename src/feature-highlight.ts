// Highlight every word in the loaded work whose parse carries a chosen
// morphological feature (case / tense / voice / mood / part of speech).
// Words whose top-ranked parse matches get a strong mark; words where only a
// lower-ranked candidate matches get a distinct ambiguous mark.

import { storage } from "./storage";
import type { Parse } from "./api";

export type FeatureKind = "case" | "tense" | "voice" | "mood" | "pos";

export interface FeatureSelection {
  kind: FeatureKind;
  value: string;
}

export const FEATURE_KINDS: Array<{ kind: FeatureKind; label: string }> = [
  { kind: "case", label: "Case" },
  { kind: "tense", label: "Tense" },
  { kind: "voice", label: "Voice" },
  { kind: "mood", label: "Mood" },
  { kind: "pos", label: "Part of speech" },
];

const CASE_VALUES: Array<[string, string]> = [
  ["nom", "nominative"], ["gen", "genitive"], ["dat", "dative"],
  ["acc", "accusative"], ["voc", "vocative"],
];
const TENSE_VALUES: Array<[string, string]> = [
  ["pres", "present"], ["imperf", "imperfect"], ["fut", "future"],
  ["aor", "aorist"], ["perf", "perfect"], ["plup", "pluperfect"],
  ["futperf", "future perfect"],
];
const VOICE_VALUES: Array<[string, string]> = [
  ["act", "active"], ["mid", "middle"], ["pass", "passive"], ["mp", "middle/passive"],
];
const MOOD_VALUES: Array<[string, string]> = [
  ["ind", "indicative"], ["subj", "subjunctive"], ["opt", "optative"],
  ["imperat", "imperative"], ["inf", "infinitive"], ["part", "participle"],
];
const POS_VALUES: Array<[string, string]> = [
  ["N", "noun"], ["V", "verb"], ["P", "participle"], ["A", "adjective"],
  ["D", "adverb"], ["C", "conjunction"], ["R", "preposition"], ["X", "pronoun"],
  ["L", "article"], ["G", "particle"], ["M", "numeral"], ["E", "interjection"],
  ["I", "interjection"],
];

export function valuesFor(kind: FeatureKind): Array<[string, string]> {
  switch (kind) {
    case "case": return CASE_VALUES;
    case "tense": return TENSE_VALUES;
    case "voice": return VOICE_VALUES;
    case "mood": return MOOD_VALUES;
    case "pos": return POS_VALUES;
  }
}

export function labelFor(kind: FeatureKind, value: string): string {
  return valuesFor(kind).find(([v]) => v === value)?.[1] ?? value;
}

export function parseHasFeature(parse: Parse, sel: FeatureSelection): boolean {
  if (sel.kind === "pos") return parse.p === sel.value;
  const tokens = parse.f.split(/\s+/);
  return tokens.includes(sel.value);
}

const KEY = "greek-reader.feature-highlight.v1";
let selection: FeatureSelection | null = load();
const listeners: Array<(sel: FeatureSelection | null) => void> = [];

function load(): FeatureSelection | null {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return null;
    const j = JSON.parse(raw) as Partial<FeatureSelection> | null;
    if (!j || typeof j.kind !== "string" || typeof j.value !== "string") return null;
    if (!FEATURE_KINDS.some((k) => k.kind === j.kind)) return null;
    return { kind: j.kind as FeatureKind, value: j.value };
  } catch {
    return null;
  }
}

export function getFeatureSelection(): FeatureSelection | null {
  return selection;
}

export function setFeatureSelection(sel: FeatureSelection | null): void {
  selection = sel;
  try {
    if (sel) storage.setItem(KEY, JSON.stringify(sel));
    else storage.setItem(KEY, "");
  } catch { /* ignore */ }
  for (const fn of listeners) {
    try { fn(sel); } catch { /* ignore */ }
  }
}

export function onFeatureHighlightChange(fn: (sel: FeatureSelection | null) => void): void {
  listeners.push(fn);
}

/** Build the Highlight menu (trigger + popover) for the toolbar. */
export function featureHighlightControl(): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "menu-wrap feature-menu";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "menu-btn feature-btn";
  btn.textContent = "Highlight";
  btn.title = "Highlight words by morphological feature across the work";
  btn.setAttribute("aria-haspopup", "true");
  btn.setAttribute("aria-expanded", "false");

  const pop = document.createElement("div");
  pop.className = "menu-pop feature-pop";
  pop.hidden = true;

  const row = document.createElement("div");
  row.className = "feature-row";

  const kindSel = document.createElement("select");
  kindSel.className = "feature-kind";
  kindSel.setAttribute("aria-label", "Feature type");
  for (const k of FEATURE_KINDS) {
    const o = document.createElement("option");
    o.value = k.kind;
    o.textContent = k.label;
    kindSel.appendChild(o);
  }
  const valSel = document.createElement("select");
  valSel.className = "feature-value";
  valSel.setAttribute("aria-label", "Feature value");

  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.className = "feature-clear";
  clearBtn.textContent = "Clear";

  const fillValues = (): void => {
    const kind = kindSel.value as FeatureKind;
    valSel.replaceChildren();
    for (const [v, label] of valuesFor(kind)) {
      const o = document.createElement("option");
      o.value = v;
      o.textContent = label;
      valSel.appendChild(o);
    }
  };

  const paintTrigger = (): void => {
    btn.classList.toggle("is-on", !!selection);
    if (selection) {
      btn.textContent = `Highlight: ${labelFor(selection.kind, selection.value)}`;
      btn.title = `Highlighting ${labelFor(selection.kind, selection.value)} — click to change`;
    } else {
      btn.textContent = "Highlight";
      btn.title = "Highlight words by morphological feature across the work";
    }
  };

  kindSel.addEventListener("change", () => {
    fillValues();
    setFeatureSelection({ kind: kindSel.value as FeatureKind, value: valSel.value });
  });
  valSel.addEventListener("change", () => {
    setFeatureSelection({ kind: kindSel.value as FeatureKind, value: valSel.value });
  });
  clearBtn.addEventListener("click", () => setFeatureSelection(null));

  row.append(kindSel, valSel, clearBtn);
  pop.appendChild(row);
  const hint = document.createElement("p");
  hint.className = "feature-hint";
  hint.textContent = "Solid = top-ranked parse carries it · dashed = only a candidate parse.";
  pop.appendChild(hint);

  btn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    const open = pop.hidden;
    document.querySelectorAll<HTMLElement>(".menu-pop").forEach((p) => { p.hidden = true; });
    document.querySelectorAll<HTMLButtonElement>(".menu-btn").forEach((b) => b.setAttribute("aria-expanded", "false"));
    pop.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
  });
  pop.addEventListener("click", (ev) => ev.stopPropagation());

  fillValues();
  if (selection) {
    if (selection.kind === kindSel.value) {
      fillValues();
    } else {
      kindSel.value = selection.kind;
      fillValues();
    }
    valSel.value = selection.value;
  }
  onFeatureHighlightChange((sel) => {
    paintTrigger();
    if (sel) {
      kindSel.value = sel.kind;
      fillValues();
      valSel.value = sel.value;
    }
  });
  paintTrigger();

  wrap.append(btn, pop);
  return wrap;
}
