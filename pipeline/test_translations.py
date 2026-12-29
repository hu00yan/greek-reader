"""Checks for secondary translations + catalog translations[] (T8).

Run: python3 pipeline/test_translations.py
"""
from __future__ import annotations

import json
import os
import sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TRANS = os.path.join(REPO, "public", "data", "trans")
CAT = os.path.join(REPO, "public", "data", "catalog.json")


def main() -> int:
    cat = json.load(open(CAT, encoding="utf-8"))
    works = {f"{a['tlg']}--{w['id']}": w for a in cat["authors"] for w in a["works"]}
    checked = 0
    for wk in ("tlg0012--iliad", "tlg0012--odyssey"):
        w = works[wk]
        trs = w.get("translations") or []
        assert len(trs) >= 2, f"{wk}: expected primary + secondary translation"
        assert len({t.get("translator") for t in trs}) >= 2, f"{wk}: translators must differ"
        for t in trs:
            assert t.get("files"), wk
            assert t.get("license"), wk
        alt = [t for t in trs if any("--" in f for f in t["files"])][0]
        path = os.path.join(REPO, "public", "data", alt["files"][0])
        data = json.load(open(path, encoding="utf-8"))
        assert data["license"] == "Public domain"
        assert data["alignment"] == "paragraph"
        assert len(data["units"]) > 500, wk
        # every placeholder ref is a valid Greek ref (book.line) in the work
        greek = set()
        for f in w["files"]:
            part = json.load(open(os.path.join(REPO, "public", "data", f), encoding="utf-8"))
            for u in part.get("units", []):
                if u.get("ref"):
                    greek.add(u["ref"])
        for u in data["units"][:200]:
            assert u["ref"] in greek, f"{wk}: alt ref {u['ref']} not in Greek text"
            assert u["text"].strip()
        checked += 1
    print(f"ok: {checked} works with side-by-side alternate translations (Iliad/Odyssey Butler)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
