"""Leave-one-work-out evaluation of the parse-ranking priors.

This is the acceptance harness for pipeline/build_priors.py.  For every AGDT
treebank token it asks: given the candidate lemmas Morpheus offers for that
surface, does the prior pick the treebank's gold lemma first?  Counts for the
evaluated work are subtracted first (leave-one-work-out), so a memorised
surface-lemma pair cannot leak into its own score.

    python3 pipeline/eval_priors.py            # print the table
    python3 pipeline/eval_priors.py --write    # also write pipeline/priors-eval.md

Needs the AGDT cache (.cache-treebank/, downloaded on demand by
build_priors.fetch_treebank).  The report compares against the baseline it
models exactly: raw Morpheus candidate order (first candidate wins).

Note: the frontend adds a prose dialect penalty of 5 raw prior points
(20 stored points, build_priors.SCORE_SCALE = 4) after the prior (scoreParse
in src/parse-rank.ts); this script models it with a copy of the prose author
list from GENRE_BY_TLG.  Keep the two lists in sync if either changes.
"""
from __future__ import annotations

import json
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))

import build_priors as bp  # noqa: E402

# Copy of GENRE_BY_TLG prose entries relevant to AGDT works (src/render.ts).
PROSE_DOCS = {
    "tlg0003.tlg001", "tlg0007.tlg004", "tlg0007.tlg015", "tlg0059.tlg001",
    "tlg0060.tlg001", "tlg0540.tlg001", "tlg0540.tlg014", "tlg0540.tlg015",
    "tlg0540.tlg023", "tlg0543.tlg001", "tlg0548.tlg001",
}
FOREIGN_DIALECTS = {"epic", "homeric", "doric", "aeolic", "ionic"}
DIALECT_PENALTY = 5.0


def _dialect_foreign(morph_parses: list[dict], lemma_key: str) -> bool:
    """True when every parse of this lemma carries a foreign dialect tag."""
    seen = False
    for p in morph_parses:
        if bp.lemma_key(p.get("l") or "") != lemma_key:
            continue
        seen = True
        tags = ((p.get("x") or "").split("|")[0] or "").split()
        if not any(t in FOREIGN_DIALECTS for t in tags):
            return False
    return seen


def _morph_parses_by_surface() -> dict[str, list[dict]]:
    """surface -> raw morpheus parse dicts (for dialect tags in the eval)."""
    import glob
    import os
    out: dict[str, list[dict]] = {}
    for path in glob.glob(os.path.join(bp.MORPH, "*.json")):
        with open(path, encoding="utf-8") as fh:
            out.update(json.load(fh))
    return out


def main() -> None:
    write_report = "--write" in sys.argv
    t0 = time.time()
    paths = bp.fetch_treebank(verbose=False)
    if not paths:
        print("ERROR: no AGDT treebank files available", flush=True)
        sys.exit(1)

    docs: dict[str, list[tuple[str, str]]] = defaultdict(list)
    for doc, surface, lemma, _pos in bp.iter_treebank_words(paths):
        docs[doc].append((surface, lemma))

    morph = bp.load_morph()
    raw_parses = _morph_parses_by_surface()
    surface_counts = bp.corpus_token_counts()
    unambig, split = bp.self_frequencies(morph, surface_counts)

    # global treebank counts, then subtract each doc's own counts (LOO)
    all_pairs: Counter = Counter()
    all_lemmas: Counter = Counter()
    for toks in docs.values():
        for s, l in toks:
            all_pairs[(s, l)] += 1
            all_lemmas[l] += 1

    rows: list[tuple[str, int, float, float]] = []   # doc, n, top1, amb
    grand = [0, 0, 0, 0]  # covered, hit, ambiguous, ambiguous hit
    base_hit = base_amb_hit = 0       # raw Morpheus order (first candidate)

    for doc, toks in sorted(docs.items()):
        doc_pairs: Counter = Counter()
        doc_lemmas: Counter = Counter()
        for s, l in toks:
            doc_pairs[(s, l)] += 1
            doc_lemmas[l] += 1

        covered = hit = amb = amb_hit = 0
        for surface, gold in toks:
            keys = morph.get(surface)
            if not keys:
                continue
            if gold not in keys:
                continue
            covered += 1
            is_amb = len(keys) > 1
            if is_amb:
                amb += 1

            def loo_pair(l: str) -> int:
                return all_pairs[(surface, l)] - doc_pairs[(surface, l)]

            def loo_lemma(l: str) -> int:
                return all_lemmas[l] - doc_lemmas[l]

            has_ev = any(loo_pair(k) > 0 for k in keys)
            prose = doc in PROSE_DOCS
            parses = raw_parses.get(surface) or []

            best_key = None
            best_score = None
            for i, k in enumerate(keys):
                sc = bp.score_lemma(
                    loo_pair(k), loo_lemma(k), has_ev,
                    unambig.get(k, 0), split.get(k, 0.0),
                )
                if prose and _dialect_foreign(parses, k):
                    sc -= DIALECT_PENALTY
                # strict > keeps the earlier morph candidate on ties (stable),
                # matching rankParses' tie-break in src/parse-rank.ts
                if best_score is None or sc > best_score:
                    best_score = sc
                    best_key = k
            ok = best_key == gold
            hit += ok
            if is_amb and ok:
                amb_hit += 1
            base_ok = keys[0] == gold
            base_hit += base_ok
            if is_amb and base_ok:
                base_amb_hit += 1

        rows.append((doc, covered, hit / covered if covered else 0.0,
                     amb_hit / amb if amb else 0.0))
        grand[0] += covered
        grand[1] += hit
        grand[2] += amb
        grand[3] += amb_hit

    cov, hit, amb, amb_hit = grand
    overall = hit / cov if cov else 0.0
    amb_acc = amb_hit / amb if amb else 0.0

    print(f"AGDT works: {len(docs)}  tokens: {sum(len(t) for t in docs.values())}")
    print(f"covered (gold lemma among Morpheus candidates): {cov}")
    base_overall = base_hit / cov if cov else 0.0
    base_amb = base_amb_hit / amb if amb else 0.0
    print(f"top-1 accuracy: {overall:.4f}   ambiguous top-1: {amb_acc:.4f} "
          f"(n={amb})   [{time.time() - t0:.1f}s]")
    print(f"baseline Morpheus order: {base_overall:.4f} / {base_amb:.4f}")
    print()
    print(f"{'doc':<18} {'n':>7} {'top1':>7} {'amb':>7}")
    for doc, n, acc, aa in rows:
        print(f"{doc:<18} {n:>7} {acc:>7.3f} {aa:>7.3f}")

    if write_report:
        lines = [
            "# Parse-ranking priors — evaluation",
            "",
            "Generated by `python3 pipeline/eval_priors.py --write`.",
            "Leave-one-work-out over the AGDT 2.1 treebank (PerseusDL/treebank_data,",
            "CC BY-SA 3.0 US). For each token the work's own counts are subtracted",
            "before scoring, so no surface-lemma pair is scored on itself.",
            "",
            f"- works: {len(docs)}; tokens: {sum(len(t) for t in docs.values())}",
            f"- covered by Morpheus candidates: {cov}",
            f"- **top-1 accuracy: {overall:.2%}**",
            f"- **ambiguous tokens top-1: {amb_acc:.2%}** (n={amb})",
            "",
            "Baseline on the same tokens (raw Morpheus candidate order):",
            "",
            "| ranker | top-1 overall | ambiguous top-1 |",
            "|---|---|---|",
            f"| raw Morpheus order | {base_overall:.1%} | {base_amb:.1%} |",
            f"| priors (this script) | {overall:.1%} | {amb_acc:.1%} |",
            "",
            "| work | n | top-1 | ambiguous top-1 |",
            "|---|---|---|---|",
        ]
        for doc, n, acc, aa in rows:
            lines.append(f"| {doc} | {n} | {acc:.1%} | {aa:.1%} |")
        (REPO / "pipeline" / "priors-eval.md").write_text(
            "\n".join(lines) + "\n", encoding="utf-8")
        print("\nwrote pipeline/priors-eval.md")


if __name__ == "__main__":
    main()
