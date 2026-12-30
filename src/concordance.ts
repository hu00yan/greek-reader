// Concordance lookup (T3): per-lemma counts and example lines from
// public/data/concord/<xx>.json. Shards are keyed by the first two ASCII
// letters of the Beta-Code transliteration of the accent-stripped lemma
// (same rule as pipeline/build_concordance.py).
import { fetchJSON, stripAccents } from "./api";
import { toBeta } from "./betacode";
import { lemmaKey } from "./parse-rank";

export interface ConcordExample {
  ref: string;
  form: string;
  ctx: string[];
  /** Index of the target word inside ctx (0-based). */
  k?: number;
}
export interface ConcordWork {
  n: number;
  more: boolean;
  ex: ConcordExample[];
}
export interface ConcordEntry {
  total: number;
  works: Record<string, ConcordWork>;
  moreWorks?: boolean;
}

export function concordShardKey(lemma: string): string {
  const beta = toBeta(stripAccents(lemma)).toLowerCase();
  let letters = "";
  for (const ch of beta) if (ch >= "a" && ch <= "z") letters += ch;
  return (letters.slice(0, 2) || "__").padEnd(2, "_");
}

const shardCache = new Map<string, Promise<Record<string, ConcordEntry> | null>>();

function loadShard(key: string): Promise<Record<string, ConcordEntry> | null> {
  let p = shardCache.get(key);
  if (!p) {
    p = fetchJSON<Record<string, ConcordEntry>>(`data/concord/${key}.json`)
      .catch(() => null);
    shardCache.set(key, p);
  }
  return p;
}

/** Concordance entry for a lemma (exact accent-kept key), or null if absent. */
export async function loadConcordance(lemma: string, key: string): Promise<ConcordEntry | null> {
  if (!key) return null;
  const shard = await loadShard(concordShardKey(key));
  if (!shard) return null;
  return shard[key] ?? null;
}

/** Typed / unaccented lemma lookup for the home search: exact accent-kept
 *  key first, then an accent-folded match inside the same shard. */
export async function findConcordance(
  lemma: string,
): Promise<{ key: string; entry: ConcordEntry } | null> {
  const key = lemmaKey(lemma);
  if (!key) return null;
  const shard = await loadShard(concordShardKey(key));
  if (!shard) return null;
  const exact = shard[key];
  if (exact) return { key, entry: exact };
  const folded = stripAccents(key);
  for (const k of Object.keys(shard)) {
    if (stripAccents(k) === folded) return { key: k, entry: shard[k] };
  }
  return null;
}
