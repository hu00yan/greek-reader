"""Build lemma-disambiguation priors for the reader's default parse order.

Morpheus returns every analysis a surface can have, in its own arbitrary order.
The reader shows the first candidate by default, so ranking mistakes are the
most visible errors on the site: θεὰ opens as the verb θεάω, θυμῷ as θύμον
("thyme"), Διὸς as the adjective Δῖος, τε as σύ.

This script precomputes, for every accent-stripped surface that has MORE THAN
ONE candidate lemma in public/data/morph, a ranked list of its candidate
lemmas. The frontend (src/parse-rank.ts) sorts candidates by that list instead
of Morpheus order (see README "Parse ranking priors").

Evidence, in order of weight:

  1. AGDT 2.1 — the Perseus Ancient Greek Dependency Treebank
     (github.com/PerseusDL/treebank_data, v2.1/Greek/texts, 33 files / 32
     works, 477k gold tokens, CC BY-SA 3.0 US).  Counts every (surface, lemma)
     pair.
     The license is compatible with the site's CC BY-SA data; attribution is
     in src/about.ts.
  2. The site's own corpus (public/data/texts + public/data/morph), used two
     ways for surfaces the treebank does not cover:
       - unambig[l]: tokens whose surface has EXACTLY ONE candidate lemma l
         (unambiguous evidence for l's corpus frequency);
       - split[l]:   sum over surfaces s of n(s) / |candidates(s)| for l
         (a neutral prior over ambiguous occurrences).
     This does NOT need the treebank: it is the fallback when no AGDT count
     exists for the surface.

Scoring (tuned on leave-one-work-out over the 32 AGDT works, see
pipeline/eval_priors.py --write; 95.3% top-1 overall, 90.2% on ambiguous
tokens, vs 75.9% / 49.5% in raw Morpheus order):

    if any candidate of surface s has an AGDT count:
        score = 100 + 8*ln(1 + agdt_surface_count[s, l])
                    + 0.5*log2(1 + agdt_lemma_count[l])
    else:
        score = 2*log2(1 + agdt_lemma_count[l])
              + 0.5*log2(1 + unambig[l]) + 0.25*log2(1 + split[l])

The 100 offset keeps AGDT-backed surfaces above fallback-only ones and makes
the two regimes disjoint. Scores are stored as int(round(score * 4)) to keep
resolution without float JSON. The prose register dialect penalty stays in
the frontend (scoreParse), unchanged.

Output: public/data/priors/<letter>.json
    { "<strippedSurface>": [["<lemma, accents kept>", <int score>], ...], ... }
    Entries are sorted by score descending (ties keep morph order); surfaces
    with a single candidate lemma are omitted (nothing to rank). <letter> is
    the same beta-code shard key as morph/.

Cache: .cache-treebank/ (gitignored) holds the AGDT XML files.  Re-running is
idempotent; a file is only rewritten when its bytes change.
"""
from __future__ import annotations

import glob
import json
import math
import os
import re
import subprocess
import sys
import time
import unicodedata
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(REPO, "pipeline"))
from betacode import shard_key, strip_accents  # noqa: E402

CACHE = os.path.join(REPO, ".cache-treebank")
OUT = os.path.join(REPO, "public", "data", "priors")
OUT_INITIAL = os.path.join(REPO, "public", "data", "priors-initial")
MORPH = os.path.join(REPO, "public", "data", "morph")
TEXTS = os.path.join(REPO, "public", "data", "texts")
BASE = ("https://raw.githubusercontent.com/PerseusDL/treebank_data/"
        "master/v2.1/Greek/texts/")

# v2.1/Greek/texts at the pinned master commit (PerseusDL/treebank_data).
AGDT_FILES = (
    "tlg0003.tlg001.perseus-grc1.1.tb.xml",
    "tlg0007.tlg004.perseus-grc1.tb.xml",
    "tlg0007.tlg015.perseus-grc1.tb.xml",
    "tlg0008.tlg001.perseus-grc1.12.tb.xml",
    "tlg0008.tlg001.perseus-grc1.13.tb.xml",
    "tlg0011.tlg001.perseus-grc2.tb.xml",
    "tlg0011.tlg002.perseus-grc2.tb.xml",
    "tlg0011.tlg003.perseus-grc1.tb.xml",
    "tlg0011.tlg004.perseus-grc1.tb.xml",
    "tlg0011.tlg005.perseus-grc2.tb.xml",
    "tlg0012.tlg001.perseus-grc1.tb.xml",
    "tlg0012.tlg002.perseus-grc1.tb.xml",
    "tlg0013.tlg002.perseus-grc1.tb.xml",
    "tlg0016.tlg001.perseus-grc1.1.tb.xml",
    "tlg0020.tlg001.perseus-grc1.tb.xml",
    "tlg0020.tlg002.perseus-grc1.tb.xml",
    "tlg0020.tlg003.perseus-grc1.tb.xml",
    "tlg0059.tlg001.perseus-grc1.tb.xml",
    "tlg0060.tlg001.perseus-grc3.11.tb.xml",
    "tlg0085.tlg001.perseus-grc2.tb.xml",
    "tlg0085.tlg002.perseus-grc2.tb.xml",
    "tlg0085.tlg003.perseus-grc2.tb.xml",
    "tlg0085.tlg004.perseus-grc2.tb.xml",
    "tlg0085.tlg005.perseus-grc1.tb.xml",
    "tlg0085.tlg006.perseus-grc2.tb.xml",
    "tlg0085.tlg007.perseus-grc1.tb.xml",
    "tlg0096.tlg002.opp-grc2.1-53.tb.xml",
    "tlg0540.tlg001.perseus-grc1.tb.xml",
    "tlg0540.tlg014.perseus-grc1.tb.xml",
    "tlg0540.tlg015.perseus-grc1.tb.xml",
    "tlg0540.tlg023.perseus-grc1.tb.xml",
    "tlg0543.tlg001.perseus-grc1.tb.xml",
    "tlg0548.tlg001.perseus-grc1.1.1.1-1.4.1.tb.xml",
)


# Elision marks: ASCII apostrophe (site tokens: ἀλλ'), curly quote, modifier
# letter apostrophe.  AGDT writes elision with a combining comma (ἀλλ̓) that
# strip_accents already drops, so all sources must drop these marks too or
# every elided word would miss its treebank evidence.
_APOSTROPHE_RE = re.compile(r"['’ʼʻʽ]")


def surface_key(form: str) -> str:
    """Prior lookup key for a surface form: strip_accents + drop apostrophes."""
    return _APOSTROPHE_RE.sub("", strip_accents(form))


def lemma_key(lemma: str) -> str:
    """Ranking key shared with the frontend: NFC, lowercased, final sigma
    folded, homonym digit removed. ACCENTS ARE KEPT on purpose: θυμός (spirit)
    and θύμος (thyme) strip to the same accent-less string, and collapsing
    them would keep showing θύμος "warty excrescence" as the default card for
    θυμῷ. Morpheus numbers homonyms (λέγω1); the treebank lemmas are bare, so
    the trailing digit is dropped."""
    s = unicodedata.normalize("NFC", lemma.strip().lower()).replace("ς", "σ")
    return re.sub(r"\d+$", "", s)


# ---------------------------------------------------------------- treebank

def _valid(path: str) -> bool:
    try:
        if os.path.getsize(path) < 20_000:
            return False
        with open(path, "rb") as fh:
            head = fh.read(4096)
        return b"<treebank" in head
    except OSError:
        return False


def fetch_treebank(verbose: bool = True) -> list[str]:
    """Download the AGDT files into CACHE; returns the existing paths in order."""
    os.makedirs(CACHE, exist_ok=True)
    paths: list[str] = []
    for name in AGDT_FILES:
        dest = os.path.join(CACHE, name)
        if not _valid(dest):
            if os.path.exists(dest):
                os.remove(dest)
            for _ in range(5):
                subprocess.run(
                    ["curl", "-sSL", "--compressed", "--retry", "2",
                     "--connect-timeout", "15", "--max-time", "120",
                     "-o", dest, BASE + name],
                    timeout=140, check=False,
                )
                if _valid(dest):
                    if verbose:
                        print(f"  downloaded {name} ({os.path.getsize(dest)} B)",
                              flush=True)
                    break
                time.sleep(1)
        if _valid(dest):
            paths.append(dest)
        elif verbose:
            print(f"  WARNING: missing or invalid {name}", flush=True)
    return paths


def iter_sentence_initial(paths: list[str]):
    """Yield (surface_key, lemma_key) for the first content word of each AGDT
    sentence — positional evidence for line-initial disambiguation."""
    for path in paths:
        root = ET.parse(path).getroot()
        for sent in root.iter("sentence"):
            for word in sent.iter("word"):
                postag = (word.get("postag") or "").strip()
                if postag.startswith("u"):
                    continue
                form = word.get("form") or ""
                lemma = word.get("lemma") or ""
                if form and lemma:
                    yield surface_key(form), lemma_key(lemma)
                break


def iter_treebank_words(paths: list[str]):
    """Yield (doc, surface_key, lemma_key, postag) for each non-punct word.

    doc = the work-level id (e.g. "tlg0011.tlg002") used for leave-one-work-out
    evaluation.  postag starting with "u" marks punctuation.
    """
    for path in paths:
        doc = re.sub(r"\.(perseus|opp).*$", "", os.path.basename(path))
        root = ET.parse(path).getroot()
        for word in root.iter("word"):
            postag = (word.get("postag") or "").strip()
            if postag.startswith("u"):
                continue
            form = word.get("form") or ""
            lemma = word.get("lemma") or ""
            if not form or not lemma:
                continue
            yield doc, surface_key(form), lemma_key(lemma), postag


# ---------------------------------------------------------------- own corpus

def load_morph() -> dict[str, list[str]]:
    """surface_key -> candidate lemma keys (deduped, morph order).

    Apostrophe variants of the same elided form merge into one entry."""
    out: dict[str, list[str]] = {}
    for path in glob.glob(os.path.join(MORPH, "*.json")):
        with open(path, encoding="utf-8") as fh:
            shard = json.load(fh)
        for raw_surface, parses in shard.items():
            surface = surface_key(raw_surface)
            keys = out.setdefault(surface, [])
            for p in parses:
                k = lemma_key(p.get("l") or "")
                if k and k not in keys:
                    keys.append(k)
    return out


def corpus_token_counts() -> Counter:
    """surface_key token counts over the shipped corpus."""
    counts: Counter = Counter()
    for path in glob.glob(os.path.join(TEXTS, "*", "*-part*.json")):
        with open(path, encoding="utf-8") as fh:
            part = json.load(fh)
        for unit in part.get("units", []):
            words = unit.get("words")
            if not words:
                words = (unit.get("w") or "").split()
            for w in words:
                counts[surface_key(w)] += 1
    return counts


def self_frequencies(morph: dict[str, list[str]],
                     surface_counts: Counter) -> tuple[Counter, Counter]:
    """(unambig, split) corpus-frequency priors for lemmas, treebank-free."""
    unambig: Counter = Counter()
    split: Counter = Counter()
    for surface, n in surface_counts.items():
        keys = morph.get(surface)
        if not keys:
            continue
        if len(keys) == 1:
            unambig[keys[0]] += n
        share = n / len(keys)
        for k in keys:
            split[k] += share
    return unambig, split


# ---------------------------------------------------------------- scoring

# Weights from leave-one-work-out tuning (pipeline/eval_priors.py).  Do not
# change one without re-running the eval: the score is a pure function and the
# unit test tests/unit/parse-rank.test.ts pins its shape.
W_SURF = 8.0        # ln(1 + AGDT count of this surface with this lemma)
W_LEMMA = 0.5       # log2(1 + AGDT lemma total)
W_FALLBACK_LEMMA = 2.0
W_UNAMBIG = 0.5
W_SPLIT = 0.25
EVIDENCE_OFFSET = 100.0
SCORE_SCALE = 4


def score_lemma(
    agdt_surface: int,
    agdt_lemma: int,
    surface_has_agdt_evidence: bool,
    unambig: int,
    split: float,
) -> float:
    """One candidate's prior score. Higher wins; see module docstring."""
    if surface_has_agdt_evidence:
        return (EVIDENCE_OFFSET
                + W_SURF * math.log(1 + agdt_surface)
                + W_LEMMA * math.log2(1 + agdt_lemma))
    return (W_FALLBACK_LEMMA * math.log2(1 + agdt_lemma)
            + W_UNAMBIG * math.log2(1 + unambig)
            + W_SPLIT * math.log2(1 + split))


def build_priors(
    morph: dict[str, list[str]],
    surface_counts: Counter,
    agdt_pairs: Counter,
    agdt_lemmas: Counter,
) -> dict[str, list[tuple[str, int]]]:
    """surface -> [(lemma, int score)] sorted desc; ambiguous surfaces only."""
    unambig, split = self_frequencies(morph, surface_counts)

    # surfaces with any AGDT surface-level evidence (pairs seen at least once)
    evidenced_surfaces = {s for (s, _l) in agdt_pairs}

    out: dict[str, list[tuple[str, int]]] = {}
    for surface, keys in morph.items():
        if len(keys) < 2:                      # nothing to rank
            continue
        has_ev = surface in evidenced_surfaces
        scored: list[tuple[str, int]] = []
        for l in keys:
            raw = score_lemma(
                agdt_pairs.get((surface, l), 0),
                agdt_lemmas.get(l, 0),
                has_ev,
                unambig.get(l, 0),
                split.get(l, 0.0),
            )
            scored.append((l, int(round(raw * SCORE_SCALE))))
        # Stable sort: score desc, then morph candidate order (Python stable).
        scored.sort(key=lambda x: -x[1])
        out[surface] = scored
    return out


def build_initial_priors(
    morph: dict[str, list[str]],
    agdt_pairs: Counter,
    agdt_lemmas: Counter,
    initial_pairs: Counter,
) -> dict[str, list[tuple[str, int]]]:
    """Sentence-initial ranking for ambiguous surfaces where the positional
    evidence disagrees with the overall prior (e.g. a word that is usually one
    lemma mid-line but another at sentence start). Only disagreements ship."""
    overall = build_priors(morph, Counter(), agdt_pairs, agdt_lemmas)
    out: dict[str, list[tuple[str, int]]] = {}
    for surface, keys in morph.items():
        if len(keys) < 2:
            continue
        if not any((surface, k) in initial_pairs for k in keys):
            continue
        scored = []
        for l in keys:
            n = initial_pairs.get((surface, l), 0)
            raw = (EVIDENCE_OFFSET + W_SURF * math.log(1 + n)
                   + W_LEMMA * math.log2(1 + agdt_lemmas.get(l, 0)))
            scored.append((l, int(round(raw * SCORE_SCALE))))
        scored.sort(key=lambda x: -x[1])
        base = overall.get(surface)
        if base and base[0][0] == scored[0][0]:
            continue
        out[surface] = scored
    return out


def write_initial_shards(priors: dict[str, list[tuple[str, int]]]) -> tuple[int, int]:
    os.makedirs(OUT_INITIAL, exist_ok=True)
    buckets: dict[str, dict[str, list[list]]] = defaultdict(dict)
    for surface, entries in priors.items():
        letter = shard_key(surface)
        if letter is None:
            continue
        buckets[letter][surface] = [[l, sc] for l, sc in entries]
    written = entries_total = 0
    for letter, data in sorted(buckets.items()):
        path = os.path.join(OUT_INITIAL, f"{letter}.json")
        payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        entries_total += len(data)
        try:
            with open(path, encoding="utf-8") as fh:
                if fh.read() == payload:
                    continue
        except OSError:
            pass
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(payload)
        written += 1
    return entries_total, written


def write_shards(priors: dict[str, list[tuple[str, int]]]) -> tuple[int, int]:
    os.makedirs(OUT, exist_ok=True)
    buckets: dict[str, dict[str, list[list]]] = defaultdict(dict)
    for surface, entries in priors.items():
        letter = shard_key(surface)
        if letter is None:
            continue
        buckets[letter][surface] = [[l, sc] for l, sc in entries]
    written = entries_total = 0
    for letter, data in sorted(buckets.items()):
        path = os.path.join(OUT, f"{letter}.json")
        payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        entries_total += len(data)
        try:
            with open(path, encoding="utf-8") as fh:
                if fh.read() == payload:
                    continue
        except OSError:
            pass
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(payload)
        written += 1
    return entries_total, written


def main() -> None:
    t0 = time.time()
    paths = fetch_treebank()
    if not paths:
        print("ERROR: no AGDT treebank files available (network?)", flush=True)
        sys.exit(1)

    agdt_pairs: Counter = Counter()
    agdt_lemmas: Counter = Counter()
    n_tb = 0
    for _doc, surface, lemma, _pos in iter_treebank_words(paths):
        agdt_pairs[(surface, lemma)] += 1
        agdt_lemmas[lemma] += 1
        n_tb += 1
    initial_pairs: Counter = Counter()
    for surface, lemma in iter_sentence_initial(paths):
        initial_pairs[(surface, lemma)] += 1

    morph = load_morph()
    surface_counts = corpus_token_counts()
    priors = build_priors(morph, surface_counts, agdt_pairs, agdt_lemmas)
    n_surf, n_written = write_shards(priors)
    init_priors = build_initial_priors(morph, agdt_pairs, agdt_lemmas, initial_pairs)
    n_init, n_init_written = write_initial_shards(init_priors)
    print(f"initial-position priors: {n_init} surfaces ({len(initial_pairs)} pairs), "
          f"{n_init_written} shards rewritten")

    total_bytes = sum(
        os.path.getsize(os.path.join(OUT, f))
        for f in os.listdir(OUT) if f.endswith(".json")
    )
    print(f"treebank: {len(paths)} files, {n_tb} words, "
          f"{len(agdt_pairs)} surface-lemma pairs")
    print(f"morph: {len(morph)} surfaces; corpus tokens: "
          f"{sum(surface_counts.values())}")
    print(f"priors: {n_surf} ambiguous surfaces, {n_written} shards rewritten, "
          f"{total_bytes / 1024:.0f} KB in {time.time() - t0:.1f}s")

    # A handful of visible checks (the same forms used in the bug reports).
    for probe in ("θεα", "διοσ", "θυμω", "αλγε", "τε", "ει", "εξ"):
        got = priors.get(probe)
        if got:
            print(f"  {probe}: {[(l, s) for l, s in got[:4]]}")


if __name__ == "__main__":
    main()
