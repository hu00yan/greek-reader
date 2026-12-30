// Unit tests for the Morpheus code explanations used in parse cards, the
// word panel and the Grammar ? legend. DOM-free: morph-help.ts imports only
// the Parse type.
//
//   esbuild tests/unit/morph-help.test.ts --bundle --platform=node --format=esm | node
import { explainCodes, explainParse, explainToken, featsTitle } from "../../src/morph-help";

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

console.log("explainToken");
is(explainToken("N"), "noun", "POS code");
is(explainToken("acc"), "accusative", "case code");
is(explainToken("nom/voc/acc"), "nominative/vocative/accusative", "slash alternatives");
is(explainToken("is_ews"), "3rd-declension i-stem (-ις, -εως)", "stem code");
is(explainToken("epic"), "epic dialect", "dialect code");
is(explainToken("unknown_code_xyz"), undefined, "unknown token stays undefined");

console.log("explainCodes");
is(explainCodes("N · fem acc sg · is_ews"),
  "noun · feminine · accusative · singular · 3rd-declension i-stem (-ις, -εως)",
  "parse card feats string");
is(explainCodes("w_stem,reg_conj"),
  "ω-conjugation (thematic) stem · regular conjugation",
  "comma-joined x token");
is(explainCodes("epic doric ionic aeolic"),
  "epic dialect · Doric dialect · Ionic dialect · Aeolic dialect",
  "dialect list deduped");
is(explainCodes("N N"), "noun", "duplicate expansions kept once");
is(explainCodes("mystery"), "", "unknown only yields empty expansion");

console.log("featsTitle / explainParse");
is(featsTitle("V · pres ind act 3rd sg"),
  "V · pres ind act 3rd sg — verb · present · indicative · active · 3rd person · singular",
  "tooltip keeps raw text and adds expansion");
is(explainParse({ l: "μῆνις", p: "N", f: "fem acc sg", x: "is_ews" }),
  "noun · feminine · accusative · singular · 3rd-declension i-stem (-ις, -εως)",
  "explainParse joins p/f/x");

console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
