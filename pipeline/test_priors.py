"""Data contract tests for public/data/priors/ (run: python3 pipeline/test_priors.py).

These pin the *shipped JSON* against public/data/morph/: a prior entry must
exist for every ambiguous surface, list exactly its candidate lemmas, be
sorted, and resolve the visible bug reports (θεά, Διός, θυμῷ, τε, εἰ, ἐξ).
pipeline/build_priors.py is the only writer; tests/unit/parse-rank.test.ts
pins the frontend ranking over the same data.
"""
from __future__ import annotations

import glob
import json
import os
import sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(REPO, "pipeline"))
from build_priors import lemma_key, surface_key  # noqa: E402

PRIORS = os.path.join(REPO, "public", "data", "priors")
MORPH = os.path.join(REPO, "public", "data", "morph")

failed = 0


def check(cond: bool, name: str) -> None:
    global failed
    if cond:
        print(f"  ok   {name}")
    else:
        failed += 1
        print(f"  FAIL {name}")


def main() -> None:
    priors: dict[str, list] = {}
    for path in glob.glob(os.path.join(PRIORS, "*.json")):
        with open(path, encoding="utf-8") as fh:
            priors.update(json.load(fh))

    check(len(priors) > 10_000, f"priors cover ambiguous surfaces ({len(priors)})")

    # probes for the reported failures (surface -> expected top lemma key)
    probes = {
        "θεα": "θεά",
        "διοσ": "ζεύσ",
        "θυμω": "θυμόσ",
        "τε": "τε",
        "αλλ": "ἀλλά",
        "ει": "εἰ",
        "εξ": "ἐκ",
        "αλγε": "ἄλγοσ",   # ἀλλ' style elision: apostrophe dropped from the key
    }
    for surface, want in probes.items():
        got = priors.get(surface)
        check(bool(got) and got[0][0] == want,
              f"{surface} -> {want} (got {got[0] if got else None})")

    # invariants over the whole morph index: candidate lists are merged by
    # surface_key (apostrophe variants collapse exactly as load_morph does)
    morph_keys: dict[str, list[str]] = {}
    for path in glob.glob(os.path.join(MORPH, "*.json")):
        with open(path, encoding="utf-8") as fh:
            shard = json.load(fh)
        for raw_surface, parses in shard.items():
            keys = morph_keys.setdefault(surface_key(raw_surface), [])
            for p in parses:
                k = lemma_key(p.get("l") or "")
                if k and k not in keys:
                    keys.append(k)
    n_amb = n_missing = n_mismatch = n_unsorted = n_badscore = 0
    for surface, keys in morph_keys.items():
        if len(keys) < 2:
            continue
        n_amb += 1
        entry = priors.get(surface)
        if entry is None:
            n_missing += 1
            continue
        listed = [l for l, _s in entry]
        if set(listed) != set(keys):
            n_mismatch += 1
        for i in range(1, len(entry)):
            if entry[i][1] > entry[i - 1][1]:
                n_unsorted += 1
        for _l, s in entry:
            if not isinstance(s, int) or s < 0:
                n_badscore += 1
    print(f"  ambiguous surfaces in morph: {n_amb}")
    check(n_missing == 0, f"every ambiguous surface has a prior entry (missing {n_missing})")
    check(n_mismatch == 0, f"entries list exactly the candidate lemmas (mismatch {n_mismatch})")
    check(n_unsorted == 0, f"every list is sorted by score desc (bad {n_unsorted})")
    check(n_badscore == 0, f"every score is a non-negative int (bad {n_badscore})")

    print("\nall ok" if not failed else f"\n{failed} FAILED")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
