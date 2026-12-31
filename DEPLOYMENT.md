# Deployment — greek-reader

Static Vite site (`vite build` → `dist/`). No server runtime required; all data ships as
static JSON under `public/data/`.

## Build

```bash
npm ci          # or npm install
npm run build   # outputs to dist/
```

Base path: default `/` works for Cloudflare Pages and Vercel.
For GitHub Pages project sites, rebuild with the sub-path base:

```bash
npx vite build --base=/greek-reader/
```

## Platform notes & exact commands

### 1. Cloudflare Pages — SOLE PRODUCTION TARGET (Git integration)

**Primary deploy path: Cloudflare Pages Git integration** — connected to this
GitHub repo; every push to `main` auto-builds and auto-deploys production.
Pull requests get automatic preview deployments.

Build configuration (Cloudflare dashboard → Workers & Pages →
interlinear-greek → Settings → Builds & deployments):

| setting | value |
|---|---|
| Build command | `npm run build` |
| Build output directory | `dist` |
| Production branch | `main` |
| Environment variable | `NODE_VERSION` = `22` (recommended) |
| Build cache | recommended ON |

URL: **`https://<git-connected-project>.pages.dev`** (production; exact
subdomain to be confirmed by the owner after first Git-integration build).

> Legacy direct-upload note: the old wrangler-pushed project still serves
> STALE content at its subdomain (`https://greek-reader-auv.pages.dev` was
> deleted earlier; any other legacy direct-upload URL predating the Git
> integration is frozen). Pending owner decision: keep as archive or delete.

#### Manual / local alternative (wrangler CLI)

For ad-hoc local deploys without a push:

```bash
npx wrangler login   # one-time
# from repo root; config-driven assets = dist/, functions/ ship
npx wrangler pages deploy --commit-dirty=true --project-name interlinear-greek
```

`wrangler.toml` pins `pages_build_output_dir = "dist"`. Do NOT pass a
positional directory: `wrangler pages deploy .` repo-root-scans caches
(.cache-trans >25MiB) and fails. No API secrets are needed in the repo for
this path — it uses your local `wrangler login`.

#### Build modes (since 2026-08-24)

| mode | command | sidecars | use |
|---|---|---|---|
| slim (default) | `npm run build` (`DEPLOY_TARGET=cf`) | none | Cloudflare Pages — edge auto-compresses br/gzip; uploaded sidecars are ignored and only slowed brotli + upload |
| generic | `npm run build:generic` (`DEPLOY_TARGET=generic`) | .br/.gz emitted | Vercel/nginx/GH-Pages fallbacks serving raw static files |

Measured (2026-08-24): dist 378.9MB / 4309 files (2846 sidecars), build+postbuild
~5-6 min → **278.6MB / 1463 files, 0 sidecars, full build 38s**; deploy upload
dropped to ~17s for a full-content re-upload. Edge serves `content-encoding: br`
on data JSON despite zero uploaded sidecars.

### 2. Vercel (dormant — ready but not deployed)
Project already linked via `.vercel/project.json`
(`greek-reader`, team `hu00yans-projects`). Nothing currently auto-deploys;
the last production deployment (`https://greek-reader.vercel.app`) is
OUTDATED/FROZEN — treat it as historical, not canonical.

To revive at any time:

```bash
npx -y vercel@latest login          # if token expired
npx -y vercel@latest deploy dist --prod --yes
```

`vercel.json` at repo root pins build settings so `--prod` runs without prompts.
CLI note: requires vercel CLI ≥ 47.2.2 (the `vercel.json` "outputDirectory"
field). Caveat: `functions/api/*` are Cloudflare Pages Functions and will NOT
run on Vercel — `/api/morph` & `/api/llm` degrade gracefully offline (the UI
falls back to index-only morphology and hides AI features); all static reading
features work unchanged.

### 3. GitHub Pages (interim / fallback)
Always available using repo push credentials.

```bash
npx vite build --base=/greek-reader/
npx -y gh-pages -d dist -t true        # pushes dist/ to gh-pages branch

# first time only: enable Pages from the gh-pages branch
gh api repos/hu00yan/greek-reader/pages -X POST \
  -f source='{"branch":"gh-pages","path":"/"}'  # or: -f source=gh-pages
```

URL: `https://hu00yan.github.io/greek-reader/`
Note: no Functions support → degraded-offline mode if `functions/api/morph.ts` is used.

## Status log

- 2026-12-31 15:40 CST: Preventive checks + full rebuild: added
  `pipeline/check_translations.py` (flags out-of-order refs and anchors that
  match no Greek line); `build_translations.py` now rescues English verse
  anchors whose numbering differs from the Greek text through
  `Perseus_verse_ref_remap` (Antigone). Ran the full `npm run build` (vite +
  postbuild) and redeployed. Validator reports 27 works with ordering quirks
  in their source refs (edition numbering, not data corruption); Antigone is
  clean at 330–1.340 and 2.1281–2.1282.

- 2026-12-31 15:15 CST: Antigone translation data fix: Perseus English
  numbers the first choral ode's opening "Wonders are many, and none is more
  wonderful than man." as l n=332 while our Greek text numbers it 1.333, so
  the exact-ref join dropped it and line 333 showed the guard's previous
  line. Added the missing unit as ref 1.333, retargeted "This power spans
  the sea" to Greek 1.334 and "he wears away..." to 1.338, and added the
  scene-prefixed refs 2.1281/2.1282 (XML lines lacked the prefix). Mirror
  remap added to pipeline/build_translations.py for future rebuilds.
  Drawer now shows 330–331, 1.333 Wonders…, 1.334–1.337 This power….

- 2026-12-31 14:45 CST: English drawer ordering fix: after the aligned blocks
  for the painted Greek window, a "leftover translation units" loop dumped
  every unused English unit in file order, so opening the drawer at line 300
  showed 280–307 then jumped straight back to "1". The dump is removed — the
  drawer now lists only the blocks covering the visible Greek window, in
  Greek line order. Verified Antigone at ref 300: 7 rows, 280–284 … 305–307,
  no out-of-order entries.

- 2026-12-31 14:20 CST: Provenance audit (docs/provenance-audit.md) and UI
  labelling of inferred displays: speaker labels in the reader, scene-view
  divider, translation drawer and scene toggle now say "inferred"; the
  translation credit says "Range-aligned (inferred from ref anchors)".
  Range-mode detection is now a work-level property (full ref list passed in
  so a page slice can never flip line/range mode; Agamemnon page 1 now covers
  every line instead of placeholders). Scene divider shows the speaker word
  itself instead of its tooltip. Audited AGDT syntax alignment: 19,971 units,
  0 count mismatches.

- 2026-12-31 13:55 CST: Anchor preservation when the desktop English drawer
  opens: adding `body.translation-open` narrows `#app` (0.25 s margin
  transition) and the rewrapped Greek column left the focused line thousands
  of pixels behind, so the translation highlighted a different passage (e.g.
  Antigone at 1.118 showed 86–87). The reader now pins the focused Greek row
  through the reflow (rAF + timers + ResizeObserver) and the drawer re-syncs
  on resize; the visible line stays put and the highlighted English block
  matches it.

- 2026-12-31 13:35 CST: Translation alignment fix after Tenghu's Antigone
  report: English anchors use scene-prefixed refs ("1.117", "4.1345") while
  Greek lines are often plain ("117"); exact-shape lookup missed those and
  attached whole scenes to an older anchor. `alignTranslationBlocks` now
  compares the trailing line number when shapes differ (range-mode works
  only), and Greek plays with mixed plain/scene-prefixed refs (Agamemnon,
  Rhesus) are treated as range-anchored so their translations cover every
  line instead of leaving placeholders. Drawer scroll sync is scoped to the
  reader body's rows. New unit test covers the Antigone anchor shape.

- 2026-12-31 13:10 CST: Do-all batch from Tenghu's "全做了":
  sentence-initial context priors (`pipeline/build_priors.py` writes
  `public/data/priors-initial/*.json`, 151 surfaces / 7040 pairs, loaded by
  `loadInitialPriors` and applied to the first word of each line);
  AGDT sentence view in ⋯ (groups treebank sentences, adds a subject / verb /
  object strip, persisted as `greek-reader.sentence-view`);
  drama scene view in ⋯ (speaker-turn dividers for works with speaker labels,
  persisted as `greek-reader.scene-view`); mobile inline English translation
  (≤48rem tapping English puts the aligned English under each Greek line and
  keeps the drawer closed; desktop keeps the drawer); bilingual grammar terms
  (Chinese glosses in the grammar-codes help modal). Checks: tsc, unit suites,
  vite build, Playwright desktop 1280×800 and mobile 390×844 probes; live
  bundle `index-DQG6hMRV.js` verified on interlinear-greek.pages.dev.

- 2026-12-31 12:55 CST: Reading-plan batch from Tenghu's agreed decisions:
  curated editor corrections (εἴθ'→εἴθε with gloss, Ἀργοῦς→Ἀργώ, Medea 1
  σκάφος→hull) with ✎ editor provenance badge; four-layer word panel
  (In this line / Core meaning / Full LSJ) + ambiguity & machine/LSJ badges;
  Smyth grammar links per feature (cases → §§376–380, other terms → Smyth
  text); human-readable POS tags; "5 analyses" plural fix; three-level vocab
  (陌生/学习中/熟悉) with undo toast on Mark page known and Anki CSV export;
  home guide now hides 7 days and re-opens from a footer link; Paste & Parse
  moved to a header link (big card removed); toolbar range opens a jump box;
  reader find shows a results panel (ref + context, click to jump); mobile
  bottom-sheet word card, tap-ref line actions, 44vw word groups; scansion
  symbols explain their syllable on click (long by nature/position) with a
  Practice toggle in ⋯; two more themes (Parchment, Sage), Greek font choice,
  line-height and page-width sliders in Aa. Checks: tsc, 5 unit suites,
  vite build, Playwright desktop + 390×844 probes.

- 2026-12-31 12:40 CST: Gloss fallback for Morpheus aorist-middle lemmas
  (-αμαι → LSJ -ομαι: διαπέταμαι → διαπέτομαι "fly through", Medea 1 now has
  a gloss), double-click and touch long-press on a word copy it with a toast;
  meter note/tag deduped per metrical run (1 per 30 Iliad lines).

- 2026-12-31 12:25 CST: Home search fix: `[hidden] { display: none !important }`
  so the hidden attribute wins over `.work-link { display:flex }` — searching
  “美狄亚” now leaves exactly 1 rendered work (美狄亚 / Medea) instead of
  showing every catalogue entry under a "1 work matching" count; also listen
  for `search`, `change` and `compositionend` on the search input for IME
  and native clear-button coverage.

- 2026-12-31 12:10 CST: Meter de-duplication + mobile/PWA pass: meter tag
  and explanatory note now appear once per metrical run (1 tag / 1 note for
  30 Iliad lines, not 30); mobile toolbar rows scroll horizontally, word
  groups cap at 44vw, no horizontal overflow at 390×844 (scrollW 390 =
  innerW 390, first line at 120px); Lexicon FAB moved bottom-right and
  dimmed; manifest theme/background aligned to paper palette with
  display_override/categories; index.html adds theme-color per scheme,
  mobile-web-app-capable/apple tags and viewport-fit; service worker cache
  bumped to greek-reader-v3 and precaches manifest + icons.

- 2026-12-31 11:55 CST: Reading-mode switch (progressive disclosure):
  Reading / Assisted / Study segmented control in the toolbar applies density
  presets (0/0, 2/3, 4/4) and exposes only that mode's controls — Reading
  hides vocab/density/highlight/AI/saved/meter; Assisted keeps the core
  toggles and menus; Study reveals density sliders, feature highlighting and
  everything else. Mode persists in localStorage. Checks: tsc, build,
  Playwright 1280×800 (fresh context → Assisted; Reading → Greek-only block
  flow + hidden controls; Study → 4/4 with 348 candidates; reload persists).

- 2026-12-31 11:40 CST: Desktop reading-experience overhaul from Tenghu's
  2026-12-31 review: compact sticky toolbar (78px, two fixed-label rows —
  Glosses / Morphology / English / Meter / Play; Aa, Vocab, Help, AI, More,
  Density, Highlight menus; collapses to one 42px row on scroll), indivisible
  word groups (Greek word + parse card + gloss as one flex item; no more
  orphaned parse cards), independent Glosses/Morphology density sliders
  (0..5, persisted, CSS-revealed sense layers), hover word ↔ card ↔ gloss
  linkage + reading ruler, keyboard shortcuts (G/M/S/E/V/F, /, ←/→, Esc),
  hold-Shift reveal-all, per-occurrence sense choice and parse pinning
  (localStorage keyed work@line#occurrence), morphological feature
  highlighting across loaded text (solid top-parse hits, dashed ambiguous
  candidates), per-line action buttons fade in on hover, and optional AI
  disambiguation/syntax/translation map with local cache + edit/undo.
  Checks: `npx tsc --noEmit`, unit suites (find-text, merge-features,
  morph-help, translation-align, unit-notes), `npx vite build`, Playwright
  probes at 1280×800 (toolbar 78px, toggle no-reflow, group integrity,
  density sliders, hover, keys, Shift, feature highlight, pin/sense
  persistence, scansion inside groups, dark theme, AI block).

- 2026-12-30 22:20 CST: Pushed home lemma-concordance search + personal
  unit notes: Greek/Beta queries in the home search now also resolve as a
  lemma against `public/data/concord/` (accent-folded fallback) and show the
  corpus-wide total, top works and clickable example lines; the Notes drawer
  gains a “My note” tab storing private per-line notes in localStorage with
  a `❖ Notes •` indicator on annotated units and export/import on About.
  Checks: `npx tsc --noEmit`, 6 unit suites (incl. new unit-notes), `npm run
  build`, browser probes (`lo/gos` → λόγος lemma concordance ×19,493 with
  example jumps, note save/indicator/status, About export/import buttons).
- 2026-12-30 22:12 CST: Pushed overlay/layout + range-translation fix:
  on ≥80rem screens the word-details panel now docks left of the English
  translation instead of covering it (main text squeezed by both); Escape is
  a single dispatcher that closes only the most recently opened layer
  (word panel → translation → lexicon, modals first, Find box cleared
  first); T/L shortcuts toggle translation/lexicon. Range-anchored
  translations (Clouds 783 units / 1,656 lines, Medea, Antigone, etc.) now
  render one English block per Greek line span with its ref range (e.g.
  `1–4`, `5–9`) and scroll sync highlights the covering block; line-aligned
  translations (Iliad, Ion, Apology) keep one row per unit. Checks: `npx
  tsc --noEmit`, 5 unit suites (incl. new translation-align), `npm run
  build`, browser probes (3-panel non-overlap at 1280, Esc step-by-step,
  T/L shortcuts, Clouds blocks + scroll sync, Ion drawer unchanged).
- 2026-12-30 21:30 CST: Pushed reading-aid + paging batch (single commit):
  persisted reader preferences + “Hide parses” text-only mode; Morpheus
  grammar-code explanations (hover titles, panel plain-English line, Grammar ?
  legend modal); per-word 🔊 Hear word + persisted TTS speed 0.7×/1×/1.3×;
  Lexicon drawer expands to corpus concordance occurrences; “Go to ref…”
  pager input and far `?ref=` deep links now open directly at the target page
  window (previously refs past ~1200 units failed the 40-page jump cap; e.g.
  Iliad 24.1 now loads Page 496 with 30 units in the DOM); Known-list filter;
  duplicate-slug bookmark title fix; treebank occurrence count now says
  “×N of M” when AGDT covers only part of a work; stale /api/llm CORS comments
  cleaned; committed `tools/verify_morph.py` and
  `scripts/test-experiential-astra.mjs`; `.cache-*` symlinks gitignored and
  local `shoot-ui-align.mjs` moved to `.qa-tools/`. Checks: `npx tsc
  --noEmit`, 4 unit suites (find-text, merge-features, morph-help, parse-rank),
  `npm run build`, browser probes (Iliad 24.1 windowed deep link + Prev/Next +
  page jump, Ion page-8 accumulation 216 units, word TTS synthesis, lexicon
  concordance, grammar modal, prefs/rate persistence across reload);
  Cloudflare Pages Git integration confirmed serving the latest bundle, push
  triggers the production build.
- 2026-12-30 00:28 CST: Pushed `b293d18` (T10 complete): word panel now offers
  a treebank-backed "List all in this work" occurrence list for the 13
  syntax-covered works (every occurrence line with dependency label; clicking
  jumps to the line; e.g. Antigone δεινός ×8 treebank occurrences), awaits
  AGDT syntax before rendering the concordance block, and falls back to the
  treebank-aligned count when the capped concordance works list has no entry.
  Checks: tsc, unit tests, all pipeline tests (workcards, notes --check 13
  forms/16 line refs, --eval-auto 10/10 passages 0 errors, concordance,
  syntax 30,924 units, etc.), `npm run build`; Cloudflare Pages `success`;
  live probe verified the new occurrence list on
  https://interlinear-greek.pages.dev/#/tlg0011/antigone?ref=96.
- 2026-12-30 00:20 CST: Pushed `a07b33c`, `58ae120`, `92b6136`: work-card
  character attestation (translation name/alias or Greek lemma) with
  aliases/Greek names added; notes gate checks every prose "Line N" reference
  belongs to the passage; client auto-notes wait for AGDT syntax and use
  treebank-gold lemmas (loading LSJ glosses for those lemmas when present);
  badges now read "Evidence-gated · prose draft" / "editorial prose · facts
  checked". Checks: tsc, all unit + pipeline tests (workcards 22 cards /
  characters attested; notes 13 forms, 13 LSJ, 16 line refs; auto-eval 10/10
  cold authors 0 errors), `npm run build`; Cloudflare Pages `success`. Live
  probe Iliad 1.11 auto notes: treebank evidence + Χρύσην (Χρύσης) with honest
  "no gloss loaded (uncertain)" because LSJ has no Χρύσης entry.
- 2026-12-30 00:02 CST: Pushed verification-cost improvements `3b6e0e2`
  (concordance uses AGDT treebank lemmas for aligned tokens: agreement with
  treebank gold 95.2% → 100% on aligned tokens; all 30,924 syntax units now
  verified position-wise in `test_syntax.py`), `25ea6c0` (machine evidence
  gates for notes; deterministic auto-assembled local-evidence notes for all
  units in reader; work-card keyTerms attested in each work's Greek text and
  catalog URNs checked; `build_notes.py --eval-auto` 10/10 passages including
  cold authors Quintus, Oppian, Longus, Achilles Tatius, Lucian: 120 forms,
  120 LSJ citations, 41 treebank checks, 5 meter claims, 0 errors) and
  `af69a12` (auto-notes readiness race fix). Cloudflare Pages build `success`.
  Live probe: Antigone 1.100 Notes opens "Auto-assembled · local evidence"
  with all six word forms/LSJ glosses, aligned translation, explicit
  uncertain notes, and optional BYOK button.
- 2026-12-29 23:43 CST: Pushed the full remaining roadmap (T3–T10) in commits
  `26385b1` (T5 particles), `14b6d2e` (T6 meters), `c08e1e8` (T7 work cards),
  `7c7fb5d` (T3 concordance), `70ed002` (T4 AGDT syntax), `2491f22` (T8
  translation comparison), `52a0ce9` (T9 notes), `f2776bb` (T10 dossier),
  `7b09b3b` (fixes), `486b44e` (docs); Cloudflare Pages build `success`.
  Checks run: `npx tsc --noEmit`, unit tests (`parse-rank`, `find-text`), and
  pipeline tests `test_priors`, `test_glosses`, `test_lsj_gloss`,
  `test_particles` (36 particles / 71 corpus refs), `test_meters` (10 works),
  `test_workcards` (22 cards), `test_concordance` (323 shards, 29.1 MB,
  Antigone δεινός ×13, Iliad 1.1 μῆνις), `test_syntax` (13 works, 30,924
  aligned units), `test_translations` (Butler Iliad/Odyssey), `build_notes.py
  --check` (2 passages, quoteCheck pass), `npm run build`. Local + live
  probes: Antigone work card / iambic trimeter tag / particle chips / Syntax
  subtree highlight (Ζεύς across lines + dependents) / Notes drawer; parodos
  1.100 shows lyric (parodos) with no foot pipes and the lyric note; Iliad
  μῆνις panel shows Term dossier ×118 + In this work ×12 + Murray translation
  snippet; English drawer Compare translations shows Butler column with
  word-level diff marks.
- 2026-12-29 23:02 CST: Pushed commit `5679514` (T2: numbered LSJ senses,
  accent-aware homograph glosses, citation scrub) to `main`; Cloudflare Pages
  Git-integration check `success`, production deployed. Local checks: `npx
  tsc --noEmit`, `node tests/unit/parse-rank.test.ts`,
  `node tests/unit/find-text.test.ts`, `python3 pipeline/test_lsj_gloss.py`,
  `python3 pipeline/test_glosses.py` (100,309 keys / 99,903 lemmas / 423
  accent-collision groups, 0 debris), `python3 pipeline/test_priors.py`,
  `npm run build`. Live probes on `https://interlinear-greek.pages.dev`:
  Iliad 1.24 θυμῷ shows lemma θυμός with gloss "soul, spirit…" (not θύμος's
  "warty excrescence"), side panel lists numbered senses I / I.2 / I.3 / II
  plus "Open in Logeion"; lexicon `θέα` returns both θεά (goddess) and θέα
  (sight) as separate cards.
- 2026-12-29 21:28 CST: Pushed commit `549285a` (reader features: find in
  text, expandable lexicon cards, known-words panel) to `main`; Cloudflare
  Pages Git-integration check `success`, production deployed. Local checks:
  `npx tsc --noEmit`, `node tests/unit/find-text.test.ts`,
  `node tests/unit/parse-rank.test.ts`, `python3 pipeline/test_priors.py`,
  `npm run build` (vite + postbuild slim). Live probes on
  `https://interlinear-greek.pages.dev`: Find box in Iliad 1.1 (`θεα` → 1/74,
  current hit is θεὰ), Known-list button in the vocab toolbar, lexicon `θεα`
  first card is θεά and expands to the full merged analysis + senses.
- 2026-12-29 17:09 CST: Pushed commit `3822751` (parse-ranking priors) to
  `main`; the Cloudflare Pages Git-integration check completed `success` and
  auto-deployed production (`https://interlinear-greek.pages.dev`). Local
  verification before push: `npx tsc --noEmit`, `node
  tests/unit/parse-rank.test.ts`, `python3 pipeline/test_priors.py` (42,799
  ambiguous surfaces, 0 mismatches vs morph), `python3
  pipeline/eval_priors.py` (95.3% top-1 / 90.2% ambiguous, baseline 75.9% /
  49.5%), `python3 pipeline/build_priors.py` idempotent (0 shards rewritten),
  `npm run build` (vite + postbuild slim; dist 276.7 MB, 24 priors shards =
  2.9 MB). Live probes: `/data/priors/d.json` 166,841 B valid JSON; Iliad 1.1
  default card for θεὰ is θεά (goddess); About page lists the AGDT 2.1 prior
  attribution.
- 2026-08-23 22:39 CST: Redeployed to Cloudflare Pages production
  (`https://interlinear-greek.pages.dev`) from commit `174131f`. Build: vite +
  postbuild brotli (~5.6 min; grc-only espeak wasm, search-index-grc.json
  regenerated). Deployed via staging dir (dist contents at root + `functions/`)
  — NOTE: `wrangler pages deploy .` from repo root is WRONG for this project:
  it namespaces assets under `/dist/*`, `/public/*` and serves raw source
  `index.html` at `/`. Correct procedure: copy `dist/.` + `functions/` into a
  temp stage dir, then `npx wrangler pages deploy <stage> --project-name
  interlinear-greek --branch main --commit-dirty=true`. Probes all passed:
  homepage 200 (built bundle), catalog.json "Hosea / Lat. Osee",
  /data/prosody/ion.json 200, /data/search-index-grc.json valid JSON,
  POST /api/llm {} → 400 validation, manifest.webmanifest 200.
- 2026-08-23: Cloudflare Pages is the ONLY active target
  (`https://interlinear-greek.pages.dev`). Vercel dormant-but-ready (see §2);
  legacy `greek-reader.vercel.app` deployment frozen/outdated; legacy
  `greek-reader-auv.pages.dev` project deleted.
- Earlier status log entries kept in git history.
