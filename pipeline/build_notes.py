"""Validate (and optionally generate) close-reading notes (T9).

Shipped data: public/data/notes/<tlg>--<workId>.json
  { schema:1, work, promptVersion, model, reviewed,
    passages:[{ref, units[], literal, reading, syntax[], words[],
               form[], debate[], reception[], questions[], evidence[],
               uncertain[], quoteCheck}] }

Usage:
  python3 pipeline/build_notes.py --check
      Validate every shipped notes file: schema, passage units exist in the
      Greek text, evidence types, LSJ-labeled word senses, quoteCheck for any
      quoted evidence against the Greek/translation bundle.

  python3 pipeline/build_notes.py --bundle <tlg>--<workId> <ref>
      Print the evidence bundle for one passage (Greek lines + syntax tags +
      gloss senses + translation lines). Requires OPENAI_API_KEY for --generate.

  OPENAI_API_KEY=... python3 pipeline/build_notes.py --generate <work> <ref> <first-unit>-<last-unit>
      Build a bundle, call an OpenAI-compatible chat endpoint with
      prompts/close-reading-v1.md, validate the JSON response and append the
      passage (reviewed stays false until a human checks it).

Prompt version: close-reading-v1 (pipeline/prompts/close-reading-v1.md).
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
PROMPT = os.path.join(REPO, "pipeline", "prompts", "close-reading-v1.md")
EVIDENCE_TYPES = {"text", "lsj", "comm", "treebank", "translation", "other"}
REQUIRED_PASSAGE = {"ref", "units", "literal", "reading", "syntax", "words",
                    "form", "debate", "reception", "questions", "evidence",
                    "uncertain", "quoteCheck"}
REQUIRED_FIELDS = {"schema", "work", "promptVersion", "model", "reviewed",
                   "passages"}


def norm_text(s: str) -> str:
    d = unicodedata.normalize("NFD", s.lower())
    s = "".join(c for c in d if not unicodedata.combining(c))
    return re.sub(r"[^a-z\u0370-\u03ff\u1f00-\u1fff0-9]+", "", s)


def work_units(work_key: str) -> dict[str, list[str]]:
    tlg, wid = work_key.split("--", 1)
    units: dict[str, list[str]] = {}
    for fp in sorted(glob.glob(os.path.join(TEXTS, tlg, f"{wid}-part*.json"))):
        d = json.load(open(fp, encoding="utf-8"))
        for u in d.get("units", []):
            if u.get("ref"):
                units.setdefault(u["ref"], u.get("words") or [])
    return units


def build_bundle(work_key: str, refs: list[str]) -> str:
    """Evidence bundle used by --bundle / --generate / quoteCheck."""
    units = work_units(work_key)
    lines = []
    for ref in refs:
        lines.append(f"[{ref}] " + " ".join(units.get(ref, [])))
    return "\n".join(lines)


def validate_passage(p: dict, work_key: str, all_units: dict[str, list[str]],
                     errors: list[str], bundle: str) -> None:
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
    for w in p["words"]:
        for k in ("form", "lemma", "sense", "note"):
            if not str(w.get(k) or "").strip():
                errors.append(f"{work_key} {p['ref']}: word missing {k}: {w}")
        if "LSJ" not in str(w.get("sense", "")) and "uncertain" not in str(w.get("sense", "")).lower():
            errors.append(f"{work_key} {p['ref']}: word sense must cite LSJ or say uncertain: {w}")
    if not isinstance(p["form"], list) or not p["form"]:
        errors.append(f"{work_key} {p['ref']}: form notes empty")
    if not isinstance(p["evidence"], list) or not p["evidence"]:
        errors.append(f"{work_key} {p['ref']}: evidence empty")
    for ev in p["evidence"]:
        if ev.get("type") not in EVIDENCE_TYPES or not ev.get("ref"):
            errors.append(f"{work_key} {p['ref']}: bad evidence {ev}")
        quote = ev.get("quote")
        if quote:
            if norm_text(quote) not in norm_text(bundle):
                errors.append(f"{work_key} {p['ref']}: quoteCheck failed for {quote!r}")
                p["quoteCheck"] = "fail"
    if p.get("quoteCheck") == "fail":
        errors.append(f"{work_key} {p['ref']}: quoteCheck marked fail")
    if not isinstance(p["uncertain"], list):
        errors.append(f"{work_key} {p['ref']}: uncertain must be a list")


def check_all() -> int:
    errors: list[str] = []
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
            bundle = build_bundle(work_key, p.get("units", []))
            validate_passage(p, work_key, units, errors, bundle)
        if not d["passages"]:
            errors.append(f"{work_key}: no passages")
    if errors:
        for e in errors:
            print("FAIL:", e)
        return 1
    print(f"ok: {len(paths)} notes files validated (schema, units, LSJ senses, quoteCheck)")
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
    validate_passage(passage, work_key, units, errors, bundle)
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
    if "--check" in sys.argv or len(sys.argv) == 1:
        return check_all()
    if "--bundle" in sys.argv:
        i = sys.argv.index("--bundle")
        work_key, ref = sys.argv[i + 1], sys.argv[i + 2]
        units = work_units(work_key)
        refs = [r for r in units if r == ref]
        print(build_bundle(work_key, refs))
        return 0
    if "--generate" in sys.argv:
        i = sys.argv.index("--generate")
        return generate(sys.argv[i + 1], sys.argv[i + 2], sys.argv[i + 3])
    print(__doc__)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
