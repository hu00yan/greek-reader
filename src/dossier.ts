// Term dossier helpers (T10): translation snippets for in-work occurrences
// and a single-click BYOK usage summary. No batch LLM calls.
import { fetchJSON, loadCatalog } from "./api";
import { callLLM } from "./llm";

interface TransUnit { ref?: string; text?: string; w?: string }
interface TransFile { workId?: string; units?: TransUnit[] }

const transCache = new Map<string, Map<string, string> | null>();

async function loadWorkTrans(workKey: string): Promise<Map<string, string> | null> {
  if (transCache.has(workKey)) return transCache.get(workKey) ?? null;
  const [tlg, workId] = workKey.split("--");
  let map: Map<string, string> | null = null;
  try {
    const cat = await loadCatalog();
    const author = cat.authors.find((a) => a.tlg === tlg);
    const work = author?.works.find((w) => w.id === workId);
    const file = work?.translation?.files?.[0] ?? work?.translations?.[0]?.files?.[0];
    if (file) {
      const data = await fetchJSON<TransFile>(`data/${file}`);
      map = new Map();
      for (const u of data.units ?? []) {
        if (!u.ref) continue;
        const text = typeof u.text === "string" ? u.text
          : typeof u.w === "string" ? u.w : "";
        if (text) map.set(u.ref, text);
      }
    }
  } catch {
    map = null;
  }
  transCache.set(workKey, map);
  return map;
}

function refNums(ref: string): number[] | null {
  if (!/^\d+(?:\.\d+)*$/.test(ref)) return null;
  return ref.split(".").map(Number);
}

/** English translation line for a ref in the current work, if available.
 *  Falls back to the nearest preceding paragraph anchor (translations are
 *  often chunked every 5 lines) within the same book/section. */
export async function translationSnippet(workKey: string, ref: string): Promise<string | null> {
  const map = await loadWorkTrans(workKey);
  if (!map) return null;
  const exact = map.get(ref);
  if (exact) return exact;
  const cur = refNums(ref);
  if (!cur) return null;
  let bestKey = "";
  let bestNums: number[] | null = null;
  for (const k of map.keys()) {
    const nums = refNums(k);
    if (!nums || nums.length !== cur.length) continue;
    if (nums.slice(0, -1).join(".") !== cur.slice(0, -1).join(".")) continue;
    const gap = cur[cur.length - 1] - nums[nums.length - 1];
    if (gap < 0 || gap > 10) continue;
    if (!bestNums || nums[nums.length - 1] > bestNums[bestNums.length - 1]) {
      bestNums = nums;
      bestKey = k;
    }
  }
  return bestKey ? map.get(bestKey) ?? null : null;
}

/** Single-click BYOK summary of how a lemma is used in this work. */
export async function summarizeWordInWork(
  workKey: string, lemma: string, gloss: string,
  count: number, examples: string[],
): Promise<string> {
  const cacheKey = `greek-reader.dossier.${workKey}.${lemma}`;
  try {
    const hit = localStorage.getItem(cacheKey);
    if (hit) return hit;
  } catch { /* ignore */ }
  const user = [
    `Work: ${workKey}`,
    `Lemma: ${lemma}`,
    gloss ? `LSJ gloss: ${gloss}` : "",
    `Indexed occurrences in this work: ${count}`,
    examples.length
      ? `Indexed example lines:\n${examples.join("\n")}`
      : "No example lines are indexed for this work.",
    "",
    "Write a short (3–5 sentence) study note on how this word is used in this work. " +
    "Ground every claim in the supplied examples and gloss; if the evidence is too " +
    "thin for a claim, say so explicitly. Do not invent citations or line numbers.",
  ].filter(Boolean).join("\n");
  const out = await callLLM({
    system: "You are a careful Greek reading assistant. Answer in English, concise, evidence-grounded, and flag uncertainty.",
    user,
  });
  const text = out.trim();
  if (text) {
    try { localStorage.setItem(cacheKey, text); } catch { /* ignore */ }
  }
  return text;
}
