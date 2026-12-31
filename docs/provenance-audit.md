# Provenance audit — what is data-exact vs. inferred in the reader

Every display in the reader falls into one of three classes:

1. **Exact** — comes straight from shipped data with no judgement
   (Morpheus parses, LSJ glosses, AGDT treebank syntax, prosody files,
   catalog refs, curator corrections, user state).
2. **Statistical** — data-derived ranking or probability (priors, parse
   ranking, automatic scansion); shown with uncertainty flags.
3. **Inferred** — our own heuristic on top of the text; labelled in the UI.

| Display | Source / how it is computed | Class | Failure mode | Exact replacement? | UI treatment |
| --- | --- | --- | --- | --- | --- |
| Word parse cards | Morpheus analyses for the surface form (`ctx.morph`) | Exact | — | — | `machine · Morpheus` badge |
| Parse order (top parse first) | `rankParses()` — scored by Morpheus/lemma priors (`public/data/priors`), sentence-initial priors (`priors-initial`), and AGDT gold lemma for aligned tokens | Statistical | A lower-probability analysis is placed second although it is the right one | No — only the right context would make it exact; AGDT lemma used where the token is in the treebank | Shows `ambiguous · N parses` and tooltip "the first is the preferred guess, not a certainty" |
| Gloss / core meaning | Shipped LSJ index; lookup by lemma, accent-stripped fallback; curated corrections override | Exact (dictionary) | Accent-stripped fallback can attach a homograph gloss | Homographs are surfaced by the ambiguity badge | `gloss · LSJ`, `editor` badges; provenance line says source |
| POS / case / tense human labels | `morph-help.ts` code→word map | Exact | — | — | plain labels |
| Smyth grammar links | `smyth.ts` feature→section map | Exact mapping | — | — | tooltip with section |
| AGDT syntax highlighting + word panel "Syntax" | Treebank tokens aligned 1:1 to rendered words (build guard: equal word count **and** equal normalised forms; runtime audit: 19,971 aligned units, 0 mismatches) | Exact | — | — | "Treebank (AGDT 2.1)" |
| Sentence view (sentence grouping, verb/subject/object strip) | AGDT token `sid` + `head`/`dep` (`PRED`, `SBJ`, `OBJ`, `PNOM`) | Exact | — | — | caption names the treebank |
| Translation alignment (English drawer, mobile inline English) | Ref anchors from the translation files; exact ref match first, then trailing line-number match in range mode (scene prefixes like `1.117` vs plain `117`); Greek plays with mixed plain/scene refs detected as range-anchored | Exact where refs match; inferred where a range anchor is used to cover following lines | A missing anchor makes a range cover too many lines | Translation files ship only anchor refs, so no better source | Credit row says "Range-aligned (inferred from ref anchors) — each English passage covers the Greek lines in its ref span" |
| Translation speaker labels / colours | Strict start-of-text English pattern (`Name:` / `Name said:`) or fallback Greek speaker → English name map | Inferred | Wrong colour for a passage | No speaker tags in the shipped translation/edition data | Hover title says "speaker (inferred …)"; low-confidence colouring falls back to black with `data-speaker-disabled` |
| Greek speaker labels + colours in dialogue works | Genre-gated (`DIALOGUE_TLGS`), leading TitleCase/all-caps word must be in the curated `SPEAKER_LEMMAS` lexicon and resolve to a Morpheus `pers` name | Inferred | A proper noun starting a line in a non-listed genre could be missed (not painted) — the gate refuses unknown names rather than guessing | No <speaker> tags in the treebank/text data | Hover title says "speaker (inferred from a leading name)"; `— speaker` note has the same title |
| Scene view (drama speaker-turn dividers) | Built on the inferred speaker label above; section tag is the leading name unit | Inferred | Speaker turn split at the wrong line when the label is wrong | Same as speakers — no exact tags | Menu item title and each divider carry "inferred"; toggle is opt-in |
| Sentence-initial context priors | `public/data/priors-initial` (treebank-derived frequency of parses for first-word surfaces) used to re-order Morpheus analyses of `wi === 0` | Statistical | Re-orders within valid parses only; never invents a parse | Context would be exact only with a full parser | Word panel shows the resulting order with the ambiguity badge |
| Meter / scansion | `build_prosody.py` + rule-based symbol attribution; measured syllable boxes when counts match | Statistical | Wrong long/short on ambiguous syllables; foot pipes only when the foot parse validates | CLTK agreement measured ~85% | Rows with non-exact attribution carry `≈` and a title saying automatic scansion is uncertain |
| Prosody "practice" / syllable explanation | From the same metre data | Statistical | Same as scansion | — | same `≈` flag |
| Chapter ranges / chapter menu | Catalog unit refs | Exact | — | — | — |
| Search, home cards, ref jump, find results | Exact string / ref lookup | Exact | — | — | — |
| Vocab levels, reading position, notes, pins, occurrence senses | User state in storage | Exact (user input) | — | — | — |
| AI assist (disambiguate / translate / explain) | BYOK model output | Inferred (labelled AI) | Model may err | — | Panel labels it as AI output |
| Translation mobile inline placement | Same alignment as the drawer | Exact/inferred as the drawer | Range passages attach to their first Greek line | — | same credit note not shown inline; reference range is in the drawer |

## What this audit changed

- Translation alignment: fixed ref-shape matching (scene prefixes) and
  range-mode detection for Greek plays; all 431 translated works re-scanned.
  Remaining unaligned rows are genuine omissions in the translations and stay
  placeholders rather than borrowing a neighbour.
- Opening the desktop drawer now pins the focused Greek row through the
  reflow, so the visible line and the highlighted English block agree.
- Speaker labels (reader, scene view, translation drawer), scene dividers,
  and range-aligned translation credits are now labelled **inferred** in the
  UI instead of being presented as authoritative.
- Syntax alignment verified against all shipped treebank files: 0 unit
  count mismatches; no code change needed.
- Scansion approximations already carry the visible `≈` flag; the top parse
  ambiguity is already flagged in the word panel.
