// Unit tests for src/find-text.ts (work-wide text find).
//
//   node tests/unit/find-text.test.ts
//
// find-text.ts imports nothing, so plain node runs it with no bundler.
import { findMatches, findToken } from "../../src/find-text.ts";

let failed = 0;
function is(actual: unknown, want: unknown, name: string): void {
  const a = JSON.stringify(actual);
  const w = JSON.stringify(want);
  if (a === w) console.log(`  ok   ${name}`);
  else {
    failed++;
    console.log(`  FAIL ${name}\n         got  ${a}\n         want ${w}`);
  }
}

console.log("findToken");
is(findToken("Μῆνιν"), "μηνιν", "strips accents and lowercases");
is(findToken("ἀλλ'"), "αλλ", "drops elision apostrophe");
is(findToken("λόγος,"), "λογοσ", "drops trailing punctuation, folds final sigma");
is(findToken("Ὀδυσσεύς"), "οδυσσευσ", "folds final sigma to σ");

console.log("\nfindMatches");
const units = [
  { words: ["μῆνιν", "ἄειδε", "θεὰ", "Πηληϊάδεω", "Ἀχιλῆος"] },
  { words: ["οὐλομένην", "ἣ", "μυρί'", "Ἀχαιοῖς", "ἄλγε'", "ἔθηκε"] },
  { words: ["μῆνιν", "ἀλλ'", "θεὰ"] },
];
is(findMatches(units, "μῆνιν"), [
  { unit: 0, word: 0, len: 1 },
  { unit: 2, word: 0, len: 1 },
], "single word matches every occurrence in order");
is(findMatches(units, "μηνιν"), [
  { unit: 0, word: 0, len: 1 },
  { unit: 2, word: 0, len: 1 },
], "accent-less query finds accented words");
is(findMatches(units, "θεα"), [
  { unit: 0, word: 2, len: 1 },
  { unit: 2, word: 2, len: 1 },
], "grave-accented θεὰ is found by θεα");
is(findMatches(units, "θεα μῆνιν"), [], "phrase does not cross a unit boundary");
is(findMatches(units, "ἄειδε θεὰ"), [{ unit: 0, word: 1, len: 2 }],
  "contiguous phrase within one unit");
is(findMatches(units, "μῆνιν ἄειδε"), [{ unit: 0, word: 0, len: 2 }],
  "phrase starting at the first word");
is(findMatches(units, "αλγε"), [{ unit: 1, word: 4, len: 1 }],
  "elided ἄλγε' matches plain αλγε");
is(findMatches(units, "αλλ"), [{ unit: 2, word: 1, len: 1 }],
  "elided ἀλλ' matches plain αλλ");
is(findMatches(units, "μη"), [], "no partial-word matches");
is(findMatches(units, "   "), [], "blank query returns nothing");
is(findMatches(units, "παντελως"), [], "missing word returns nothing");

console.log("\nword arrays are cached, not mutated");
{
  const before = JSON.stringify(units);
  findMatches(units, "θεα");
  is(JSON.stringify(units) === before, true, "units unchanged after search");
}

console.log(failed ? `\n${failed} FAILED` : "\nall ok");
process.exit(failed ? 1 : 0);
