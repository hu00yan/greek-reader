// Close-reading notes (T9): precomputed passages from
// public/data/notes/<tlg>--<workId>.json, with a single-click BYOK fallback
// using the existing llm.ts call path (no client-side batch loop).
import { fetchJSON } from "./api";
import { callLLM } from "./llm";

export interface NoteWord {
  form: string;
  lemma: string;
  sense: string;
  note: string;
}
export interface NoteDebate {
  text: string;
  positions: Array<{ who: string; year?: string; claim: string; source: string }>;
  status: string;
}
export interface NoteEvidence {
  type: string;
  ref: string;
  quote?: string;
}
export interface NotesPassage {
  ref: string;
  units: string[];
  literal: string;
  reading: string;
  syntax: string[];
  words: NoteWord[];
  form: string[];
  debate: NoteDebate[];
  reception: string[];
  questions: string[];
  evidence: NoteEvidence[];
  uncertain: string[];
  quoteCheck?: string;
}
export interface NotesFile {
  schema: number;
  work: string;
  promptVersion: string;
  model: string;
  reviewed: boolean;
  passages: NotesPassage[];
}

const cache = new Map<string, NotesFile | null>();
let current: NotesFile | null = null;

export function setCurrentNotesWork(_key: string | null): void {
  // workspace key is passed to generateNotesForUnit explicitly; nothing to reset
}

export async function loadNotes(tlg: string, workId: string): Promise<NotesFile | null> {
  const key = `${tlg}--${workId}`;
  if (cache.has(key)) {
    current = cache.get(key) ?? null;
    return current;
  }
  let file: NotesFile | null = null;
  try {
    const got = await fetchJSON<NotesFile>(`data/notes/${key}.json`);
    if (got && Array.isArray(got.passages)) file = got;
  } catch {
    file = null;
  }
  cache.set(key, file);
  current = file;
  return file;
}

/** Passage covering a unit ref, if a precomputed note ships for it. */
export function noteForUnit(ref: string): { file: NotesFile; passage: NotesPassage } | null {
  if (!current || !ref) return null;
  for (const p of current.passages) {
    if (p.units?.includes(ref)) return { file: current, passage: p };
  }
  return null;
}

const SYSTEM_PROMPT = `You are preparing evidence-grounded close-reading notes for one unit of Ancient Greek.
Return JSON ONLY (no markdown, no prose outside JSON) with these keys:
literal (word-order-preserving English), reading (fluent English),
syntax (array of strings citing line/word order), words (array of {form, lemma, sense, note}, sense cites LSJ with section when known),
form (array: particles, word order, meter), debate (array), reception (array),
questions (array), evidence (array of {type, ref}), uncertain (array), quoteCheck ("pass").
Do not invent quotations, scholars, years or locators; if unsure, put it in uncertain.
Types in evidence must be one of text, lsj, treebank, translation, other.`;

function parseJsonBlock(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("No JSON object in response");
  return JSON.parse(text.slice(start, end + 1));
}

/** Single-click BYOK fallback for a unit with no precomputed notes. */
export async function generateNotesForUnit(
  workKey: string, ref: string, greekWords: string[],
  extras: string[] = [],
): Promise<{ file: NotesFile; passage: NotesPassage; generated: true }> {
  const cacheKey = `greek-reader.notes.gen.${workKey}.${ref}`;
  try {
    const saved = localStorage.getItem(cacheKey);
    if (saved) {
      const p = JSON.parse(saved) as NotesPassage;
      const file: NotesFile = {
        schema: 1, work: workKey, promptVersion: "close-reading-v1",
        model: "local-cache", reviewed: false, passages: [p],
      };
      return { file, passage: p, generated: true };
    }
  } catch { /* ignore */ }
  const user = `Work: ${workKey}\nUnit ref: ${ref}\nGreek: ${greekWords.join(" ")}` +
    (extras.length ? `\n\nCandidate parses / glosses:\n${extras.join("\n")}` : "");
  const raw = await callLLM({ system: SYSTEM_PROMPT, user });
  const obj = parseJsonBlock(raw) as Partial<NotesPassage>;
  if (typeof obj.literal !== "string" || typeof obj.reading !== "string") {
    throw new Error("Model response is missing literal/reading");
  }
  const passage: NotesPassage = {
    ref,
    units: [ref],
    literal: obj.literal,
    reading: obj.reading,
    syntax: Array.isArray(obj.syntax) ? obj.syntax.map(String) : [],
    words: Array.isArray(obj.words) ? obj.words as NoteWord[] : [],
    form: Array.isArray(obj.form) ? obj.form.map(String) : [],
    debate: Array.isArray(obj.debate) ? obj.debate as NoteDebate[] : [],
    reception: Array.isArray(obj.reception) ? obj.reception.map(String) : [],
    questions: Array.isArray(obj.questions) ? obj.questions.map(String) : [],
    evidence: Array.isArray(obj.evidence) ? obj.evidence as NoteEvidence[] : [],
    uncertain: Array.isArray(obj.uncertain) ? obj.uncertain.map(String) : ["Generated; not human-reviewed."],
    quoteCheck: "unverified",
  };
  try { localStorage.setItem(cacheKey, JSON.stringify(passage)); } catch { /* ignore */ }
  const file: NotesFile = {
    schema: 1, work: workKey, promptVersion: "close-reading-v1",
    model: "BYOK (single click)", reviewed: false, passages: [passage],
  };
  return { file, passage, generated: true };
}
