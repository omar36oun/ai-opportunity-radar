# Handover guide

Start here if you are a new developer (or a new AI session). Read `docs/strategy/CHECKPOINT.md` for status.

## Run it
- Windows: double-click `Start-Radar.bat` (installs, starts, collects, opens the page). Otherwise `npm ci && npm start`, open http://127.0.0.1:5050, press **Update all**.
- Tests: `npm test` (plain `node --test`; Node 20 and 22). Syntax check: `npm run lint`.

## Data flow
```
collectors (src/radar/collectors/*)  --makeSignal-->  signals (src/radar/signal.js contract)
  --runner (budgets, cache, isolation)-->  entity resolution (src/radar/entities.js)
  --> DB schema v2 (opportunities)  --> evidence (src/scoring/derive-radar.js)
  --> scorer (tech.v1 / business.v1 / trend.v1) --> API (src/radar/api.js) --> UI (public/radar-*.js)
```
Products keep their own path (src/adapters, product.v2). Assessments are derived on every read, never stored.

## Where to change things
| Task | File |
| --- | --- |
| Add a source | registry entry in `src/collectors/radar-sources.js` + module in `src/radar/collectors/` + add it to `IMPLEMENTATIONS` in `runner.js` + fixture test in `test/radar-collectors.test.js` |
| Change a weight/threshold | the scorer in `src/scoring/scorers/`, **and bump its version** |
| Add a UI string | both lists in `public/i18n-radar.js` (a test enforces equal keys) |
| Change the database shape | new step in `src/db/migrations.js` with `up`, `down`, and `losesData` if needed |

## Non-negotiable rules
Unknown stays unknown (null, never a neutral number). Independence is counted in source families.
Nothing is called "validated" except by the user. All network access goes through `safeFetch`.
Every new source documents its licence. No paid APIs. WUJUD AI is a different project.
