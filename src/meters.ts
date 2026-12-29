// Metre metadata per work (T6).
// Data: public/data/meters.json
//   { "<tlg>--<workId>": { "default"?: "dactylic hexameter",
//       "sections"?: [{ "from": "1", "to": "99", "meter": "iambic trimeter" }] } }
// Sections cover only passages whose metre is confidently known; a ref with
// no matching section shows no meter label. Lyric metres are flagged so the
// scansion layer can say "not scanned automatically" instead of drawing
// misleading foot pipes.
import { fetchJSON } from "./api";

export interface MeterSection {
  from: string;
  to: string;
  meter: string;
}
interface MeterEntry {
  default?: string;
  sections?: MeterSection[];
}
type MeterFile = Record<string, MeterEntry>;

let data: MeterFile = {};
let loaded = false;

export async function loadMeters(): Promise<void> {
  if (loaded) return;
  loaded = true;
  try {
    const got = await fetchJSON<MeterFile>("data/meters.json");
    if (got && typeof got === "object") data = got;
  } catch {
    data = {};
  }
}

/** Numeric line number for verse refs: plain ("24") or a single book/chunk
 *  prefix ("1.100" in the Antigone edition's parodos chunks). Multi-level
 *  prose refs stay null (no meter sections apply to prose). */
function refNumber(ref: string): number | null {
  if (/^\d+$/.test(ref)) return Number(ref);
  const m = /^\d+\.(\d+)$/.exec(ref);
  return m ? Number(m[1]) : null;
}

/** Meter label for a unit ref, or null when no confident data exists. */
export function meterFor(workKey: string, ref: string): string | null {
  const entry = data[workKey] ?? data[workKey.split("--").pop() ?? ""];
  if (!entry) return null;
  const n = refNumber(ref);
  if (n !== null && entry.sections?.length) {
    for (const sec of entry.sections) {
      const a = refNumber(sec.from);
      const b = refNumber(sec.to);
      if (a !== null && b !== null && n >= a && n <= b) return sec.meter;
    }
    return null;
  }
  return entry.default ?? null;
}

export function isLyricMeter(meter: string | null): boolean {
  return !!meter && /lyric|parodos|kommos|anap|choral/i.test(meter);
}
