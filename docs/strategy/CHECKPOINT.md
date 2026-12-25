# Progress checkpoint

Last updated: **2026-12-25**. Read first when resuming.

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
