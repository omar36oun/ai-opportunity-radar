# Progress checkpoint

Last updated: **2026-12-30 (night)**. Read first when resuming.

**2.3.0 (optional English to Arabic translator `quickmt-en-ar`):** done, tested (603 tests) and released. Arabic shown 1/16 -> 12/16 on real items, 0.3-0.6 s per translation, ~245 MB RAM. Install: `npm run setup:translator` (already installed on the owner's PC in `%LOCALAPPDATA%\AIOpportunityRadar\translator`). Code: `src/local-model/translator.js`, `tools/translator/server.py`, `src/nutshell/prompt.js` (`validateTranslation`, `tidyArabic`), `src/nutshell/service.js` (`translateEnglish`, `generateWithTranslator`). Open items: none required; ideas in README "Roadmap".

## Status - read first

**Nothing is in progress.** The owner's last request (2026-12-30, discovery engine, quality and summaries) is finished and released as **2.1.0**, with the follow-up (Arabic test, live refresh, filters) released as **2.2.0**; before it came the "In a nutshell" summaries and release 2.0.0 (2026-12-25).0.0 (new README and screenshots, versioned documentation), on top of the calm neutral dark theme, the complete Arabic and English interface and the workspace redesign. Check `git log origin/main` to see whether this branch has been fast-forwarded into `main`.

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
| "In a nutshell" summaries (local Ollama, excerpt, "not enough information"; cache; Arabic gate; grounding check) | Done: 189 tests, mutation spot-checks, run live with `llama3.2` (English good; Arabic from that model is garbled, so it is gated) |
| Release 2.0.0: README rewrite, new screenshots, social card, CHANGELOG, versioned docs | Done, see the `v2.0.0` tag and GitHub release |
| One-click `Start-Radar.bat`, refresh on start | Done |
| 2.1.0: quality gate (main view / review list), four separate dates, direct-link feeds, link check after refresh, local model started on demand, real "Try again" | Done, 571 tests, see the section below and [../../CHANGELOG.md](../../CHANGELOG.md) |
| Documentation and screenshots | Done (README, DESIGN, ARCHITECTURE, FEATURES, DEVELOPMENT, HANDOVER, DATA_SOURCES, CHANGELOG) |

### 2.2.0 in short (2026-12-30, evening)

- Owner approved `qwen2.5:3b` (installed with Ollama; `llama3.2:latest` and `:1b` remain). Sample of 14 items (4 AI and tech, 2 business, 4 trends, 4 products): English 4 to 16 s each, accurate to the source text; Arabic written directly was bad (fused Latin words, invented "evaporation", nonsense), so `nutshell.v5` writes English first, translates, then back-translates and compares (`roundTripOk`). Result: 1 of 14 Arabic shown, 9 fell back to labelled English, 4 stayed source excerpts.
- Resources: about 1.8 GB RAM while loaded (free RAM min 2.2 GB of 15.8 GB), CPU 100% only while generating; the launcher stops Ollama after 15 minutes idle.
- Fixes: Update all bypasses the adapter cache; feed items are summarised from their description (they were "thin"); Hebrew sources are shown as written (`source-language`); a number the source did not give invalidates a summary; Stack Exchange takes the newest requests; product filters `how-to`, `news`, `ad`, comparisons.
- Live refresh on a scratch copy: 19 of 19 radar collectors ok; second forced refresh found nothing new, reported honestly. Link check: 20 of 20 sampled main-view links returned 200 and matched their titles.
- Still open: Israeli product-deal sources (none free and allowed), Arabic quality (a 7B to 9B model would not fit comfortably), Google News links stay redirects, GitHub social preview upload is manual.

### 2.1.0 in short (2026-12-30)

- **Why the dehumidifier deal stayed on top:** undated items and "seen again" sightings looked fresh; the product side asked only 4 Google News searches (3 items each, redirect links, no date window). Fixed by `src/quality/index.js` (tiers main/review with reason codes), a date back-fill that never overwrites, `when:14d` searches and 5 direct-link product feeds.
- **Why the model said "not running":** Ollama was installed but nobody started it. `src/local-model/launcher.js` starts it on demand (one model, one request at a time, 10 min keep-alive, stopped after 15 min idle or when the server exits; only the process the radar started is ever stopped). "Try again" sends `retry=1` and really probes and starts.
- **New sources:** TechCrunch, The Verge, Ars Technica, Hugging Face blog and papers, dev.to, Geektime and Globes (Hebrew, Israel), plus Gadget Flow, Yanko Design, Engadget, Gizmodo, WIRED for products. All `commercialUse: unverified`.
- **Link check:** at most 25 links per refresh, rechecked after 3 days; Google News redirects are skipped and labelled honestly.
- Open items: Israeli deal sources (Calcalist 403, Reddit 403, Hebrew Google News 429); Google News links stay redirects; Arabic summaries still need an Arabic-capable model (qwen2.5:3b, about 1.9 GB, not downloaded without the owner's approval).
- Screenshots: live data from 2026-12-30 plus synthetic history (see README, "About the pictures").

### How the 2.0.0 request was verified (2026-12-25)

- `npm test`: 538 of 538 pass (Node 22.23.4; 349 before the summaries plus 189 new). `npm run lint`: 105 files, 0 syntax errors. gitleaks: no leaks in the history or in the working tree. **Node 20 was not run locally** (only Node 22 is installed); the CI matrix is the Node 20 check.
- Browser audit (headless Edge) of every screen and popup in both languages: AI & Tech, Business, Trends, Products (local and global), Saved, Settings, the refresh panel, the filters, profit and sales-pack sheets. Text, hover texts, accessible names, placeholders, the tab title and the document direction were read. Four combinations (desktop 1440×900 and phone 390×844, each light and dark): **zero leaks**, no page errors. What the audit skips on purpose is content from the sources, repository names and identifiers.
- Translation endpoint: one real request from a real browser page with a neutral public sentence: HTTP 200, CORS allowed, the response shape the parser expects. The consent, cache and failure logic was exercised in a browser against a stand-in endpoint, so no further third-party traffic was needed.
- Pictures were reviewed by eye. Dark theme: neutral surfaces, off-white text, no navy or glow. Every colour pair is also asserted by a test.

### Things a new session should know

- The audit scripts were throw-away helpers and are not in the repository; the lasting guards are the tests (`ui.test.js`, `i18n-products.test.js`, `reasons.test.js`, `translate.test.js`). To audit again, rebuild a small headless-browser check that reads text, `title`/`aria-label`/`placeholder` attributes and `document.title` on each screen, or use `scripts/capture-screenshots.js` and look.
- Screenshots use live data plus **synthetic** history. Reproduce them with `scripts/seed-demo-history.js` and `scripts/capture-screenshots.js` ([DEVELOPMENT.md](../DEVELOPMENT.md#regenerating-screenshots)). Never describe them as real trends.
- **"In a nutshell".** Code in `src/nutshell/`, client in `public/radar-nutshell.js`, 9 `test/nutshell-*.test.js` files. Rules that must not be broken: only source-written text goes to the model (`content.js`), the answer is validated (`prompt.js`), and nothing in `src/nutshell` may import scoring or evidence code (`nutshell-isolation.test.js` fails if it does). Change the prompt only together with `PROMPT_VERSION`.
- **Arabic summaries are the open item.** Llama 3.2 (3B and 1B, the only models installed here) writes garbled Arabic, so an Arabic reader gets the labelled English summary unless an Arabic-capable family is installed (`ARABIC_FAMILIES` in `ollama.js`, `RADAR_NUTSHELL_ARABIC`). Nobody has tested those families here. Trying one means downloading roughly 2 GB (for example `qwen2.5:3b`), which needs the owner's approval; then retake the Arabic screenshots.
- On a CPU-only machine the first summary took about 90 seconds (model load), later ones 4 to 18 seconds. The screenshot script's `--summary-wait` exists for that reason.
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
