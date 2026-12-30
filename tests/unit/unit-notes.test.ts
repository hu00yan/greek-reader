// Unit tests for personal unit-notes storage (localStorage-backed).
import {
  deleteNote, exportJSON, getNote, hasNote, importJSON, listNotes, setNote,
} from "../../src/unit-notes";

const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => { store.set(k, String(v)); },
  removeItem: (k: string) => { store.delete(k); },
  clear: () => { store.clear(); },
  key: () => null,
  length: 0,
} as Storage;

let failed = 0;
function is(actual: unknown, want: unknown, name: string): void {
  const a = JSON.stringify(actual);
  const w = JSON.stringify(want);
  if (a === w) {
    console.log(`  ok   ${name}`);
  } else {
    failed++;
    console.log(`  FAIL ${name}\n         got  ${a}\n         want ${w}`);
  }
}

console.log("unit-notes");
setNote("tlg0019", "clouds", "1", "  first line note  ");
is(getNote("tlg0019", "clouds", "1"), "  first line note  ", "note stored verbatim");
is(hasNote("tlg0019", "clouds", "1"), true, "hasNote true");
is(hasNote("tlg0019", "clouds", "2"), false, "unknown unit has no note");
setNote("tlg0012", "iliad", "1.1", "second note");
is(listNotes().length, 2, "listNotes returns both notes");
setNote("tlg0019", "clouds", "1", "   ");
is(hasNote("tlg0019", "clouds", "1"), false, "whitespace-only clears the note");
deleteNote("tlg0012", "iliad", "1.1");
is(listNotes().length, 0, "deleteNote removes the note");

console.log("export / import");
setNote("tlg0019", "clouds", "1", "exported note");
const exported = exportJSON();
is(importJSON("{bad json").bad, true, "bad JSON rejected");
is(importJSON(JSON.stringify({ v: 1, notes: { bad: null } })).bad, false, "malformed entry skipped safely");
const before = listNotes().length;
const res = importJSON(exported);
is(res.bad, false, "valid export imports");
is(res.added, 0, "existing key does not count as added");
is(listNotes().length, before, "import merges without duplicating");
const added = importJSON(JSON.stringify({
  v: 1,
  notes: {
    __proto__: { tlg: "tlg0019", workId: "clouds", ref: "3", text: "proto" },
    "tlg0019/clouds/2": { tlg: "tlg0019", workId: "clouds", ref: "2", text: "imported" },
  },
}));
is(added.added, 1, "new imported note counts as added");
is(getNote("tlg0019", "clouds", "2"), "imported", "imported note readable");

console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
