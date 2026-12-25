# AI Opportunity Radar

**A small, local-first radar that collects public product and trend signals, merges duplicates across sources, scores each candidate with an explainable six-factor model, and estimates unit profit.**

[![tests](https://github.com/omar36oun/ai-opportunity-radar/actions/workflows/tests.yml/badge.svg)](https://github.com/omar36oun/ai-opportunity-radar/actions/workflows/tests.yml)

> Originally developed under the working name *AI Product Hunter Radar*. The app is a lightweight single-user tool: one Node.js process, one JSON file, no database server, no paid APIs.

| Dashboard (desktop) | Dashboard (mobile) |
| --- | --- |
| ![Dashboard](screenshots/dashboard.png) | <img src="screenshots/dashboard-mobile.png" width="300" alt="Mobile dashboard"> |

> The interface is **Arabic (right-to-left)** with English product titles, because the tool was built for local cash-on-delivery commerce (prices in ₪) alongside a global dropshipping mode (prices in $). Documentation and code are in English. See [Known limitations](#known-limitations).

---

## Radar for AI, business and trends (new)

Beyond products, the radar now collects from ten free public sources (GitHub, Hugging Face, npm, Hacker News, Lobsters, Product Hunt feed, Stack Exchange, Wikipedia) into three more tabs: **AI & Tech**, **Business** (stated problems) and **Trends**. Each item shows an evidence status, score, confidence and coverage; unknowns stay unknown and nothing is "validated" unless you mark it. On Windows double-click `Start-Radar.bat`. See [docs/HANDOVER.md](docs/HANDOVER.md) and [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md). All radar sources are personal-use-only until their terms are reviewed.

## What it does

Finding products worth selling is mostly noise. The radar automates the first pass:

1. **Collects** headline-level signals from public sources (Hacker News, Reddit, Google News RSS searches, Google autocomplete).
2. **Resolves entities** – titles that describe the same product from different sources are merged (token similarity + synonym map + URL canonicalisation), so a product seen in several places gets a higher cross-source confidence.
3. **Scores** every entity with a transparent six-factor model (value gap, 3-second visual test, pain driver, return/shipping risk, bundle potential, timing). Each factor has a score *and* a written explanation.
4. **Estimates profit** per order for one, two or three units, with break-even ad cost, using settings you control.
5. **Generates sales copy** (ad hooks, a 15-second video script, landing-page text) – with a local [Ollama](https://ollama.com) model when available, otherwise with a rule-based template.

## Screenshots

All screenshots were captured from the running application by [`scripts/capture-screenshots.js`](scripts/capture-screenshots.js). Entries marked **Sample** are illustrative data shipped with the app; the other cards come from a real refresh.

| Opportunity details & six-factor breakdown | Profit calculator |
| --- | --- |
| ![Details](screenshots/opportunity-details.png) | ![Profit](screenshots/profit-lab.png) |

| Execution pack (ad copy) | Settings |
| --- | --- |
| ![Execution pack](screenshots/execution-pack.png) | ![Settings](screenshots/settings.png) |

> The execution-pack screenshot shows the **rule-based fallback**; no Ollama model was running when it was captured.

## Key features

| Feature | Status |
| --- | --- |
| Signal collection from 7 adapters, run in parallel, isolated failures, 3-minute per-adapter cache | ✅ Implemented and tested |
| Entity resolution / de-duplication across sources | ✅ Implemented and tested |
| Six-factor scoring with explanations | ✅ Implemented and tested (heuristic, see limitations) |
| Profit calculator (1 / 2 / 3-unit bundles, break-even CPA & ROAS) | ✅ Implemented and tested |
| Ratings (want / study / skip) persisted to disk, "Saved" tab | ✅ Implemented and tested |
| Execution pack: Ollama generation with rule-based fallback | ✅ Fallback tested; Ollama path not exercised in CI |
| Product-page metadata & image verification (`/api/enrich`) with SSRF protection | ✅ Implemented and tested; the UI does not currently call it |
| Filters, sorting, search, local vs. global mode, responsive layout | ✅ Implemented |
| Reddit adapter | ⚠️ Implemented, but Reddit answered unauthenticated requests with HTTP 403 when last checked (2026-12-06) |
| Real product images | ⚠️ Rarely available: sources are news headlines, so most cards show "No verified image" |
| Automatic Arabic title translation | ⚠️ Opt-in (sends titles to Google Translate); not tested |

See [docs/FEATURES.md](docs/FEATURES.md) for the full verified feature matrix, including what the original concept described that is **not** implemented.

## How it works

```
 Adapters ──► sanitise ──► entity resolution ──► hydrate (profit + six-factor score) ──► data/hunter-db.json
 (HN, Reddit,      (strip markup,   (merge near-duplicate                                     │
  Google News,      validate URLs)   titles across sources)                                    ▼
  autocomplete)                                                         Express API  ◄──►  Browser UI (vanilla JS)
                                                                             │
                                                                             └─► Ollama (optional) for sales copy
```

Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Data sources: [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md).

## Technology stack

- **Runtime:** Node.js ≥ 20 (uses built-in `fetch` and `node:test`)
- **Server:** Express 5 – the only runtime dependency
- **Storage:** a single JSON file written atomically
- **Frontend:** dependency-free HTML/CSS/JS (RTL), no build step
- **Optional:** a local Ollama server for AI-generated copy

## Installation

```bash
git clone https://github.com/omar36oun/ai-opportunity-radar.git
cd ai-opportunity-radar
npm install
```

## Run locally

```bash
npm start
# → AI Opportunity Radar listening on http://127.0.0.1:5050
```

Open <http://127.0.0.1:5050>. On a fresh install you see five clearly labelled **Sample** entries; press **تحديث المصادر** ("Refresh sources") to collect live signals. On Windows you can also double-click [`scripts/start.bat`](scripts/start.bat).

## Configuration

No API keys or accounts are required. Everything is optional and set through environment variables (see [`.env.example`](.env.example)):

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `5050` | HTTP port |
| `HOST` | `127.0.0.1` | Bind address. Keep loopback unless you add your own authentication |
| `RADAR_DATA_DIR` | `./data` | Where `hunter-db.json` and the image cache are stored |
| `OLLAMA_BASE_URL` | `http://127.0.0.1:11434` | Local Ollama endpoint for sales-copy generation |
| `OLLAMA_MODEL` | *(first installed model)* | Ollama model name to use |

Node 20.6+ can load a file directly: `node --env-file=.env server.js`.

## Run the tests

```bash
npm test        # 36 tests: engine, adapters, security, HTTP API
npm run lint    # dependency-free syntax check of every .js file
```

The suite uses stubbed adapters and a temporary database, so it needs no network and never touches `data/`. The same checks run on GitHub Actions on Node 20 and 22, after `npm ci` (which installs exactly what `package-lock.json` records), plus a start-up check of `/api/health`. The CI does not contact the live data sources and does not test the Ollama path.

## Example workflow

1. `npm start`, open the app, press **Refresh sources**.
2. Switch between **Local (₪ COD)** and **Global dropshipping ($)** and use the *Top Opportunities*, *High Profit*, *Early* and *Multi-source* filters.
3. Open a card to read the six-factor breakdown and its sources.
4. Open **Profit** to adjust cost, price, delivery, CPA and return rate and read the break-even numbers.
5. Press **جهّز البيع** ("Prepare to sell") for ad, video and landing-page copy.
6. Mark cards *want / study / skip*; they are kept in the **Saved** tab.

## Known limitations

- **Signals are headlines, not products.** Most live results are news or listicle titles ("10 Gadgets Everyone's Quietly Buying"). Entity resolution merges *similar titles*; it does not identify real SKUs.
- **Scores are keyword heuristics.** The six-factor model rewards words such as "heater" or "led", and gives items a baseline of 60–95 per factor. Treat scores as a triage aid, not a market validation.
- **Prices are assumptions.** Without a detected price, cost/sell/net use defaults (configurable in Settings) and the card is labelled *Default assumptions*. Nothing here verifies supplier prices.
- **Source labels:** four "sources" (Amazon, TikTok, AliExpress/Alibaba, Kickstarter/smart-home) are *Google News RSS keyword searches*, not integrations with those platforms; they are named accordingly.
- **Reddit** returned HTTP 403 for unauthenticated requests when last checked (2026-12-06); the failure is isolated and reported.
- **Seasonal queries** (winter, Christmas, "2026") are hard-coded in the adapters.
- **Arabic-first UI** with no language switch.
- **Not implemented:** Product Hunt, GitHub, Indie Hackers and Medium sources; Watchlist/Emerging/Validated stages; regional market analysis beyond the two modes; scheduled runs; notifications. The first four were part of the original idea but do not exist in this codebase.
- **Single user, single process.** No accounts, no multi-user concurrency.

## Security considerations

- The server binds to `127.0.0.1` by default. The write endpoints (`/api/refresh`, `/api/rate`) are **unauthenticated**; do not expose the port to the internet or an untrusted network without putting authentication in front of it. (The original launcher started a public Cloudflare tunnel; that has been removed.)
- All text from external feeds is stripped of markup on ingest **and** escaped in the browser (the original UI inserted titles into `innerHTML` unescaped).
- `/api/enrich` and image checks fetch URLs derived from untrusted data. Requests go through an SSRF-safe client: http(s) only, every resolved IP must be public (checked at connection time), redirects are re-validated per hop, responses are size- and time-limited.
- Request bodies are validated (ratings are whitelisted, sizes capped); errors return generic messages.
- Optional Arabic auto-translation is **off by default** because it sends titles to `translate.googleapis.com`.
- No secrets are stored or required. `data/` (your local database) is git-ignored.

Please report vulnerabilities by opening a GitHub issue without exploit details, or contact the maintainer through their GitHub profile.

## Roadmap

Ideas, not commitments:

- Replace the Reddit adapter with an authenticated or RSS-based alternative.
- Add the originally envisioned sources (Product Hunt, GitHub trending, Indie Hackers).
- Separate "article" signals from "product" signals before scoring.
- English/Arabic UI switch.
- Optional token authentication for the write endpoints.
- Scheduled refresh.

## History

The first commit imports the original *AI Product Hunter Radar* source unmodified, so that every later change can be reviewed. That version has the problems listed in the [changelog](CHANGELOG.md), including stored XSS, SSRF and a launcher that opened a public tunnel. Do not run it; use `main`. The history contains no credentials or personal data (checked with gitleaks, 2026-12-15).

## How it was built

The release audit, security fixes, automated tests and documentation in this repository were done with Claude Code, an AI coding assistant. The original *AI Product Hunter Radar* source is imported unmodified as the first commit. I own and maintain the project and I am responsible for it, but I did not write every line of this repository myself.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md). Changes are tracked in [CHANGELOG.md](CHANGELOG.md).

## License

**No license has been granted.** The source is published for viewing; all rights are reserved by the author until a license is added. If you would like to use or contribute to the project, please open an issue.
