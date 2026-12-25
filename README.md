# AI Opportunity Radar

**A local-first radar that helps one person decide where a research hour is best spent. It collects public signals (products, AI and developer tools, problems people state, rising topics), merges duplicates across sources, scores each item with an explainable evidence-based method, and shows how much is actually known, including what is not.**

[![tests](https://github.com/omar36oun/ai-opportunity-radar/actions/workflows/tests.yml/badge.svg)](https://github.com/omar36oun/ai-opportunity-radar/actions/workflows/tests.yml)

> Originally developed under the working name *AI Product Hunter Radar*. One Node.js process, one JSON file, no database server, no paid APIs. The interface is **Arabic (right-to-left, the default) and English**, with a **light and a dark theme**.

| AI & Tech, Arabic, dark theme | One item on a phone |
| --- | --- |
| ![AI & Tech workspace in Arabic, dark theme](screenshots/ai-tech-ar-dark.png) | <img src="screenshots/mobile-detail-ar-dark.png" width="300" alt="An item on a phone"> |

> **About the pictures.** They show live data collected on 2026-12-25 **plus synthetic history** (invented earlier readings and a "yesterday" baseline) that exists only so the growth charts and the "what's new" strip have something to draw. On a first run most charts show a dashed "not enough history" box instead. More pictures, and how they were made, are in [docs/DESIGN.md](docs/DESIGN.md#6-screenshots).

---

## What it does

Finding what is worth researching is mostly noise. The radar automates the first pass and is honest about its limits:

1. **Collects** public signals from free sources: ten collectors for AI & tech, business problems and trends, and seven adapters for the original product-discovery engine. A failing source is isolated and reported; it never stops the others.
2. **Resolves entities.** Items that describe the same thing from different sources are merged, and independence is counted in *source families* (four Google News searches are one family, not four sources).
3. **Scores with evidence, not hunches.** Each category has a versioned scorer (`tech.v1`, `business.v1`, `trend.v1`, `product.v2`). Every value is a fact, a measurement, an estimate, an inference or an assumption, with its source and time. A dimension with no evidence stays **unknown**; it is never replaced by a neutral number. Each item shows its status, score, confidence and coverage side by side.
4. **Never says "validated".** The strongest status the radar gives itself is "supported by independent sources". Only you can mark an item as validated, after your own checks.
5. **Estimates profit** per order for products (1, 2 or 3 units, break-even ad cost) and writes **sales copy**, with a local [Ollama](https://ollama.com) model when available and a rule-based template otherwise.

| Tab | What it shows | Sources |
| --- | --- | --- |
| Products | Local-commerce and dropshipping candidates, with a profit calculator and a sales pack. The legacy `product.v1` heuristic is kept, labelled as a legacy baseline | Hacker News, Google News searches, Google autocomplete (Reddit is off by default) |
| AI & Tech | New repositories, models, packages and launches, ranked by growth and adoption relative to the other candidates | GitHub, Hugging Face, npm, Hacker News "Show", Lobsters, the Product Hunt public feed |
| Business | Problems people state publicly, quoted as written: unanswered tool requests, highly reacted feature requests | Stack Exchange, GitHub issues, Hacker News "Ask" |
| Trends | Weekly Wikipedia readership of topics you choose, with cross-source capsules | Wikipedia pageviews plus the sources above |

## Using it

1. Start it (see [Quick start](#quick-start)) and press **Update all**. A panel lists what each source returned.
2. Read the **what's new** strip: new signals, evidence that improved or weakened, high scores on thin evidence, changes to items you follow. Each counter filters the list.
3. Pick a tab and select a row. The reading pane shows the status, score, confidence and coverage, what is still unknown, and a growth chart when there are at least two readings.
4. Mark an item **watch**, **promising** or **dismiss**, and add a note. **I validated it** unlocks only after you confirm that you checked it yourself. Your marks survive every refresh.
5. Use the header buttons for the language (العربية / English) and the theme. **Settings** holds default costs, the Wikipedia topics to track, which sources run, and exports (CSV, Markdown, JSON).

## Quick start

On Windows, double-click [`Start-Radar.bat`](Start-Radar.bat): it installs on first use, starts the radar, begins collecting and opens the page. Close its window to stop.

Elsewhere:

```bash
git clone https://github.com/omar36oun/ai-opportunity-radar.git
cd ai-opportunity-radar
npm ci
npm start
# → AI Opportunity Radar listening on http://127.0.0.1:5050
```

Open <http://127.0.0.1:5050> and press **Update all**. On a fresh install the Products tab also shows five clearly labelled **Sample** entries.

## Key features

| Feature | Status |
| --- | --- |
| Ten radar collectors (GitHub ×2, Hugging Face, npm, Hacker News ×2, Lobsters, Product Hunt feed, Stack Exchange, Wikipedia): per-source rate limits, isolated failures, optional free keys | ✅ Implemented and tested with fixtures; all ten answered in a live run on 2026-12-25 |
| Seven product adapters, run in parallel with a 3-minute cache | ✅ Implemented and tested |
| Entity resolution across sources, independence counted by source family | ✅ Implemented and tested |
| Evidence framework: fact / measurement / estimate / inference / assumption, coverage, confidence, status, unknowns kept unknown | ✅ Implemented and tested (properties P1 to P7 in [docs/SCORING.md](docs/SCORING.md)) |
| Scorers `tech.v1`, `business.v1`, `trend.v1`, `product.v2` | ✅ Implemented and tested. ⚠️ Weights and thresholds are **uncalibrated** suggestions |
| Legacy six-factor `product.v1` | ✅ Kept, frozen by golden tests, labelled legacy and not validated |
| "What's new" comparison with the previous refresh | ✅ Implemented and tested |
| Honest charts (no line through gaps, none for fewer than two readings) | ✅ Implemented and tested |
| Your decisions (watch, promising, dismiss, validated, note), kept across refreshes | ✅ Implemented and tested |
| Arabic (RTL) and English (LTR), switched instantly, remembered | ✅ Interface and known server sentences translated and tested; text that comes from the sources is shown as received |
| Light and dark themes (neutral near-black dark theme), contrast tested | ✅ Implemented and tested |
| Opt-in machine translation of source titles and descriptions | ⚠️ Implemented and tested, **off by default**. Uses Google's unofficial free endpoint, so it can change or stop, and it sends public source text to Google while on |
| Exports: CSV, Markdown, JSON | ✅ Implemented and tested |
| Profit calculator (1 / 2 / 3-unit bundles, break-even CPA and ROAS) | ✅ Implemented and tested |
| Execution pack: Ollama generation with rule-based fallback | ✅ Fallback tested; the Ollama path is not exercised in CI |
| Product-page metadata and image verification (`/api/enrich`) with SSRF protection | ✅ Implemented and tested; the UI does not call it |
| Real product images | ⚠️ Rarely available, because sources are headlines and public posts. Rows show a local icon for the kind of item instead of a picture |
| Reddit adapter | ⚠️ Disabled by default: Reddit answered unauthenticated requests with HTTP 403/404 when last checked (2026-12-15) |

See [docs/FEATURES.md](docs/FEATURES.md) for the verified status of each feature, including what the original concept described that is **not** implemented.

## How it works

```
 product adapters (7) ──┐
                         ├─► sanitise ─► resolve entities ─► data/hunter-db.json
 radar collectors (10) ──┘     every source: rate budget, cache, isolated failure
                                                                   │
   browser UI  ◄──►  Express API  ◄────────────────────────────────┘
   list | reading pane | decisions        evidence and scores are derived on every read, never stored
   ar/en, light/dark                      Ollama (optional) writes the sales copy
```

Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · interface and localisation: [docs/DESIGN.md](docs/DESIGN.md) · sources and licences: [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) · scoring: [docs/SCORING.md](docs/SCORING.md) · new developer or session: [docs/HANDOVER.md](docs/HANDOVER.md).

## Technology stack

- **Runtime:** Node.js ≥ 20 (built-in `fetch` and `node:test`); CI runs Node 20 and 22
- **Server:** Express 5, the only runtime dependency
- **Storage:** a single JSON file written atomically, with a schema version and a backup before any upgrade
- **Frontend:** dependency-free HTML, CSS and JavaScript, no build step, no downloaded fonts
- **Optional:** a local Ollama server for AI-written sales copy

## Configuration

No account is needed. Everything is optional and set through environment variables (see [`.env.example`](.env.example)):

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `5050` | HTTP port |
| `HOST` | `127.0.0.1` | Bind address. Keep loopback unless you add your own authentication |
| `RADAR_DATA_DIR` | `./data` | Where `hunter-db.json` and the image cache are stored |
| `RADAR_REFRESH_ON_START` | off | `1` collects as soon as the program starts (`Start-Radar.bat` sets it) |
| `RADAR_COMMERCIAL_MODE` | off | `1` skips every source not cleared for commercial use. None is cleared yet, so this collects nothing |
| `GITHUB_TOKEN`, `STACKEXCHANGE_KEY` | unset | Optional free keys that only raise rate limits. Each is sent only to its own host and is never logged or stored |
| `RADAR_ENABLE_REDDIT` | off | `1` re-enables the Reddit adapter |
| `OLLAMA_BASE_URL` | `http://127.0.0.1:11434` | Local Ollama endpoint for sales copy |
| `OLLAMA_MODEL` | *(first installed model)* | Ollama model name |

Node 20.6+ can load a file directly: `node --env-file=.env server.js`.

## Run the tests

```bash
npm test        # the full suite: engine, collectors, scoring, API, security, UI and localisation
npm run lint    # dependency-free syntax check of every .js file
```

The suite uses stubbed sources and a temporary database, so it needs no network and never touches `data/`. The same checks run on GitHub Actions on Node 20 and 22 after `npm ci`, plus a start-up check of `/api/health`. CI does not contact the live data sources and does not test the Ollama path.

## Known limitations

- **Signals are headlines and public posts, not validated demand.** A high score means "worth a look relative to the other candidates the radar holds", not "will sell" or "will succeed". The percentages are relative to those candidates, not to the market.
- **Demand, margin, market size and competition have no data source**, so they stay unknown. That is why coverage rarely reaches 100% and confidence stays modest.
- **Weights and thresholds are uncalibrated**: there are no labelled outcomes to calibrate them on. The warning "high score, thin evidence" (score ≥ 75, coverage < 50%) only adds a sentence; it changes no score.
- **Every radar source is personal-use only** until its terms are reviewed ([docs/DATA_SOURCES.md](docs/DATA_SOURCES.md)). Commercial use needs a documented review per source first.
- **Charts need history.** A growth chart needs at least two daily readings; on day one most items show the "not enough history" box.
- **Some Business items are weak**, for example a feature request for one specific open-source project. They are shown with their (thin) evidence rather than hidden.
- **Prices in Products are assumptions.** Without a detected price, cost and sell price use defaults you can change in Settings and the item says so.
- **Source labels:** four product "sources" (Amazon, TikTok, AliExpress/Alibaba, Kickstarter/smart-home) are *Google News RSS keyword searches*, not integrations with those platforms.
- **Translation.** Interface text and the server sentences the radar knows are translated. Titles, quotes and descriptions from the sources stay as received unless you turn on the opt-in machine translation, whose quality varies and which sends that public text to Google.
- **Seasonal product queries** (winter, Christmas, "2026") are hard-coded in the adapters.
- **Not implemented:** Indie Hackers and Medium sources; a Watchlist or Validated pipeline; regional market analysis beyond the two product modes; scheduled runs (only refresh on start); notifications; accounts.
- **Single user, single process.** No accounts, no multi-user concurrency.

## Security considerations

- The server binds to `127.0.0.1` by default. The write endpoints (`/api/refresh`, `/api/rate` and the radar's decision and settings endpoints) are **unauthenticated**; do not expose the port to the internet or an untrusted network without putting authentication in front of it.
- All text from external feeds is stripped of markup on ingest **and** escaped in the browser; only `http(s)` links are rendered, and they open with `rel="noopener noreferrer"`.
- `/api/enrich` and image checks fetch URLs derived from untrusted data. Requests go through an SSRF-safe client: http(s) only, every resolved IP must be public (checked at connection time), redirects are re-validated per hop, responses are size- and time-limited. Radar collectors use the same client with per-host rate budgets.
- Request bodies are validated (values whitelisted, sizes capped); errors return generic messages.
- The only request the *browser* makes to a third party is the optional machine translation, which is **off by default** and goes to `translate.googleapis.com` with no cookies and no referrer. Optional API keys are environment variables only and are attached to their own host.
- No secrets are stored or required. `data/` (your local database) is git-ignored.

Please report vulnerabilities by opening a GitHub issue without exploit details, or contact the maintainer through their GitHub profile.

## Roadmap

Ideas, not commitments:

- A "rising terms" view that finds new vocabulary in the collected text (with a stop-list and a minimum number of independent sources).
- Calibrate weights once there are labelled outcomes (items you later judged good or bad).
- Review each source's terms so that a commercial mode can include them.
- Replace the Reddit adapter with an authenticated or RSS-based alternative.
- Scheduled refresh and optional token authentication for the write endpoints.
- Remove the old product-details popup and split `public/app.js` into modules.

## History

The first commit imports the original *AI Product Hunter Radar* source unmodified, so that every later change can be reviewed. That version has the problems listed in the [changelog](CHANGELOG.md), including stored XSS, SSRF and a launcher that opened a public tunnel. Do not run it; use `main`. The history contains no credentials or personal data (checked with gitleaks).

## How it was built

The release audit, security fixes, automated tests, expansion and documentation in this repository were done with Claude Code, an AI coding assistant. The original *AI Product Hunter Radar* source is imported unmodified as the first commit. I own and maintain the project and I am responsible for it, but I did not write every line of this repository myself.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md). Changes are tracked in [CHANGELOG.md](CHANGELOG.md).

## License

**No license has been granted.** The source is published for viewing; all rights are reserved by the author until a license is added. If you would like to use or contribute to the project, please open an issue.
