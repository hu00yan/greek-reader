// Dependency syntax layer (T4) — AGDT 2.1 data built by pipeline/build_syntax.py.
// Toggle adds body class "show-syntax"; clicking a word highlights its
// dependency subtree and the word panel shows head / dependents.
import { fetchJSON } from "./api";

export interface SyntaxToken {
  i: number;
  form: string;
  lemma: string;
  upos: string;
  head: number;
  dep: string;
}
export interface SyntaxUnit {
  sid: string;
  tokens: SyntaxToken[];
}
export interface SyntaxFile {
  source: string;
  license: string;
  units: Record<string, SyntaxUnit>;
}
export interface SyntaxWordInfo {
  unitRef: string;
  sid: string;
  index: number;
  token: SyntaxToken;
  head: SyntaxToken | null;
  dependents: SyntaxToken[];
}

const cache = new Map<string, SyntaxFile | null>();
const STORAGE_KEY = "greek-reader.syntax.enabled";
let enabled = false;
try {
  enabled = localStorage.getItem(STORAGE_KEY) === "1";
} catch { /* ignore */ }

let currentFile: SyntaxFile | null = null;
let bySid: Map<string, Map<number, SyntaxToken>> = new Map();
const listeners = new Set<() => void>();

export function isSyntaxEnabled(): boolean {
  return enabled;
}
export function setSyntaxEnabled(v: boolean): void {
  enabled = v;
  try { localStorage.setItem(STORAGE_KEY, v ? "1" : "0"); } catch {}
  document.body.classList.toggle("show-syntax", v);
  for (const fn of listeners) fn();
}
export function toggleSyntax(): void {
  setSyntaxEnabled(!enabled);
}
export function onSyntaxToggle(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Load (and cache) the syntax file for a work, or null when none ships. */
export async function loadSyntax(tlg: string, workId: string): Promise<SyntaxFile | null> {
  const key = `${tlg}--${workId}`;
  if (cache.has(key)) return cache.get(key)!;
  let file: SyntaxFile | null = null;
  try {
    const got = await fetchJSON<SyntaxFile>(`data/syntax/${key}.json`);
    if (got && got.units && typeof got.units === "object") file = got;
  } catch {
    file = null;
  }
  cache.set(key, file);
  return file;
}

export function setCurrentSyntax(file: SyntaxFile | null): void {
  currentFile = file;
  bySid = new Map();
  if (file) {
    for (const unit of Object.values(file.units)) {
      let m = bySid.get(unit.sid);
      if (!m) {
        m = new Map();
        bySid.set(unit.sid, m);
      }
      for (const tok of unit.tokens) m.set(tok.i, tok);
    }
  }
}

export function currentSyntax(): SyntaxFile | null {
  return currentFile;
}

/** Syntax token for the idx-th word of a unit (alignment is positional). */
export function syntaxUnitToken(ref: string, idx: number): {
  sid: string; token: SyntaxToken;
} | null {
  const unit = currentFile?.units?.[ref];
  if (!unit) return null;
  const token = unit.tokens[idx];
  if (!token) return null;
  return { sid: unit.sid, token };
}

/** Full dependency info (head + direct dependents) for a word. */
export function syntaxWordInfo(ref: string, idx: number): SyntaxWordInfo | null {
  const base = syntaxUnitToken(ref, idx);
  if (!base) return null;
  const m = bySid.get(base.sid) ?? new Map<number, SyntaxToken>();
  const headTok = base.token.head ? m.get(base.token.head) ?? null : null;
  const dependents: SyntaxToken[] = [];
  for (const tok of m.values()) {
    if (tok.head === base.token.i) dependents.push(tok);
  }
  return {
    unitRef: ref, sid: base.sid, index: idx, token: base.token,
    head: headTok, dependents,
  };
}

/** Token ids (within the sentence) in the dependency subtree of ref/idx. */
export function syntaxSubtree(ref: string, idx: number): { sid: string; ids: Set<number> } | null {
  const base = syntaxUnitToken(ref, idx);
  if (!base) return null;
  const m = bySid.get(base.sid);
  if (!m) return { sid: base.sid, ids: new Set([base.token.i]) };
  const children = new Map<number, number[]>();
  for (const tok of m.values()) {
    if (!tok.head) continue;
    const arr = children.get(tok.head);
    if (arr) arr.push(tok.i);
    else children.set(tok.head, [tok.i]);
  }
  const out = new Set<number>();
  const stack = [base.token.i];
  while (stack.length) {
    const id = stack.pop()!;
    if (out.has(id)) continue;
    out.add(id);
    for (const c of children.get(id) ?? []) stack.push(c);
  }
  return { sid: base.sid, ids: out };
}

/** Units that share a treebank sentence id, with their token lists. */
export function sentenceUnits(sid: string): Array<{ ref: string; tokens: SyntaxToken[] }> {
  const out: Array<{ ref: string; tokens: SyntaxToken[] }> = [];
  for (const [ref, unit] of Object.entries(currentFile?.units ?? {})) {
    if (unit.sid === sid) out.push({ ref, tokens: unit.tokens });
  }
  return out;
}

// initialise body class on load
try {
  if (enabled) document.body.classList.add("show-syntax");
} catch { /* ignore */ }

/** Toolbar toggle button (appended only when the work ships syntax data). */
export function createSyntaxToggle(): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = enabled ? "Syntax ●" : "Syntax ○";
  btn.title = "Toggle dependency syntax highlighting (click a word to highlight its subtree)";
  btn.setAttribute("aria-pressed", String(enabled));
  btn.addEventListener("click", () => toggleSyntax());
  onSyntaxToggle(() => {
    btn.textContent = enabled ? "Syntax ●" : "Syntax ○";
    btn.setAttribute("aria-pressed", String(enabled));
  });
  return btn;
}
