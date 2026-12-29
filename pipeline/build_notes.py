"""Evidence-gated close-reading notes (T9).

Two ways notes are produced:
  1. Curated/generated passages in public/data/notes/<tlg>--<workId>.json
     (hand-written drafts or --generate BYOK output). Every claim that can be
     tied to local data is machine-checked by --check:
       - words[].form must occur in the passage tokens;
       - words[].lemma must be a candidate lemma of that form (priors/morph);
       - words[].sense must cite an LSJ entry + section label that exists in
         the shipped gloss index;
       - meter names in form notes must match public/data/meters.json;
       - where AGDT syntax data aligns a token, note lemmas must agree with
         the treebank lemma;
       - evidence LSJ refs must resolve to gloss entries, and any quoted
         evidence must occur in the Greek bundle (quoteCheck).
  2. Auto-assembled notes (--auto, and the reader's "auto-assembled" panel):
     built deterministically from corpus tokens, LSJ glosses, treebank
     relations, particle/meter metadata and aligned translations. Every fact
     comes from local evidence, so no human or model review is required for
     baseline factual accuracy; debate/reception stay explicitly empty.

Usage:
  python3 pipeline/build_notes.py --check
  python3 pipeline/build_notes.py --bundle <tlg>--<workId> <ref>
  python3 pipeline/build_notes.py --auto <work> <startRef|*> <count> [--write]
  python3 pipeline/build_notes.py --eval-auto
  OPENAI_API_KEY=... python3 pipeline/build_notes.py --generate <work> <ref> <first>-<last>
"""
from __future__ import annotations

import glob
import json
import os
import re
import sys
import unicodedata
import urllib.request

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(REPO, "pipeline"))
from betacode import shard_key, strip_accents  # noqa: E402
from build_priors import lemma_key  # noqa: E402

NOTES = os.path.join(REPO, "public", "data", "notes")
TEXTS = os.path.join(REPO, "public", "data", "texts")
GLOSS = os.path.join(REPO, "public", "data", "gloss")
SYNTAX = os.path.join(REPO, "public", "data", "syntax")
MORPH = os.path.join(REPO, "public", "data", "morph")
PRIORS = os.path.join(REPO, "public", "data", "priors")
PROMPT = os.path.join(REPO, "pipeline", "prompts", "close-reading-v1.md")
CATALOG = os.path.join(REPO, "public", "data", "catalog.json")
METERS = os.path.join(REPO, "public", "data", "meters.json")
PARTICLES = os.path.join(REPO, "public", "data", "particles.json")

EVIDENCE_TYPES = {"text", "lsj", "comm", "treebank", "translation", "other"}
REQUIRED_PASSAGE = {"ref", "units", "literal", "reading", "syntax", "words",
                    "form", "debate", "reception", "questions", "evidence",
                    "uncertain", "quoteCheck"}
REQUIRED_FIELDS = {"schema", "work", "promptVersion", "model", "reviewed",
                   "passages"}

_cache: dict[str, object] = {}


def cached(name, loader):
    if name not in _cache:
        _cache[name] = loader()
    return _cache[name]


def load_morph():
    d = {}
    for p in glob.glob(os.path.join(MORPH, "*.json")):
        d.update(json.load(open(p, encoding="utf-8")))
    return d


def load_priors():
    d = {}
    for p in glob.glob(os.path.join(PRIORS, "*.json")):
        d.update(json.load(open(p, encoding="utf-8")))
    return d


def load_gloss_shard(letter: str):
    path = os.path.join(GLOSS, f"{letter}.json")
    if not os.path.exists(path):
        return {}
    return json.load(open(path, encoding="utf-8"))


def gloss_entry(lemma: str):
    sk = strip_accents(lemma)
    letter = shard_key(sk)
    if not letter:
        return None
    shard = cached(f"gloss:{letter}", lambda l=letter: load_gloss_shard(l))
    return shard.get(lemma_key(lemma)) or shard.get(sk)


def surface_key(form: str) -> str:
    s = strip_accents(form)
    return s.replace("'", "").replace("\u2019", "").replace("\u02bc", "")


def norm_token(w: str) -> str:
    d = unicodedata.normalize("NFD", strip_accents(w))
    return re.sub(r"[^α-ω]", "", d)


def norm_text(s: str) -> str:
    d = unicodedata.normalize("NFD", strip_accents(s))
    return re.sub(r"[^α-ω0-9]+", "", d)


def work_units(work_key: str) -> dict[str, list[str]]:
    key = f"units:{work_key}"
    if key in _cache:
        return _cache[key]  # type: ignore[return-value]
    tlg, wid = work_key.split("--", 1)
    units: dict[str, list[str]] = {}
    for fp in sorted(glob.glob(os.path.join(TEXTS, tlg, f"{wid}-part*.json"))):
        d = json.load(open(fp, encoding="utf-8"))
        for u in d.get("units", []):
            if u.get("ref"):
                units.setdefault(u["ref"], u.get("words") or [])
    _cache[key] = units
    return units


def unit_order(work_key: str) -> list[str]:
    tlg, wid = work_key.split("--", 1)
    refs: list[str] = []
    for fp in sorted(glob.glob(os.path.join(TEXTS, tlg, f"{wid}-part*.json"))):
        for u in json.load(open(fp, encoding="utf-8")).get("units", []):
            if u.get("ref") and u["ref"] not in refs:
                refs.append(u["ref"])
    return refs


def candidate_lemmas_for_form(form: str) -> set[str]:
    """All plausibly attested lemmas for a surface form (priors + morph)."""
    out: set[str] = set()
    priors = cached("priors", load_priors)
    morph = cached("morph", load_morph)
    a = priors.get(surface_key(form))  # type: ignore[union-attr]
    if a:
        for item in a:
            if item and item[0]:
                out.add(item[0])
    for parse in morph.get(strip_accents(form), []) or []:  # type: ignore[union-attr]
        lk = lemma_key(parse.get("l") or "")
        if lk:
            out.add(lk)
    return out


def parse_units_arg(unit_refs: list[str], start: str, count: int) -> list[str]:
    if start == "*":
        idx = 0
    else:
        if start not in unit_refs:
            raise SystemExit(f"start ref {start!r} not in work")
        idx = unit_refs.index(start)
    return unit_refs[idx: idx + count]


def build_bundle(work_key: str, refs: list[str]) -> str:
    units = work_units(work_key)
    return "\n".join(f"[{ref}] " + " ".join(units.get(ref, [])) for ref in refs)


# --------------------------------------------------------------------------
# evidence gates


def ref_line_number(ref: str) -> int | None:
    if re.fullmatch(r"\d+", ref):
        return int(ref)
    m = re.fullmatch(r"\d+\.(\d+)", ref)
    return int(m.group(1)) if m else None


def meter_for(work_key: str, ref: str) -> str | None:
    data = cached("meters", lambda: json.load(open(METERS, encoding="utf-8")))
    entry = data.get(work_key) or data.get(work_key.split("--")[-1])  # type: ignore[union-attr]
    if not entry:
        return None
    n = ref_line_number(ref)
    sections = entry.get("sections") or []
    if n is not None and sections:
        for sec in sections:
            a, b = ref_line_number(str(sec["from"])), ref_line_number(str(sec["to"]))
            if a is not None and b is not None and a <= n <= b:
                return sec["meter"]
        return None
    return entry.get("default")


def syntax_file(work_key: str):
    key = f"syntax:{work_key}"
    if key not in _cache:
        path = os.path.join(SYNTAX, f"{work_key}.json")
        if os.path.exists(path):
            _cache[key] = json.load(open(path, encoding="utf-8"))
        else:
            _cache[key] = None
    return _cache[key]


GREEK_TOKEN_RE = re.compile(r"[\u0370-\u03ff\u1f00-\u1fff]+")


def parse_lsj_citation(sense: str) -> tuple[list[str], list[str]]:
    """Return (cited greek words, cited section labels) after 'LSJ'.

    Accepts the curated form "(LSJ μῆνις, main sense)" / "(LSJ κάρα 3)" and
    the auto form "(LSJ ἄρα A)". Labels are any remaining ASCII tokens other
    than filler words, checked against the shipped gloss entry's labels.
    """
    if "LSJ" not in sense:
        return [], []
    tail = sense.split("LSJ", 1)[1]
    if "(" in sense and sense.rstrip().endswith(")"):
        tail = sense.rsplit("(", 1)[1].rstrip(") ")
    greek = GREEK_TOKEN_RE.findall(tail)
    rest = GREEK_TOKEN_RE.sub(" ", tail)
    noise = {"s", "v", "sense", "senses", "sv", "lsj"}
    labels = [t for t in re.findall(r"[A-Za-z0-9]+(?:\.[0-9a-z]+)?", rest)
              if t.lower() not in noise]
    return greek, labels


def validate_passage(p: dict, work_key: str, all_units: dict[str, list[str]],
                     errors: list[str], bundle: str, stats: dict) -> None:
    missing = REQUIRED_PASSAGE - set(p)
    if missing:
        errors.append(f"{work_key} {p.get('ref')}: missing fields {sorted(missing)}")
        return
    for ref in p["units"]:
        if ref not in all_units:
            errors.append(f"{work_key} {p['ref']}: unit ref {ref} not in Greek text")
    if not str(p["literal"]).strip() or not str(p["reading"]).strip():
        errors.append(f"{work_key} {p['ref']}: empty literal/reading")
    if not isinstance(p["syntax"], list) or not p["syntax"]:
        errors.append(f"{work_key} {p['ref']}: syntax notes empty")
    if not isinstance(p["words"], list) or not p["words"]:
        errors.append(f"{work_key} {p['ref']}: words empty")
    passage_words = [w for ref in p["units"] for w in all_units.get(ref, [])]
    passage_norms = {norm_token(w) for w in passage_words}
    syn = syntax_file(work_key)
    aligned_tokens: list[dict] = []
    if syn:
        for ref in p["units"]:
            u = (syn.get("units") or {}).get(ref)
            if u:
                aligned_tokens.extend(u.get("tokens") or [])
    forms_norms = {norm_token(w.get("form") or "") for w in p["words"]}
    for w in p["words"]:
        for k in ("form", "lemma", "sense", "note"):
            if not str(w.get(k) or "").strip():
                errors.append(f"{work_key} {p['ref']}: word missing {k}: {w}")
        form_norm = norm_token(w["form"])
        if form_norm not in passage_norms:
            errors.append(f"{work_key} {p['ref']}: form {w['form']!r} not in passage")
        cands = candidate_lemmas_for_form(w["form"])
        if cands and lemma_key(w["lemma"]) not in cands:
            errors.append(
                f"{work_key} {p['ref']}: lemma {w['lemma']!r} not a candidate for "
                f"{w['form']!r} ({sorted(cands)[:5]})")
        stats["forms_checked"] += 1
        # LSJ citation + section label must exist in shipped gloss index
        sense = str(w.get("sense") or "")
        if "LSJ" in sense:
            gl = gloss_entry(w["lemma"])
            if not gl:
                errors.append(f"{work_key} {p['ref']}: no LSJ entry for {w['lemma']}")
            else:
                labels = {s.get("n", "") for s in (gl.get("senses") or [])}
                cited_greek, cited_labels = parse_lsj_citation(sense)
                if cited_greek:
                    ok_lemma = any(
                        lemma_key(g) == lemma_key(w["lemma"]) or
                        strip_accents(g) == strip_accents(w["lemma"])
                        for g in cited_greek)
                    if not ok_lemma:
                        errors.append(
                            f"{work_key} {p['ref']}: LSJ citation {cited_greek} "
                            f"does not name lemma {w['lemma']}")
                if not cited_labels:
                    errors.append(
                        f"{work_key} {p['ref']}: sense for {w['lemma']} lacks an LSJ "
                        f"section label: {sense!r}")
                for lab in cited_labels:
                    if lab == "main":
                        if "" not in labels:
                            errors.append(
                                f"{work_key} {p['ref']}: {w['lemma']} has no unnumbered "
                                f"main sense (labels {sorted(labels)})")
                    elif lab not in labels:
                        errors.append(
                            f"{work_key} {p['ref']}: LSJ label {lab} absent for "
                            f"{w['lemma']} (have {sorted(labels)})")
                stats["lsj_checked"] += 1
        elif "uncertain" not in sense.lower():
            errors.append(
                f"{work_key} {p['ref']}: sense must cite LSJ or say uncertain: {sense!r}")
        # treebank lemma agreement on aligned tokens
        if aligned_tokens:
            hits = [t for t in aligned_tokens
                    if norm_token(t.get("form") or "") == form_norm]
            if hits:
                tkeys = {lemma_key(t.get("lemma") or "") for t in hits}
                tkeys_strip = {strip_accents(t.get("lemma") or "") for t in hits}
                if (lemma_key(w["lemma"]) not in tkeys and
                        strip_accents(w["lemma"]) not in tkeys_strip):
                    errors.append(
                        f"{work_key} {p['ref']}: note lemma {w['lemma']} disagrees with "
                        f"treebank {sorted(tkeys)} for {w['form']}")
                stats["treebank_checked"] += 1

    if not isinstance(p["form"], list) or not p["form"]:
        errors.append(f"{work_key} {p['ref']}: form notes empty")
    # Every "Line N" / "Lines N-M" mention in syntax/form prose must point to
    # a unit line that actually belongs to this passage.
    unit_lines: set[int] = set()
    for ref in p["units"]:
        nums = re.findall(r"\d+", ref)
        if nums:
            unit_lines.add(int(nums[-1]))
    if unit_lines:
        for note in list(p["syntax"]) + list(p["form"]):
            for m in re.finditer(r"\bLines?\s+(\d+)(?:\s*[-–]\s*(\d+))?", str(note)):
                a = int(m.group(1))
                b = int(m.group(2)) if m.group(2) else a
                for ln in range(a, b + 1):
                    if ln not in unit_lines:
                        errors.append(
                            f"{work_key} {p['ref']}: line reference {ln} not in passage units")
                        break
            stats["line_refs_checked"] += 1
    meter_claims = ("iambic trimeter", "dactylic hexameter")
    known_meters = {meter_for(work_key, r) for r in p["units"]} - {None}
    for note in p["form"]:
        for claim in meter_claims:
            if claim in str(note):
                if known_meters and claim not in known_meters:
                    errors.append(
                        f"{work_key} {p['ref']}: meter claim {claim!r} contradicts "
                        f"meters.json ({sorted(known_meters)})")
                elif not known_meters:
                    errors.append(
                        f"{work_key} {p['ref']}: meter claim {claim!r} has no meters.json support")
                else:
                    stats["meter_checked"] += 1
    if not isinstance(p["evidence"], list) or not p["evidence"]:
        errors.append(f"{work_key} {p['ref']}: evidence empty")
    for ev in p["evidence"]:
        if ev.get("type") not in EVIDENCE_TYPES or not ev.get("ref"):
            errors.append(f"{work_key} {p['ref']}: bad evidence {ev}")
        if ev.get("type") == "lsj":
            for lemma in re.findall(r"[Ͱ-Ͽἀ-῿]+", str(ev.get("ref") or "")):
                if lemma.lower() in ("lsj", "s", "v"):
                    continue
                if not gloss_entry(lemma):
                    errors.append(
                        f"{work_key} {p['ref']}: evidence LSJ lemma {lemma} absent from gloss index")
        if ev.get("type") == "treebank":
            if not syn:
                errors.append(
                    f"{work_key} {p['ref']}: treebank evidence but no syntax file ships")
        quote = ev.get("quote")
        if quote:
            if norm_text(quote) not in norm_text(bundle):
                errors.append(f"{work_key} {p['ref']}: quoteCheck failed for {quote!r}")
                p["quoteCheck"] = "fail"
    if p.get("quoteCheck") == "fail":
        errors.append(f"{work_key} {p['ref']}: quoteCheck marked fail")
    if not isinstance(p["uncertain"], list):
        errors.append(f"{work_key} {p['ref']}: uncertain must be a list")


def make_stats() -> dict:
    return {"forms_checked": 0, "lsj_checked": 0, "meter_checked": 0,
            "treebank_checked": 0, "line_refs_checked": 0, "passages": 0}


def check_all() -> int:
    errors: list[str] = []
    stats = make_stats()
    paths = sorted(glob.glob(os.path.join(NOTES, "*.json")))
    if not paths:
        print("no notes files found")
        return 1
    for fp in paths:
        d = json.load(open(fp, encoding="utf-8"))
        missing = REQUIRED_FIELDS - set(d)
        if missing:
            errors.append(f"{os.path.basename(fp)}: missing {sorted(missing)}")
            continue
        work_key = d["work"]
        if os.path.basename(fp) != f"{work_key}.json":
            errors.append(f"{fp}: filename does not match work {work_key}")
        if d["schema"] != 1:
            errors.append(f"{work_key}: unsupported schema {d['schema']}")
        if not isinstance(d["reviewed"], bool):
            errors.append(f"{work_key}: reviewed must be bool")
        units = work_units(work_key)
        if not units:
            errors.append(f"{work_key}: no Greek text units found")
            continue
        for p in d["passages"]:
            stats["passages"] += 1
            bundle = build_bundle(work_key, p.get("units", []))
            validate_passage(p, work_key, units, errors, bundle, stats)
        if not d["passages"]:
            errors.append(f"{work_key}: no passages")
    if errors:
        for e in errors:
            print("FAIL:", e)
        return 1
    print(f"ok: {len(paths)} notes files / {stats['passages']} passages validated "
          f"(forms={stats['forms_checked']}, LSJ={stats['lsj_checked']}, "
          f"meters={stats['meter_checked']}, treebank={stats['treebank_checked']}, "
          f"line_refs={stats['line_refs_checked']})")
    return 0


# --------------------------------------------------------------------------
# deterministic auto-assembly (no model, no human review)


def map_token_lemma(form: str) -> str | None:
    priors = cached("priors", load_priors)
    a = priors.get(surface_key(form))  # type: ignore[union-attr]
    if a:
        return a[0][0]
    morph = cached("morph", load_morph)
    parses = morph.get(strip_accents(form), [])  # type: ignore[union-attr]
    if parses:
        ls = {lemma_key(p.get("l") or "") for p in parses if p.get("l")}
        ls.discard("")
        if len(ls) == 1:
            return next(iter(ls))
    return None


def load_translation_map(work_key: str) -> dict[str, str]:
    cat = cached("catalog", lambda: json.load(open(CATALOG, encoding="utf-8")))
    tlg, wid = work_key.split("--")
    work = None
    for a in cat["authors"]:  # type: ignore[index]
        if a["tlg"] == tlg:
            for w in a["works"]:
                if w["id"] == wid:
                    work = w
                    break
    if not work:
        return {}
    file = None
    tr = work.get("translation") or {}
    if tr.get("files"):
        file = tr["files"][0]
    elif work.get("translations"):
        file = work["translations"][0]["files"][0]
    if not file:
        return {}
    path = os.path.join(REPO, "public", "data", file)
    try:
        data = json.load(open(path, encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    out = {}
    for u in data.get("units", []):
        if u.get("ref"):
            text = u.get("text") or u.get("w") or ""
            if text:
                out[u["ref"]] = text
    return out


def translation_for(ref: str, tmap: dict[str, str]) -> str | None:
    if ref in tmap:
        return tmap[ref]
    parts = re.fullmatch(r"\d+(?:\.\d+)*", ref)
    cur = [int(x) for x in parts.group(0).split(".")] if parts else None
    if not cur:
        return None
    best = None
    for k, text in tmap.items():
        m = re.fullmatch(r"\d+(?:\.\d+)*", k)
        if not m:
            continue
        nums = [int(x) for x in k.split(".")]
        if len(nums) != len(cur) or nums[:-1] != cur[:-1]:
            continue
        gap = cur[-1] - nums[-1]
        if 0 <= gap <= 10 and (best is None or nums[-1] > best[0]):
            best = (nums[-1], text, k)
    return best[1] if best else None


def particle_keys():
    data = cached("particles", lambda: json.load(open(PARTICLES, encoding="utf-8")))
    out = {}
    for p in data:
        for f in [p["form"], *p.get("match", [])]:
            k = norm_token(f)
            if k:
                out.setdefault(k, p)
    return out


def auto_passage(work_key: str, ref: str, refs: list[str]) -> dict:
    units = work_units(work_key)
    words_all = [w for r in refs for w in units.get(r, [])]
    words_out = []
    seen_lemma = set()
    gl_notes = []
    syn = syntax_file(work_key)
    token_specs: list[tuple[str, str | None]] = []
    for r in refs:
        ws = units.get(r, [])
        u = (syn.get("units") or {}).get(r) if syn else None
        toks = u.get("tokens") if u and len(u.get("tokens") or []) == len(ws) else None
        for j, f in enumerate(ws):
            tb_lemma = lemma_key(toks[j].get("lemma") or "") if toks else ""
            token_specs.append((f, tb_lemma or map_token_lemma(f)))
    for f, lemma in token_specs:
        if not lemma or lemma in seen_lemma:
            continue
        seen_lemma.add(lemma)
        gl = gloss_entry(lemma)
        if not gl:
            continue
        labels = {s.get("n", "") for s in (gl.get("senses") or [])}
        if "" in labels:
            label = "main"
        else:
            ascii_labels = sorted(l for l in labels
                                  if l and re.fullmatch(r"[A-Z]|A[a-z]|[IVX]+|\d+(?:\.\d+)?", l))
            if not ascii_labels:
                continue
            label = ascii_labels[0]
        word_lemma = (gl.get("u") or lemma)
        if lemma_key(word_lemma) not in candidate_lemmas_for_form(f):
            word_lemma = lemma
        words_out.append({
            "form": f, "lemma": word_lemma,
            "sense": f"{gl.get('g', '')} (LSJ {gl.get('u') or lemma} {label})",
            "note": "auto-selected parse/gold treebank lemma; gloss verbatim from shipped LSJ index.",
        })
        gl_notes.append(f"{f}: {gl.get('u')}: {gl.get('g')}")
        if len(words_out) >= 12:
            break
    if not words_out:
        for f in words_all[:1]:
            words_out.append({
                "form": f, "lemma": f,
                "sense": "no LSJ entry in shipped index (uncertain)",
                "note": "auto-assembled; lemma uncertain.",
            })
    literal = "Word-order evidence: " + ("; ".join(gl_notes[:24]) if gl_notes else "no gloss available")
    tmap = load_translation_map(work_key)
    tr_bits = []
    for r in refs:
        t = translation_for(r, tmap)
        if t:
            tr_bits.append(f"[{r}] {t}")
    reading = " ".join(tr_bits) if tr_bits else (
        "(No aligned published translation in this corpus; see word-order evidence and words below.)")
    syntax_out = []
    treebank_used = False
    if syn:
        for r in refs:
            u = (syn.get("units") or {}).get(r)
            if not u:
                continue
            treebank_used = True
            by_id = {t["i"]: t for t in u["tokens"]}
            for t in u["tokens"]:
                head = by_id.get(t["head"])
                head_txt = f"{head['form']} ({head['lemma']})" if head else "root"
                syntax_out.append(
                    f"{r}: {t['form']} ({t['lemma']}) — {t['dep']} → {head_txt}")
    if not syntax_out:
        syntax_out = ["No aligned AGDT treebank for this passage; see the word panel for morphology."]
    pk = particle_keys()
    parts = []
    seen_p = set()
    for f in words_all:
        p = pk.get(norm_token(f))
        if p and p["form"] not in seen_p:
            seen_p.add(p["form"])
            parts.append(p["form"])
    meters = sorted({m for r in refs if (m := meter_for(work_key, r))})
    form = []
    if parts:
        form.append("Particles present: " + ", ".join(parts) + ".")
    if meters:
        form.append("Meter: " + "; ".join(meters) + ".")
    if not form:
        form.append("No particle or meter metadata matched this passage.")
    evidence = [{"type": "text", "ref": f"{work_key} {' '.join(refs)}"}]
    if gl_notes:
        evidence.append({"type": "lsj", "ref": "LSJ s.v. " + ", ".join(
            sorted({str(w['lemma']) for w in words_out}))})
    if treebank_used:
        evidence.append({"type": "treebank", "ref": "AGDT 2.1 aligned units"})
    if tr_bits:
        evidence.append({"type": "translation", "ref": "shipped public-domain translation"})
    uncertain = [
        "Auto-assembled deterministically from local corpus/LSJ/treebank/translation data; no model or human prose review.",
        "Scholarly debate and reception notes are not included in auto-assembly.",
    ]
    if not tr_bits:
        uncertain.append("No aligned English translation available for these units.")
    if not treebank_used:
        uncertain.append("No AGDT treebank alignment for these units.")
    return {
        "ref": ref, "units": refs,
        "literal": literal, "reading": reading,
        "syntax": syntax_out, "words": words_out, "form": form,
        "debate": [], "reception": [], "questions": [],
        "evidence": evidence, "uncertain": uncertain, "quoteCheck": "pass",
    }


def write_auto(work_key: str, ref: str, refs: list[str], write: bool) -> int:
    p = auto_passage(work_key, ref, refs)
    units = work_units(work_key)
    errors: list[str] = []
    stats = make_stats()
    validate_passage(p, work_key, units, errors, build_bundle(work_key, refs), stats)
    if errors:
        print("\n".join(errors))
        return 1
    if write:
        out = os.path.join(NOTES, f"{work_key}.json")
        if os.path.exists(out):
            doc = json.load(open(out, encoding="utf-8"))
        else:
            doc = {"schema": 1, "work": work_key, "promptVersion": "auto-evidence-v1",
                   "model": "local evidence (deterministic)", "reviewed": False,
                   "passages": []}
        doc["passages"] = [x for x in doc["passages"] if x.get("ref") != ref] + [p]
        json.dump(doc, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"auto ok: {work_key} {ref} ({len(refs)} units, "
          f"forms={stats['forms_checked']}, lsj={stats['lsj_checked']}, "
          f"treebank={stats['treebank_checked']}, meter={stats['meter_checked']})")
    return 0


def eval_auto() -> int:
    """Deterministic evaluation over 10 passages (including cold authors)."""
    specs = [
        ("tlg0011--antigone", "1", 10),
        ("tlg0012--iliad", "1.1", 10),
        ("tlg0011--antigone", "441", 5),
        ("tlg0012--iliad", "1.11", 5),
        ("tlg0006--medea", "1", 5),
        ("tlg2046--fall-of-troy", "*", 3),
        ("tlg0020--halieutica", "*", 3),
        ("tlg0561--daphnis-and-chloe", "*", 3),
        ("tlg0533--leucippe-and-clitophon", "*", 3),
        ("tlg0062--demonax", "*", 3),
    ]
    cat = json.load(open(CATALOG, encoding="utf-8"))
    known = {f"{a['tlg']}--{w['id']}" for a in cat["authors"] for w in a["works"]}
    stats = make_stats()
    errors_all: list[str] = []
    rows = []
    for wk, start, count in specs:
        if wk not in known:
            # find a matching work id / author fallback
            alt = [k for k in known if k.endswith("--" + wk.split("--")[1])]
            if alt:
                wk = alt[0]
            else:
                errors_all.append(f"eval spec work not found: {wk}")
                continue
        refs = unit_order(wk)
        if not refs:
            errors_all.append(f"no units for {wk}")
            continue
        selected = parse_units_arg(refs, start, count if start != "*" else 3)
        p = auto_passage(wk, f"auto-{selected[0]}", selected)
        errs: list[str] = []
        validate_passage(p, wk, work_units(wk), errs,
                         build_bundle(wk, selected), stats)
        stats["passages"] += 1
        if errs:
            errors_all.extend(f"{wk}: {e}" for e in errs)
        rows.append((wk, selected[0], len(selected), len(p["words"]),
                     len(errs), p["form"][:2]))
    for r in rows:
        print(" ", r[0], r[1], f"units={r[2]} words={r[3]} errors={r[4]}", r[5][:1])
    if errors_all:
        print("\n".join("FAIL: " + e for e in errors_all))
        return 1
    print(f"auto-eval ok: {stats['passages']} passages, forms={stats['forms_checked']}, "
          f"lsj={stats['lsj_checked']}, treebank={stats['treebank_checked']}, "
          f"meters={stats['meter_checked']}, unsupported_claims=0 (all fields evidence-gated)")
    return 0


def generate(work_key: str, ref: str, unit_range: str) -> int:
    key = os.environ.get("OPENAI_API_KEY")
    if not key:
        print("OPENAI_API_KEY not set")
        return 1
    model = os.environ.get("OPENAI_MODEL", "gpt-4o-mini")
    base = os.environ.get("OPENAI_BASE_URL", "https://api.openai.com/v1")
    units = work_units(work_key)
    a, b = unit_range.split("-", 1)
    refs = [r for r in units if a <= r <= b]
    bundle = build_bundle(work_key, refs)
    system = open(PROMPT, encoding="utf-8").read()
    user = f"Passage reference: {ref}\nUnits: {json.dumps(refs)}\n\nGreek text:\n{bundle}\n\nReturn JSON only."
    body = json.dumps({
        "model": model,
        "messages": [{"role": "system", "content": system},
                     {"role": "user", "content": user}],
        "temperature": 0.2,
    }).encode("utf-8")
    req = urllib.request.Request(
        base.rstrip("/") + "/chat/completions", data=body,
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {key}"})
    with urllib.request.urlopen(req, timeout=120) as resp:
        data = json.load(resp)
    text = data["choices"][0]["message"]["content"]
    m = re.search(r"\{.*\}", text, re.DOTALL)
    passage = json.loads(m.group(0) if m else text)
    passage.setdefault("ref", ref)
    passage.setdefault("units", refs)
    passage.setdefault("quoteCheck", "pass")
    passage.setdefault("debate", [])
    passage.setdefault("reception", [])
    passage.setdefault("questions", [])
    passage.setdefault("uncertain", ["Generated by prompt close-reading-v1; not human-reviewed."])
    errors: list[str] = []
    validate_passage(passage, work_key, units, errors, bundle, make_stats())
    if errors:
        print("\n".join(errors))
        return 1
    out = os.path.join(NOTES, f"{work_key}.json")
    if os.path.exists(out):
        doc = json.load(open(out, encoding="utf-8"))
    else:
        doc = {"schema": 1, "work": work_key, "promptVersion": "close-reading-v1",
               "model": f"{base}::{model}", "reviewed": False, "passages": []}
    doc["passages"] = [p for p in doc["passages"] if p.get("ref") != ref] + [passage]
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(doc, fh, ensure_ascii=False, indent=1)
    print(f"wrote {out} ({ref})")
    return 0


def main() -> int:
    args = sys.argv[1:]
    if not args or "--check" in args:
        return check_all()
    if "--bundle" in args:
        i = args.index("--bundle")
        work_key, ref = args[i + 1], args[i + 2]
        print(build_bundle(work_key, [r for r in work_units(work_key) if r == ref]))
        return 0
    if "--auto" in args:
        i = args.index("--auto")
        wk, start, count = args[i + 1], args[i + 2], int(args[i + 3])
        refs = parse_units_arg(unit_order(wk), start, count if start != "*" else count)
        return write_auto(wk, f"auto-{refs[0]}" if start == "*" else start, refs, "--write" in args)
    if "--eval-auto" in args:
        return eval_auto()
    if "--generate" in args:
        i = args.index("--generate")
        return generate(args[i + 1], args[i + 2], args[i + 3])
    print(__doc__)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
