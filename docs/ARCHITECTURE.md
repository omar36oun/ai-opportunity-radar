# Architecture

AI Opportunity Radar is a single Node.js process that serves a static browser UI and a small JSON API. State lives in one JSON file.

```
server.js                 entry point: reads config, listens on HOST:PORT
Start-Radar.bat           Windows one-click start (installs, starts, collects, opens the page)
src/
  config.js               env vars, data directory, file locations
  app.js                  createApp(): product routes, validation, hydration of product entities, /api/v2 evidence routes
  adapters/index.js       7 product discovery adapters + isolated, cached, parallel runner (via the SSRF-safe client)
  collectors/
    registry.js           metadata of the product adapters: family, licence / commercial-use status, enabled state
    radar-sources.js      metadata of the 10 radar collectors: family, licence, rate budget, optional key, terms link
  radar/                  the AI & Tech, Business and Trends pipeline
    collectors/           one module per service: github, huggingface, npm, hackernews, lobsters, producthunt, stackexchange, wikipedia
    signal.js             the signal contract: makeSignal() sanitises text, keeps http(s) links and finite numbers
    http.js               request helper over the SSRF-safe client: timeouts, size caps, optional keys sent only to their own host
    budget.js             sliding-window rate budgets per source
    runner.js             runs the enabled collectors in parallel with budgets, cache and isolation; builds the per-source report
    entities.js           merges signals about one thing into one entity: stable ids, daily readings (trail), source families
    topics.js             the Wikipedia topics the Trends tab tracks (validation, defaults)
    api.js                /api/v2 radar routes: overview, settings, your decisions, export; the what's-new comparison; chart series
  scoring/                evidence-based framework; see docs/SCORING.md
    evidence.js           evidence records: classes, provenance, validation, freshness, de-duplication
    relevance.js          category-aware relevance gate (whole-word lexicon, articles, off-category)
    derive.js             builds evidence from a stored product entity on every read (never persisted)
    derive-radar.js       builds evidence from a radar entity on every read
    radar-measures.js     numeric measures and the cohort they are ranked against (percentiles, no invented thresholds)
    framework.js          generic evaluator: null dimensions, coverage, confidence, status, rankScore
    registry.js           one active scorer per opportunity category; assess(entity, now)
    scorers/              product-v1 (legacy wrapper), product-v2, tech-v1, business-v1, trend-v1, helpers
  engine/
    entity-resolution.js  title normalisation, similarity, de-duplication, cross-source metrics, stable ids (products)
    source-families.js    maps a source label to its independence family
    scoring.js            legacy six-factor heuristic `product.v1` (frozen by golden tests)
    image-validator.js    URL/image heuristics + reachability check (SSRF-safe)
    enrich.js             GET /api/enrich – Open Graph / JSON-LD extraction
    execution-pack.js     POST /api/execution-pack – Ollama or rule-based copy
  nutshell/               "In a nutshell": a plain-language summary of ONE opened item (section "In a nutshell" below)
    content.js            what a summary may be written from: only text the source wrote, never scores, evidence or your marks
    prompt.js             the versioned prompt, the fencing of untrusted text, and the checks on what the model wrote back
    ollama.js             local-model client: probe, start-on-demand (through the launcher), one request at a time, timeout, cool-down, choice of an Arabic-capable model
    intro.js              the Wikipedia introduction of a tracked trend topic, fetched when the topic is opened (SSRF-safe client)
    cache.js              remembered summaries: a JSON file beside the database, 30 days, 600 entries, atomic writes
    service.js            decides what to show: ai | excerpt | insufficient | pending; one model run at a time; reader-leaves cancellation
    router.js             GET /api/v2/opportunities/:id/nutshell?lang=ar|en[&quick=1]
    text.js               small text helpers (scripts, sentences, cutting)
    index.js              createNutshell(): the wiring src/app.js uses
  local-model/translator.js the OPTIONAL English to Arabic translator: starts tools/translator/server.py on loopback on first use, one request at a time, idle stop after 15 min
  local-model/launcher.js starts the INSTALLED Ollama hidden (one model, one request at a time) and stops only the process id it started
  quality/index.js        the quality gate: main view or review list, with reasons, and the four dates (published, first seen, last collected, link checked)
  quality/linkcheck.js    bounded "is the original page still there?" after each refresh (SSRF-safe client)
  db/store.js             JSON read (corrupt-file recovery), atomic write, backup before schema upgrade
  db/migrations.js        schema versions with reversible up/down steps (pure functions)
  data/seed-products.js   five labelled sample entries for a fresh install
  util/safe-fetch.js      SSRF-safe HTTP client
  util/feed.js            dependency-free RSS/Atom reader (dates stay null when unknown, http(s) links only, markup and script dropped)
  collectors/feeds.js     the feed sources (publisher RSS, Hugging Face papers, DEV): data, licence notes, relevance words
  util/text.js            sanitizeText / safeHttpUrl for untrusted external text
shared/profit-calc.js     profit maths, used by the server AND served to the browser at /shared/
public/                   the browser UI, plain scripts with no build step (see "Browser UI" below and docs/DESIGN.md)
test/                     node:test suites (only *.test.js plus non-JS fixtures)
scripts/                  check-syntax.js, migrate-db.js, score-report.js, capture-screenshots.js, seed-demo-history.js, make-social-preview.ps1
docs/                     this folder; docs/strategy holds the research, the expansion plan and the checkpoint
```

## Data flow

**Products** (the original engine):

1. `POST /api/refresh` runs every adapter **in parallel**. Each adapter is wrapped so an exception or HTTP error becomes an `isolated_failure` entry in the report; the other adapters are unaffected. Results are cached for 3 minutes per adapter.
2. Adapter output is sanitised at the source (`sanitizeText`, `safeHttpUrl`): markup removed, only `http(s)` links kept. The runner then stamps every signal with its collector, **source family**, `retrievedAt` and `observedAt` (the source's own date, or `null`). Collectors that are disabled (Reddit by default) or excluded by `RADAR_COMMERCIAL_MODE` make no request.
3. Only **after** the network phase does the server read the database, run `deduplicateAndResolveEntities`, hydrate each entity, and write the file atomically. (Reading late means a slow refresh cannot overwrite a rating saved meanwhile.) Concurrent refresh requests share one in-flight run.
4. *Hydration* (`hydrateProductEntity`) derives, on every read: cross-source metrics, profit summary (via `shared/profit-calc.js`), image status and the six-factor score. Derived fields are recomputed rather than trusted from disk.
5. The browser fetches `/api/products` and renders rows with escaped text.

**Radar** (AI & Tech, Business, Trends):

```
collectors ──makeSignal──► signals ──runner (budget, cache, isolation)──► entity resolution (radar/entities.js)
   ──► database v2 (opportunities, with a daily trail of readings) ──► evidence (scoring/derive-radar.js)
   ──► category scorer (tech.v1 | business.v1 | trend.v1) ──► /api/v2 (radar/api.js) ──► UI (public/radar-*.js)
```

The same refresh button starts both paths. Before it merges new signals the radar saves a compact snapshot (status and score per item) as the *baseline*, so the screen can say what changed. Your decisions are stored on each item under `user`; a refresh never touches them.

## Storage

`data/hunter-db.json` (override with `RADAR_DATA_DIR`) holds `{ schemaVersion, lastUpdated, products: [...], opportunities: [...], settings: {...} }`.

- Writes go to a temp file and are renamed over the target (atomic on the same volume).
- The file carries a `schemaVersion` (current: **2**; a file without one is v0). Reading upgrades **in memory only**. The first save over an older file first copies it to `hunter-db.json.bak-v<from>-<timestamp>`, then writes the new schema. A file written by a newer build is refused, never overwritten. `scripts/migrate-db.js` upgrades or downgrades a file explicitly (always with a backup); going back to v1 is refused when it would discard radar items or settings, unless you allow the loss.
- v2 added `opportunities` (radar items) and `settings` (tracked topics, switched-off sources, refresh-on-start, the what's-new baseline, the last refresh report).
- A file that fails to parse is renamed `*.corrupt-<timestamp>` and the app starts empty instead of crashing.
- `GET /api/products` never writes.
- Sample products are merged in from `src/data/seed-products.js` on read; they carry `sample: true`.

## Entity resolution

Titles are lower-cased, stripped of punctuation, mapped through a small synonym table (e.g. *defogging → defogger*), and compared with Jaccard similarity over keyword sets (stop-words removed). Two items match when their canonical URLs are identical, their normalised titles are equal, or similarity ≥ 0.5. A merged entity gains a source. `sourceCount` (distinct adapter labels) still drives the legacy `crossSourceConfidence` (1 → 64, 2 → 82, 3 → 92). **Independence is counted by `familyCount`**: adapters that read the same index are one family. New entities get a deterministic id (hash of the normalised title). Radar entities are resolved by `radar/entities.js` (a repository, its npm package and a Show HN post about it become one entity).

## Scoring

`engine/scoring.js` is **`product.v1`, a frozen legacy baseline**: six keyword and source-count heuristics, each 0–100, with the overall score their rounded mean. It substitutes mid-range numbers for missing data and cannot tell irrelevant text from a product (measured in [strategy/LEGACY_SCORING_DEFECTS.md](strategy/LEGACY_SCORING_DEFECTS.md)). It is labelled `legacy-baseline`, `validated: false` everywhere it is shown.

The evidence-based path lives in `src/scoring/` and is described in [SCORING.md](SCORING.md). In short: each stored entity is turned into evidence records on every read (observations, inferences, assumptions, each with provenance and timestamps); a relevance gate runs first; the category's scorer scores only the dimensions that have evidence and leaves the rest unknown; `status`, `coverage`, `confidence` and `rankScore` follow from that. The result is attached to API responses as `assessment`; it is **never written to the database**. A registry keeps one active scorer per opportunity category, and a category with no scorer is reported as unsupported instead of being scored with a borrowed methodology.

## In a nutshell

A short plain-language paragraph under the title of the opened item, in the interface language. It is a **reading aid**: it is generated for one item, when that item is opened, and it is separate from the evidence system.

```
open an item ─► (250 ms pause) ─► GET .../nutshell?quick=1 ─► excerpt at once
                                  GET .../nutshell         ─► summary replaces it when written
service.get():  bare item           ─► "not enough information" (no model asked)
                remembered summary  ─► shown (cache key: id | language | content hash | prompt version | model setting)
                short source        ─► the source's own words, labelled as an excerpt
                model reachable?    ─► one run at a time, validated, remembered; else the excerpt with the reason
```

- **Four answers, never a guess.** `ai` (written by the local model from the source's own text, with the model named), `excerpt` (the source's own first sentences, labelled "not an AI summary"), `insufficient` (the source says too little; the reason is stated) and `pending` (a quick request while the model works). Trend topics have no description of their own, so their Wikipedia introduction is fetched on open (SSRF-safe client, own rate budget, cached) and used as the source, with a link.
- **Untrusted text.** Source text is flattened to plain text, fenced between two marker lines that carry a fresh random token, and described to the model as data. The answer is then checked: plain text only, one to three sentences, the requested language, no links, no claim of verification, proof, guarantee or score, no leaked markers, no scripts fused inside one word, and (in English) at least one meaningful word shared with the source. A refused answer is remembered, so the model is not asked again, and the reader sees the excerpt instead.
- **Languages.** Arabic summaries are requested only from a model family whose maker lists Arabic (`ARABIC_FAMILIES` in `ollama.js`). With an Arabic-capable model, Arabic for an English source is written in three runs (`generateArabic` in `service.js`): the English summary, its translation (`buildTranslation`), and a back-translation compared with the English (`roundTripOk`, at least 45% of the meaningful words must come back); Latin words in the Arabic must be names the English text wrote as names. When any step fails the reader gets the labelled English summary. With any other model an Arabic reader receives the English summary, labelled, which the opt-in translation can translate; a source written in Arabic is shown as its own excerpt, and so is a Hebrew source (`source-language`). `RADAR_NUTSHELL_ARABIC=on|off` overrides this.
- **Isolation from scoring.** The feature reads only named source-written fields, never writes the database, imports nothing from `src/scoring` or the evidence code, and runs on request only (never during a refresh). `test/nutshell-isolation.test.js` enforces this statically; the API tests prove scores, confidence and evidence status are byte-identical before and after.
- **Browser.** `public/radar-nutshell.js` keeps one state per item and language, debounces, cancels when you leave the item or change language, and patches only its own block. Everything from a source or the model is escaped.

## Security design

| Concern | Mitigation |
| --- | --- |
| SSRF via `/api/enrich`, image checks, collectors | `util/safe-fetch.js`: http(s) only; all resolved IPs must be public, validated inside the socket `lookup` (no DNS-rebinding gap); redirects followed manually and re-validated; byte and time limits. Collectors add per-source rate budgets |
| Stored XSS from feed text | Sanitised on ingest; escaped in every browser template (`esc()`); only `http(s)` links, opened with `rel="noopener noreferrer"`; a hostile translation is shown as text |
| Hostile source text reaching the model ("prompt injection") | Data fenced between randomised markers and never mixed with the rules; the answer is validated and shown only as escaped plain text; the feature cannot change a score, a confidence or an evidence status, whatever the model writes. Not a proof: a model can still paraphrase a boast, so the screen labels the text as model-written and possibly wrong |
| Unauthenticated write endpoints | Loopback bind by default; warning when `HOST` is changed |
| Malformed input | Values whitelisted, string sizes capped, JSON body ≤ 100 KB, generic 4xx/5xx JSON errors |
| Optional API keys | Environment variables only, attached to their own host, never logged, stored or returned |
| Data loss | Atomic writes, corrupt-file recovery, backup before a schema upgrade, refusal to downgrade over data |

## Browser UI

`public/` is a set of plain scripts that share globals, with no build step. `index.html` holds the shell and the older components' styles; `app.js` the product screens, sheets and settings; `radar-*.js` the workspace (core and state, icons, charts, rows, reading pane and decisions, the list view, radar settings) under one `RadarUI` namespace; `i18n*.js` the central dictionaries and the language switch; `radar-translate.js` the opt-in machine translation; `theme.css` the light and dark tokens. Rendering is template strings with every outside value escaped. The layout, the honesty rules, the colour system and the localisation design are described in [DESIGN.md](DESIGN.md).
