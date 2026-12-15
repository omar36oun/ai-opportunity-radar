# Architecture

AI Opportunity Radar is a single Node.js process that serves a static browser UI and a small JSON API. State lives in one JSON file.

```
server.js                 entry point: reads config, listens on HOST:PORT
src/
  config.js               env vars, data directory, file locations
  app.js                  createApp(): routes, validation, hydration of entities
  adapters/index.js       7 discovery adapters + isolated, cached, parallel runner (via the SSRF-safe client)
  collectors/registry.js  per-source metadata: family, licence / commercial-use status, enabled state
  scoring/                evidence-based framework (Phase 1); see docs/SCORING.md
    evidence.js           evidence records: classes, provenance, validation, freshness, de-duplication
    relevance.js          category-aware relevance gate (whole-word lexicon, articles, off-category)
    derive.js             builds evidence from a stored entity on every read (never persisted)
    framework.js          generic evaluator: null dimensions, coverage, confidence, status, rankScore
    registry.js           one active scorer per opportunity category; assess(entity, now)
    scorers/product-v1.js legacy wrapper (registry entry only)
    scorers/product-v2.js first evidence-based product scorer (weights, thresholds, statuses)
  engine/
    entity-resolution.js  title normalisation, similarity, de-duplication, cross-source metrics, stable ids
    source-families.js    maps a source label to its independence family
    scoring.js            six-factor heuristic score with explanations
    image-validator.js    URL/image heuristics + reachability check (SSRF-safe)
    enrich.js             GET /api/enrich – Open Graph / JSON-LD extraction
    execution-pack.js     POST /api/execution-pack – Ollama or rule-based copy
  db/store.js             JSON read (corrupt-file recovery), atomic write, backup before schema upgrade
  db/migrations.js        schema versions with reversible up/down steps (pure functions)
  data/seed-products.js   five labelled sample entries for a fresh install
  util/safe-fetch.js      SSRF-safe HTTP client
  util/text.js            sanitizeText / safeHttpUrl for untrusted external text
shared/profit-calc.js     profit maths, used by the server AND served to the browser at /shared/
public/                   index.html (RTL UI shell + CSS), app.js (UI logic), i18n.js (ar/en dictionary scaffold)
test/                     node:test suites
scripts/                  start.bat, check-syntax.js, capture-screenshots.js, migrate-db.js, score-report.js
```

## Data flow

1. `POST /api/refresh` runs every adapter **in parallel**. Each adapter is wrapped so an exception or HTTP error becomes an `isolated_failure` entry in the report; the other adapters are unaffected. Results are cached for 3 minutes per adapter.
2. Adapter output is sanitised at the source (`sanitizeText`, `safeHttpUrl`): markup removed, only `http(s)` links kept. The runner then stamps every signal with its collector, **source family**, `retrievedAt` and `observedAt` (the source's own date, or `null`). Collectors that are disabled (Reddit by default) or excluded by `RADAR_COMMERCIAL_MODE` make no request.
3. Only **after** the network phase does the server read the database, run `deduplicateAndResolveEntities`, hydrate each entity, and write the file atomically. (Reading late means a slow refresh cannot overwrite a rating saved meanwhile.) Concurrent refresh requests share one in-flight run.
4. *Hydration* (`hydrateProductEntity`) derives, on every read: cross-source metrics, profit summary (via `shared/profit-calc.js`), image status and the six-factor score. Derived fields are recomputed rather than trusted from disk.
5. The browser fetches `/api/products` and renders cards with escaped text.

## Storage

`data/hunter-db.json` (override with `RADAR_DATA_DIR`) holds `{ lastUpdated, products: [...] }`.

- Writes go to a temp file and are renamed over the target (atomic on the same volume).
- The file carries a `schemaVersion` (current: 1; a file without one is v0). Reading upgrades **in memory only**. The first save over an older file first copies it to `hunter-db.json.bak-v<from>-<timestamp>`, then writes the new schema. A file written by a newer build is refused, never overwritten. `scripts/migrate-db.js` upgrades or downgrades a file explicitly (always with a backup).
- A file that fails to parse is renamed `*.corrupt-<timestamp>` and the app starts empty instead of crashing.
- `GET /api/products` never writes.
- Sample entries are merged in from `src/data/seed-products.js` on read; they carry `sample: true`.

## Entity resolution

Titles are lower-cased, stripped of punctuation, mapped through a small synonym table (e.g. *defogging → defogger*), and compared with Jaccard similarity over keyword sets (stop-words removed). Two items match when their canonical URLs are identical, their normalised titles are equal, or similarity ≥ 0.5. A merged entity gains a source. `sourceCount` (distinct adapter labels) still drives the legacy `crossSourceConfidence` (1 → 64, 2 → 82, 3 → 92). **Independence is counted by `familyCount`**: adapters that read the same index are one family. New entities get a deterministic id (hash of the normalised title).

## Scoring

`scoring.js` is **`product.v1`, a frozen legacy baseline**: six keyword and source-count heuristics, each 0–100, with the overall score their rounded mean. It substitutes mid-range numbers for missing data and cannot tell irrelevant text from a product (measured in [strategy/LEGACY_SCORING_DEFECTS.md](strategy/LEGACY_SCORING_DEFECTS.md)). It is labelled `legacy-baseline`, `validated: false` everywhere it is shown.

The evidence-based path lives in `src/scoring/` and is described in [SCORING.md](SCORING.md). In short: each stored entity is turned into evidence records on every read (observations, inferences, assumptions, each with provenance and timestamps); a relevance gate runs first; `product.v2` scores only the dimensions that have evidence and leaves the rest unknown; `status`, `coverage`, `confidence` and `rankScore` follow from that. The result is attached to API responses as `assessment`; it is **never written to the database**. A registry keeps one active scorer per opportunity category, and a category with no scorer is reported as unsupported instead of being scored with a borrowed methodology.

## Security design

| Concern | Mitigation |
| --- | --- |
| SSRF via `/api/enrich`, image checks | `util/safe-fetch.js`: http(s) only; all resolved IPs must be public, validated inside the socket `lookup` (no DNS-rebinding gap); redirects followed manually and re-validated; byte and time limits |
| Stored XSS from feed titles | Sanitised on ingest; escaped in every browser template (`esc()`) |
| Unauthenticated write endpoints | Loopback bind by default; warning when `HOST` is changed |
| Malformed input | Ratings whitelisted, string sizes capped, JSON body ≤ 100 KB, generic 4xx/5xx JSON errors |
| Data loss | Atomic writes, corrupt-file recovery |

## Browser UI

`public/app.js` is a plain-script SPA: global state (`products`, filters, mode), template-string rendering into `#productsGrid`, and bottom-sheet dialogs for details, profit and execution pack. The code is functional but monolithic; splitting it into modules is a reasonable future refactor. Cards show an evidence status chip; the details sheet shows the assessment (dimensions with unknowns spelled out, what to verify next) and loads the evidence list from `/api/v2/opportunities/:id`. `i18n.js` holds the Arabic and English dictionaries for the newer text (Arabic and RTL remain the default; older strings are still written in place and migrate gradually).
