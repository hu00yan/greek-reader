"""Build secondary public-domain translations for side-by-side comparison (T8).

Adds Samuel Butler's prose Iliad (1898) and Odyssey (1900) from
PerseusDL/canonical-greekLit `-eng4` editions. Butler translates in prose
paragraphs anchored by line milestones (e.g. lines 1–4 under ref "1.1"), so
these files use refs at paragraph starts and the reader looks up the nearest
preceding paragraph for a line. Raw XML is cached in .cache-trans-alt/.

Output: public/data/trans/<workId>--butler.json
  { workId, variant, translator, year, license, source, alignment:"paragraph",
    units:[{ref:"1.1", text:"..."}] }
Usage: python3 pipeline/build_alt_translations.py
"""
from __future__ import annotations

import glob
import json
import os
import re
import subprocess
import sys
import xml.etree.ElementTree as ET

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(REPO, ".cache-trans-alt")
OUT = os.path.join(REPO, "public", "data", "trans")
CAT = os.path.join(REPO, "public", "data", "catalog.json")
NS = {"t": "http://www.tei-c.org/ns/1.0"}
BASE = "https://raw.githubusercontent.com/PerseusDL/canonical-greekLit/master/data/"

WORKS = [
    {
        "workId": "iliad", "variant": "butler", "tlg": "tlg0012", "cts": "tlg0012.tlg001",
        "file": "tlg0012/tlg001/tlg0012.tlg001.perseus-eng4.xml",
        "translator": "Samuel Butler", "year": 1898,
    },
    {
        "workId": "odyssey", "variant": "butler", "tlg": "tlg0012", "cts": "tlg0012.tlg002",
        "file": "tlg0012/tlg002/tlg0012.tlg002.perseus-eng4.xml",
        "translator": "Samuel Butler", "year": 1900,
    },
]


def fetch(rel: str) -> str:
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, os.path.basename(rel))
    if not os.path.exists(path) or os.path.getsize(path) < 1000:
        subprocess.run(["curl", "-fsSL", "--retry", "3", "--max-time", "120",
                        "-o", path, BASE + rel], check=True)
    return path


def text_of(el) -> str:
    return re.sub(r"\s+", " ", "".join(el.itertext())).strip()


def parse_tei(path: str) -> list[dict]:
    root = ET.parse(path).getroot()
    units = []
    for book in root.findall(".//t:div[@subtype='book']", NS):
        bookn = book.get("n") or ""
        for p in book.findall(".//t:p", NS):
            # milestone inside this paragraph (usually the first child)
            ms = p.find("t:milestone[@unit='line']", NS)
            if ms is None:
                continue
            line = ms.get("n") or ""
            text = text_of(p)
            # remove leading line number noise if any (not in itertext)
            if not text:
                continue
            units.append({"ref": f"{bookn}.{line}", "text": text})
    return units


def main() -> None:
    cat = json.load(open(CAT, encoding="utf-8"))
    works = {f"{a['tlg']}--{w['id']}": w for a in cat["authors"] for w in a["works"]}
    for spec in WORKS:
        path = fetch(spec["file"])
        units = parse_tei(path)
        if len(units) < 50:
            print(f"WARNING: {spec['workId']}: only {len(units)} paragraph units")
        payload = {
            "workId": spec["workId"],
            "variant": spec["variant"],
            "translator": spec["translator"],
            "year": spec["year"],
            "license": "Public domain",
            "source": "https://github.com/PerseusDL/canonical-greekLit/blob/master/data/" + spec["file"],
            "alignment": "paragraph",
            "units": units,
        }
        dest = os.path.join(OUT, f"{spec['workId']}--{spec['variant']}.json")
        with open(dest, "w", encoding="utf-8") as fh:
            json.dump(payload, fh, ensure_ascii=False, separators=(",", ":"))
        # register in catalog translations[]
        wk = f"{spec['tlg']}--{spec['workId']}"
        w = works[wk]
        entries = w.get("translations")
        if not entries:
            base = dict(w.get("translation") or {})
            entries = [base] if base else []
        entries = [e for e in entries if e.get("files") != [f"trans/{spec['workId']}--{spec['variant']}.json"]]
        entries.append({
            "translator": spec["translator"], "year": spec["year"],
            "license": "Public domain",
            "files": [f"trans/{spec['workId']}--{spec['variant']}.json"],
            "alignment": "paragraph",
        })
        w["translations"] = entries
        print(f"{spec['workId']}: {len(units)} paragraphs -> {os.path.basename(dest)}")
    json.dump(cat, open(CAT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print("catalog updated with translations[]")


if __name__ == "__main__":
    main()
