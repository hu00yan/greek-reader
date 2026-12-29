"""Build the lemma concordance index -> public/data/concord/<xx>.json (T3).

For every token in public/data/texts/*/*.json we pick its lemma by the
shipped parse-ranking priors (surface key = strip_accents + drop elision
apostrophes) with a morphological fallback: a surface with exactly one
candidate lemma uses that lemma; ambiguous surfaces with no prior are
skipped. Where the work has aligned AGDT 2.1 syntax data
(public/data/syntax/<tlg>--<work>.json, built by pipeline/build_syntax.py),
the treebank lemma for that aligned token is authoritative and overrides the
heuristic (removing the ~4.8% prior errors measured against the treebank). Counts are exact per work; example lines are capped (2 per work,
24 per lemma, priority works scanned first) to keep the shards bounded.

Output shard key: first two ASCII letters of the Beta-Code transliteration
of the accent-stripped lemma (e.g. λόγος -> "lo"). The frontend computes the
same key with src/betacode.ts::toBeta.

Schema:
  public/data/concord/<xx>.json =
    { "<lemmaKey>": {
        "total": 137,
        "works": {
          "tlg0011--antigone": {
            "n": 5, "more": true,
            "ex": [{"ref":"323","form":"δεινόν","ctx":["πρὶν","δεινόν","..."],"k":1}]
          }, ...
        } } }
"""
from __future__ import annotations

import glob
import json
import os
import re
import sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(REPO, "pipeline"))
from betacode import strip_accents, to_beta  # noqa: E402
from build_priors import lemma_key  # noqa: E402

TEXTS = os.path.join(REPO, "public", "data", "texts")
MORPH = os.path.join(REPO, "public", "data", "morph")
PRIORS = os.path.join(REPO, "public", "data", "priors")
SYNTAX = os.path.join(REPO, "public", "data", "syntax")
OUT = os.path.join(REPO, "public", "data", "concord")

MAX_EX_PER_WORK = 1
MAX_EX_PER_LEMMA = 4
MAX_WORKS_PER_LEMMA = 5
CTX_RADIUS = 2

# Scan popular reading works first so their example refs survive the cap.
PRIORITY_TLGS = ["tlg0011", "tlg0012", "tlg0085", "tlg0006", "tlg0059",
                 "tlg0016", "tlg0032", "tlg0003", "tlg0031", "tlg0001"]


def surface_key(form: str) -> str:
    """Prior lookup key: strip accents and drop elision apostrophes."""
    s = strip_accents(form)
    return s.replace("'", "").replace("\u2019", "").replace("\u02bc", "")


def concord_shard(lemma: str) -> str:
    beta = to_beta(strip_accents(lemma)).lower()
    letters = "".join(c for c in beta if "a" <= c <= "z")
    return (letters[:2] or "__").ljust(2, "_")


def load_morph() -> dict[str, list[dict]]:
    morph: dict[str, list[dict]] = {}
    for path in glob.glob(os.path.join(MORPH, "*.json")):
        with open(path, encoding="utf-8") as fh:
            morph.update(json.load(fh))
    return morph


def load_priors() -> dict[str, list]:
    priors: dict[str, list] = {}
    for path in glob.glob(os.path.join(PRIORS, "*.json")):
        with open(path, encoding="utf-8") as fh:
            priors.update(json.load(fh))
    return priors


def load_treebank_lemmas() -> dict[tuple[str, str], list[str]]:
    """(workKey, ref) -> per-token lemma keys from aligned AGDT syntax data."""
    out: dict[tuple[str, str], list[str]] = {}
    for path in glob.glob(os.path.join(SYNTAX, "*.json")):
        wk = os.path.basename(path)[:-5]
        try:
            d = json.load(open(path, encoding="utf-8"))
        except (OSError, ValueError):
            continue
        for ref, unit in (d.get("units") or {}).items():
            toks = unit.get("tokens") or []
            out[(wk, ref)] = [lemma_key(t.get("lemma") or "") for t in toks]
    return out


def build_mapper(priors: dict[str, list], morph: dict[str, list[dict]]):
    cache: dict[str, str | None] = {}
    unmapped = 0
    mapped = 0

    def map_token(form: str) -> str | None:
        nonlocal unmapped, mapped
        if form in cache:
            return cache[form]
        lemma: str | None = None
        attr = priors.get(surface_key(form))
        if attr:
            lemma = attr[0][0]
        else:
            parses = morph.get(strip_accents(form))
            if parses:
                lemmas = {lemma_key(p.get("l") or "") for p in parses if p.get("l")}
                lemmas.discard("")
                if len(lemmas) == 1:
                    lemma = next(iter(lemmas))
        cache[form] = lemma
        if lemma:
            mapped += 1
        else:
            unmapped += 1
        return lemma

    return map_token, (lambda: (mapped, unmapped))


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    print("loading morph + priors...", flush=True)
    morph = load_morph()
    priors = load_priors()
    tb_lemmas = load_treebank_lemmas()
    map_token, stats = build_mapper(priors, morph)
    n_tb_override = 0

    files = glob.glob(os.path.join(TEXTS, "*", "*.json"))

    def file_order(path: str):
        rel = os.path.relpath(path, TEXTS).split(os.sep)
        tlg = rel[0]
        rank = PRIORITY_TLGS.index(tlg) if tlg in PRIORITY_TLGS else len(PRIORITY_TLGS)
        return (rank, path)

    files.sort(key=file_order)
    # lemma -> {"total": int, "ex_count": int, "works": {wk: {"n": int, "ex": []}}}
    data: dict[str, dict] = {}
    n_files = n_units = n_tokens = 0
    n_tb_override = 0

    for fp in files:
        rel = os.path.relpath(fp, TEXTS).split(os.sep)
        tlg = rel[0]
        base = rel[-1]
        work_id = re.sub(r"-part\d+\.json$", "", base)
        if work_id.endswith(".json"):
            work_id = work_id[:-5]
        wk = f"{tlg}--{work_id}"
        with open(fp, encoding="utf-8") as fh:
            work = json.load(fh)
        n_files += 1
        for unit in work.get("units", []):
            n_units += 1
            words = unit.get("words") or []
            ref = unit.get("ref") or ""
            tb = tb_lemmas.get((wk, ref))
            if tb is not None and len(tb) != len(words):
                tb = None
            for j, form in enumerate(words):
                n_tokens += 1
                lemma = None
                if tb is not None and tb[j]:
                    lemma = tb[j]
                    n_tb_override += 1
                else:
                    lemma = map_token(form)
                if not lemma:
                    continue
                entry = data.get(lemma)
                if entry is None:
                    entry = data[lemma] = {"total": 0, "ex_count": 0, "works": {}}
                entry["total"] += 1
                w = entry["works"].get(wk)
                if w is None:
                    w = entry["works"][wk] = {"n": 0, "ex": []}
                w["n"] += 1
                if len(w["ex"]) < MAX_EX_PER_WORK and entry["ex_count"] < MAX_EX_PER_LEMMA:
                    lo = max(0, j - CTX_RADIUS)
                    hi = min(len(words), j + CTX_RADIUS + 1)
                    w["ex"].append({
                        "ref": ref, "form": form,
                        "ctx": words[lo:hi], "k": j - lo,
                    })
                    entry["ex_count"] += 1
        if n_files % 150 == 0:
            print(f"  scanned {n_files} files, {n_tokens} tokens, {len(data)} lemmas",
                  flush=True)

    # serialize into 2-letter shards; trim works to the busiest few while
    # keeping every work that has an example (priority works)
    shards: dict[str, dict[str, dict]] = {}
    for lemma, entry in data.items():
        ranked = sorted(
            entry["works"].items(),
            key=lambda kv: (len(kv[1]["ex"]) > 0, kv[1]["n"]),
            reverse=True,
        )
        keep = ranked[:MAX_WORKS_PER_LEMMA]
        kept_wks = {wk for wk, _ in keep}
        for wk, w in ranked:
            if w["ex"] and wk not in kept_wks:
                keep.append((wk, w))
                kept_wks.add(wk)
        works = {}
        for wk, w in keep:
            works[wk] = {
                "n": w["n"],
                "more": w["n"] > len(w["ex"]),
                "ex": w["ex"],
            }
        merged = {
            "total": entry["total"],
            "works": works,
        }
        if len(entry["works"]) > len(works):
            merged["moreWorks"] = True
        shards.setdefault(concord_shard(lemma), {})[lemma] = merged

    written = 0
    total_bytes = 0
    for name in sorted(shards):
        out = dict(sorted(shards[name].items()))
        path = os.path.join(OUT, f"{name}.json")
        payload = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
        total_bytes += len(payload.encode("utf-8"))
        try:
            with open(path, encoding="utf-8") as fh:
                if fh.read() == payload:
                    continue
        except OSError:
            pass
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(payload)
        written += 1
    mapped, unmapped = stats()
    print(f"wrote {len(shards)} shards ({written} changed), {len(data)} lemmas, "
          f"{total_bytes / 1e6:.1f} MB, {n_files} files, {n_units} units, "
          f"{n_tokens} tokens; surfaces mapped={mapped} unmapped={unmapped}; "
          f"treebank lemma overrides={n_tb_override}")


if __name__ == "__main__":
    main()
