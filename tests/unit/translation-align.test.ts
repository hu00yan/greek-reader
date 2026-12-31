// Unit tests for translation block alignment (range-anchored vs line-aligned).
import {
  alignTranslationBlocks, blockRefLabel, compareRefs,
} from "../../src/translation-align";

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

console.log("compareRefs");
is(compareRefs("1", "5"), -1, "plain line numbers compare");
is(compareRefs("1.10", "1.2"), 1, "book.line compares numerically, not lexically");
is(compareRefs("1.1.1", "1.1.2"), -1, "three-part prose refs");
is(compareRefs("steph.17", "steph.18"), -1, "prefixed Stephanus refs");
is(compareRefs("steph.17.2", "steph.17.10"), -1, "sections under a Stephanus page");
is(compareRefs("steph.Cleomenes.1.1", "steph.Tiberius.1.1"), null,
  "different name prefixes are not comparable");
is(compareRefs("1.2", "1.2.3"), null, "different shapes are not comparable");

console.log("alignTranslationBlocks — line-aligned work");
const line = alignTranslationBlocks(
  [{ ref: "1.1" }, { ref: "1.2" }, { ref: "1.3" }],
  ["1.1", "1.2", "1.3"],
  3,
);
is(line.rangeMode, false, "full 1:1 coverage is not range mode");
is(line.blocks, [
  { trIndex: 0, greekIndices: [0] },
  { trIndex: 1, greekIndices: [1] },
  { trIndex: 2, greekIndices: [2] },
], "one block per aligned line");

console.log("alignTranslationBlocks — range-anchored work (Clouds shape)");
const clouds = alignTranslationBlocks(
  Array.from({ length: 12 }, (_, i) => ({ ref: String(i + 1) })),
  ["1", "5", "10"],
  12,
);
is(clouds.rangeMode, true, "sparse translation anchors trigger range mode");
is(clouds.blocks, [
  { trIndex: 0, greekIndices: [0, 1, 2, 3] },
  { trIndex: 1, greekIndices: [4, 5, 6, 7, 8] },
  { trIndex: 2, greekIndices: [9, 10, 11] },
], "each Greek line maps to its covering English block");

console.log("alignTranslationBlocks — repeated refs (Ion shape)");
const ion = alignTranslationBlocks(
  [{ ref: "steph.530", occurrence: 0 }, { ref: "steph.530", occurrence: 1 }],
  ["steph.530", "steph.530"],
  2,
);
is(ion.blocks, [
  { trIndex: 0, greekIndices: [0] },
  { trIndex: 1, greekIndices: [1] },
], "occurrence index picks the matching duplicate ref");

console.log("alignTranslationBlocks — missing unit in exact mode");
const gap = alignTranslationBlocks(
  [{ ref: "1.1" }, { ref: "1.2" }, { ref: "1.3" }],
  ["1.1", "1.3"],
  3,
);
is(gap.blocks[1], { trIndex: -1, greekIndices: [1] },
  "unaligned line stays a placeholder instead of borrowing a neighbour");

console.log("alignTranslationBlocks — mostly line-aligned with omitted lines");
const omitted = alignTranslationBlocks(
  Array.from({ length: 30 }, (_, i) => ({ ref: String(i + 1) })),
  Array.from({ length: 21 }, (_, i) => String(i + 1)),
  30,
);
is(omitted.rangeMode, false, "70% coverage stays line-aligned, not range mode");
is(omitted.blocks[25], { trIndex: -1, greekIndices: [25] },
  "line missing from a line-aligned translation keeps its placeholder");

console.log("alignTranslationBlocks — scene-prefixed anchors (Antigone shape)");
const antigone = alignTranslationBlocks(
  Array.from({ length: 20 }, (_, i) => ({ ref: String(i + 1) })),
  ["1", "1.5", "2.10", "2.15"],
  20,
);
is(antigone.rangeMode, true, "sparse scene-prefixed anchors trigger range mode");
is(antigone.blocks.map((b) => b.greekIndices.length), [4, 5, 5, 6],
  "scene-prefixed anchors cover the plain Greek line numbers under each scene anchor");

console.log("blockRefLabel");
is(blockRefLabel(["1", "2", "4"]), "1–4", "range label spans first to last");
is(blockRefLabel(["1.2"]), "1.2", "single ref");
is(blockRefLabel(["5", "5"]), "5", "same ref collapses");
is(blockRefLabel([undefined]), "", "no refs");

console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
