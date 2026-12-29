"""Data contract + acceptance checks for public/data/concord/ (T3).

Run: python3 pipeline/test_concordance.py
"""
from __future__ import annotations

import glob
import json
import os
import sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(REPO, "pipeline"))
from betacode import strip_accents  # noqa: E402
from build_concordance import concord_shard  # noqa: E402


def load_entry(lemma: str):
    shard = concord_shard(lemma)
    path = os.path.join(REPO, "public", "data", "concord", f"{shard}.json")
    with open(path, encoding="utf-8") as fh:
        return json.load(fh).get(lemma)


def unit_words(tlg: str, wid: str, ref: str):
    for fp in glob.glob(os.path.join(REPO, "public", "data", "texts", tlg, f"{wid}-part*.json")):
        d = json.load(open(fp, encoding="utf-8"))
        for u in d.get("units", []):
            if u.get("ref") == ref:
                return u.get("words", [])
    return None


def main() -> int:
    files = glob.glob(os.path.join(REPO, "public", "data", "concord", "*.json"))
    assert len(files) > 200, f"expected many shards, got {len(files)}"
    total_size = sum(os.path.getsize(f) for f in files)
    assert total_size < 32 * 1024 * 1024, f"concord too large: {total_size/1e6:.1f} MB"

    # δεινός in Antigone: count and example ref
    deinos = load_entry("δεινόσ")
    assert deinos and deinos["total"] >= 1000, "δεινός missing/too rare"
    ant = deinos["works"].get("tlg0011--antigone")
    # 14 after the AGDT treebank lemma override (one aligned token whose prior
    # top-1 had drifted; previously 13). Treebank lines are authoritative.
    assert ant and ant["n"] == 14, f"Antigone δεινός count expected 14, got {ant}"
    assert ant["ex"], "Antigone δεινός needs an example"
    ex = ant["ex"][0]
    words = unit_words("tlg0011", "antigone", ex["ref"])
    assert words is not None and ex["ctx"][ex["k"]] == ex["form"], ex
    assert ex["form"] in words, ex

    # Iliad 1.1 μῆνις at least one hit
    menis = load_entry("μῆνισ")
    assert menis, "μῆνις missing"
    iliad = menis["works"].get("tlg0012--iliad")
    assert iliad and iliad["n"] >= 1 and any(e["ref"] == "1.1" for e in iliad["ex"]), iliad

    # every example's ctx holds the target form and ref is non-empty
    n_ex = 0
    for fp in files:
        shard = json.load(open(fp, encoding="utf-8"))
        for lemma, entry in shard.items():
            assert entry["total"] >= 1 and entry["works"], lemma
            for wk, w in entry["works"].items():
                assert "--" in wk and w["n"] >= 1, (lemma, wk)
                for e in w["ex"]:
                    n_ex += 1
                    assert e["ref"] and 0 <= e.get("k", -1) < len(e["ctx"]), (lemma, e)
                    assert e["ctx"][e["k"]] == e["form"], (lemma, e)
    print(f"ok: {len(files)} shards, {total_size/1e6:.1f} MB, Antigone δεινός ×{ant['n']}, "
          f"Iliad 1.1 μῆνις hit, {n_ex} examples verified")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
