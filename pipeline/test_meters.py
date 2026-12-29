"""Schema/coverage checks for public/data/meters.json (T6).

Run: python3 pipeline/test_meters.py
"""
from __future__ import annotations

import json
import os
import sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PATH = os.path.join(REPO, "public", "data", "meters.json")


def main() -> int:
    d = json.load(open(PATH, encoding="utf-8"))
    assert isinstance(d, dict) and len(d) >= 8, "expected the major works covered"
    for key, entry in d.items():
        assert "--" in key, f"work key must be tlg--id: {key}"
        assert set(entry) <= {"default", "sections"}, key
        last_to = 0
        for sec in entry.get("sections", []):
            a, b = int(sec["from"]), int(sec["to"])
            assert a <= b, f"{key}: bad range {sec}"
            assert a > last_to, f"{key}: overlapping sections at {sec}"
            last_to = b
            assert sec["meter"], key
    ant = d["tlg0011--antigone"]["sections"]
    def meter_at(n: int) -> str | None:
        for sec in ant:
            if int(sec["from"]) <= n <= int(sec["to"]):
                return sec["meter"]
        return None
    assert meter_at(1) == "iambic trimeter"
    assert meter_at(10) == "iambic trimeter"
    assert "lyric" in (meter_at(100) or "")
    assert "lyric" in (meter_at(140) or "")
    assert d["tlg0012--iliad"]["default"] == "dactylic hexameter"
    assert d["tlg0012--odyssey"]["default"] == "dactylic hexameter"
    print(f"ok: {len(d)} works; Antigone 1-10 trimeter, parodos lyric")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
