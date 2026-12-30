# Greek Reader

An interlinear reading environment for Ancient Greek. Read the whole
classical corpus — **Homer through Plutarch** (plus adjacent 2nd-century AD
authors), the **New Testament**, and the **Septuagint** — or paste any other
Greek text, with a Morpheus morphological analysis and an LSJ gloss aligned
under every single word — entirely from static JSON, with no backend.

## Features

- **56 authors, ~750 works** — epic, lyric and didactic poetry, tragedy,
  comedy, historiography, oratory, philosophy, the novel, Plutarch's Lives
  and Moralia, the 27 NT books, and 55 books of the Swete Septuagint.
- **Interlinear reader** — every unit of Greek is shown with parse cards
  beneath it: lemma (italic bold), morphological features, and a grey LSJ
  gloss. Verse units keep per-line rows (`1.1`); prose units flow as
  paragraphs with ref badges (`steph.17a`, `2.3`, `p12`).
- **Parse ranking** — Morpheus returns every analysis of a surface in its own
  order; the default card is now the candidate lemma most likely in context.
  `pipeline/build_priors.py` precomputes, for every ambiguous surface, a
  ranked lemma list from the Ancient Greek Dependency Treebank 2.1 (477k gold
  tokens, CC BY-SA 3.0 US) plus corpus frequency counts, shipped as
  `public/data/priors/{a–z}.json`. Leave-one-work-out top-1 accuracy on the
  treebank is 95% (90% on ambiguous tokens) against 76% in raw Morpheus order
  — see `pipeline/priors-eval.md`. Alternative analyses stay one click away,
  and a surface with no prior entry simply keeps Morpheus order.
- **Click for details** — clicking any word opens a side panel listing *all*
  of its Morpheus analyses plus the full LSJ dictionary entries for each
  lemma, with numbered LSJ senses (I, I.2, II…) cleaned of citation debris and
  an "Open in Logeion" link. Glosses are accent-aware: θυμός "spirit" and
  θύμος "thyme", θεά "goddess" and θέα "sight" stay distinct entries, with the
  accent-less key as a fallback for mismatched accentuations.
- **Concordance & term dossier** — the word panel shows exact corpus counts
  and example lines indexed by lemma (`public/data/concord/`, built by
  `pipeline/build_concordance.py`), including "In this work ×N" with
  translation snippets, a treebank-backed "List all in this work" occurrence
  list for the 13 syntax-covered works (each row jumps to its line), plus a
  single-click BYOK usage summary. Typing a Greek lemma in the home search
  also looks up its corpus-wide lemma concordance count and example lines.
- **Syntax layer** — 13 works carry AGDT 2.1 dependency syntax
  (`public/data/syntax/`); the Syntax toolbar toggle highlights the clicked
  word's dependency subtree across lines and the panel shows head/dependents.
- **Particles** — 36 discourse markers and particles
  (`public/data/particles.json`) are chipped under lines and explained in the
  panel with combinations and corpus-verified example references.
- **Meter metadata** — confident meter sections (`public/data/meters.json`)
  label refs (e.g. iambic trimeter / lyric) and lyric passages say scansion is
  not automatic instead of drawing misleading foot pipes.
- **Work cards** — 22 flagship works carry an "About this work" card
  (`public/data/work-cards/`) with date, occasion, characters, clickable key
  terms and sources. Tests auto-verify catalog URNs, key-term attestation in
  the work's Greek text + LSJ lookup, and character attestation in the
  translation or Greek lemmas; prose is labelled editorial.
- **Translation comparison** — Iliad and Odyssey ship Butler's public-domain
  prose translation beside Murray's in the English drawer, with a side-by-side
  toggle and word-level diff highlighting.
- **Close-reading notes** — `❖ Notes` on each unit opens a four-tab
  evidence-grounded drawer (what it says / how it says it / scholars differ /
  afterlife) plus a **My note** tab for private per-line annotations stored
  in localStorage and exportable/importable from About. Two curated draft
  passages ship (`public/data/notes/`); every
  other unit gets **auto-assembled local-evidence notes** (ranked lemma +
  verbatim LSJ gloss + AGDT relations + particles/meter + aligned translation)
  with no model call or human review, with optional single-click BYOK prose
  enrichment. Curated/generated passages pass machine evidence gates
  (form in passage, lemma candidate, LSJ lemma+section label, meter against
  meters.json, treebank lemma agreement, quoteCheck) — see
  `pipeline/build_notes.py`, `pipeline/prompts/close-reading-v1.md`,
  `pipeline/notes-eval.md`. Auto-assembled notes prefer the AGDT treebank
  lemma where a unit is aligned, matching the pipeline generator.
- **Paste & Parse** — tokenise and analyse arbitrary Greek text on the fly
  (elision-aware tokenizer; reports how many tokens Morpheus could not
  parse).
- **Reader controls** — show/hide glosses and parse cards (text-only reading
  mode), A− / A+ text sizing (all remembered in localStorage), a
  “Go to ref…” citation box, “Load more” pagination over ≤1 MB part files,
  and **Find in text** — searches every unit of the current work
  (accent-insensitive, Greek or Beta Code, single words or phrases within a
  line/chunk), steps through matches with Enter/Prev/Next, pages forward to
  far hits and highlights them in place. Far `?ref=` deep links open directly
  at the requested page window instead of rendering hundreds of earlier pages.
- **Grammar code help** — every parse card's Morpheus shorthand (`N · fem acc
  sg · is_ews`, `w_stem,reg_conj`, `epic doric ionic aeolic`) has a hover
  expansion, the word panel spells it out in plain English, and the toolbar
  “Grammar ?” legend explains parts of speech, features, dialects, declensions
  and stems.
- **Lexicon drawer** — one search box accepting Greek or Beta Code forms and
  LSJ headword prefixes; every result expands on click to show its merged
  morphological analyses, all LSJ senses, and (when indexed) corpus-wide
  concordance counts with clickable example lines. While reading Homer, the
  Autenrieth and Cunliffe Homeric dictionaries join the LSJ as sources.
- **Known words** — "Mark known ✓" in the word panel, "Mark page known" in
  bulk, and a **Known list** panel to review or filter saved words (with
  lazy glosses and click-through to the lexicon). Vocab stays in
  localStorage, exportable/importable from About.
- **Ancient Greek TTS** — offline, on-device speech via espeak-ng WASM with the
  `grc` (Ancient Greek, reconstructed pronunciation) voice — robotic but
  faithful, never modern Greek. Per-line 🔊 buttons next to every ref, a
  word-level 🔊 Hear word button in the word panel, selectable 0.7×/1×/1.3×
  speed (remembered), plus a global ▶ Play / ⏸ Pause bar; the WASM
  (`espeak-ng.wasm`, ~18 MB) is bundled in `public/`/`dist` and cached by the
  service worker. If the WASM or `grc` voice is unavailable, playback fails
  with an explicit error — there is deliberately no modern-Greek fallback
  speaking path.
- **Static JSON shards** — morphology and glosses are alphabet-sharded JSON
  files fetched lazily per page; texts load part-by-part as you read. No
  server, no database: any static host works.

## Quick start

```sh
npm install
npm run dev        # dev server (Vite)
npm run build      # production build → dist/
npm run preview    # serve the production build locally
```

The data files are committed under `public/data/`, so the built site works out of the box. No env vars or DB required.

### Build steps (full rebuild)

```sh
python3 pipeline/make_manifest.py      # inventory sources → manifest.json (.cache-corpus/)
python3 pipeline/fetch_sources.py      # download TEI → .cache-corpus/texts/
python3 pipeline/build_corpus.py       # parse + Morpheus crunch → public/data/texts/ + morph/
python3 pipeline/build_glosses.py      # LSJ → public/data/gloss/
python3 pipeline/build_priors.py       # AGDT 2.1 → public/data/priors/ (.cache-treebank/)
python3 pipeline/build_translations.py # public-domain EN → public/data/trans/ (.cache-trans/)
python3 pipeline/build_dicts.py        # Autenrieth Homeric Dict. → public/data/dicts/ (.cache-dicts/)
python3 pipeline/build_syntax.py       # AGDT XML → public/data/syntax/ (13 aligned works)
python3 pipeline/build_concordance.py  # lemma concordance → public/data/concord/ (uses syntax overrides; 29 MB)
python3 pipeline/build_alt_translations.py # Butler Iliad/Odyssey → public/data/trans/*--butler.json
npm run build                          # Vite → dist/ (with .gz/.br precompression)
```

Morphology rebuild requires the locally patched Morpheus `cruncher` (see `third_party/morpheus-patches/`); other steps are stdlib-only Python.

### Development method

Pipeline-driven, spec-first: `pipeline/*.py` are the source of truth for corpus + morphology + glosses; `src/` is a thin static reader over the emitted JSON. Changes flow `pipeline → public/data/ → Vite → dist/`. No backend, no mocks — tests (Playwright) run against static files. Forks keep `public/data/` licenses intact and preserve CC BY-SA attribution. Current backlog and handoff notes are kept in `ROADMAP.md`.

### Dependencies

| package | version | license | function |
| --- | --- | --- | --- |
| `vite` | ^6.0.0 | MIT | dev server + build (Rollup + esbuild) |
| `typescript` | ^5.6.0 | Apache-2.0 | static typing (compile-time only) |
| `espeak-ng` | ^1.0.2 | GPL-3.0-or-later | offline TTS WASM `grc` voice (dynamic import, separate from code license) |
| `playwright-core` | ^1.49.0 | Apache-2.0 | browser automation for interaction tests |

Transitives via Vite: `esbuild` (MIT), `rollup` (MIT), `postcss` (MIT). All permissive and compatible with the project's dual MIT OR Apache-2.0 code license. The WASM (`public/espeak-ng.wasm`) is GPL-3.0-not-MIT/Apache (see `LICENSE`).

## Data pipeline

`pipeline/` contains Python 3 (stdlib-only) scripts:

| script | purpose |
| --- | --- |
| `betacode.py` | Unicode ⇄ TLG Beta Code conversion + accent-stripped lookup keys |
| `make_manifest.py` | inventories both source repos via the GitHub git-trees API + CTS `__cts__.xml` metadata (cached in `.cache-corpus/`) and emits `manifest.json`: one entry per work (id, author, title, urn prefix, license, source file list) |
| `fetch_sources.py` | downloads every manifest TEI file into `.cache-corpus/texts/` (one curl per file, retried, size-validated) |
| `build_corpus.py` | the corpus builder: parses both repos' TEI shapes into units (verse `<l>` lines; prose `<p>` split into ≤60-word chunks), batch-analyses every unique word form corpus-wide with the Morpheus `cruncher` (5k-form stdin chunks, echo-sync), and emits `public/data/catalog.json`, `public/data/texts/<tlg>/<work>-partNN.json` and `public/data/morph/{a–z}.json`. Files that fail parsing twice are logged to `pipeline/ingest-failures.md` and skipped |
| `build_work.py` | legacy single-work builder (*Iliad* 1 prototype; superseded by `build_corpus.py`) |
| `build_glosses.py` | extracts headword + up to 6 numbered senses (LSJ labels `I`, `I.2`, `II`…) per entry from the LSJ digitisation (`greatscott01–86.xml`, cached in `.cache-lsj/`), scrubs citation debris (`cf.`, `al.`, `(lyr)`, `(Hsch)`…), converts Beta Code headwords to Unicode, and emits `public/data/gloss/{a–z}.json`: stripped-key entries (fallback) plus accent-kept exact keys for homograph groups (θυμός vs θύμος) |
| `test_glosses.py` | data-contract tests for the shipped gloss index: numbered senses, accent homograph probes (θυμός/θύμος, θεά/θέα), length caps and zero citation debris |
| `build_priors.py` | downloads AGDT 2.1 (`PerseusDL/treebank_data`, `v2.1/Greek`, cached in `.cache-treebank/`) and emits the per-surface lemma-ranking priors `public/data/priors/{a–z}.json`. Scoring formula, lookup keys (accents kept, elision apostrophes dropped) and tie-breaks are documented in the module docstring |
| `eval_priors.py` | leave-one-work-out acceptance harness for the priors (`--write` regenerates `pipeline/priors-eval.md`); mirrors the frontend's prose dialect penalty |
| `build_concordance.py` | indexes all 7.97M corpus tokens by lemma (priors + unambiguous morph fallback, overridden by AGDT treebank lemmas for aligned tokens — raises agreement with treebank gold from 95.2% to 100% on aligned tokens); emits `public/data/concord/<xx>.json` with exact per-work counts and capped example lines (29.3 MB, <32 MB contract checked by `test_concordance.py`) |
| `build_syntax.py` | parses `.cache-treebank/` AGDT 2.1 XML, matches works by CTS urn, aligns tokens strictly per line to catalog units, and emits `public/data/syntax/<tlg>--<work>.json` (13 works, 30,924 aligned units) |
| `build_alt_translations.py` | parses Perseus `-eng4` TEI into paragraph-anchored secondary translations (Butler Iliad/Odyssey) and registers `translations[]` in `catalog.json`; `test_translations.py` checks them |
| `build_notes.py` | evidence-gated notes pipeline: `--check` verifies forms in passage, lemma candidates, LSJ lemma+section labels, meter claims, treebank lemma agreement, evidence refs and quoteCheck; `--auto` deterministically assembles notes from local evidence; `--eval-auto` runs the 10-passage evaluation including cold authors (Quintus, Oppian, Longus, Achilles Tatius, Lucian); `--bundle` prints a passage bundle; `--generate` optionally calls an OpenAI-compatible endpoint. Prompt in `pipeline/prompts/close-reading-v1.md`, report in `pipeline/notes-eval.md` |
| `test_priors.py` | data-contract tests for the shipped priors against `public/data/morph` + regression probes (θεά, Διός, θυμῷ, τε, εἰ, ἐξ, ἀλλ') |
| `build_dicts.py` | builds the specialised per-author dictionaries under `public/data/dicts/`: walks the Perseus Hopper entry chain for **Autenrieth's Homeric Dictionary** (1891, public domain; Perseus:text:1999.04.0073) with rate-limited, disk-cached, resumable fetching (`.cache-dicts/`), then shards plain-text entries by letter. Slater's *Lexicon to Pindar* was evaluated and **skipped** — De Gruyter, 1969, still in copyright |

Shard lookup key = `strip_accents(surface/lemma)`: lowercase, NFD, drop
combining marks, final sigma ς → σ. Shard file = first letter of the
Beta-Code transliteration of that key (`shard_key()` in `betacode.py`,
shared by all writers).

Rebuilding morphology requires the patched Morpheus `cruncher`; see
`third_party/morpheus-patches/`.

## Data layout

```
public/data/
  catalog.json                    # {"authors":[{name, tlg, works:[…]}]}
  texts/<tlg>/<work>-partNN.json  # {id, author, title, kind, units:[{ref, words}]}
  morph/<letter>.json             # {strippedForm: [{l: lemma, p: pos, f: features, x: extras}]}
  concord/<xx>.json               # lemma concordance (counts + examples, 2-letter Beta shards)
  syntax/<tlg>--<work>.json       # AGDT 2.1 aligned tokens per unit (13 works)
  particles.json                  # 36 particles: functions, combinations, verified refs
  meters.json                     # confident meter sections per work
  work-cards/<tlg>--<work>.json   # 22 draft "About this work" cards
  notes/<tlg>--<work>.json        # curated close-reading note passages
  gloss/<letter>.json             # {strippedLemma: {u, g, senses:[{n,text}]}}
                                  #  stripped keys are the accent-less fallback;
                                  #  accent-kept exact keys exist for homograph
                                  #  groups (θυμός vs θύμος, θεά vs θέα)
  priors/<letter>.json            # {strippedSurface: [[lemma, score], …]} — lemma
                                  #  ranking for ambiguous surfaces (accents kept;
                                  #  elision apostrophes dropped)
  dicts/<domain>/<letter>.json    # {strippedLemma: {u: lemma, g: entry text,
                                  #  src: "autenrieth"}} — domain-scoped
                                  #  specialised dictionaries (homer)
  trans/<workId>.json             # {workId, translator, year, license, source,
                                  #  alignment?, units:[{ref, text}]}
```

`trans/` holds aligned public-domain **English translations** (431 works).
Greek `units[].ref` strings are mirrored exactly; a Greek unit without an
entry in `units` renders without English. Prose alignments re-split section
text proportionally where chunk counts differ — those files carry
`"alignment":"loose"`. Works whose id is ambiguous in the catalog (e.g. two
`apology`s) use `<tlg>--<id>.json` and say so in
`catalog.json → work.translation.file`. The build is resume-safe:
`python3 pipeline/build_translations.py` (downloads cached under
`.cache-trans/`, gitignored).

Routes are catalog-driven: `#/<tlg>/<workId>` loads the work's part files
sequentially ("Load more" pagination). Old `#/iliad/1`-style links redirect
best-effort to their new catalog route.

## Deployment

Any static-file host works — the site is plain HTML/JS/CSS + JSON.

**Cloudflare Pages**

- Build command: `npm run build`
- Build output directory: `dist`
- (Node 18+ default environment is fine)

**Vercel**

- Framework preset: *Vite*
- Build command: `npm run build`
- Output directory: `dist`

No environment variables or serverless functions are required.

## Sources & Licenses

All code in this repository: **dual MIT OR Apache-2.0 at your choice** (see `LICENSE`, `LICENSE-MIT`, `LICENSE-APACHE`; SPDX `MIT OR Apache-2.0`, Rust model). The data under `public/data/` is **not** MIT/Apache — it derives from CC BY-SA sources below and is distributed under corresponding ShareAlike terms, independent of the code license. See `LICENSE` § Data License Note.

- **Morphological analysis** — [Morpheus](https://github.com/PerseusDL/morpheus),
  Perseus Digital Library, Tufts University. Licensed
  [CC BY-SA 3.0 US](https://creativecommons.org/licenses/by-sa/3.0/us/).
  Cite: Gregory Crane (ed.), *The Perseus Digital Library*, Tufts University.
  Local build patches are recorded in
  `third_party/morpheus-patches/0001-local.patch`.

- **Dependency syntax (`public/data/syntax/`)** and **parse-ranking priors
  (`public/data/priors/`)** — derived from the
  [Ancient Greek Dependency Treebank 2.1](https://github.com/PerseusDL/treebank_data)
  (PerseusDL/treebank_data, Tufts University; CC BY-SA 3.0 US) together with
  frequency counts from the site's own corpus. Generated by
  `pipeline/build_priors.py`; evaluation in `pipeline/priors-eval.md`.

- **Glosses** — Liddell, H. G., & Scott, R., revised and augmented by Jones,
  H. S., *A Greek–English Lexicon*, 9th ed. Oxford: Clarendon Press, 1940.
  Digitized text courtesy of the [LSJLogeion](https://github.com/helmadik/LSJLogeion)
  project by Helma Dik / Logeion (University of Chicago), licensed CC BY-SA 4.0,
  and of the [Perseus Digital Library](https://www.perseus.tufts.edu),
  Tufts University, licensed CC BY-SA 3.0 US. We gratefully credit **both**
  Perseus (Tufts) and Helma Dik / Logeion as requested by the maintainers.

- **Specialised dictionaries (`public/data/dicts/`)** — Georg Autenrieth,
  *A Homeric Dictionary for Schools and Colleges*, trans. Robert P. Keep
  (New York: Harper and Brothers, 1891). **Public domain** (author d. 1900,
  translator d. 1904); digitised text served by the
  [Perseus Digital Library](https://www.perseus.tufts.edu/hopper/text?doc=Perseus:text:1999.04.0073)
  (Perseus:text:1999.04.0073), with thanks to Perseus (Tufts) for the
  professional data entry. William J. Slater's *Lexicon to Pindar* was
  considered for a `pindar` domain and **deliberately not included**: it is
  De Gruyter 1969, still under active copyright (DOI
  [10.1515/9783110839289](https://doi.org/10.1515/9783110839289)); no
  public-domain machine-readable text exists.

- **Greek text — classical corpus** — via
  [PerseusDL/canonical-greekLit](https://github.com/PerseusDL/canonical-greekLit)
  (TEI XML, CTS URNs), licensed **CC BY-SA 3.0**. This includes the Homeric
  epics (Monro & Allen OCT), the tragedians, Aristophanes, Herodotus,
  Thucydides, Xenophon, the orators (Burnet's Plato, Bekker/OCT editions of
  the Attic orators), Aristotle, Pindar, Bacchylides, Theocritus, Callimachus,
  Apollonius Rhodius, Aratus, Polybius, Diodorus, Dionysius of Halicarnassus,
  Strabo, Pausanias, Plutarch (*Lives* + *Moralia*), Aelian, Lucian,
  Epictetus, Longinus, Longus, Achilles Tatius, Arrian, Aelius Aristides,
  Dio Chrysostom, Marcus Aurelius and more.

- **Greek text — New Testament** — *Novum Testamentum Graece*, ed. Brooke
  Foss Westcott & Fenton John Anthony Hort (Cambridge, 1881). The Greek
  text itself is in the **public domain**; the TEI encoding is via
  PerseusDL/canonical-greekLit (**CC BY-SA 3.0**). The restricted-licence
  SBLGNT edition was deliberately **not** used.

- **Greek text — Septuagint** — *Septuaginta*, ed. Henry Barclay Swete
  (Cambridge, 1895–1907, public domain), transcribed in TEI by the
  [OpenGreekAndLatin/First1KGreek](https://github.com/OpenGreekAndLatin/First1KGreek)
  project (with the University of Leipzig / Open Greek & Latin), licensed
  **CC BY-SA 4.0**. 55 books ingested, Genesis through Bel et Draco.

- **Greek text — Philo, Nicander, Epicurus, pseudo-Menander** — also from
  OpenGreekAndLatin/First1KGreek (**CC BY-SA 4.0**).

### English translations (`public/data/trans/`, all public domain)

- **Classical works (354)** — paired English editions from
  [PerseusDL/canonical-greekLit](https://github.com/PerseusDL/canonical-greekLit):
  A. T. Murray's Homer (*Iliad* 1924, *Odyssey* 1919), Godley's Herodotus
  (1920), Crawley's Thucydides (1914), Jebb's Sophocles, Smyth's Aeschylus,
  Fowler's Plato, and the rest of the Perseus translation corpus. Only
  editions with imprint years ≤ 1929 are ingested; the TEI header supplies
  translator and year, recorded per work in `catalog.json`.
- **New Testament (27 books)** — King James Version (KJV), 1769 standard text, public domain, via [`aruljohn/Bible-kjv`](https://github.com/aruljohn/Bible-kjv) JSON mirror.
- **Septuagint (50+ books)** — Sir Lancelot C. L. Brenton's translation (Samuel Bagster, London 1844; Apocrypha incl. 1 Esdras, Wisdom, Sirach, Maccabees, Daniel/Theodotion additions 1851), public domain, via [eBible.org](https://ebible.org/find/show.php?id=engBrenton) USFX.
- Where a prose translation's section chunking differs from the Greek, text
  is re-split proportionally and the file is marked `"alignment":"loose"`;
  line-level translations distributed from range-anchored prose (e.g.
  Murray's Homer) are likewise marked loose.

### Reference & inspiration

Early interlinear models that informed the UX (not data sources):

- [nodictionaries.com](https://www.nodictionaries.com) — word-by-word gloss model.
- [johnhboyer-sys/plato-reader](https://github.com/johnhboyer-sys/plato-reader) — minimal static Perseus morphology reader; informed the static-JSON/no-backend approach.
- [scaife.perseus.org](https://scaife.perseus.org) (Scaife Viewer) — Perseus CTS/TEI reading environment; reference for CTS URNs and passage navigation.

## Acknowledgments

With thanks to the **Perseus Digital Library** team at Tufts — Gregory
Crane, Lisa Cerrato, and the many contributors over three decades — whose
texts and tools underpin this project; to the **Open Greek & Latin /
First1KGreek** community (and its Leipzig partners) for the Swete
Septuagint, Philo and other texts; to **Helma Dik** and the **Logeion**
project at the University of Chicago for the digitized LSJ; to the
**Morpheus** maintainers and contributors for the analyzer that still has no
rival for Ancient Greek; and to every editor whose public-domain critical
editions — from Monro & Allen's Homer to Swete's Septuagint and Westcott &
Hort's Greek New Testament — made this corpus possible.
