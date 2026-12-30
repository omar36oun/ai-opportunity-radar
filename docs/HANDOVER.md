# Handover guide

Start here if you are a new developer (or a new AI session). Read `docs/strategy/CHECKPOINT.md` for status.

## Run it
- Windows: double-click `Start-Radar.bat` (installs, starts, collects, opens the page). Otherwise `npm ci && npm start`, open http://127.0.0.1:5050, press **Update all**.
- Tests: `npm test` (plain `node --test`; Node 20 and 22). Syntax check: `npm run lint`.
- Screenshots: `node scripts/capture-screenshots.js` (see docs/DEVELOPMENT.md). Interface rules, colours and localisation: docs/DESIGN.md.

## Data flow
```
collectors (src/radar/collectors/*)  --makeSignal-->  signals (src/radar/signal.js contract)
  --runner (budgets, cache, isolation)-->  entity resolution (src/radar/entities.js)
  --> DB schema v2 (opportunities)  --> evidence (src/scoring/derive-radar.js)
  --> scorer (tech.v1 / business.v1 / trend.v1) --> API (src/radar/api.js) --> UI (public/radar-*.js)
```
Products keep their own path (src/adapters, product.v2). Assessments are derived on every read, never stored.
"In a nutshell" is a separate, read-only branch: opening an item asks `src/nutshell` (GET `/api/v2/opportunities/:id/nutshell`) for a summary written from the item's own source text; it never touches scoring or the database.

## Where to change things
| Task | File |
| --- | --- |
| Add a source | registry entry in `src/collectors/radar-sources.js` + module in `src/radar/collectors/` + add it to `IMPLEMENTATIONS` in `runner.js` + fixture test in `test/radar-collectors.test.js` |
| Change a weight/threshold | the scorer in `src/scoring/scorers/`, **and bump its version** |
| Add a UI string | both languages of the right dictionary (`public/i18n.js` shared, `i18n-radar.js` radar screens, `i18n-products.js` product screens and sheets), then `t("key")`. Tests enforce equal keys and no Arabic outside the dictionaries |
| Name a new source in the UI | `SOURCE_KEYS` in `public/i18n-radar.js` plus a `src.*` name in both languages |
| Show a new server-written sentence in Arabic | `PAIRS` or `CLAIM_PAIRS` in `public/i18n-reasons.js`; drift tests fail until the English sentence matches the server |
| Change a colour | the token in `public/theme.css` (light and dark); a test fails on hard-coded colours and on low contrast |
| Add a screen or card | follow docs/DESIGN.md: unknown stays unknown, colour carries evidence only, no invented imagery |
| Change the "In a nutshell" prompt or its checks | `src/nutshell/prompt.js`, **and bump `PROMPT_VERSION`** (remembered summaries are then not reused); add a test for the new rule |
| Let a summary use another field of an item | the rules table in `src/nutshell/content.js` and the allow-list in `test/nutshell-isolation.test.js`. Never scores, evidence, assessments or your marks |
| Change how Arabic summaries are translated | `src/local-model/translator.js` (process), `tools/translator/server.py` (loopback server), `validateTranslation` in `src/nutshell/prompt.js` (what makes a translation safe), `translateEnglish` in `src/nutshell/service.js`; install with `npm run setup:translator` |
| Trust another model family for Arabic | `ARABIC_FAMILIES` in `src/nutshell/ollama.js`, only after testing it on real items |
| Change the database shape | new step in `src/db/migrations.js` with `up`, `down`, and `losesData` if needed |

## Non-negotiable rules
Unknown stays unknown (null, never a neutral number). Independence is counted in source families.
Nothing is called "validated" except by the user. A summary ("In a nutshell") never influences a score, a confidence or an evidence status. All network access goes through `safeFetch`.
Every new source documents its licence. No paid APIs. WUJUD AI is a different project.
