"""Data contract tests for public/data/gloss/ (run: python3 pipeline/test_glosses.py).

Pins the shipped two-tier gloss index against its source rules:
  - every entry has a non-empty short gloss g (<= 120 chars: the first sense
    is capped at 72) and a numbered `senses` list whose first text is g;
  - homograph groups keep their accents: θυμός (spirit) and θύμος (thyme),
    θεά (goddess) and θέα (sight) are distinct entries, while the stripped
    key remains a fallback pointing at the primary homograph;
  - no citation debris such as "cf.", "al.", "(lyr)" or empty parens.

The frontend's accent-first lookup is pinned by src/api.ts::loadGloss; this
test guards the JSON contract the lookup depends on.
"""
from __future__ import annotations

import glob
import json
import os
import re
import sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(REPO, "pipeline"))
from betacode import shard_key, strip_accents  # noqa: E402

GLOSS = os.path.join(REPO, "public", "data", "gloss")

failed = 0


def check(cond: bool, name: str) -> None:
    global failed
    if cond:
        print(f"  ok   {name}")
    else:
        failed += 1
        print(f"  FAIL {name}")


def main() -> None:
    shards: dict[str, dict[str, dict]] = {}
    total = 0
    for path in sorted(glob.glob(os.path.join(GLOSS, "*.json"))):
        letter = os.path.basename(path)[0]
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
        shards[letter] = data
        total += len(data)
    q = shards["q"]
    check(total > 90_000, f"gloss index covers the corpus lemmas ({total} keys)")

    print("\nhomograph probes (accent-kept exact keys vs stripped fallback)")
    checks = [
        ("θυμόσ", "θυμός", ("soul", "spirit"), "warty"),
        ("θύμοσ", "θύμος", ("warty excrescence",), ""),
        ("θεά", "θεά", ("goddess",), ""),
        ("θέα", "θέα", ("seeing", "view"), "goddess"),
    ]
    for key, want_u, want_any, forbid in checks:
        e = q.get(key)
        g = (e or {}).get("g", "")
        ok = (
            bool(e)
            and e.get("u") == want_u
            and any(w in g for w in want_any)
            and (not forbid or forbid not in g)
        )
        check(ok, f"{key} -> {want_u} ({g[:50]!r})")
    check(q.get("θυμοσ", {}).get("u") == "θυμός",
          "stripped θυμοσ falls back to θυμός (spirit), not θύμος (thyme)")
    check(q.get("θεα", {}).get("u") == "θεά",
          "stripped θεα falls back to θεά (goddess)")

    print("\nsense structure")
    spirit = q.get("θυμόσ", {})
    senses = spirit.get("senses") or []
    check(bool(senses) and senses[0].get("text") == spirit.get("g"),
          "first sense text equals the short gloss g")
    labels = [s.get("n") for s in senses]
    check(any(n.startswith("I") for n in labels),
          f"numbered senses keep LSJ labels ({labels[:5]})")
    check(any("." in n for n in labels),
          f"level-3 sub-senses are labelled parent.n ({labels[:5]})")

    print("\ncorpus-wide invariants")
    bad = {"u": 0, "g": 0, "g_len": 0, "senses": 0, "senses_first": 0,
           "sense_text": 0, "sense_len": 0, "letter": 0}
    debris = re.compile(
        r"\bcf\.|(?:^|[\s,;])al\.|\(\s*\)|\((?:lyr|Hsch|Sch|anap|troch)\)",
        re.IGNORECASE)
    n_debris = 0
    debris_samples: list[str] = []
    for letter, shard in shards.items():
        for key, entry in shard.items():
            if not entry.get("u"):
                bad["u"] += 1
            g = entry.get("g") or ""
            if not g:
                bad["g"] += 1
            if len(g) > 120:
                bad["g_len"] += 1
            ss = entry.get("senses")
            if not isinstance(ss, list) or not ss:
                bad["senses"] += 1
                continue
            if ss[0].get("text") != g:
                bad["senses_first"] += 1
            for s in ss:
                t = s.get("text") or ""
                if not t or not isinstance(s.get("n"), str):
                    bad["sense_text"] += 1
                if len(t) > 120:
                    bad["sense_len"] += 1
                if debris.search(t):
                    n_debris += 1
                    if len(debris_samples) < 3:
                        debris_samples.append(f"{entry.get('u')}: {t[:70]}")
            if debris.search(g):
                n_debris += 1
                if len(debris_samples) < 3:
                    debris_samples.append(f"{entry.get('u')}: {g[:70]}")
            if shard_key(strip_accents(key)) != letter:
                bad["letter"] += 1
    for name, count in bad.items():
        check(count == 0, f"invariant {name}: {count} violations")
    if n_debris:
        print("        debris samples:", debris_samples)
    check(n_debris == 0, f"no citation debris in glosses ({n_debris} found)")

    print("\nall ok" if not failed else f"\n{failed} FAILED")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
