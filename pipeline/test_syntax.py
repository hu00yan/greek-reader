"""Schema + alignment checks for public/data/syntax/ (T4).

Run: python3 pipeline/test_syntax.py
"""
from __future__ import annotations

import glob
import json
import os
import re
import sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(REPO, "pipeline"))
from betacode import strip_accents  # noqa: E402

SYNTAX = os.path.join(REPO, "public", "data", "syntax")
TEXTS = os.path.join(REPO, "public", "data", "texts")


def norm(s: str) -> str:
    return re.sub(r"[^\u0370-\u03ff\u1f00-\u1fff]", "", strip_accents(s))


def main() -> int:
    files = glob.glob(os.path.join(SYNTAX, "*.json"))
    assert len(files) >= 8, f"expected syntax files, got {len(files)}"
    names = {os.path.basename(f) for f in files}
    assert "tlg0011--antigone.json" in names, "Antigone syntax missing"
    for fp in files:
        d = json.load(open(fp, encoding="utf-8"))
        assert d["source"].startswith("Ancient Greek Dependency Treebank")
        assert "CC BY-SA" in d["license"]
        assert d["units"], fp
        for ref, unit in d["units"].items():
            assert unit.get("sid"), (fp, ref)
            toks = unit["tokens"]
            assert toks, (fp, ref)
            for t in toks:
                for k in ("i", "form", "lemma", "upos", "head", "dep"):
                    assert k in t, (fp, ref, k)
                assert isinstance(t["i"], int) and isinstance(t["head"], int)
    # every emitted unit in every work must match the Greek text position-wise
    text_cache: dict[tuple[str, str], dict[str, list[str]]] = {}
    checked = 0

    def units_for(wk: str) -> dict[str, list[str]]:
        tlg, wid = wk.split("--")
        if (tlg, wid) not in text_cache:
            out: dict[str, list[str]] = {}
            for tp in glob.glob(os.path.join(TEXTS, tlg, f"{wid}-part*.json")):
                d = json.load(open(tp, encoding="utf-8"))
                for u in d.get("units", []):
                    if u.get("ref") and u["ref"] not in out:
                        out[u["ref"]] = u.get("words") or []
            text_cache[(tlg, wid)] = out
        return text_cache[(tlg, wid)]

    for fp in files:
        wk = os.path.basename(fp)[:-5]
        d = json.load(open(fp, encoding="utf-8"))
        tu = units_for(wk)
        for ref, unit in d["units"].items():
            words = tu.get(ref)
            assert words is not None, f"{wk} {ref}: ref missing from text"
            toks = unit["tokens"]
            assert len(toks) == len(words), f"{wk} {ref}: token count mismatch"
            assert all(norm(a) == norm(b["form"]) for a, b in zip(words, toks)), (
                f"{wk} {ref}: form mismatch")
            checked += 1

    # Antigone 1-3 align with the text and carry pred/obj/subj relations
    ant = json.load(open(os.path.join(SYNTAX, "tlg0011--antigone.json"), encoding="utf-8"))
    text = json.load(open(os.path.join(TEXTS, "tlg0011", "antigone-part01.json"), encoding="utf-8"))
    units = {u["ref"]: u["words"] for u in text["units"]}
    for ref in ("1", "2", "3"):
        assert ref in ant["units"], f"Antigone {ref} not aligned"
        toks = ant["units"][ref]["tokens"]
        words = units[ref]
        assert len(toks) == len(words), ref
        assert all(norm(a) == norm(b["form"]) for a, b in zip(words, toks)), ref
    deps = {t["dep"] for u in ant["units"].values() for t in u["tokens"]}
    assert {"PRED", "SBJ", "OBJ"} <= deps, f"missing core relations: {deps}"
    print(f"ok: {len(files)} syntax works, {checked} aligned units verified position-wise, core relations present")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
