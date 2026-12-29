"""Evidence checks for public/data/work-cards/ (T7).

Run: python3 pipeline/test_workcards.py
Beyond schema, this verifies structured facts without human review:
  - work keys exist in catalog.json and sources carry the catalog CTS urn;
  - every keyTerms lemma occurs in the work's own Greek text (accent-folded
    lemma mapping from priors/morph, same mapper as the concordance);
  - every keyTerms lemma resolves to a shipped LSJ gloss entry;
  - every character is attested either in the work's shipped English
    translation (name or alias) or, when a `greek` lemma is given, in the
    work's mapped Greek lemmas.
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
from build_priors import lemma_key  # noqa: E402

DIR = os.path.join(REPO, "public", "data", "work-cards")
TEXTS = os.path.join(REPO, "public", "data", "texts")
MORPH = os.path.join(REPO, "public", "data", "morph")
PRIORS = os.path.join(REPO, "public", "data", "priors")


def load_maps():
    morph, priors = {}, {}
    for p in glob.glob(os.path.join(MORPH, "*.json")):
        morph.update(json.load(open(p, encoding="utf-8")))
    for p in glob.glob(os.path.join(PRIORS, "*.json")):
        priors.update(json.load(open(p, encoding="utf-8")))
    return morph, priors


def main() -> int:
    cat = json.load(open(os.path.join(REPO, "public", "data", "catalog.json"), encoding="utf-8"))
    works = {f"{a['tlg']}--{w['id']}": w for a in cat["authors"] for w in a["works"]}
    files = sorted(glob.glob(os.path.join(DIR, "*.json")))
    assert len(files) >= 20, f"expected >=20 work cards, got {len(files)}"
    required = {"summary", "date", "occasion", "genre", "setting",
                "characters", "keyTerms", "sources", "reviewed"}
    morph, priors = load_maps()
    gloss_cache: dict[str, dict] = {}
    work_lemma_cache: dict[str, set[str]] = {}

    def surface_key(form: str) -> str:
        return strip_accents(form).replace("'", "").replace("\u2019", "").replace("\u02bc", "")

    def map_token(form: str) -> str | None:
        a = priors.get(surface_key(form))
        if a:
            return a[0][0]
        parses = morph.get(strip_accents(form)) or []
        ls = {lemma_key(p.get("l") or "") for p in parses if p.get("l")}
        ls.discard("")
        return next(iter(ls)) if len(ls) == 1 else None

    def work_lemmas(wk: str) -> set[str]:
        if wk in work_lemma_cache:
            return work_lemma_cache[wk]
        tlg, wid = wk.split("--")
        out: set[str] = set()
        for fp in glob.glob(os.path.join(TEXTS, tlg, f"{wid}-part*.json")):
            d = json.load(open(fp, encoding="utf-8"))
            for u in d.get("units", []):
                for w in u.get("words", []):
                    l = map_token(w)
                    if l:
                        out.add(strip_accents(l))
        work_lemma_cache[wk] = out
        return out

    def has_gloss(lemma: str) -> bool:
        sk = strip_accents(lemma)
        letter = shard_key(sk)
        if not letter:
            return False
        if letter not in gloss_cache:
            gloss_cache[letter] = json.load(open(os.path.join(
                REPO, "public", "data", "gloss", f"{letter}.json"), encoding="utf-8"))
        shard = gloss_cache[letter]
        return lemma_key(lemma) in shard or sk in shard

    trans_cache: dict[str, str] = {}

    def english_text(wk: str) -> str:
        if wk in trans_cache:
            return trans_cache[wk]
        w = works[wk]
        files_tr = (w.get("translation") or {}).get("files") or []
        blob = []
        for f in files_tr:
            try:
                d = json.load(open(os.path.join(REPO, "public", "data", f), encoding="utf-8"))
                for u in d.get("units", []):
                    blob.append(str(u.get("text") or u.get("w") or ""))
            except (OSError, ValueError):
                pass
        trans_cache[wk] = " ".join(blob).lower()
        return trans_cache[wk]

    for fp in files:
        key = os.path.basename(fp)[:-5]
        assert key in works, f"{key} not in catalog"
        card = json.load(open(fp, encoding="utf-8"))
        missing = required - set(card)
        assert not missing, f"{key}: missing {missing}"
        assert len(card["summary"]) >= 80, f"{key}: summary too short"
        assert len(card["sources"]) >= 1, key
        assert isinstance(card["reviewed"], bool), key
        urn = works[key].get("urn") or ""
        assert any(urn in s for s in card["sources"]), f"{key}: sources lack catalog urn {urn}"
        assert card["keyTerms"], key
        present = work_lemmas(key)
        for t in card["keyTerms"]:
            assert t.get("lemma") and t.get("note"), f"{key}: bad keyTerm {t}"
            assert has_gloss(t["lemma"]), f"{key}: keyTerm {t['lemma']} missing from gloss index"
            assert strip_accents(lemma_key(t["lemma"])) in present, (
                f"{key}: keyTerm {t['lemma']} does not occur in the work's Greek text")
        eng = english_text(key)
        for c in card["characters"]:
            assert c.get("name") and c.get("note"), f"{key}: bad character {c}"
            names = [c["name"], *c.get("aliases", [])]
            ok_eng = bool(eng) and any(
                re.search(r"\b" + re.escape(n.lower()) + r"\b", eng) for n in names)
            ok_greek = False
            gk = c.get("greek")
            if gk:
                ok_greek = strip_accents(lemma_key(gk)) in present
            assert ok_eng or ok_greek, (
                f"{key}: character {c['name']} not attested in translation or Greek text")
    print(f"ok: {len(files)} work cards; schema, URNs, keyTerms attested in each work + gloss lookup, characters attested (translation/Greek)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
