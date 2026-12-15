# Features – verified status

Status is based on reading the source **and** running it. "Tested" means covered by the automated suite (`npm test`). "Run" means exercised by hand against the live app during the release audit (2026-12-06).

## Working

| Feature | Evidence |
| --- | --- |
| Parallel discovery adapters with failure isolation and per-adapter cache | Tested (stubbed). Run live: 6 of 7 adapters returned data |
| Entity resolution; cross-source counting by independent **source family** (adapters that read one index count once); deterministic ids for new entities | Tested |
| Legacy six-factor score `product.v1`, with per-factor explanations. **A keyword heuristic, labelled legacy and not validated**; it cannot separate irrelevant headlines from products ([measured](strategy/LEGACY_SCORING_DEFECTS.md)) | Tested (golden); UI run |
| Evidence-based assessment `product.v2` (relevance gate, coverage, confidence, status, "what to verify next"); unknown values stay unknown; **not a validation of commercial viability** ([SCORING.md](SCORING.md)) | Tested (140-test suite incl. properties P1 to P7); UI run |
| Evidence list per item (class, source family, observed and retrieved times, limitations) and a Settings view of collectors with licence status ("personal use only") and scoring methodologies | Tested (API, escaping); UI run |
| Arabic/RTL default with an English dictionary scaffold (`public/i18n.js`) covering the evidence and settings text | Tested (key parity); UI run |
| Profit calculation: net per order, break-even CPA/ROAS, 1/2/3-unit bundles (10 % / 15 % bundle discount) | Tested; UI run |
| Local (₪, cash on delivery) and Global (dropshipping, $) modes with separate default assumptions | UI run |
| Ratings: want / study / skip, persisted, "Saved" tab | Tested (API); UI run |
| Search, quick filters (Top, High Profit, Early, Multi-source), sort (score, profit, sources, newest), advanced filters | UI run (not unit tested) |
| Execution pack – rule-based ad, 15-second video script, landing-page copy | Tested; UI run |
| `/api/enrich` – Open Graph / JSON-LD title, image and price extraction, with SSRF protection | Tested (blocking); live-run against a public page |
| Atomic persistence and corrupt-file recovery | Tested |
| Responsive layout (desktop grid, mobile single column with bottom navigation) | Screenshots |

## Partially working / conditional

| Feature | Notes |
| --- | --- |
| Execution pack via Ollama | Code path exists; used only if an Ollama server is reachable. **Not exercised** in the audit (no model was running). Output must pass a schema check, otherwise the rule-based pack is returned |
| Reddit adapter | Implemented. Reddit answered `HTTP 403` to unauthenticated requests during the audit; the failure is isolated and shown in `/api/sources` |
| Product images | The pipeline (JSON-LD → Open Graph → heuristics → reachability) works, but live signals are news headlines, so the dashboard mostly shows "No verified image". The UI does not call `/api/enrich` on its own |
| Arabic title translation | Opt-in in Settings; uses an unofficial Google Translate endpoint; not tested and may stop working |
| Price "Verified" status | Set only when a price was detected on a page. No supplier price is verified by the app |

## Not implemented

These appeared in the original product concept but **do not exist in the code**:

- Product Hunt, GitHub, Indie Hackers and Medium sources
- Watchlist / Emerging / Validated classification
- Hardware / B2B SaaS / AI-workflow / consumer-AI categories (the only category data is a free-text label)
- Regional opportunity analysis beyond the Local/Global modes
- Scheduled or automatic runs; notifications and reports

## Sample data

A fresh install shows five entries from `src/data/seed-products.js`, flagged `sample: true` and labelled **Sample** in the UI. Their costs and prices are illustrative; earlier versions presented them as "Verified" with invented supplier counts, which was removed.
