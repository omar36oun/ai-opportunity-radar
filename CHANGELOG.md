# Changelog

## 2.3.0 – 2026-12-30 – A dedicated English to Arabic translator

Follow-up to 2.2.0: a 3B general model wrote unreliable Arabic, and a 7B to 9B model does not fit the laptop. A small model built only for translation was tested instead and adopted because it was clearly better.

### Added
- **Optional local translator (`quickmt-en-ar`).** `npm run setup:translator` installs it (private Python environment with two pinned packages, about 360 MB of model files checked by SHA-256, a per-user folder outside the project). The radar starts it on demand on 127.0.0.1, stops it after 15 idle minutes or on exit, and only ever stops the process it started. `RADAR_TRANSLATOR=off` disables it. Licence: CC-BY-4.0 (attribution in README and docs/DATA_SOURCES.md).
- **Arabic through the translator.** The language model writes the English summary (all existing checks); the translator turns it into Arabic; the result is shown only if it passes `validateTranslation`: numbers identical, no Latin word that is not in the English text, Arabic script, sane length, no repetition, no links or claims. Tidy-up of spacing and Arabic punctuation (`tidyArabic`). The wording "code project", which translators turn into nonsense, is said plainly before translating.
- The note under a translated summary says it was written in English by a local model and translated by a local translation model.
- An English summary written earlier is translated even when the language model is not running.

### Measured (16 real items from the four categories, CPU only, 15.8 GB laptop)
- Arabic shown: **1 of 16 before, 12 of 16 now** (3 Hebrew sources are shown as written, 1 item was declined by the language model: 12 of 12 eligible).
- Translation 0.3 to 0.6 s per summary (was 15 to 26 s); translator about 245 MB resident (peak 486 MB in a 42-sentence batch), model load about 3 s; both processes are stopped after idle time.
- Quality: fluent, numbers and prices preserved. Known flaws: names sometimes written in Arabic letters, small grammar slips, literal units.

### Tests
- 581 -> 603: translator process lifecycle, the loopback server (`tools/translator/server.py --fake`: Host check, size limits), validation (numbers, foreign words, links, loops, lengths), service paths (translated, refused translation remembered, translator down, language model down, no translator, quick request).


## 2.2.0 – 2026-12-30 – Honest Arabic summaries, a real Update all, fewer non-products

Follow-up to 2.1.0 after approving a download of `qwen2.5:3b` and testing summaries on a sample from all four categories with live data.

### Added
- **Arabic summaries that are checked.** English summary first, then its translation, then a back-translation; shown only if the meaning survives (see README, "Known limits"). Otherwise the labelled English summary. In the 14-item sample 1 passed, 9 fell back to English and 4 stayed as the source excerpt.
- **Number check.** A number, price or year in a summary that the source never gave makes the summary invalid.
- **Techtime (Israel)** feed (business and tech news from Israel, English). Hebrew sources are shown as written, never summarised.
- Product filter reasons: `how-to`, `news`, `ad`; comparison articles ("X vs. Y") count as general articles.

### Fixed
- **Update all now fetches again.** The button asked for cached results for up to 3 minutes on the product side; it now bypasses the short cache (the per-minute budgets still protect the sources). Radar sources were already bypassed.
- **Feed items looked thin.** The summary rules ignored the description text of TechCrunch, The Verge, Ars Technica, Hugging Face blog, Geektime, Techtime, Globes, DEV and Hugging Face papers items, so they were classed "thin"; business items in the main view went from 2 to 27, and thin AI and tech items from 188 to 92.
- **Old Stack Exchange requests.** The collector now takes the newest unanswered requests of the last 90 days instead of the most-voted of the last year (those were 6 to 12 months old and rightly kept out of the main view).
- "Best X (2026)" guides, "I found 61 gifts" lists and "23 ... gifts" lists are no longer shown as products.

- Tests: 571 -> 581 (number check, round trip, feed descriptions, Hebrew sources, forced refresh, product filters). Four older tests were updated because Arabic now takes three model runs.

### Measured (CPU only, 15.8 GB laptop, `qwen2.5:3b`)
- 4 to 26 s per summary once loaded (English 4 to 16 s; Arabic 15 to 26 s for three runs); remembered summaries are instant.
- While the model is loaded: about 1.8 GB of RAM (free RAM never below 2.2 GB in the test); CPU at 100% only during generation; the radar stops the model 15 minutes after the last request.

### Known limits
- Arabic from a 3B model is weak; most Arabic requests fall back to English on purpose. No free, reliable source of Israeli product deals was found (Calcalist, Times of Israel: 403; Reddit: 403; Hebrew Google News: 1 item).

## 2.1.0 – 2026-12-30 – Fresher discovery, a quality gate and a local model that starts itself

Triggered by a report that one dehumidifier headline sat on top for weeks, new results were few, and the "local model is not running" message had a retry button that did nothing.

### Causes found
- **Stale items on top.** Product items from the first run had no publication date, and a repeated sighting never filled it in; "last seen" moved forward every refresh, so an old article looked current. Example found in the data: a 2023 article seen on 2026-12-25.
- **Few new results.** The product side was four Google News searches (one index) returning three best-ranked items each, with no date window; Google News links are redirects, not article links.
- **A source that "timed out".** Hacker News unmet-needs ran six searches one after another inside a 30 s limit.
- **Model "not running".** Ollama was installed but never started, and the radar only probed it, so Try again re-asked a service that was down.

### Added
- **Quality gate** (`src/quality`): every item is in the main view or the review list, with reasons (stale, undated and old, evergreen list article, outdated year, shop search page, sample data, too little text, lone comment, duplicate, irrelevant, dead link). Nothing is deleted and no score changes. The four dates (published at the source, first seen, last collected, link last checked) are kept apart; unknown stays unknown.
- **13 free sources**: Gadget Flow, Yanko Design, Engadget, Gizmodo, WIRED, TechCrunch, The Verge, Ars Technica, Hugging Face blog and daily papers, DEV Community, Geektime and Globes (Israel, Hebrew). Direct article links, publisher dates, short descriptions. Personal-use only, documented in docs/DATA_SOURCES.md.
- **Link check** after each refresh (25 links at most, SSRF-safe): a page that is gone for good (404, 410, unknown host) moves the item to review.
- **Model start-on-demand** (`src/local-model/launcher.js`): Try again now starts the installed Ollama (hidden, one model, unloaded after 10 idle minutes, stopped after 15 idle minutes and when the radar exits, only the process it started). `RADAR_NUTSHELL_AUTOSTART=off` disables it. New reasons: not installed, could not start.
- Interface: Main view / Review list switch, the source's own description on each row, "seen by N independent sources", dates and an "Open original source" button in the detail pane (Arabic and English).

### Changed
- Google News searches ask for the last 14 days and keep up to 8 recent entries; Hacker News searches run in parallel with six more phrases; the first page of a list is 30 rows.
- A repeated sighting now fills in a missing publication date and description (never overwrites a known one).
- **"In a nutshell" no longer asks the model to explain a bare headline.** An item whose only content is its own headline now gets the honest "the source wrote too little" answer instead of a model restatement (found when the dehumidifier deal, a Google News headline, received a vague AI sentence). Items with a description of four or more words, or structured model facts, are unchanged.
- Tests: 538 -> 571. Corrections to older tests (documented in the commits): collector counts, the Google News per-run limit (3 -> 8), the retry list gained "could not start", and the nutshell isolation rule now routes process control through a separate launcher module.

### Known limits
- Google News links still go through Google; the radar says so on the button. Israeli product deals have no source yet. Arabic summaries still need an Arabic-capable model (none is installed; nothing is downloaded without approval).

## 2.0.0 – 2026-12-25 – From a product-discovery tool to an opportunity radar

This release widens the original product-discovery tool into a radar for four kinds of opportunity (products, AI & tech, business problems, trends), adds the evidence framework behind every score, a complete Arabic and English interface with a light and a dark theme, and the plain-language "In a nutshell" summary. It is a major version because the scoring output changed shape (`assessment`, evidence status, coverage), several labels changed meaning (the old six-factor score is now a labelled legacy baseline), and the database schema moved to version 2. Version 1.0.0 was never tagged on GitHub.

Upgrading: nothing to do. An older `data/hunter-db.json` is backed up next to the file (`hunter-db.json.bak-…`) and upgraded on first save; your products and your own marks are kept. `scripts/migrate-db.js` shows what would change and can go back one step.

### Highlight: "In a nutshell" (باختصار، ما الفكرة؟)
- A one-to-three sentence plain-language paragraph under the title of the opened item, for all four categories, in the interface language. It is written when the item is opened (never during a refresh), by the local Ollama model, from the source's own text only, and remembered per item, language and content (`nutshell-cache.json` beside the database, 30 days, 600 entries).
- Four honest answers: `ai` (model-written, model named), `excerpt` (the source's own words, labelled as an excerpt and not an AI summary, used when no model is available), `insufficient` (the source says too little, with the reason) and `pending` (the excerpt while the model works).
- Safety: source text is untrusted data, fenced between random markers; the answer is validated (plain text, one to three sentences, language, no links, no claims of proof, no leaked markers, no scripts fused in one word, shared vocabulary with the source in English). Refused answers are remembered, so the model is not asked again. A summary never reaches the scorers, the evidence code or your marks; a static test and API tests enforce it.
- Trend topics have no description of their own, so their Wikipedia introduction is fetched when the topic is opened (SSRF-safe client, 30 requests a minute, cached, CC BY-SA, shown with a link).
- Arabic: summaries are requested only from model families whose maker lists Arabic (`ARABIC_FAMILIES`; `RADAR_NUTSHELL_ARABIC=auto|on|off`). With any other model an Arabic reader receives the English summary, labelled and open to the opt-in translation, and an Arabic source is shown as its own excerpt. Found by testing with Llama 3.2 (3B and 1B), whose Arabic came out garbled. **Not tested with a real Arabic-capable model.**
- `GET /api/v2/opportunities/:id/nutshell?lang=ar|en[&quick=1]` (cross-site requests refused, no caching). Settings: `RADAR_NUTSHELL_AI`, `RADAR_NUTSHELL_TIMEOUT_MS`, `RADAR_NUTSHELL_ARABIC`, plus the existing `OLLAMA_*`. The application never downloads a model.
- 189 new tests in nine `nutshell-*` files (content, prompt, cache, model client, Wikipedia introduction, service, API, isolation, UI); mutation spot-checks found and closed one gap.

### Security
- Refreshed `package-lock.json` for two advisories in transitive dependencies of Express: `body-parser` (denial of service, high) and `qs` (denial of service, moderate). `npm audit --omit=dev` now reports 0 vulnerabilities. Express itself stays at 5.2.1.

### Fixed
- `npm test` failed on Node 20 because `node --test "test/*.test.js"` needs glob support that only exists from Node 21, although the project states Node 20 or later. The script is now `node --test`, which works on Node 20 and 22. The new CI run on Node 20 found this.
- Misleading freshness claims: the cross-source text said a signal appeared "within the last 48 hours" without checking any date, and the timing explanation fell back to a hard-coded date. The observation window is now computed from real timestamps or reported as unknown.
- The UI showed `88/100` when no score existed. It now shows `—`.
- Several adapters reading the same index (the four Google News searches) were presented as independent sources. Independence is now counted by source family.

### Added
- **Radar for AI & Tech, Business and Trends** next to the product engine: ten free collectors (GitHub ×2, Hugging Face, npm, Hacker News ×2, Lobsters, Product Hunt feed, Stack Exchange, Wikipedia) with per-source rate budgets, isolated failures and optional free keys; entity resolution across sources; database schema v2 (reversible, backup before upgrade); scorers `tech.v1`, `business.v1`, `trend.v1` with unknowns kept unknown; the `/api/v2` radar routes (overview, settings, your decisions, export in CSV, Markdown and JSON); `Start-Radar.bat`. Every source is documented as personal use only until its terms are reviewed.
- **New workspace:** list, reading pane and decision column (one column with a list/detail switch on a phone); a "what's new since the last update" strip; honest SVG charts (no line through gaps, none for fewer than two readings); local icons for the kind of item instead of invented product images; an honesty matrix (status, score, confidence, coverage) and a plain warning for a high score on thin evidence; your own decisions, with "I validated it" locked behind a confirmation. Design rules and tokens: [docs/DESIGN.md](docs/DESIGN.md).
- **Neutral dark theme** (near-black and dark grey, off-white text, colour only for evidence, warnings and charts) next to the light theme, chosen before first paint and remembered. A test checks contrast in both themes and that the dark surfaces stay grey.
- **Complete Arabic and English interface** from central dictionaries (`public/i18n*.js`): the name «رادار فرص الذكاء الاصطناعي» and the tab title, instant switch without reload, RTL and LTR, remembered. Known server sentences (scorer explanations, evidence claims, collector descriptions, source errors, the legacy engine's fixed text) are mapped to Arabic in the UI only; unknown ones are shown as received. Tests cover key parity, no Arabic outside the dictionaries, and drift against the server files.
- **Opt-in machine translation** of source titles and descriptions (`public/radar-translate.js`): off by default, display only, original always viewable, no cookies or referrer, capped and cached. It uses Google's unofficial free endpoint, checked once from a real browser; see [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md).
- `scripts/capture-screenshots.js` (dependency-free, drives a local Chrome or Edge) and `scripts/seed-demo-history.js` (builds a labelled demo copy of a database with synthetic history for pictures). New documentation: [docs/DESIGN.md](docs/DESIGN.md).
- GitHub Actions workflow: `npm ci`, syntax check, the full test suite and a start-up check of `/api/health`, on Node 20 and 22.
- README sections on the repository history and on how the project was built.
- **Phase 0 of the expansion plan** ([docs/strategy](docs/strategy/EXPANSION_PLAN.md)):
  - Collector registry (`src/collectors/registry.js`) with source family, licence and commercial-use status; `GET /api/v2/collectors`; `RADAR_COMMERCIAL_MODE` isolates personal-use-only sources.
  - `retrievedAt` and `observedAt` on every signal; `familyCount` / `families` on every entity; deterministic ids for new entities.
  - Database schema versioning with backup-before-upgrade and reversible migrations (`scripts/migrate-db.js`). Reads never write.
  - Adapter contract tests with synthetic fixtures, golden and characterisation tests for the legacy score, and a test-layout guard (41 new tests; the original 36 are unchanged).
  - [Legacy scoring defects](docs/strategy/LEGACY_SCORING_DEFECTS.md), measured.

- **Phase 1 of the expansion plan**: evidence and scoring framework ([docs/SCORING.md](docs/SCORING.md)).
  - Evidence records with five classes (fact, measurement, estimate, inference, assumption), provenance, source family, observed and retrieved timestamps and limitations; unsupported claims cannot be created.
  - Category-aware scorer registry and the generic framework: dimensions that can be unknown, evidence coverage, confidence, independent source-family accounting, versioned methodology (`product.v2@2.0.0`), explainable breakdowns. Statuses: irrelevant, insufficient evidence, early signal, corroborated. Nothing is ever "validated".
  - Relevance gate with whole-word matching: irrelevant headlines, guides and listicles, and non-product topics can no longer receive a product score.
  - `assessment` on `/api/products`; new `GET /api/v2/opportunities`, `/api/v2/opportunities/:id`, `/api/v2/scorers`. Assessments are derived on read and never stored: no schema change.
  - UI: status chips, evidence-adjusted sort (new default; the legacy sort remains), "Evidence-supported" filter, evidence panel in the details sheet, collectors with "personal use only" labels and scoring methodologies in Settings, Arabic/English dictionary scaffold (`public/i18n.js`) with a language toggle. Arabic RTL stays the default.
  - `scripts/score-report.js` (read-only before/after report). 63 new tests (properties P1 to P7, regressions, API contract, escaping); the original 36 are unchanged.

### Changed
- README, ARCHITECTURE, FEATURES, DEVELOPMENT and HANDOVER describe the radar, the two languages and the two themes. The README screenshots are new and say that they use live data with synthetic history.
- `scripts/capture-screenshots.js` no longer needs `playwright-core`. `scripts/capture-evidence-screenshots.js` was removed: it needed the same package and photographed screens that no longer exist in that form.
- The product details popup no longer repeats "No verified image" twice.
- README: one real CI status badge replaces four static badges; the Reddit HTTP 403 note is dated.
- `docs/DATA_SOURCES.md`: documents that the autocomplete adapter's link is a generated AliExpress search URL, source families, timestamps and licensing.
- The six-factor score is now labelled **Legacy score (product.v1), not validated** in the UI and API; its numbers are unchanged. The "Top Opportunities" filter is now "Top (legacy)" and "Multi-source" is "Multi-family".
- Adapters now fetch through the SSRF-safe client (size and time caps) instead of bare `fetch`.
- The Reddit adapter is disabled by default (HTTP 403/404 when probed 2026-12-15); `RADAR_ENABLE_REDDIT=1` re-enables it.
- Database files now carry `schemaVersion` (currently 2: version 1 adds source families and separate retrieval and observation times, version 2 adds the radar collections and settings). Older files are upgraded on first save, after a backup.
- All README screenshots are new, taken from the final interface (English and Arabic, light and dark, desktop and phone, every tab, the three states of the summary). They use live data plus synthetic history, and the README says so. New scenes in `scripts/capture-screenshots.js` (`products-en-light`, `business-en-light`, `trends-en-light`, `nutshell-*`), a `--summary-wait` option, and a social preview card (`screenshots/social-preview.png`).
- README rewritten for the current product; ARCHITECTURE, FEATURES, DATA_SOURCES, DEVELOPMENT, HANDOVER and `.env.example` document the summaries and their settings. `package.json` is version 2.0.0 with an updated description.

### Removed
- `scripts/start.bat`, a second and older launcher. `Start-Radar.bat` at the top of the repository does the same and more (it installs on first use and collects on start), and nothing referenced the old one.

## 1.0.0 – 2026-12-06 – First public release

Release audit and hardening of the existing *AI Product Hunter Radar (Super 4X)* project (imported unmodified as the first commit).

### Fixed
- **Crash on any entity with an image:** `server.js` imported `isUrlStructurallyValidProductImage` / `selectBestCrossSourceImage`, which did not exist in `image-validator.js`. The original test file failed at test 8 for the same reason.
- **Stored XSS:** feed titles, source names and AI output were inserted into `innerHTML` unescaped. They are now sanitised on ingest and escaped in the UI.
- **SSRF:** `/api/enrich` checked DNS once and then followed redirects with `fetch`, so a redirect or DNS rebinding could reach internal addresses; the image HEAD check had no protection at all. Both now use an SSRF-safe client.
- **Misleading "6 Factors" panel:** the details sheet displayed hard-coded numbers; it now shows the real computed factors and their explanations.
- **Misleading data:** seed products claimed "Verified wholesale tier … across 14 suppliers" and invented per-source timestamps; they are now flagged as illustrative samples. The browser carried a second, different seed list that is removed. Price chips for items without price data say "Default assumptions" instead of "Estimated".
- **Misleading source labels:** Amazon / TikTok / AliExpress / Kickstarter "adapters" were Google News searches and are labelled as such.
- `GET /api/products` rewrote the database on every read; `/api/refresh` could overwrite ratings saved while it ran; the page fetched data twice on load; the viewport meta tag disabled zoom.

### Changed
- Server restructured into `createApp()` + `server.js`; configuration centralised in `src/config.js`.
- Binds to `127.0.0.1` by default; the public Cloudflare-tunnel launcher was removed.
- Adapters run in parallel (worst case was ~70 s sequentially).
- Atomic database writes with corrupt-file recovery; runtime data moved to git-ignored `data/`.
- Request validation (rating whitelist, size limits), JSON error handler, basic security headers.
- Auto-translation via Google Translate is now opt-in.
- UI branding renamed to "AI Opportunity Radar".
- `package.json`: license set to `UNLICENSED` (npm's default `ISC` was never a deliberate choice), dependency `cors` removed.

### Removed
- One-shot code-generator scripts (`build-super4x.js`, `deploy-*.js`, `fix-now.js`, `setup-upgrade.js`) that overwrote source files when run.
- Duplicated files (`enrich.js`, `sales-kit.js`, `public/shared/profit-calc.js`), an unused UI file (`public/radar-ui.js`), a non-functional Drizzle schema stub, and a write-only cache.

### Added
- 36 automated tests, `npm run lint`, `.env.example`, documentation, real screenshots and a screenshot script.
