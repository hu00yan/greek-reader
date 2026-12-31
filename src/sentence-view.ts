// Sentence-level view over the AGDT syntax layer (the 13 treebank works):
// groups consecutive lines that belong to one treebank sentence and prints a
// compact subject / verb / object strip so free Greek word order is readable.

import { currentSyntax, type SyntaxToken } from "./syntax";
import { storage } from "./storage";

const KEY = "greek-reader.sentence-view";
let enabled = storage.getItem(KEY) === "1";

export function isSentenceViewEnabled(): boolean {
  return enabled;
}

export function setSentenceViewEnabled(on: boolean): void {
  enabled = on;
  storage.setItem(KEY, on ? "1" : "0");
  document.body.classList.toggle("sentence-view", on);
  applySentenceView();
}

export function toggleSentenceView(): void {
  setSentenceViewEnabled(!enabled);
}

function roleLabel(tok: SyntaxToken): string {
  return `${tok.form} (${tok.lemma || tok.upos})`;
}

export function applySentenceView(): void {
  document.querySelectorAll<HTMLElement>(".sentence-start, .sentence-end")
    .forEach((el) => el.classList.remove("sentence-start", "sentence-end"));
  document.querySelectorAll<HTMLElement>(".sentence-strip")
    .forEach((el) => el.remove());
  if (!enabled) return;
  const syn = currentSyntax();
  if (!syn?.units) return;

  const rows = Array.from(document.querySelectorAll<HTMLElement>(".reader-body > .line, .reader-body > .prose-unit"));
  type Group = { sid: string; rows: HTMLElement[]; tokens: SyntaxToken[] };
  const groups: Group[] = [];
  let cur: Group | null = null;
  for (const row of rows) {
    const ref = row.dataset.unitRef ?? row.dataset.ref ?? "";
    const unit = syn.units[ref];
    if (!unit) { cur = null; continue; }
    if (!cur || cur.sid !== unit.sid) {
      cur = { sid: unit.sid, rows: [], tokens: [] };
      groups.push(cur);
    }
    cur.rows.push(row);
    cur.tokens.push(...unit.tokens);
  }

  let n = 1;
  for (const g of groups) {
    n += 1;
    const first = g.rows[0];
    const last = g.rows[g.rows.length - 1];
    first.classList.add("sentence-start");
    last.classList.add("sentence-end");
    const pruned = g.tokens.filter((t) => t.dep !== "AuxY" && t.dep !== "AuxX" && t.dep !== "AuxZ");
    const verb = pruned.find((t) => t.dep === "PRED" || t.head === 0)
      ?? pruned.find((t) => t.upos === "VERB");
    const subj = pruned.filter((t) => /^SBJ/.test(t.dep));
    const obj = pruned.filter((t) => /^(OBJ|OBJ_CO|IOBJ)/.test(t.dep));
    const pred = pruned.filter((t) => /^PNOM/.test(t.dep));
    const strip = document.createElement("div");
    strip.className = "sentence-strip";
    const badge = document.createElement("span");
    badge.className = "sentence-badge";
    badge.textContent = g.rows.length === 1
      ? `Sentence · ${first.dataset.unitRef || first.dataset.ref || ""}`
      : `Sentence · ${(first.dataset.unitRef || first.dataset.ref || "?")}–${(last.dataset.unitRef || last.dataset.ref || "?")}`;
    strip.appendChild(badge);
    const addRole = (label: string, toks: SyntaxToken[], cls: string): void => {
      if (!toks.length) return;
      const span = document.createElement("span");
      span.className = `sentence-role ${cls}`;
      span.textContent = `${label}: ${toks.map(roleLabel).join(", ")}`;
      strip.appendChild(span);
    };
    if (verb) addRole("verb", [verb], "verb");
    addRole("subject", subj, "subject");
    addRole("object", obj, "object");
    addRole("predicate", pred, "predicate");
    const caption = document.createElement("span");
    caption.className = "sentence-note";
    caption.textContent = `· ${g.tokens.length} tokens`;
    caption.title = "Treebank sentence (AGDT 2.1) — click a word with Syntax highlighting on to see its subtree";
    strip.appendChild(caption);
    last.appendChild(strip);
  }
  void n;
}

export function createSentenceViewToggle(): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = "Sentence view";
  btn.title = "Group treebank sentences and show subject / verb / object roles";
  const paint = (): void => {
    btn.setAttribute("aria-pressed", String(enabled));
    btn.classList.toggle("is-on", enabled);
  };
  paint();
  btn.addEventListener("click", () => {
    toggleSentenceView();
    paint();
  });
  return btn;
}
