"""Build dependency-syntax data from the cached AGDT 2.1 treebank (T4).

Source: PerseusDL/treebank_data v2.1 Greek XML, cached in .cache-treebank/
(CC BY-SA 3.0 US — same license family as the Greek texts; no NC UD data is
used). Each treebank file is matched to a catalog work by its CTS urn first two
components (tlgNNNN.tlgNNN). Words are grouped by their line/section cite ref
and compared with the catalog text unit:
  - treebank punctuation (postag u--------) and empty lexis nodes ([0]) are
    ignored for alignment;
  - a unit is emitted only when normalized token counts match and every
    normalized form matches position by position (strip_accents + drop
    punctuation), so the UI can trust index alignment between text words and
    syntax tokens.
Unmatched lines are dropped (no fuzzy matching in this version).

Output: public/data/syntax/<tlg>--<workId>.json
  { "source": "Ancient Greek Dependency Treebank 2.1",
    "license": "CC BY-SA 3.0 US",
    "units": { "<ref>": { "sid": "sentence-id", "tokens": [
        {"i": 8, "form": "...", "lemma": "...", "upos": "VERB",
         "head": 0, "dep": "PRED"} ] } } }
`i` and `head` are the original treebank sentence word ids; `sid` groups
tokens across lines of the same treebank sentence so the reader can highlight
a dependency subtree that crosses line boundaries.
"""
from __future__ import annotations

import glob
import json
import os
import re
import sys
import xml.etree.ElementTree as ET

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(REPO, "pipeline"))
from betacode import strip_accents  # noqa: E402

TREEBANK = os.path.join(REPO, ".cache-treebank")
TEXTS = os.path.join(REPO, "public", "data", "texts")
CATALOG = os.path.join(REPO, "public", "data", "catalog.json")
OUT = os.path.join(REPO, "public", "data", "syntax")
MIN_UNITS = 15

POS_MAP = {
    "n": "NOUN", "v": "VERB", "a": "ADJ", "d": "ADV", "l": "DET",
    "p": "PRON", "c": "CCONJ", "r": "ADP", "g": "PART", "i": "INTJ",
    "m": "NUM", "u": "PUNCT", "e": "INTJ",
}
NORM_STRIP_RE = re.compile(r"[^\u0370-\u03ff\u1f00-\u1fff]")


def norm_form(form: str) -> str:
    return NORM_STRIP_RE.sub("", strip_accents(form or ""))


def upos_of(postag: str | None) -> str:
    if not postag:
        return "X"
    return POS_MAP.get(postag[0], "X")


def work_units(tlg: str, wid: str) -> dict[str, list[str]]:
    units: dict[str, list[str]] = {}
    for fp in sorted(glob.glob(os.path.join(TEXTS, tlg, f"{wid}-part*.json"))):
        with open(fp, encoding="utf-8") as fh:
            d = json.load(fh)
        for u in d.get("units", []):
            ref = u.get("ref")
            if ref and ref not in units:
                units[ref] = u.get("words") or []
    return units


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    cat = json.load(open(CATALOG, encoding="utf-8"))
    by_urn: dict[str, str] = {}
    for a in cat["authors"]:
        for w in a["works"]:
            urn = (w.get("urn") or "").lower()
            m = re.match(r"urn:cts:greeklit:(tlg\d{4}\.tlg\d{3})", urn)
            if m:
                by_urn[m.group(1)] = f"{a['tlg']}--{w['id']}"

    written = 0
    total_units = total_tokens = 0
    summary = []
    for path in sorted(glob.glob(os.path.join(TREEBANK, "*.xml"))):
        fname = os.path.basename(path)
        m = re.match(r"(tlg\d{4}\.tlg\d{3})\.", fname)
        if not m:
            continue
        urn_key = m.group(1).lower()
        work_key = by_urn.get(urn_key)
        if not work_key:
            continue
        tlg, wid = work_key.split("--")
        text_units = work_units(tlg, wid)
        if not text_units:
            continue
        try:
            root = ET.parse(path).getroot()
        except ET.ParseError:
            continue
        units_out: dict[str, dict] = {}
        for sent in root.iter("sentence"):
            sid = sent.get("id") or ""
            by_ref: dict[str, list[ET.Element]] = {}
            for w in sent.findall("word"):
                postag = w.get("postag") or ""
                form = w.get("form") or ""
                if not form or form == "[0]" or postag.startswith("u"):
                    continue
                cite = w.get("cite") or ""
                ref = cite.rsplit(":", 1)[-1] if ":" in cite else ""
                if not ref:
                    continue
                by_ref.setdefault(ref, []).append(w)
            for ref, words in by_ref.items():
                twords = text_units.get(ref)
                if not twords or ref in units_out:
                    continue
                if len(twords) != len(words):
                    continue
                if any(norm_form(a) != norm_form(b.get("form") or "")
                       for a, b in zip(twords, words)):
                    continue
                tokens = []
                for b in words:
                    wid_attr = b.get("id") or ""
                    head_attr = b.get("head") or ""
                    try:
                        tok_i = int(wid_attr)
                    except ValueError:
                        tok_i = len(tokens) + 1
                    try:
                        head_i = int(head_attr)
                    except ValueError:
                        head_i = 0
                    tokens.append({
                        "i": tok_i,
                        "form": b.get("form") or "",
                        "lemma": b.get("lemma") or "",
                        "upos": upos_of(b.get("postag")),
                        "head": head_i,
                        "dep": b.get("relation") or "",
                    })
                units_out[ref] = {"sid": sid, "tokens": tokens}
                total_tokens += len(tokens)
        if len(units_out) >= MIN_UNITS:
            out = {
                "source": "Ancient Greek Dependency Treebank 2.1",
                "license": "CC BY-SA 3.0 US",
                "units": units_out,
            }
            dest = os.path.join(OUT, f"{work_key}.json")
            payload = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
            try:
                prev = open(dest, encoding="utf-8").read()
            except OSError:
                prev = None
            if prev != payload:
                with open(dest, "w", encoding="utf-8") as fh:
                    fh.write(payload)
                written += 1
            total_units += len(units_out)
            summary.append((work_key, len(units_out), total_tokens))
    print(f"wrote {written} syntax files, {len(summary)} works, {total_units} aligned units, "
          f"{total_tokens} tokens")
    for wk, n, _ in sorted(summary, key=lambda x: -x[1])[:12]:
        print(f"  {wk}: {n} units")


if __name__ == "__main__":
    main()
