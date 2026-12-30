# Features – verified status

Status is based on reading the source **and** running it. "Tested" means covered by the automated suite (`npm test`). "Run" means exercised by hand against the live app: the product features during the release audit (2026-12-06), the radar and the interface on 2026-12-25.

## Working

| Feature | Evidence |
| --- | --- |
| Parallel discovery adapters with failure isolation and per-adapter cache | Tested (stubbed). Run live: 6 of 7 adapters returned data |
| Entity resolution; cross-source counting by independent **source family** (adapters that read one index count once); deterministic ids for new entities | Tested |
| Legacy six-factor score `product.v1`, with per-factor explanations. **A keyword heuristic, labelled legacy and not validated**; it cannot separate irrelevant headlines from products ([measured](strategy/LEGACY_SCORING_DEFECTS.md)) | Tested (golden); UI run |
| Evidence-based assessment `product.v2` (relevance gate, coverage, confidence, status, "what to verify next"); unknown values stay unknown; **not a validation of commercial viability** ([SCORING.md](SCORING.md)) | Tested (properties P1 to P7 and regressions); UI run |
| Evidence list per item (class, source family, observed and retrieved times, limitations) and a Settings view of collectors with licence status ("personal use only") and scoring methodologies | Tested (API, escaping); UI run |
| Ten radar collectors (GitHub ×2, Hugging Face, npm, Hacker News ×2, Lobsters, Product Hunt feed, Stack Exchange, Wikipedia) with per-source rate budgets, isolated failures and optional free keys. All are **personal use only** until their terms are reviewed ([DATA_SOURCES.md](DATA_SOURCES.md)) | Tested (fixtures, no network). Run live 2026-12-25: all ten answered |
| AI & Tech, Business and Trends tabs: entities merged across sources, scored by `tech.v1`, `business.v1`, `trend.v1` (unknown stays unknown; weights uncalibrated), one honesty matrix (status, score, confidence, coverage) | Tested (P1 to P7, regressions, API); UI run |
| "What's new" strip (against the previous refresh), honest charts (no line through gaps or for fewer than two readings), a plain warning for a high score on thin evidence | Tested; UI run (the pictures use synthetic history, see [DESIGN.md](DESIGN.md#6-screenshots)) |
| Your decisions on radar items (watch, promising, dismiss, validated with an explicit confirmation, note), kept across refreshes; exports to CSV, Markdown and JSON | Tested (API, UI); UI run |
| Arabic (RTL, default) and English (LTR) interface, complete, from central dictionaries; instant switch, remembered; the name «رادار فرص الذكاء الاصطناعي» in the header and the tab title; the server's known sentences are mapped to Arabic in the UI | Tested (key parity, no Arabic outside the dictionaries, drift against the server); every screen and popup audited in both languages and both themes, desktop and phone (2026-12-25, zero leaks) |
| Light and dark themes (neutral near-black dark theme), chosen before first paint, remembered | Tested (contrast, neutral surfaces, tokens only); UI run |
| **"In a nutshell"** (باختصار، ما الفكرة؟): one to three plain sentences under the title of an opened item, for all four categories, in the interface language. Written when the item is opened (never during a refresh) by the local Ollama model from the source's own text only; remembered per item, language and content; without a usable model the source's own excerpt is shown, labelled as an excerpt and not an AI summary; when the source says too little it says so. It is never read by, and cannot change, a score, a confidence or an evidence status | Tested (content, prompt, cache, client, Wikipedia introduction, service, API, isolation and UI suites; two rounds of mutation spot-checks, 22 deliberate breakages, all caught after one test was strengthened); run live with Ollama and llama3.2 on 2026-12-25 |
| `Start-Radar.bat` one-click start with collection on start | Run |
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
| Machine translation of source titles and descriptions | Opt-in (Settings, or a once-per-session banner), display only, original always one click away. Uses an unofficial Google Translate endpoint that can change or stop; sends public source text to Google while on. Logic tested; the endpoint was checked once from a real browser (2026-12-25) |
| "In a nutshell" in Arabic | Arabic summaries are requested only from a model family whose maker lists Arabic support (Qwen, Gemma, Aya, Command R and similar). The only models available while this was built were Llama 3.2 (3B and 1B), whose Arabic came out garbled in testing, so an Arabic reader gets the English summary, labelled and open to the opt-in translation, and an Arabic source is shown as its own excerpt. **With the optional local translator (`npm run setup:translator`, 2.3.0) Arabic is the checked English summary translated by `quickmt-en-ar`: 12 of 16 sampled items showed Arabic (3 were Hebrew sources shown as written, 1 declined by the language model), 0.3 to 0.6 s per translation.** Without it: **tested 2026-12-30 with `qwen2.5:3b`:** direct Arabic was unreliable, so Arabic is now English summary, then translation, then a back-translation check, and is shown only if all of that passes (1 of 14 sampled items passed); otherwise the labelled English summary is shown |
| "In a nutshell" speed | On a CPU-only laptop the first summary after Ollama starts took about 90 seconds (model load), then 4 to 18 seconds each; remembered ones are instant. The excerpt is shown immediately meanwhile |
| Price "Verified" status | Set only when a price was detected on a page. No supplier price is verified by the app |

## Not implemented

These appeared in the original product concept but **do not exist in the code**:

- Indie Hackers and Medium sources (Product Hunt is read through its public feed only, without vote counts)
- Watchlist / Emerging / Validated classification
- Fine-grained categories such as hardware or B2B SaaS (the radar has four broad categories)
- Regional opportunity analysis beyond the Local/Global modes
- Scheduled runs (a refresh happens on request or on start); notifications and reports

## Sample data

A fresh install shows five entries from `src/data/seed-products.js`, flagged `sample: true` and labelled **Sample** in the UI. Their costs and prices are illustrative; earlier versions presented them as "Verified" with invented supplier counts, which was removed.
