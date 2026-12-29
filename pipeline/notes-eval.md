# Close-reading notes: verification and evaluation (T9)

## Why not human/model review as the gate

Human review is expensive and a second model call is both costly and itself
unreliable. Instead, notes have two layers:

1. **Curated / generated passages** (`public/data/notes/`, `reviewed:false`
   drafts) — every factual item is passed through a deterministic evidence
   gate (`python3 pipeline/build_notes.py --check`):
   - `words[].form` must occur in the passage's Greek tokens;
   - `words[].lemma` must be among the morphological/prior candidates for that
     form;
   - `words[].sense` must carry an `LSJ` citation whose lemma exists in the
     shipped gloss index and whose section label exists for that entry
     (`main` = unnumbered leading sense, or an actual label such as `I`, `3`,
     `A`);
   - any meter named in `form` must agree with `public/data/meters.json` for
     the passage's units;
   - where AGDT syntax data aligns a token, the note lemma must agree with the
     treebank lemma;
   - every "Line N / Lines N–M" reference in syntax/form prose must point to
     a line that belongs to the passage;
   - evidence `lsj` refs must resolve in the gloss index; any evidence quote
     must occur in the Greek bundle (`quoteCheck`).
   Debate/reception entries are empty until a real source is curated, so no
   scholar name/year/quote can be fabricated.
2. **Auto-assembled notes (no model, no review needed)** — both
   `pipeline/build_notes.py --auto` and the reader's Notes drawer for units
   without curated notes build notes deterministically from shipped evidence:
   ranked parse/lemma + verbatim LSJ gloss, AGDT head/dependency relations,
   particle/meter metadata, and the aligned public-domain translation. The
   output is labelled **"Auto-assembled · local evidence"**; fields that are
   unavailable are stated as missing, and scholarly debate/reception stay
   explicitly empty. Optional "Generate richer notes (BYOK)" is a single
   click and never required for factual coverage.

## Automated evaluation (run 2026-12-29)

- `python3 pipeline/build_notes.py --check`:
  2 curated passages (Antigone 1–10; Iliad 1.1–10) — 13 word forms, 13 LSJ
  citations, 2 meter claims, 12 treebank lemma comparisons, 16 line-reference
  blocks, 0 failures.
- `python3 pipeline/build_notes.py --eval-auto`:
  10 passages generated and re-validated with the same gates — Antigone 1–10,
  Iliad 1.1–10, Antigone 441–445, Iliad 1.11–15, Medea 1–5, and five
  less-commonly-taught works for the cold-author check:
  **Quintus Smyrnaeus, Fall of Troy 1.1–** (tlg2046), **Oppian, Halieutica**
  (tlg0023), **Longus, Daphnis and Chloe** (tlg0561), **Achilles Tatius,
  Leucippe and Clitophon** (tlg0532), **Lucian, Demonax** (tlg0062).
  Result: 10/10 passages, 120 word forms, 120 LSJ citations, 41 treebank
  comparisons, 5 meter claims, **0 errors / 0 unsupported structured claims**.
  Cold-author notes are generated from local evidence (no model call), so
  there is no surface for hallucinated citations — missing syntax/translation
  coverage is reported explicitly in `uncertain`.

## What the gates do not judge

- Literary quality/style of the curated `literal`/`reading` prose: those two
  curated passages remain marked `reviewed:false` (editorial draft). Their
  structured facts (forms, lemmas, LSJ senses, meter, syntax) are checked;
  the prose itself has not been through a human blind review.
- Auto-assembled `literal` is a word-order gloss evidence string, not a
  polished translation; the `reading` is the aligned published translation
  when available.
- No passage is marked `reviewed:true`. The machine gates make factual
  verification reproducible and free; fitness-for-classroom use of prose can
  be upgraded later without blocking the data.
