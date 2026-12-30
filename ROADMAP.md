# Roadmap / handoff notes

Last updated 2026-12-30. This file is the running backlog so future sessions
do not have to guess what is left. Recent shipped work is logged in
`DEPLOYMENT.md`; architecture/data contracts live in `README.md`.

## Recently shipped (context)

- T1–T10 roadmap: corpus, parse ranking priors, LSJ senses/homographs, find in
  text, concordance, AGDT syntax, particles, meters, work cards, translation
  comparison, close-reading notes, term dossier (commits through `392ba57`).
- Reading aids + windowed deep links (`37b1104`): persisted reader prefs,
  text-only mode, grammar-code help, per-word TTS + speed, lexicon
  concordance, far `?ref=` page window, `Go to ref…`, known-list filter.
- Layout + Escape layering + range translations (`30707ba`): word panel docks
  left of translation on wide screens, Escape closes one layer at a time,
  `T`/`L` shortcuts, range-anchored translations (Clouds/Medea/etc.) render as
  line-span blocks (`1–4`, `5–9`) with block-aware scroll sync.
- Home lemma concordance + personal unit notes (`b4ab68b`): Greek/Beta home
  search also resolves lemmas against concord shards; Notes drawer “My note”
  tab with localStorage + export/import.

## Known limits / data boundaries

- Syntax layer: 13 AGDT-aligned works (partial line coverage on some, e.g.
  Iliad 12,958/15,683 treebank units; UI says `×N of M` where partial).
- Translation comparison: only Iliad and Odyssey have secondary public-domain
  translations shipped.
- Curated close-reading notes: 2 passages; every other unit gets deterministic
  local-evidence auto notes, no model prose unless BYOK is used.
- Work cards: 22 flagship works.
- Range-correct translation display uses a heuristic (`translation-align.ts`):
  a translation with <60% of the work's unit count (and ≥20 units) is treated
  as range-anchored; line-aligned works keep placeholders for omitted lines.
- Mobile (`<80rem`): word panel still overlays translation (Escape layering
  still works); only wide screens dock the panels side by side.
- LLM calls are BYOK and single-click only; no bulk loop, hard client caps.

## Candidate next work (rough size / risk)

1. **Vocabulary practice / review** — small-medium, front-end only. Use the
   saved known-words list plus words met in reading to build a lightweight
   flashcard/quiz mode (reveal gloss, again/good), all in localStorage.
2. **Notes & highlights manager** — medium, front-end. Add a panel listing
   all personal notes with work/ref links, search/delete, and maybe text
   selection annotations (Range serialization needs care).
3. **Lemma → inflected-forms index** — medium, pipeline + data. Reverse the
   morph shards at build time into `public/data/forms/<letter>.json` so a
   lemma page can show its attested forms; useful for parsing drills. Needs a
   new pipeline script and data-size budget check.
4. **Home catalog filters + discovery** — small, front-end. Filter by
   author/period/genre, works with translation/syntax/prosody/work card, plus
   a “random passage” link. Genre table already exists in `src/register.ts`.
5. **Translation drawer search / jump** — small-medium, front-end. In-drawer
   find for aligned translations and block jump; compare-translation coverage
   expansion is a separate data task (large).
6. **Mobile + a11y pass** — small-medium. Touch targets, focus trapping in
   drawers, ARIA live regions, keyboard word navigation, reduced-motion.
7. **Data expansion** — large: more syntax works, curated notes, work cards,
   secondary translations; follow existing pipeline gates/tests.

## Working agreements

- Static Vite build (`npm run build`), no backend; data ships in
  `public/data/` (gitignored caches under `.cache-*` symlinks).
- Checks before pushing: `npx tsc --noEmit`; unit suites in `tests/unit/`
  (bundle with `node_modules/.bin/esbuild <file> --bundle --platform=node
  --format=esm --outfile=<tmp>.mjs && node <tmp>.mjs`); browser probe via
  `npx vite preview` + `inspect_website`/browser when needed.
- Cloudflare Pages is connected to `main` via Git integration: push triggers
  production build (≈40–60s); verify the new asset hash appears on
  `https://interlinear-greek.pages.dev`. Roll back via `git revert` if needed.
- Commit directly and log shipped batches at the top of `DEPLOYMENT.md`
  Status log; never commit `.cache-*` symlinks, local `.qa-tools/`, or secrets.
