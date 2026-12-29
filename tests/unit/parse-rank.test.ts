// Unit tests for src/parse-rank.ts and the shipped priors data.
//
//   node tests/unit/parse-rank.test.ts
//
// Node >= 22.6 runs TypeScript directly (type stripping); the import uses the
// explicit .ts extension so no tsx/ts-node is needed. parse-rank.ts only
// imports types from api.ts, so nothing DOM-related loads here.
import { readFileSync } from "node:fs";
import {
  lemmaKey, priorScore, priorSurfaceKey, rankParses, scoreParse, surfaceKey,
  type PriorMap,
} from "../../src/parse-rank.ts";
import type { Parse } from "../../src/api";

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

const P = (l: string, p: string, f: string, x = ""): Parse => ({ l, p, f, x });

console.log("lookup keys");
is(surfaceKey("Διὸς"), "διοσ", "surfaceKey strips accents and folds final sigma");
is(surfaceKey("θεὰ"), "θεα", "surfaceKey drops grave");
is(lemmaKey("λέγω1"), "λέγω", "lemmaKey drops the homonym digit");
is(lemmaKey("Ζεύς"), "ζεύσ", "lemmaKey keeps accents and folds final sigma");
is(priorSurfaceKey("ἀλλ'"), "αλλ", "priorSurfaceKey drops the elision apostrophe");
is(priorSurfaceKey("δ’"), "δ", "priorSurfaceKey drops the curly apostrophe");
is(lemmaKey("θυμός") === lemmaKey("θύμος"), false,
  "θυμός (spirit) and θύμος (thyme) stay distinct keys");

console.log("\nprior ordering");
const prior: PriorMap = new Map([
  ["διοσ", [["ζεύσ", 615], ["δῖοσ", 586]]],
  ["τε", [["τε", 700], ["σύ", 486]]],
  ["λεγω", [["λέγω", 500], ["λέγωνα", 1]]],
  ["θυμω", [["θυμόσ", 598], ["θυμόω", 408], ["θύμοσ", 400]]],
  ["αλλ", [["ἀλλά", 600], ["ἄλλοσ", 400]]],
]);
{
  const parses = [P("Δῖος", "N", "masc nom sg"), P("Ζεύς", "N", "masc gen sg")];
  is(rankParses(parses, "διοσ", { prior }), [1, 0],
    "Ζεύς ranks above Δῖος for διοσ");
  is(rankParses(parses, "διοσ"), [0, 1],
    "without priors the original (Morpheus) order is kept");
}
{
  const parses = [P("σύ", "N", "acc 2nd sg"), P("τε", "N", "")];
  is(rankParses(parses, "τε", { prior })[0], 1, "τε ranks above σύ");
}
{
  // homonym-numbered candidate lemma must still match its prior entry
  const parses = [P("λέγωνα", "N", "x", ""), P("λέγω1", "V", "pres ind act 1st sg")];
  is(priorScore("λεγω", "λέγω1", prior), 500,
    "numbered lemma (λέγω1) matches prior key λέγω");
  is(rankParses(parses, "λεγω", { prior })[0], 1,
    "ranked via the digit-stripped lemma key");
}
{
  // θυμός (spirit) and θύμος (thyme) must not tie: accent is the only signal
  const parses = [P("θύμος", "N", "masc dat sg"), P("θυμός", "N", "masc dat sg")];
  is(rankParses(parses, "θυμω", { prior })[0], 1,
    "θυμός beats θύμος for θυμω");
}
{
  // an elided token (ἀλλ') looks up the apostrophe-free prior key (αλλ)
  const parses = [P("ἄλλος", "N", "masc nom sg"), P("ἀλλά", "C", "")];
  is(rankParses(parses, "ἀλλ'", { prior })[0], 1,
    "elided ἀλλ' finds the prior under αλλ");
}
{
  // unknown surface: every candidate scores 0, original order wins
  const parses = [P("ἄλφα", "N", ""), P("βῆτα", "N", "")];
  is(rankParses(parses, "αλφα", { prior }), [0, 1],
    "surface without a prior entry keeps Morpheus order");
}

console.log("\nprose dialect penalty");
{
  // prior prefers α by 4 over β; the epic tag on α costs 20 stored points
  // (= 5 raw prior points, the same penalty eval_priors.py models) in prose
  const tight: PriorMap = new Map([["σ", [["α", 100], ["β", 96]]]]);
  const parses = [P("α", "N", "masc nom sg", "epic|hs_ou"), P("β", "N", "masc nom sg")];
  is(scoreParse(parses[0], "σ", { prior: tight, genre: "prose" }), 80,
    "prose subtracts 5 raw prior points (20 stored) from a foreign-dialect parse");
  is(rankParses(parses, "σ", { prior: tight, genre: "prose" })[0], 1,
    "penalty flips a close race in prose");
  is(rankParses(parses, "σ", { prior: tight })[0], 0,
    "verse/neutral keeps the prior winner");
  is(rankParses(parses, "σ")[0], 0,
    "no prior + no genre = original order");
}
{
  // stem-type suffix after "|" is not a dialect tag
  const p = P("α", "N", "masc nom sg", "os_h_on");
  is(scoreParse(p, "σ", { prior: new Map([["σ", [["α", 50]]]]), genre: "prose" }), 50,
    "a stem-type-only x field never triggers the penalty");
}

console.log("\nshipped priors data");
{
  const load = (letter: string): Record<string, Array<[string, number]>> =>
    JSON.parse(readFileSync(
      new URL(`../../public/data/priors/${letter}.json`, import.meta.url), "utf8"));
  const q = load("q");
  const e = load("e");
  const d = load("d");
  const t = load("t");
  is(q["θεα"]?.[0]?.[0], "θεά", "θεα: θεά outranks θεάω/θέα in the data");
  is(d["θεα"] === undefined && q["διοσ"] === undefined, true,
    "shards are keyed by beta-code first letter (θεα in q, not d)");
  is(d["διοσ"]?.[0]?.[0], "ζεύσ", "διοσ: Ζεύς outranks Δῖος");
  is(q["θυμω"]?.[0]?.[0], "θυμόσ", "θυμω: θυμός outranks θύμον/θύμος");
  is(t["τε"]?.[0]?.[0], "τε", "τε: particle outranks σύ");
  is(e["ει"]?.[0]?.[0], "εἰ", "ει: εἰ outranks εἰμί");
  is(e["εξ"]?.[0]?.[0], "ἐκ", "ἐξ: ἐκ outranks ἕξ");
  is(load("a")["αλγε"]?.[0]?.[0], "ἄλγοσ",
    "ἀλγε(α): ἄλγος outranks ἀλγέω (elision key, alpha shard)");
  // every list is sorted non-increasing and every score is a positive int
  let badSort = 0, badScore = 0, badTop = 0, surfaces = 0;
  for (const shard of [q, e, d, t]) {
    for (const list of Object.values(shard)) {
      surfaces++;
      for (let i = 1; i < list.length; i++) if (list[i][1] > list[i - 1][1]) badSort++;
      for (const [, s] of list) if (!Number.isInteger(s) || s < 0) badScore++;
      if (!(list[0][1] > 0)) badTop++;
    }
  }
  is(badSort, 0, `all prior lists sorted desc (${surfaces} surfaces sampled)`);
  is(badScore, 0, "all prior scores are non-negative integers");
  is(badTop, 0, "every prior list has a positive top score");
}

console.log(failed ? `\n${failed} FAILED` : "\nall ok");
process.exit(failed ? 1 : 0);
