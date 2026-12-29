"""Schema + coverage checks for public/data/work-cards/ (T7).

Run: python3 pipeline/test_workcards.py
"""
from __future__ import annotations

import glob
import json
import os
import sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(REPO, "pipeline"))
from betacode import shard_key, strip_accents  # noqa: E402
from build_priors import lemma_key  # noqa: E402

DIR = os.path.join(REPO, "public", "data", "work-cards")


def main() -> int:
    cat = json.load(open(os.path.join(REPO, "public", "data", "catalog.json"), encoding="utf-8"))
    works = {f"{a['tlg']}--{w['id']}" for a in cat["authors"] for w in a["works"]}
    files = sorted(glob.glob(os.path.join(DIR, "*.json")))
    assert len(files) >= 20, f"expected >=20 work cards, got {len(files)}"
    required = {"summary", "date", "occasion", "genre", "setting",
                "characters", "keyTerms", "sources", "reviewed"}
    gloss_cache: dict[str, dict] = {}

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

    for fp in files:
        key = os.path.basename(fp)[:-5]
        assert key in works, f"{key} not in catalog"
        card = json.load(open(fp, encoding="utf-8"))
        missing = required - set(card)
        assert not missing, f"{key}: missing {missing}"
        assert len(card["summary"]) >= 80, f"{key}: summary too short"
        assert len(card["sources"]) >= 1, key
        assert isinstance(card["reviewed"], bool), key
        assert card["keyTerms"], key
        for t in card["keyTerms"]:
            assert t.get("lemma") and t.get("note"), f"{key}: bad keyTerm {t}"
            assert has_gloss(t["lemma"]), f"{key}: keyTerm {t['lemma']} missing from gloss index"
        for c in card["characters"]:
            assert c.get("name") and c.get("note"), f"{key}: bad character {c}"
    print(f"ok: {len(files)} work cards, schema + keyTerm gloss lookups verified")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
