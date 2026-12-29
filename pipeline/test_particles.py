"""Schema and corpus-ref checks for public/data/particles.json (T5).

Run: python3 pipeline/test_particles.py
Every particle has functions with non-empty label/gloss/note, and every
exampleRef points to a real unit + token matching that particle surface.
"""
from __future__ import annotations

import glob
import json
import os
import sys
import unicodedata

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PATH = os.path.join(REPO, "public", "data", "particles.json")


def norm(w: str) -> str:
    d = unicodedata.normalize("NFD", w.lower())
    s = "".join(c for c in d if not unicodedata.combining(c)).replace("ς", "σ")
    return "".join(c for c in s if "α" <= c <= "ω")


def main() -> int:
    data = json.load(open(PATH, encoding="utf-8"))
    assert isinstance(data, list) and len(data) >= 30, "need 30-40 particles"
    keys: set[str] = set()
    for p in data:
        assert p["form"] and p["lemma"] and p["pos"], p
        assert isinstance(p["functions"], list) and p["functions"], p["form"]
        for fn in p["functions"]:
            assert fn.get("label") and fn.get("gloss") and fn.get("note"), p["form"]
        assert isinstance(p["combos"], list)
        assert isinstance(p["exampleRefs"], list) and p["exampleRefs"], p["form"]
        own: set[str] = set()
        for m in [p["form"], *p.get("match", [])]:
            k = norm(m)
            if not k or k in own:
                continue
            own.add(k)
            assert k not in keys, f"duplicate match key {k}"
            keys.add(k)

    # verify every example ref exists in its work and matches the particle
    by_work: dict[str, list[dict]] = {}
    cache: dict[str, list[dict]] = {}
    for p in data:
        for ex in p["exampleRefs"]:
            tlg, wid = ex["work"].split("--")
            if ex["work"] not in cache:
                units = []
                for fp in sorted(glob.glob(os.path.join(
                        REPO, "public", "data", "texts", tlg, f"{wid}-part*.json"))):
                    units.extend(json.load(open(fp, encoding="utf-8")).get("units", []))
                cache[ex["work"]] = units
            units = cache[ex["work"]]
            same = [u for u in units if u.get("ref") == ex["ref"]]
            assert same, f"{p['form']}: ref {ex} not found"
            want = norm(ex.get("form") or p["form"])
            forms = {norm(w) for u in same for w in u.get("words", [])}
            assert want in forms, f"{p['form']}: form {want} absent at {ex}"
    print(f"ok: {len(data)} particles, {sum(len(p['exampleRefs']) for p in data)} example refs verified")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
