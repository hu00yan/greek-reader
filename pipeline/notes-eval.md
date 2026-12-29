# Close-reading notes evaluation (T9)

## What ships in this iteration

- Prompt: `pipeline/prompts/close-reading-v1.md` (version `close-reading-v1`).
- Pipeline/validator: `pipeline/build_notes.py --check` (schema, unit refs,
  LSJ-labelled senses, evidence types, quoteCheck against the Greek bundle);
  `--generate` builds a bundle and calls an OpenAI-compatible endpoint when
  `OPENAI_API_KEY` is set; `--bundle` prints the Greek bundle for one passage.
- Shipped notes (`reviewed: false`, `model: "curated-draft/manual"`):
  - Sophocles, *Antigone* 1–10 (`tlg0011--antigone`, passage ref `1-10`)
  - Homer, *Iliad* 1.1–10 (`tlg0012--iliad`, passage ref `1.1-1.10`)
- Runtime: `❖ Notes` button on every reader unit opens the four-tab drawer
  (What it says / How it says it / Where scholars differ / Afterlife) with
  evidence footnotes and an "Unreviewed draft" badge. Units without
  precomputed notes offer a single-click BYOK generation using the existing
  `/api/llm` path (cached in localStorage by work + ref).

## Automated checks (run 2026-12-29)

- `python3 pipeline/build_notes.py --check`: passed for both files —
  schema fields present, all passage units exist in the corpus texts, every
  `words[].sense` cites LSJ, evidence entries have allowed types, and no
  evidence quote fails quoteCheck.
- No scholar names, years or quotations appear in `debate`/`reception`
  (both empty, marked in `uncertain`) until verified sources are curated, so
  the initial set cannot fabricate attributions.

## Manual spot check

- Antigone 1–10: word-order `literal` checked against the corpus text; the
  `reading` matches the standard sense of the opening address; syntax notes
  checked against AGDT 2.1 relations for lines 1–3 (aligned in
  `public/data/syntax/tlg0011--antigone.json`).
- Iliad 1.1–10: proem lines checked against the corpus text; LSJ senses for
  μῆνις, ἀείδω, οὐλόμενος, ἄλγος, ψυχή, βουλή, ἔρις checked against the
  shipped gloss data.

## Not yet done (be honest)

- Passing threshold requires a blind evaluation of 10 passages by a Greek
  reader and cold-author hallucination tests (Nonnus, Quintus Smyrnaeus);
  both need a human/LLM evaluator and are **pending**.
- Initial batch is 2 passages, not the full planned Antigone 1–99, 441–525,
  631–780, 891–928 and Iliad 1.1–52. `pipeline/build_notes.py --generate`
  can fill more once an API key is configured; each result stays
  `reviewed: false` until checked.
- No passage is marked `reviewed: true` yet.
