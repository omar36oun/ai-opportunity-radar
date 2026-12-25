# Progress checkpoint

Last updated: **2026-12-25**. Read first when resuming.

## Status - read first

**Nothing is in progress.** The owner's last request (2026-12-25) is finished: a calm neutral dark theme, a complete Arabic and English interface, and the workspace redesign that came before it. Check `git log origin/main` to see whether this branch has been fast-forwarded into `main`.

| Item | State |
| --- | --- |
| Phase 0 (integrity, families, Node 20 fix) | Done |
| Phase 1 (evidence framework, product.v2) | Done |
| Radar pipeline: 10 free collectors, budgets, runner | Done, verified live 2026-12-25 (all 10 ok in about 3 s) |
| Entity resolution, DB schema v2 (reversible, backup before upgrade) | Done |
| Scorers tech.v1, business.v1, trend.v1 (+ `no_signal` status) | Done, P1 to P7 tests |
| API (refresh scope/force, opportunities, state, settings, export), UI tabs | Done |
| Workspace redesign (3 columns, what's-new strip, honest charts, kind icons, decisions) | Done, see [../DESIGN.md](../DESIGN.md) |
| Neutral dark theme and light theme | Done, contrast and neutrality tested |
| Complete Arabic and English interface, central dictionaries, instant switch | Done, tested; browser audit with zero leaks |
| Opt-in machine translation of source text | Done, tested; endpoint checked once from a real browser |
| One-click `Start-Radar.bat`, refresh on start | Done |
| Documentation and screenshots | Done (README, DESIGN, ARCHITECTURE, FEATURES, DEVELOPMENT, HANDOVER, DATA_SOURCES, CHANGELOG) |

### How the last request was verified (2026-12-25)

- `npm test`: 349 of 349 pass (Node 22.23.4). `npm run lint`: 86 files, 0 syntax errors. gitleaks: no leaks in the history or in the working tree. **Node 20 was not run locally** (only Node 22 is installed); the CI matrix is the Node 20 check.
- Browser audit (headless Edge) of every screen and popup in both languages: AI & Tech, Business, Trends, Products (local and global), Saved, Settings, the refresh panel, the filters, profit and sales-pack sheets. Text, hover texts, accessible names, placeholders, the tab title and the document direction were read. Four combinations (desktop 1440×900 and phone 390×844, each light and dark): **zero leaks**, no page errors. What the audit skips on purpose is content from the sources, repository names and identifiers.
- Translation endpoint: one real request from a real browser page with a neutral public sentence: HTTP 200, CORS allowed, the response shape the parser expects. The consent, cache and failure logic was exercised in a browser against a stand-in endpoint, so no further third-party traffic was needed.
- Pictures were reviewed by eye. Dark theme: neutral surfaces, off-white text, no navy or glow. Every colour pair is also asserted by a test.

### Things a new session should know

- The audit scripts were throw-away helpers and are not in the repository; the lasting guards are the tests (`ui.test.js`, `i18n-products.test.js`, `reasons.test.js`, `translate.test.js`). To audit again, rebuild a small headless-browser check that reads text, `title`/`aria-label`/`placeholder` attributes and `document.title` on each screen, or use `scripts/capture-screenshots.js` and look.
- Screenshots use live data plus **synthetic** history. Reproduce them with `scripts/seed-demo-history.js` and `scripts/capture-screenshots.js` ([DEVELOPMENT.md](../DEVELOPMENT.md#regenerating-screenshots)). Never describe them as real trends.
- `openDetailsSheet` in `public/app.js` (the old product details popup) is no longer reachable from the UI. It was left in place on purpose; remove it with its styles in a cleanup.
- Text from sources (titles, quotes, repository names) is shown as received. Server sentences with no entry in `public/i18n-reasons.js` appear in English even in the Arabic interface, which is deliberate.
- Other Claude sessions may have worked in this repository earlier (for example the `polish/ci-and-docs` branch). Do not assume any branch is disposable; never force-push.

Owner authorisation of 2026-12-25 covers building, pushing and merging this work (no force push).

## Known limitations (honest)
- Weights/thresholds are uncalibrated proposals; no labelled outcomes exist.
- Percentiles are relative to the radar's own candidates, not the market.
- Demand, margin, market size and competition have no data source: always unknown.
- Relevance rules are English-only. Arabic text is judged "unknown".
- All radar sources are personal-use-only until terms are reviewed.
- Not built: corpus "rising terms", history beyond the per-day trail, product.v3.

See `docs/HANDOVER.md` for how to continue.
