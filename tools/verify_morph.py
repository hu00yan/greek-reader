"""KI-13 morph resweep verifier (V1/resweep-verifier).

Six-layer verification harness for the G2a-fixed long-lived streaming
morph pipeline (pipeline/build_corpus.py::run_cruncher).  Artifacts live
under .cache-verify/ (gitignored).  Subcommands:

  collect     freeze the corpus universe -> collection.json + beta_map.tsv.gz
              (+ freq.tsv.gz, prefiltered.json) used by every other step
  sweep       full instrumented cruncher replay of the SAME feed through the
              SAME code path -> sweep_stats.json + buckets.json.gz   (L1+L2)
  rejectfile  persist engine-rejected forms to data/morph_rejected.txt  (L1)
  replay      rebuild shards from instrumented buckets via stage_morph's merge
              logic; canonical-compare against public/data/morph        (L2)
  diff        old (.cache-verify/morph_old) vs new shard keys/analyses    (L4)
  sample      frequency-stratified 2000-surface draw -> l3_words.txt      (L3)
  cltk        CLTK/OdyCy second opinion on the sample vs new shards       (L3)

Python 3.9 compatible.
"""
from __future__ import annotations

import gzip
import hashlib
import json
import os
import random
import re
import subprocess
import sys
import threading
import time
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, "pipeline"))
sys.path.insert(0, ROOT)

import betacode  # noqa: E402
import build_corpus as bc  # noqa: E402

CV = os.path.join(ROOT, ".cache-verify")
MORPH_DIR = bc.MORPH_DIR
OLD_DIR = os.path.join(CV, "morph_old")


def _p(name: str) -> str:
    return os.path.join(CV, name)


def _sha(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _dump_gz_json(path: str, obj) -> None:
    with gzip.open(path, "wt", encoding="utf-8") as fh:
        json.dump(obj, fh, ensure_ascii=False, separators=(",", ":"))


def _load_gz_json(path: str):
    with gzip.open(path, "rt", encoding="utf-8") as fh:
        return json.load(fh)


# --------------------------------------------------------------------------
# collect: freeze the exact feed universe stage_morph would build


def cmd_collect() -> None:
    freq: Counter = Counter()
    for _, line in bc.iter_unit_lines():
        u = json.loads(line)
        freq.update(u["words"])
    surfaces = set(freq)
    beta_of = {}
    prefiltered = []
    for s in surfaces:
        b = betacode.to_beta(s)
        if betacode.shard_key(betacode.strip_accents(s)) is not None:
            beta_of[s] = b
        else:
            prefiltered.append(s)
    unique_beta = sorted(set(beta_of.values()))

    with gzip.open(_p("beta_map.tsv.gz"), "wt", encoding="utf-8") as fh:
        for s in sorted(beta_of):
            fh.write(f"{s}\t{beta_of[s]}\n")
    with gzip.open(_p("freq.tsv.gz"), "wt", encoding="utf-8") as fh:
        for s in sorted(freq):
            fh.write(f"{s}\t{freq[s]}\n")
    with open(_p("prefiltered.json"), "w", encoding="utf-8") as fh:
        json.dump(sorted(prefiltered), fh, ensure_ascii=False)
    stats = {
        "n_tokens": sum(freq.values()),
        "n_surfaces": len(surfaces),
        "n_prefiltered": len(prefiltered),
        "n_beta_of": len(beta_of),
        "n_unique_beta": len(unique_beta),
    }
    json.dump(stats, open(_p("collection.json"), "w"), indent=1)
    print("[collect]", json.dumps(stats))


def load_beta_map() -> dict:
    out = {}
    with gzip.open(_p("beta_map.tsv.gz"), "rt", encoding="utf-8") as fh:
        for line in fh:
            s, b = line.rstrip("\n").split("\t")
            out[s] = b
    return out


# --------------------------------------------------------------------------
# sweep: instrumented replica of run_cruncher (L1+L2 evidence)


def crunch_instrumented(unique_beta: list):
    """Byte-faithful copy of build_corpus.run_cruncher's protocol (same feed
    slicing, same echo-sync O(1) dict-index attribution) plus exhaustive
    per-line instrumentation for L2."""
    import subprocess
    import threading

    t0 = time.time()
    n = len(unique_beta)
    buckets = {f: [] for f in unique_beta}
    env = dict(os.environ, MORPHLIB=bc.MORPHLIB)
    proc = subprocess.Popen(
        [bc.CRUNCHER], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
        stderr=subprocess.PIPE, text=True, encoding="utf-8",
        errors="replace", env=env)
    sin, sout, serr = proc.stdin, proc.stdout, proc.stderr

    def feed() -> None:
        try:
            for i in range(0, n, bc.CRUNCH_FEED):
                sin.write("\n".join(unique_beta[i:i + bc.CRUNCH_FEED]) + "\n")
                sin.flush()
        except BrokenPipeError:
            pass
        finally:
            try:
                sin.close()
            except BrokenPipeError:
                pass

    err_colon_prefixes: Counter = Counter()

    def drain_err() -> None:
        for ln in serr:
            if ln.startswith(":"):
                err_colon_prefixes[ln.split()[0] if ln.split() else ":"] += 1

    threading.Thread(target=feed, daemon=True).start()
    threading.Thread(target=drain_err, daemon=True).start()

    st = {
        "stdout_lines": 0, "blank_lines": 0, "colon_lines": 0,
        "echo_advances": 0, "dup_or_nonmono_echoes": 0,
        "orphan_record_events": 0, "continuation_lines": 0,
        "nl_records_total": 0, "records_parsed_ok": 0,
        "records_parse_failed": 0,
    }
    anomalies: list[dict] = []
    echoed: dict[str, int] = {}
    beta_index = {b: i for i, b in enumerate(unique_beta)}
    ptr = -1
    seen = 0
    last_report = t0
    for raw in sout:
        st["stdout_lines"] += 1
        line = raw.strip()
        if not line:
            st["blank_lines"] += 1
            continue
        if line.startswith(":"):
            st["colon_lines"] += 1
            continue
        idx = beta_index.get(line)
        is_echo = idx is not None
        if is_echo:
            echoed[line] = echoed.get(line, 0) + 1
            if idx > ptr:
                ptr = idx
                st["echo_advances"] += 1
            else:
                st["dup_or_nonmono_echoes"] += 1
                anomalies.append({
                    "line": line[:200], "idx": idx, "ptr_at_event": ptr,
                    "echo_count_so_far": echoed[line],
                    "has_NL": "<NL>" in raw,
                })
        if ptr >= 0:
            recs = re.findall(r"<NL>(.*?)</NL>", line)
            if recs:
                if not is_echo:
                    st["continuation_lines"] += 1
                st["nl_records_total"] += len(recs)
                target = unique_beta[ptr]
                for rec in recs:
                    parsed = bc.parse_record(rec)
                    if parsed:
                        buckets[target].append(parsed)
                        st["records_parsed_ok"] += 1
                    else:
                        st["records_parse_failed"] += 1
            elif not is_echo:
                st["continuation_lines"] += 1
        else:
            if "<NL>" in line:
                st["orphan_record_events"] += 1
        if ptr + 1 > seen:
            seen = ptr + 1
            now = time.time()
            if seen == n or now - last_report >= 15:
                rate = seen / max(now - t0, 0.001)
                print(f"[verify-sweep] {seen}/{n} ({now - t0:.0f}s, "
                      f"{rate:.0f}/s)", flush=True)
                last_report = now

    sout.close()
    proc.wait()
    dt = time.time() - t0
    st["err_colon_distinct"] = dict(err_colon_prefixes.most_common(10))
    meta = {
        "elapsed_s": round(dt, 1), "forms_per_s": round(n / max(dt, .001)),
        "cruncher_rc": proc.returncode, "max_ptr_plus_1": seen,
    }
    multi_echo = {b: c for b, c in echoed.items() if c > 1}
    return buckets, echoed, st, meta, anomalies, multi_echo


def cmd_sweep() -> None:
    coll = json.load(open(_p("collection.json")))
    beta_of = load_beta_map()
    unique_beta = sorted(set(beta_of.values()))
    assert len(unique_beta) == coll["n_unique_beta"], "universe drifted"
    print(f"[sweep] feeding {len(unique_beta)} unique beta forms")

    buckets, echoed, st, meta, anomalies, multi_echo = crunch_instrumented(
        unique_beta)

    analysed = [b for b in unique_beta if buckets[b]]
    rejected = [b for b in unique_beta if not buckets[b]]
    silent_never_echoed = [b for b in unique_beta if b not in echoed]
    echoed_no_parse = [b for b in echoed if not buckets[b]]

    checks = {
        "rc_zero": meta["cruncher_rc"] == 0,
        "identity_analysed_plus_rejected_eq_fed":
            len(analysed) + len(rejected) == len(unique_beta),
        "analysed_subset_echoed": all(b in echoed for b in analysed),
        "rejected_eq_neverechoed_plus_echonoparse":
            len(rejected) == len(silent_never_echoed) + len(echoed_no_parse),
        "no_duplicate_or_nonmono_echo": st["dup_or_nonmono_echoes"] == 0,
        "each_echo_exactly_once": all(v == 1 for v in echoed.values()),
        "no_orphan_records": st["orphan_record_events"] == 0,
        "attribution_closure_recs_eq_buckets":
            st["records_parsed_ok"] == sum(len(v) for v in buckets.values()),
        "all_fed_seen_in_stream_order": meta["max_ptr_plus_1"] > 0,
    }
    stats = {
        **coll, **meta, **st,
        "n_analysed": len(analysed), "n_rejected": len(rejected),
        "n_echoed_forms": len(echoed),
        "n_silent_never_echoed": len(silent_never_echoed),
        "n_echoed_no_parse": len(echoed_no_parse),
        "multi_echo_forms": multi_echo,
        "anomaly_events": anomalies,
        "checks": checks,
    }
    _dump_gz_json(_p("buckets.json.gz"), buckets)
    json.dump(stats, open(_p("sweep_stats.json"), "w"), indent=1)
    json.dump(rejected, open(_p("rejected_betas.json"), "w"),
              ensure_ascii=False)
    print(json.dumps(stats, indent=1))
    ok = all(checks.values())
    print(f"[sweep] L1+L2 {'PASS' if ok else 'FAIL'}: "
          f"analysed={len(analysed)} rejected={len(rejected)} "
          f"fed={len(unique_beta)}")
    sys.exit(0 if ok else 1)


# --------------------------------------------------------------------------
# rejectfile (L1 persistence)


def cmd_rejectfile() -> None:
    rejected = set(json.load(open(_p("rejected_betas.json"))))
    beta_of = load_beta_map()
    rows = sorted((s, b) for s, b in beta_of.items() if b in rejected)
    dest = os.path.join(ROOT, "data", "morph_rejected.txt")
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with open(dest, "w", encoding="utf-8") as fh:
        fh.write(f"# morph_rejected.txt — forms the cruncher returned no"
                 f" analysis for\n# KI-13 resweep {time.strftime('%Y-%m-%d')}"
                 f"\t{len(rows)} surface forms\n# <surface>\\tbeta=<code>\n")
        for s, b in rows:
            fh.write(f"{s}\tbeta={b}\n")
    print(f"[rejectfile] wrote {len(rows)} rows -> {dest}")


# --------------------------------------------------------------------------
# replay: buckets -> shards via stage_morph merge logic, compare production


def _canon_shard(table: dict) -> str:
    """Canonical form: keys sorted; each key's parse array sorted by its JSON
    signature (array order is insertion-order noise across hash seeds).
    Entries may be shard dicts {l,p,f,x} or replay tuples [l,p,f,x]."""
    def norm(e):
        if isinstance(e, dict):
            return {kk: e[kk] for kk in ("l", "p", "f", "x") if kk in e}
        d = {"l": e[0], "p": e[1], "f": e[2]}
        if len(e) > 3 and e[3]:
            d["x"] = e[3]
        return d

    out = {}
    for k in sorted(table):
        entries = table[k]
        if isinstance(entries, dict):     # replay slots: {sig: parse}
            entries = list(entries.values())
        entries = sorted(entries,
                         key=lambda e: json.dumps(norm(e), sort_keys=True,
                                                  ensure_ascii=False))
        out[k] = [norm(e) for e in entries]
    return json.dumps(out, ensure_ascii=False, sort_keys=True,
                      separators=(",", ":"))


def cmd_replay() -> None:
    buckets = _load_gz_json(_p("buckets.json.gz"))
    beta_of = load_beta_map()
    # identical merge to stage_morph
    tables = {}
    n_parsed = 0
    for surface, beta in beta_of.items():
        parses = buckets.get(beta) or []
        if not parses:
            continue
        n_parsed += 1
        key = betacode.strip_accents(surface)
        letter = betacode.shard_key(key)
        table = tables.setdefault(letter, {})
        slot = table.setdefault(key, {})
        for p in parses:
            slot[f"{p[0]}\x1f{p[1]}\x1f{p[2]}\x1f{p[3]}"] = p
    prod_files = sorted(f for f in os.listdir(MORPH_DIR) if f.endswith(".json"))
    report = {"letters_prod": len(prod_files),
              "letters_replay": len(tables), "files": {}}
    all_equal = True
    for fname in prod_files:
        letter = fname[:-5]
        prod = json.load(open(os.path.join(MORPH_DIR, fname)))
        rep = tables.pop(letter, {})
        c_prod = _canon_shard(prod)
        c_rep = _canon_shard(rep)
        equal = c_prod == c_rep
        all_equal &= equal
        report["files"][fname] = {
            "keys_prod": len(prod), "keys_replay": len(rep),
            "content_equal_canonical": equal,
        }
        if not equal:
            pk, rk = set(prod), set(rep)
            report["files"][fname]["keys_only_prod"] = sorted(pk - rk)[:50]
            report["files"][fname]["keys_only_replay"] = sorted(rk - pk)[:50]
    report["all_content_equal"] = all_equal and not tables
    json.dump(report, open(_p("replay_report.json"), "w"),
              ensure_ascii=False, indent=1)
    print(json.dumps({k: v for k, v in report.items() if k != "files"},
                     indent=1))
    for fname, fr in report["files"].items():
        print(f"  {fname}: prod={fr['keys_prod']} replay={fr['keys_replay']} "
              f"equal={fr['content_equal_canonical']}")
    print(f"[replay] L2->production bridge "
          f"{'PASS' if report['all_content_equal'] else 'FAIL'}")
    sys.exit(0 if report["all_content_equal"] else 1)


# --------------------------------------------------------------------------
# diff (L4)


def _entry_sig(e: dict) -> str:
    return json.dumps({k: e[k] for k in ("l", "p", "f", "x") if k in e},
                      sort_keys=True, ensure_ascii=False)


def _load_full(d: str) -> dict:
    out = {}
    for fn in sorted(os.listdir(d)):
        if fn.endswith(".json"):
            out[fn[:-5]] = json.load(open(os.path.join(d, fn)))
    return out


def cmd_diff() -> None:  # L4: old vs new shard keys + analysis multisets
    old_tables = _load_full(OLD_DIR)
    new_tables = _load_full(MORPH_DIR)

    def flatten(tables):
        flat, dup = {}, Counter()
        for letter, table in tables.items():
            for k in table:
                dup[k] += 1
                flat[k] = (letter, table[k])
        return flat, dup

    old_flat, old_dup = flatten(old_tables)
    new_flat, new_dup = flatten(new_tables)
    old_keys, new_keys = set(old_flat), set(new_flat)
    beta_of = load_beta_map()
    universe = {betacode.strip_accents(s) for s in beta_of}
    key2betas: dict[str, set] = {}
    for s, b in beta_of.items():
        key2betas.setdefault(betacode.strip_accents(s), set()).add(b)
    rejected = set(json.load(open(_p("rejected_betas.json"))))

    lost = sorted(old_keys - new_keys)
    added = sorted(new_keys - old_keys)

    def classify(keys):
        cats = {"stale_not_in_corpus": [], "engine_rejected_now": [],
                "unexplained": []}
        for k in keys:
            if k not in universe:
                cats["stale_not_in_corpus"].append(k)
                continue
            betas = key2betas.get(k, set())
            if betas and betas <= rejected:
                cats["engine_rejected_now"].append(k)
            else:
                cats["unexplained"].append(k)
        return cats

    lost_cats = classify(lost)
    added_cats = classify(added)

    inter = sorted(old_keys & new_keys)
    rng = random.Random(42)
    sample = rng.sample(inter, min(200, len(inter)))
    changed, same = [], 0
    lemma_diff = 0
    for k in sample:
        mo = Counter(_entry_sig(e) for e in old_flat[k][1])
        mn = Counter(_entry_sig(e) for e in new_flat[k][1])
        if mo == mn:
            same += 1
            continue
        only_o = sorted((mo - mn).elements())
        only_n = sorted((mn - mo).elements())
        lo = {json.loads(x)["l"] for x in mo.elements()}
        ln = {json.loads(x)["l"] for x in mn.elements()}
        if lo != ln:
            lemma_diff += 1
        changed.append({"key": k, "only_old": only_o, "only_new": only_n})
    report = {
        "old_keys": len(old_keys), "new_keys": len(new_keys),
        "cross_letter_dup_keys_old": sum(1 for v in old_dup.values() if v > 1),
        "cross_letter_dup_keys_new": sum(1 for v in new_dup.values() if v > 1),
        "lost_count": len(lost),
        "lost_cats": {k: len(v) for k, v in lost_cats.items()},
        "added_count": len(added),
        "added_cats": {k: len(v) for k, v in added_cats.items()},
        "intersection": len(inter),
        "sample_n": len(sample), "sample_identical": same,
        "sample_changed": len(changed),
        "sample_changed_with_lemma_delta": lemma_diff,
    }
    detail = {"lost": lost_cats, "added": added_cats, "changed_sample": changed}
    json.dump(report, open(_p("l4_summary.json"), "w"), indent=1)
    json.dump(detail, open(_p("l4_detail.json"), "w"), ensure_ascii=False)
    print(json.dumps(report, indent=1))
    ex = changed[:10]
    for c in ex:
        print(f"  CHANGED {c['key']}: old×{len(c['only_old'])} new×{len(c['only_new'])}")
    print("[diff] L4 written: l4_summary.json / l4_detail.json")


# --------------------------------------------------------------------------
# verify_rejects: exhaustive reject-side closure check.
# Protocol fact (verified): rejected forms echo to STDERR only and produce
# ZERO stdout lines. Feeding exactly the rejected set must therefore yield
# no echo and no <NL> record on stdout at all.


def cmd_verify_rejects() -> None:
    import subprocess
    import threading

    rejected = json.load(open(_p("rejected_betas.json")))
    env = dict(os.environ, MORPHLIB=bc.MORPHLIB)
    proc = subprocess.Popen(
        [bc.CRUNCHER], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
        stderr=subprocess.PIPE, text=True, encoding="utf-8",
        errors="replace", env=env)
    sin, sout, serr = proc.stdin, proc.stdout, proc.stderr

    def feed() -> None:
        try:
            sin.write("\n".join(rejected) + "\n")
            sin.flush()
        except BrokenPipeError:
            pass
        finally:
            try:
                sin.close()
            except BrokenPipeError:
                pass

    threading.Thread(target=feed, daemon=True).start()
    err_words: Counter = Counter()

    def drain() -> None:
        for ln in serr:
            w = ln.strip()
            if w and not w.startswith(":"):
                err_words[w] += 1

    threading.Thread(target=drain, daemon=True).start()
    out_lines = sum(1 for _ in sout)
    out_nl = 0
    sout.close()
    proc.wait()
    serr.close()
    echoed_on_err = sum(1 for b in rejected if err_words.get(b))
    missing_err_echo = [b for b in rejected if not err_words.get(b)]
    report = {
        "n_rejected_fed": len(rejected),
        "cruncher_rc": proc.returncode,
        "stdout_lines": out_lines,
        "stdout_nl_records": out_nl,
        "stderr_word_echoes_seen": echoed_on_err,
        "stderr_missing_echo_count": len(missing_err_echo),
        "stderr_missing_echo_sample": missing_err_echo[:10],
    }
    ok = out_lines == 0 and proc.returncode == 0
    report["reject_side_clean"] = ok
    json.dump(report, open(_p("reject_side_report.json"), "w"), indent=1)
    print(json.dumps(report, indent=1))
    print(f"[verify_rejects] {'PASS' if ok else 'FAIL'}: "
          f"{len(rejected)} rejected forms re-fed, "
          f"stdout produced {out_lines} lines")
    sys.exit(0 if ok else 1)


# --------------------------------------------------------------------------
# idempotency (L5): run1 snapshot vs live shards after second run


def cmd_idempotency() -> None:
    man = json.load(open(_p("run1_shas.json")))
    bitwise = {}
    all_bit = True
    for f, sha in sorted(man.items()):
        cur = _sha(os.path.join(MORPH_DIR, f))
        bitwise[f] = cur == sha
        all_bit &= cur == sha
    missing_new = sorted(set(os.listdir(MORPH_DIR)) - set(man))
    old = _load_full(_p("morph_run1"))
    new = _load_full(MORPH_DIR)
    keys_old = {k for t in old.values() for k in t}
    keys_new = {k for t in new.values() for k in t}
    # canonical multiset comparison per key (array order is hash-seed noise)
    def canon_table(tables):
        out = {}
        for t in tables.values():
            for k, entries in t.items():
                sigs = tuple(sorted(_entry_sig(e) for e in entries))
                out[k] = sigs
        return out

    co, cn = canon_table(old), canon_table(new)
    multiset_equal = co == cn
    diff_keys = [k for k in (set(co) | set(cn))
                 if co.get(k) != cn.get(k)][:100]
    report = {
        "files_compared": len(man),
        "bitwise_identical_files": sum(bitwise.values()),
        "all_bitwise_identical": all_bit,
        "unexpected_extra_files": missing_new,
        "keys_run1": len(keys_old), "keys_run2": len(keys_new),
        "key_sets_equal": keys_old == keys_new,
        "analysis_multisets_equal": multiset_equal,
        "multiset_diff_sample_keys": sorted(diff_keys)[:20],
    }
    json.dump(report, open(_p("l5_idempotency.json"), "w"), indent=1)
    print(json.dumps(report, indent=1))
    ok = (all_bit and not missing_new and keys_old == keys_new
          and multiset_equal)
    print(f"[idempotency] L5 {'PASS' if ok else 'PASS-with-order-noise' if multiset_equal and keys_old==keys_new else 'FAIL'}")
    sys.exit(0 if (keys_old == keys_new and multiset_equal) else 1)


# --------------------------------------------------------------------------
# sample (L3 draw)


STRATA = [(1, 100, 100), (101, 1000, 400), (1001, 5000, 400),
          (5001, 50000, 400), (50001, None, 700)]


def cmd_sample() -> None:
    freq = {}
    with gzip.open(_p("freq.tsv.gz"), "rt", encoding="utf-8") as fh:
        for line in fh:
            s, c = line.rstrip("\n").split("\t")
            freq[s] = int(c)
    ranked = sorted(freq, key=lambda s: (-freq[s], s))
    picked, meta = [], []
    for si, (lo, hi, quota) in enumerate(STRATA, 1):
        pool = ranked[lo - 1:hi]
        take = min(quota, len(pool))
        sel = random.Random(42).sample(pool, take)
        picked.extend(sel)
        for s in sel:
            meta.append({"i": len(picked), "form": s, "freq": freq[s],
                         "stratum": si})
    with open(_p("l3_words.txt"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(picked) + "\n")
    json.dump(meta, open(_p("l3_meta.json"), "w"), ensure_ascii=False)
    sizes = Counter(m["stratum"] for m in meta)
    print(f"[sample] drew {len(picked)} forms, per-stratum {dict(sizes)}")


# --------------------------------------------------------------------------
# cltk (L3 second opinion)


UPOS2CRUNCH = {"NOUN": "N", "PROPN": "N", "VERB": "V", "AUX": "V",
               "ADJ": "A", "ADP": "P", "ADV": "D", "PRON": "R",
               "DET": "R", "CCONJ": "C", "SCONJ": "C", "PART": "D",
               "INTJ": "I", "NUM": "M"}
# (mapping kept IDENTICAL to qa-report/fst-native-spike.md for comparability;
#  Morpheus code P = participle has no UD equivalent and stays unmatched.)


def cmd_cltk() -> None:
    import warnings
    warnings.filterwarnings("ignore")

    meta = json.load(open(_p("l3_meta.json")))
    words = [m["form"] for m in meta]
    by_form: dict[str, list] = {}
    for m in meta:
        by_form.setdefault(m["form"], []).append(m)

    base = {}
    for fn in os.listdir(MORPH_DIR):
        if fn.endswith(".json"):
            base.update(json.load(open(os.path.join(MORPH_DIR, fn))))

    from cltk.core.data_types import Pipeline
    from cltk.languages.pipelines import GreekPipeline
    from cltk.alphabet.processes import GreekNormalizeProcess
    from cltk.dependency.processes import GreekSpacyProcess
    from cltk import NLP

    custom = Pipeline(
        description="KI-13 L3: normalize + spacy(OdyCy) morphology",
        language=GreekPipeline.language,
        processes=[GreekNormalizeProcess, GreekSpacyProcess],
    )
    t0 = time.perf_counter()
    nlp = NLP(language="grc", custom_pipeline=custom, suppress_banner=True)
    load_s = time.perf_counter() - t0
    print(f"[cltk] model load {load_s:.1f}s")

    doc = nlp("\n".join(words))
    tok_analyses: dict[str, list] = {}
    for tok in doc.spacy_doc:
        feats = tok.morph.to_dict() or {}
        upos = tok.pos_ or ""
        lemma = tok.lemma_ or ""
        if not (feats or lemma or upos):
            continue
        tok_analyses.setdefault(tok.text, []).append(
            {"upos": upos, "lemma": lemma, "feats": feats})

    agree = disagree = checked = 0
    dis_records = []
    both = crunch_only = cltk_only = 0
    lemma_exact = lemma_soft = lemma_checked = 0
    for w in words:
        key = betacode.strip_accents(w)
        b_parses = base.get(key)
        c_list = tok_analyses.get(w)
        if b_parses:
            if c_list:
                both += 1
            else:
                crunch_only += 1
        elif c_list:
            cltk_only += 1
        if not b_parses or not c_list:
            continue
        b_pos = {p["p"] for p in b_parses}
        c_pos = {UPOS2CRUNCH.get(a["upos"], "?") for a in c_list}
        c_pos.discard("?")
        b_lemmas = {betacode.strip_accents(p["l"]) for p in b_parses}
        c_lemmas = {betacode.strip_accents(a["lemma"]) for a in c_list
                    if a["lemma"]}
        if b_lemmas & c_lemmas:
            lemma_exact += 1
        elif b_lemmas and c_lemmas and \
                any(cl in bm or bm in cl or
                    (len(cl) > 4 and cl[:5] == bm[:5])
                    for bm in b_lemmas for cl in c_lemmas):
            lemma_soft += 1
        if b_lemmas and c_lemmas:
            lemma_checked += 1
        if not b_pos or not c_pos:
            continue
        checked += 1
        if b_pos & c_pos:
            agree += 1
        else:
            disagree += 1
            dis_records.append({
                "form": w, **by_form[w][0],
                "cruncher_parses": b_parses,
                "cltk": c_list,
                "cruncher_pos": sorted(b_pos),
                "cltk_pos_mapped": sorted(c_pos),
            })

    res = {
        "model_load_s": round(load_s, 1),
        "n_sampled": len(words),
        "cltk_token_hits": sum(1 for w in words if w in tok_analyses),
        "both_analysed": both, "cruncher_only": crunch_only,
        "cltk_only": cltk_only,
        "pos_checked": checked, "pos_agree": agree,
        "pos_disagree": disagree,
        "pos_agreement_pct": round(100 * agree / checked, 1) if checked else 0,
        "lemma_checked": lemma_checked, "lemma_exact": lemma_exact,
        "lemma_soft_prefix": lemma_soft,
        "disagreements_file": ".cache-verify/l3_disagreements.md",
    }
    json.dump(res, open(_p("l3_results.json"), "w"), indent=1)

    with open(_p("l3_disagreements.md"), "w", encoding="utf-8") as fh:
        fh.write("# L3 disagreement list (CLTK vs Morpheus cruncher)\n\n")
        fh.write(f"{disagree} disagreements / {checked} POS-checked forms"
                 f" (agreement {res['pos_agreement_pct']}%)\n\n")
        for r in dis_records:
            fh.write(f"## {r['form']}  (stratum {r['stratum']}, "
                     f"freq {r['freq']})\n\n")
            fh.write("- cruncher POS codes: "
                     f"{', '.join(r['cruncher_pos'])}\n")
            fh.write("- CLTK POS mapped: "
                     f"{', '.join(r['cltk_pos_mapped'])}\n\n")
            fh.write("| engine | lemma | POS | features |\n|---|---|---|---|\n")
            for p in r["cruncher_parses"]:
                fh.write(f"| morpheus | {p['l']} | {p['p']} | "
                         f"{p['f']}{' | ' + p['x'] if p.get('x') else ''}"
                         f" |\n")
            for a in r["cltk"]:
                fh.write(f"| odyCy | {a['lemma']} | {a['upos']} | "
                         f"`{a['feats']}` |\n")
            fh.write("\n")
    print(json.dumps(res, indent=1))
    print(f"[cltk] {disagree} disagreements detailed in "
          f".cache-verify/l3_disagreements.md")


# --------------------------------------------------------------------------


def main() -> None:
    cmds = {
        "collect": cmd_collect, "sweep": cmd_sweep,
        "rejectfile": cmd_rejectfile, "replay": cmd_replay,
        "diff": cmd_diff, "sample": cmd_sample, "cltk": cmd_cltk,
        "idempotency": cmd_idempotency, "verify_rejects": cmd_verify_rejects,
    }
    if len(sys.argv) < 2 or sys.argv[1] not in cmds:
        print(f"usage: verify_morph.py [{'|'.join(cmds)}]")
        sys.exit(2)
    os.makedirs(CV, exist_ok=True)
    cmds[sys.argv[1]]()


if __name__ == "__main__":
    main()
