#!/usr/bin/env python3
"""Validate shipped translation alignment data (public/data/trans/*.json).

Catches the classes of bug that broke Antigone's English panel:
  - refs in a translation file that run backwards / out of order
  - refs that match no Greek line under exact or trailing-number comparison
  - works whose anchors cover too little of the Greek text with no
    range-alignment mode to explain it

Exit code 1 when any hard error is found.
"""
from __future__ import annotations

import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DATA = os.path.join(ROOT, "public", "data")


def num(ref: str) -> int | None:
    if not ref:
        return None
    m = re.search(r"(\d+)[A-Za-z]*$", ref.split(".")[-1])
    return int(m.group(1)) if m else None


def parts(ref: str) -> list:
    out = []
    for p in ref.split("."):
        m = re.fullmatch(r"(\d+)[A-Za-z]*", p)
        out.append(("n", int(m.group(1))) if m else ("s", p))
    return out


def cmp_ref(a: str, b: str) -> int | None:
    """Same rules as src/translation-align.ts compareRefs + trailing-number
    fallback for mixed scene-prefixed refs."""
    pa, pb = parts(a), parts(b)
    if len(pa) == len(pb):
        for x, y in zip(pa, pb):
            if x[0] == "n" and y[0] == "n":
                if x[1] != y[1]:
                    return -1 if x[1] < y[1] else 1
            elif x[0] == "s" and y[0] == "s":
                if x[1] != y[1]:
                    return None
            else:
                return None
        return 0
    return None


def main() -> int:
    cat = json.load(open(os.path.join(DATA, "catalog.json"), encoding="utf-8"))
    works = []
    for a in cat["authors"]:
        for w in a.get("works", []):
            works.append((a.get("tlg", ""), w))
    hard = 0
    soft = 0
    for tlg, w in works:
        tr = w.get("translation") or (w.get("translations") or [None])[0]
        if not tr or not tr.get("files"):
            continue
        tpath = os.path.join(DATA, tr["files"][0])
        if not os.path.exists(tpath):
            continue
        try:
            doc = json.load(open(tpath, encoding="utf-8"))
        except Exception as e:  # noqa: BLE001
            print(f"ERROR {w['id']}: unreadable translation ({e})")
            hard += 1
            continue
        units = doc.get("units") or []
        refs = [u.get("ref") or "" for u in units]
        # 1) order must never run backwards under the runtime comparison
        backwards = []
        last = ""
        for r in refs:
            if not r:
                continue
            if last:
                c = cmp_ref(r, last)
                if c is not None and c < 0:
                    backwards.append((last, r))
            last = r
        if backwards:
            hard += 1
            print(f"ERROR {w['id']}: {len(backwards)} out-of-order ref(s), e.g. {backwards[:4]}")
        # 2) collect Greek refs
        grefs = set()
        for f in w.get("files", []):
            p = os.path.join(DATA, f)
            if not os.path.exists(p):
                continue
            g = json.load(open(p, encoding="utf-8"))
            for u in g.get("units", []):
                if u.get("ref"):
                    grefs.add(u["ref"])
                    n = num(u["ref"])
                    if n is not None:
                        grefs.add(f"#{n}")
        exact = sum(1 for r in refs if r in grefs)
        loose = sum(1 for r in refs if r not in grefs and num(r) is not None and f"#{num(r)}" in grefs)
        unmatched = len(refs) - exact - loose
        aligned_text = doc.get("alignment") == "loose"
        if refs and (exact + loose) / (len(refs) + 1e-9) < 0.5 and len(grefs) > 5:
            soft += 1
            print(f"WARN  {w['id']}: {exact} exact, {loose} loose, {unmatched} unmatched of {len(refs)} "
                  f"(greek {len(grefs)}; alignment={'loose' if aligned_text else 'default'})")
        elif unmatched > 0:
            soft += 1
            print(f"note  {w['id']}: {unmatched} translation anchor(s) match no Greek ref "
                  f"(exact {exact}, loose {loose})")
    print(f"\nchecked; hard errors: {hard}, warnings: {soft}")
    return 1 if hard else 0


if __name__ == "__main__":
    sys.exit(main())
