# Development

## Requirements

- Node.js 20 or newer
- npm
- Optional: [Ollama](https://ollama.com) for AI-generated sales copy; Chrome/Edge + `playwright-core` to regenerate screenshots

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
| `test/ui.test.js` | page stays Arabic/RTL, ar/en key parity, escaping of feed text in the evidence views (runs `public/*.js` in a VM, no browser) |
| `test/hygiene.test.js` | test directory layout (only `*.test.js` and non-JS fixtures) and a Node 20-compatible test command |

Tests never use the network: adapters are stubbed through `createApp({ runAdapters, dbFile })`. `npm test` may create an empty `data/` directory (git-ignored) because configuration creates it on load.

## Continuous integration

`.github/workflows/tests.yml` runs on every push and pull request, on Node 20 and 22: `npm ci` (fails if `package-lock.json` and `package.json` disagree), `npm run lint`, `npm test`, and a start of `server.js` followed by a request to `/api/health`. It never contacts the live data sources and never runs the Ollama path. To reproduce locally: `npm ci && npm run lint && npm test`.

Run `npm audit --omit=dev` occasionally; it is not part of CI, so that a new advisory does not break unrelated pull requests.

## Project conventions

- CommonJS, no build step, no transpilation. Keep dependencies minimal – Express is the only runtime dependency.
- Any text from outside the process is untrusted: sanitise on ingest (`util/text.js`) and escape on output (`esc()` in `public/app.js`).
- Any URL derived from untrusted data must be fetched with `util/safe-fetch.js`, never with bare `fetch`.
- Keep user-facing documentation in English. UI strings are currently Arabic.

## Regenerating screenshots

```bash
npm install --no-save playwright-core
npm start                                   # terminal 1
node scripts/capture-screenshots.js         # terminal 2
```

Set `BROWSER_CHANNEL=msedge` to use Edge, and `BASE_URL` for a different address. The script drives the real UI and writes to `screenshots/`. Run a refresh first if you want live cards next to the sample entries.

The evidence views have their own script. It builds a throwaway database of **synthetic** entities (clearly not real products or real feed items), starts the app on a free port, and needs no running server and no network:

```bash
PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node scripts/capture-evidence-screenshots.js
```

It writes `evidence-dashboard`, `evidence-details`, `settings-sources`, `evidence-dashboard-en` and `evidence-dashboard-mobile` into `screenshots/`.

## Running against real sources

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
