# Development

## Requirements

- Node.js 20 or newer
- npm
- Optional: [Ollama](https://ollama.com) for AI-generated sales copy; Chrome or Edge, and Node 22+, to regenerate the screenshots

## Setup

```bash
npm install
npm start          # http://127.0.0.1:5050
```

## Scripts

| Command | What it does |
| --- | --- |
| `npm start` | Start the server |
| `npm test` | Run all tests (`node --test`, which finds the files in `test/` on Node 20 and later; a glob needs Node 21+, so none is used) |
| `node scripts/migrate-db.js <file> --to <n> [--dry-run]` | Upgrade or downgrade a database file to schema version *n*, always writing a backup first |
| `npm run lint` | Syntax-check every `.js` file (no linter dependency) |

## Tests

| File | Covers |
| --- | --- |
| `test/engine.test.js` | normalisation, entity resolution, de-duplication, scoring, profit maths, execution-pack schema and input parsing, image validation |
| `test/adapters.test.js` | RSS parsing and sanitising, failure isolation, caching |
| `test/security.test.js` | public-IP classification, SSRF refusal (a local server must receive zero requests), text/URL sanitising |
| `test/api.test.js` | every HTTP endpoint against a temp database: read-without-write, rating validation, refresh, concurrency, corrupt DB, error shape |
| `test/adapters-contract.test.js` | every adapter against synthetic fixtures through an injected fetch: signal shape, sanitising, families, disabled / commercial-mode policy, failure isolation |
| `test/families.test.js` | source families, independent counting, the honest observation window, stable ids |
| `test/collectors.test.js` | registry completeness, licensing status, enable and commercial-mode policy |
| `test/migrations.test.js` | schema upgrade, reversibility, backup before upgrade, reads never write |
| `test/legacy-scoring.test.js` | golden numbers and pinned defects of the frozen `product.v1` |
| `test/evidence.test.js` | evidence records: validation (unsupported claims are rejected), freshness, staleness, de-duplication, independent families |
| `test/relevance.test.js` | relevance gate: irrelevant headlines, listicles, off-category text, whole-word matching, held-out set |
| `test/scoring-framework.test.js` | properties P1 to P7 and regressions: duplicates, stale and missing evidence, unsupported claims, statuses, versioning |
| `test/scoring-api.test.js` | `/api/v2/opportunities`, `/api/v2/scorers`, assessments never persisted |
| `test/radar-collectors.test.js` | the ten radar collectors and the runner against synthetic fixtures through an injected fetch: signal shape, budgets, isolation, policy, optional keys sent only to their own host |
| `test/radar-entities.test.js` | radar entity resolution, your decisions, schema v2 |
| `test/radar-scoring.test.js` | `tech.v1`, `business.v1`, `trend.v1`: properties P1 to P7 and regressions (irrelevant items, duplicate families, stale evidence, missing values) |
| `test/radar-api.test.js` | the radar HTTP API: refresh orchestration, listing, your decisions, settings, export, security of each |
| `test/radar-changes.test.js` | honesty flags, the what's-new baseline and per-item diff, chart series, overview counters |
| `test/ui.test.js` | the workspace (runs `public/*.js` in a VM, no browser): Arabic/RTL default, key parity, escaping of source text, rows, reading pane, decisions, honest charts, sorting and filters, theme tokens (contrast, neutral dark surfaces), refresh panel |
| `test/i18n-products.test.js` | the central dictionaries: key and placeholder parity, wrong-language entries, brand name and tab title, instant switch and persistence, no Arabic outside the dictionaries, source/status/licence/region names, the legacy engine's sentences, evidence claims |
| `test/reasons.test.js` | `RadarReasons`: every mapped server sentence, numbers and names carried through, drift against the server files |
| `test/translate.test.js` | the opt-in machine translation: off by default, consent, no cookies or referrer, caching, limits, failure handling, hostile output shown as text |
| `test/nutshell-content.test.js` | what a summary may be written from: source-authored text only, the rules per source and kind, levels, hashing |
| `test/nutshell-prompt.test.js` | the prompt (untrusted text only between markers, in plain text), and the checks on the answer: markup, links, claims, language, garbled Arabic, answers unrelated to the source |
| `test/nutshell-translator.test.js` | the optional translator: validation of translated Arabic, the process lifecycle (a Node script plays the server), `server.py --fake` when Python exists, and the service paths with a fake translator |
| `test/nutshell-cache.test.js` | the summary cache: expiry, size cap, atomic writes, forgiving reads |
| `test/nutshell-ollama.test.js` | the local-model client against a fake fetch and a real loopback server: probe, model choice (Arabic-capable families), timeout, cool-down, redirects refused, reader leaving |
| `test/nutshell-intro.test.js` | the Wikipedia introduction of a trend topic: SSRF-safe client, budget, caching, ambiguity and failures |
| `test/nutshell-service.test.js` | every path of the decision: summary, remembered, excerpt, insufficient, missing description, model failure and timeout, language switching, misleading content, queue, cancellation, Arabic routing |
| `test/nutshell-api.test.js` | the endpoint end to end (real app, stub Ollama): contract, validation, cross-site refusal, scores and the database unchanged, refresh never calls the model |
| `test/nutshell-isolation.test.js` | static guards: the feature imports nothing from scoring, reads only allowed fields, writes only its own cache, makes one kind of network call each |
| `test/nutshell-ui.test.js` | the block in every state and both languages, escaping, debounce, two steps, cancellation, retry, memory bound, wiring |
| `test/hygiene.test.js` | test directory layout (only `*.test.js` and non-JS fixtures) and a Node 20-compatible test command |

Tests never use the network or a browser: adapters are stubbed through `createApp({ runAdapters, dbFile })`. `npm test` may create an empty `data/` directory (git-ignored) because configuration creates it on load.

## Continuous integration

`.github/workflows/tests.yml` runs on every push and pull request, on Node 20 and 22: `npm ci` (fails if `package-lock.json` and `package.json` disagree), `npm run lint`, `npm test`, and a start of `server.js` followed by a request to `/api/health`. It never contacts the live data sources and never runs the Ollama path. To reproduce locally: `npm ci && npm run lint && npm test`.

Run `npm audit --omit=dev` occasionally; it is not part of CI, so that a new advisory does not break unrelated pull requests.

## Project conventions

- CommonJS, no build step, no transpilation. Keep dependencies minimal – Express is the only runtime dependency.
- Any text from outside the process is untrusted: sanitise on ingest (`util/text.js`) and escape on output (`esc()` in `public/app.js`).
- Any URL derived from untrusted data must be fetched with `util/safe-fetch.js`, never with bare `fetch`.
- Keep user-facing documentation in English. Interface text lives only in the dictionaries (`public/i18n*.js`), in Arabic and English; see [DESIGN.md](DESIGN.md).

## Regenerating screenshots

`scripts/capture-screenshots.js` photographs a **running** app: it starts a local Chrome or Edge in headless mode (no packages to install) and saves PNG files into `screenshots/`. It needs Node 22+ (built-in WebSocket); on Node 20.10+ run it as `node --experimental-websocket scripts/capture-screenshots.js`. It never presses "Update all", so it makes no network request of its own.

```bash
npm start                                   # terminal 1: the data you want to show
node scripts/capture-screenshots.js         # terminal 2: all scenes
node scripts/capture-screenshots.js --only ai-tech-ar-dark,trends-ar-dark --base http://127.0.0.1:5091 --out /tmp/shots
```

Options: `--base` (address of the app, default `http://127.0.0.1:5050`), `--out` (folder, default `screenshots/`), `--only` (comma-separated scene names; the list is `SCENES` in the script). `BROWSER_PATH` names the browser executable if it is not found automatically.

**The committed pictures use live data plus synthetic history**, because a fresh database has no history to draw and no baseline to compare with. To reproduce them without touching your own data:

```bash
RADAR_DATA_DIR=/tmp/radar-real PORT=5090 npm start    # press "Update all" once, then stop it
node scripts/seed-demo-history.js /tmp/radar-real /tmp/radar-demo
RADAR_DATA_DIR=/tmp/radar-demo PORT=5091 npm start
node scripts/capture-screenshots.js --base http://127.0.0.1:5091
```

On Windows PowerShell set the variables first, for example `$env:RADAR_DATA_DIR = "C:\temp\radar-real"; $env:PORT = "5090"; npm start`.

The `nutshell-*` scenes photograph the "In a nutshell" block. `nutshell-ai-*` and `mobile-nutshell-*` need a running local Ollama: the script waits (up to `--summary-wait` seconds, default 150) until the summary has been written, and the first one is slow while the model loads. `nutshell-excerpt-*` and `nutshell-insufficient-*` need an instance **without** a model: start a second copy of the data folder with `RADAR_NUTSHELL_AI=off` and pass its address with `--base`. The `execution-pack` scene also calls Ollama when one is reachable, so photograph it with Ollama stopped (it then shows the rule-based pack).

The category scenes (`ai-tech-*`, `products-en-light`, `business-*`, `trends-*`) open the first item of a tab, so they show whatever summary that item already has: run the model scenes first, or keep the summary cache, if you want them to show model-written text. The social preview card is built from `business-en-light.png` by `scripts/make-social-preview.ps1` (Windows PowerShell; GitHub takes the file only through the repository's Settings).

`seed-demo-history.js` copies the database, adds invented earlier readings and a "yesterday" baseline to the copy, and refuses to overwrite an existing database or to write into the source folder. Never use that copy for real research, and describe any picture taken from it as "live data with synthetic history" (the README does). If you add a scene, drive the page with its own global functions (`RadarUI.setCategory`, `setNav`, `openProfitSheet`, ...) so the script stays in step with the UI, and look at every picture before committing it.



`POST /api/refresh` (the UI button) contacts the public sources listed in [DATA_SOURCES.md](DATA_SOURCES.md). `GET /api/sources` shows the outcome of recent runs.

## Useful endpoints

| Method & path | Purpose |
| --- | --- |
| `GET /api/products` | All entities with derived fields |
| `POST /api/refresh` | Run adapters, merge, persist |
| `POST /api/rate` | `{ id, rating: winner\|maybe\|skip\|none }` |
| `POST /api/profit-calc` | Profit maths |
| `POST /api/execution-pack` | `{ name, mode, sellPrice, … }` → ad / video / landing copy |
| `GET /api/enrich?url=` | Page metadata (SSRF-guarded) |
| `GET /api/sources`, `GET /api/health`, `GET /api/openapi.json` | Introspection |
