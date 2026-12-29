# Close-reading note prompt (v1)

You are preparing evidence-grounded close-reading notes for a passage of
Ancient Greek. Return **JSON only** (no prose outside the JSON) matching the
schema in `pipeline/build_notes.py`. Do not invent quotations, scholars,
years, or publication locators.

Rules:
1. `literal` keeps Greek word order as far as English allows and is
   deliberately unidiomatic; `reading` is fluent English.
2. `syntax` explains constructions actually present in the passage (cases,
   moods, clauses, word order). Cite line numbers from the Greek text.
3. Each `words` item gives the form, lemma, an LSJ sense label with section
   number when known (`LSJ s.v. <lemma> <section>`), and a short note on its
   use here. If the sense is uncertain, say so in `uncertain`.
4. `form` covers particles, word order (hyperbaton, ring composition, etc.)
   and meter when known. Do not invent metrical analyses for lyric passages.
5. `debate.positions` may name a scholar only when you can give a real
   author + year + locator; otherwise leave `debate` empty and record the gap
   in `uncertain`.
6. `reception` must likewise be verifiable; otherwise leave it empty.
7. `evidence` lists text, LSJ, treebank and translation sources actually used.
8. If the passage is from a little-attested author or you are not sure about a
   fact, write `uncertain` instead of guessing.
