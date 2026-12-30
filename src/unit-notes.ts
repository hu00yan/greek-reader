// Personal per-unit notes: private annotations stored only in this browser's
// localStorage, keyed by work + unit ref. Export/import lives on the About
// page next to vocabulary and bookmarks. All values are plain text rendered
// via textContent by the notes drawer.
import { storage } from "./storage";

const KEY = "greek-reader.unit-notes";

export interface UnitNote {
  tlg: string;
  workId: string;
  ref: string;
  text: string;
  ts: number;
}

interface NoteData {
  v: 1;
  notes: Record<string, UnitNote>;
}

function kOf(tlg: string, workId: string, ref: string): string {
  return `${tlg}/${workId}/${ref}`;
}

function empty(): NoteData {
  return { v: 1, notes: {} };
}

function load(): NoteData {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return empty();
    const d = JSON.parse(raw) as Partial<NoteData>;
    const notes: Record<string, UnitNote> = {};
    if (d && typeof d === "object" && d.notes && typeof d.notes === "object") {
      for (const [k, n] of Object.entries(d.notes)) {
        if (!n || typeof n !== "object") continue;
        const tlg = typeof n.tlg === "string" ? n.tlg : "";
        const workId = typeof n.workId === "string" ? n.workId : "";
        const ref = typeof n.ref === "string" ? n.ref : "";
        const text = typeof n.text === "string" ? n.text : "";
        if (!tlg || !workId || !ref || !text.trim()) continue;
        notes[k] = { tlg, workId, ref, text, ts: typeof n.ts === "number" ? n.ts : Date.now() };
      }
    }
    return { v: 1, notes };
  } catch {
    return empty();
  }
}

function save(d: NoteData): void {
  storage.setItem(KEY, JSON.stringify(d));
}

export function getNote(tlg: string, workId: string, ref: string): string {
  if (!tlg || !workId || !ref) return "";
  return load().notes[kOf(tlg, workId, ref)]?.text ?? "";
}

export function hasNote(tlg: string, workId: string, ref: string): boolean {
  return !!getNote(tlg, workId, ref).trim();
}

export function setNote(
  tlg: string,
  workId: string,
  ref: string,
  text: string,
): void {
  if (!tlg || !workId || !ref) return;
  const d = load();
  const key = kOf(tlg, workId, ref);
  if (!text.trim()) {
    delete d.notes[key];
  } else {
    d.notes[key] = { tlg, workId, ref, text, ts: Date.now() };
  }
  save(d);
}

export function deleteNote(tlg: string, workId: string, ref: string): void {
  const d = load();
  delete d.notes[kOf(tlg, workId, ref)];
  save(d);
}

/** All saved notes, newest first. */
export function listNotes(): UnitNote[] {
  return Object.values(load().notes).sort((a, b) => b.ts - a.ts);
}

export function exportJSON(): string {
  return JSON.stringify(load(), null, 1);
}

export function importJSON(text: string): { added: number; bad: boolean } {
  let parsed: Partial<NoteData>;
  try {
    parsed = JSON.parse(text) as Partial<NoteData>;
  } catch {
    return { added: 0, bad: true };
  }
  if (!parsed || typeof parsed !== "object" ||
    !parsed.notes || typeof parsed.notes !== "object") {
    return { added: 0, bad: true };
  }
  const d = load();
  let added = 0;
  for (const [k, n] of Object.entries(parsed.notes)) {
    if (!n || typeof n !== "object") continue;
    if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
    const tlg = typeof n.tlg === "string" ? n.tlg : "";
    const workId = typeof n.workId === "string" ? n.workId : "";
    const ref = typeof n.ref === "string" ? n.ref : "";
    const body = typeof n.text === "string" ? n.text : "";
    if (!tlg || !workId || !ref || !body.trim()) continue;
    const dest = kOf(tlg, workId, ref);
    if (!d.notes[dest]) added += 1;
    d.notes[dest] = {
      tlg, workId, ref, text: body,
      ts: typeof n.ts === "number" ? n.ts : Date.now(),
    };
  }
  save(d);
  return { added, bad: false };
}
