# Progress checkpoint

Last updated: **2026-12-25**. Read first when resuming.

## In progress - resume here

Branch `feature/ui-redesign` (created from `main` at 4318505, not pushed yet). Owner request of 2026-12-25:
(1) a calm, neutral dark theme and (2) full Arabic/English localization.

Done, covered by tests (`node --test test/*.test.js` green, `npm run lint` clean):
- Workspace redesign: three-column reading layout, "what's new" strip, honest SVG charts, local kind tiles, evidence matrix, decision column, light/dark toggle.
- Central dictionary (`public/i18n*.js`): instant switch, persistence, brand name and tab title, legacy-engine sentences mapped in the UI only (`RadarLegacy`), collector names / status / licence values (`RadarLabels`).
- Opt-in machine translation of third-party titles (`public/radar-translate.js`): off by default, original always viewable, display only.

Remaining, in this order:
1. Re-run the browser language audit (desktop and mobile, light and dark) until it reports zero leaks. The helper scripts live in the session scratchpad (`audit-lang2.js`, `cdp.js`); if they are gone, rebuild a small headless-Edge check that reads text, title/aria-label/placeholder attributes and `document.title` on every screen and popup in both languages.
2. Check the translation endpoint once from a real browser (CORS and response shape). If it is blocked, add a server-side proxy with an allow-list and a consent setting.
3. Screenshot the neutral dark palette on desktop and mobile and remove leftover navy or white patches from the old inline CSS in `public/index.html`.
4. Docs: new `docs/DESIGN.md`; update HANDOVER, DATA_SOURCES (third-party translation endpoint, opt-in), README and this file.
5. Publish: tests, lint, gitleaks, commit with the Co-Authored-By trailer, push the branch, wait for CI on Node 20 and 22, fast-forward `main` (no force).

| Item | State |
| --- | --- |
| Phase 0 (integrity, families, Node 20 fix) | Done, pushed |
| Phase 1 (evidence framework, product.v2) | Done, pushed |
| Radar pipeline: 10 free collectors, budgets, runner | Done, verified live 2026-12-25 (all 10 ok in ~3 s) |
| Entity resolution, DB schema v2 (reversible, backup before upgrade) | Done |
| Scorers tech.v1, business.v1, trend.v1 (+ `no_signal` status) | Done, P1–P7 tests |
| API (refresh scope/force, opportunities, state, settings, export), UI tabs, Arabic/English | Done |
| One-click `Start-Radar.bat`, refresh on start | Done |

Owner authorisation of 2026-12-25 covers building, pushing and merging this work (no force push).

## Known limitations (honest)
- Weights/thresholds are uncalibrated proposals; no labelled outcomes exist.
- Percentiles are relative to the radar's own candidates, not the market.
- Demand, margin, market size and competition have no data source: always unknown.
- Relevance rules are English-only. Arabic text is judged "unknown".
- All radar sources are personal-use-only until terms are reviewed.
- Not built: corpus "rising terms", history beyond the per-day trail, product.v3.

See `docs/HANDOVER.md` for how to continue.
