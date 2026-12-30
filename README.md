# AI Opportunity Radar

**A local-first research radar. It collects public signals about products, AI and developer tools, problems people state, and rising topics. It scores each one on the evidence behind it and shows what is still unknown, so you can decide where a research hour is best spent.**

[![tests](https://github.com/omar36oun/ai-opportunity-radar/actions/workflows/tests.yml/badge.svg)](https://github.com/omar36oun/ai-opportunity-radar/actions/workflows/tests.yml)
![node](https://img.shields.io/badge/node-20%20%7C%2022-3c873a?logo=node.js&logoColor=white)
![license](https://img.shields.io/badge/license-all%20rights%20reserved-lightgrey)

<p align="center">
  <img src="screenshots/nutshell-ai-en-light.png" alt="The AI and Tech workspace in English: a list of items, the opened item with its plain-language summary, status, score, confidence and coverage, and the decision column" width="920">
</p>

> One Node.js process, one JSON file, no database server, **no paid APIs and no accounts**. The interface is **Arabic (right-to-left, the default) and English**, with a **light and a dark theme**. Current version: **2.0.0** ([changelog](CHANGELOG.md)).

## Screenshots

> **About the pictures.** Every picture is a capture of the running application (`scripts/capture-screenshots.js`); none is mocked up or generated. They show **live data collected from the 19 radar sources and the product feeds on 2026-12-30**, plus **synthetic history** (invented earlier readings and a "yesterday" baseline, added with `scripts/seed-demo-history.js`) that exists only so the growth charts and the "what's new" strip have something to draw. On a first run most charts show a dashed "not enough history" box instead, and the strip stays quiet. The "In a nutshell" texts were written by a small local model (`llama3.2`, 3B) on a CPU-only laptop. That model cannot write Arabic reliably, so Arabic pages show its English summary and say so. Product prices are default assumptions, not quotes.

| Products (English, light) | AI & Tech (English, dark) |
| --- | --- |
| <img src="screenshots/products-en-light.png" alt="Products tab, English, light theme" width="460"> | <img src="screenshots/ai-tech-en-dark.png" alt="AI and Tech tab, English, dark theme" width="460"> |
| **Business (English, light)** | **Trends (English, light)** |
| <img src="screenshots/business-en-light.png" alt="Business tab, English, light theme" width="460"> | <img src="screenshots/trends-en-light.png" alt="Trends tab, English, light theme" width="460"> |

| Arabic, right-to-left, light | Arabic, right-to-left, dark |
| --- | --- |
| <img src="screenshots/ai-tech-ar-light.png" alt="AI and Tech tab in Arabic, light theme" width="460"> | <img src="screenshots/ai-tech-ar-dark.png" alt="AI and Tech tab in Arabic, dark theme" width="460"> |

**On a phone** (list, opened item with its summary, opened item in Arabic):

<p>
  <img src="screenshots/mobile-list-ar-dark.png" alt="Item list on a phone, Arabic, dark" width="230">
  <img src="screenshots/mobile-nutshell-en-light.png" alt="Opened item on a phone, English, light" width="230">
  <img src="screenshots/mobile-detail-ar-dark.png" alt="Opened item on a phone, Arabic, dark" width="230">
</p>

<details>
<summary><b>More: an Arabic summary that passed the checks, the main view and review list, the three states of "In a nutshell", the Arabic page, and the product tools</b></summary>

| The one Arabic summary in the 14-item test that passed the translation checks (Trends, Arabic, light; the Arabic is rough, which is why the radar labels it and checks it) | |
| --- | --- |
| <img src="screenshots/trends-ar-summary-light.png" alt="Trends tab in Arabic with an Arabic summary written by a local model, labelled as machine-written" width="460"> | |

| Review list: items held back, with the reason (English, dark) | Products in Arabic, light, with the four dates and "Open original source" |
| --- | --- |
| <img src="screenshots/review-list-en-dark.png" alt="Review list: a stale, undated product deal held back with its reasons" width="460"> | <img src="screenshots/products-ar-light.png" alt="Products tab in Arabic, light theme, with dates and the original-source button" width="460"> |

| No model installed: the source's own words | Too little to say: stated openly |
| --- | --- |
| <img src="screenshots/nutshell-excerpt-en-dark.png" alt="In a nutshell showing a labelled excerpt, dark theme" width="460"> | <img src="screenshots/nutshell-insufficient-ar-light.png" alt="In a nutshell saying the source gives too little, Arabic, light theme" width="460"> |
| **Business, Arabic, dark** (English summary, labelled) | **Trends, Arabic, dark** |
| <img src="screenshots/business-ar-dark.png" alt="Business tab in Arabic with a labelled English summary" width="460"> | <img src="screenshots/trends-ar-dark.png" alt="Trends tab in Arabic" width="460"> |
| **Profit calculator** | **Sales pack (rule-based, no model running)** |
| <img src="screenshots/profit-calculator-ar-dark.png" alt="Profit calculator" width="460"> | <img src="screenshots/execution-pack-ar-dark.png" alt="Sales pack sheet" width="460"> |
| **Products, Arabic, dark** | **Settings, Arabic, dark** |
| <img src="screenshots/products-ar-dark.png" alt="Products tab in Arabic" width="460"> | <img src="screenshots/settings-ar-dark.png" alt="Settings page in Arabic" width="460"> |

</details>

---

## What it does

Finding what is worth researching is mostly noise. The radar automates the first pass and is honest about its limits:

1. **Collects** public signals from free sources: ten collectors for AI & tech, business problems and trends, and seven adapters for the original product-discovery engine. A failing source is isolated and reported; it never stops the others.
2. **Resolves entities.** Items that describe the same thing from different sources are merged, and independence is counted in *source families* (four Google News searches are one family, not four sources).
3. **Scores with evidence, not hunches.** Each category has a versioned scorer. Every value is a fact, a measurement, an estimate, an inference or an assumption, with its source and time. A dimension with no evidence stays **unknown**; it is never replaced by a neutral number.
4. **Shows four numbers side by side**: the evidence status, the score, the confidence and the coverage, with a sentence saying why.
5. **Never says "validated".** The strongest status the radar gives itself is "supported by independent sources". Only you can mark an item as validated, after your own checks.
6. **Explains each item in plain words.** Opening an item shows an "In a nutshell" paragraph written from the source's own text (see [below](#in-a-nutshell-باختصار-ما-الفكرة)).
7. **Estimates profit** per order for products (1, 2 or 3 units, break-even ad cost) and writes **sales copy**, with a local [Ollama](https://ollama.com) model when available and a rule-based template otherwise.

| Tab | What it shows | Sources |
| --- | --- | --- |
| **Products** | Local-commerce and dropshipping candidates, with a profit calculator and a sales pack. The legacy `product.v1` heuristic is kept, labelled as a legacy baseline | Gadget Flow, Yanko Design, Engadget, Gizmodo, WIRED (direct links), Hacker News, Google News searches, Google autocomplete (Reddit is off by default) |
| **AI & Tech** | New repositories, models, packages and launches, ranked by growth and adoption relative to the other candidates | GitHub, Hugging Face (models, daily papers, blog), npm, Hacker News "Show", Lobsters, Product Hunt, DEV, TechCrunch, The Verge, Ars Technica |
| **Business** | Problems people state publicly, quoted as written: unanswered tool requests, highly reacted feature requests | Stack Exchange, GitHub issues, Hacker News "Ask", Geektime and Globes (Israel, Hebrew) |
| **Trends** | Weekly Wikipedia readership of topics you choose, with cross-source capsules | Wikipedia pageviews plus the sources above |

## How the evidence works

The full method is in [docs/SCORING.md](docs/SCORING.md). In short:

- **Evidence records.** Everything a score uses is a record with a class (*fact, measurement, estimate, inference, assumption*), a source and source family, when it was observed and when it was retrieved, and its limitations.
- **Status** answers "what kind of evidence is there?":

  | Status | Meaning |
  | --- | --- |
  | Not enough evidence | Too little is known; no score is shown, only a labelled partial one |
  | Early signal (unverified) | A relevant signal from one source family |
  | Corroborated by independent sources | At least two independent families agree (demand and margin are still unverified) |
  | No rising signal (Trends only) | Measured: the latest week did not grow against the previous three weeks |
  | Not a signal for this category | Filtered out by the relevance gate; it cannot score |

- **Score** is the method's result for the evidence it has. **Confidence** says how far to trust that score (it depends on coverage, independent sources and freshness). **Coverage** says how many of the method's dimensions have any evidence at all. A high score with low coverage is flagged ("high score, thin evidence") rather than celebrated.
- **Unknown stays unknown.** There is no "validated" status in the software at all. Your own marks (watch, promising, dismiss, "I validated it") are stored separately and survive every refresh.
- **Properties, tested.** Seven properties are enforced by tests (P1 to P7): missing evidence yields `null`, an assumption never raises confidence, same-family duplicates never raise corroboration, older evidence never scores higher, irrelevant headlines cannot score, results do not depend on source order, and every non-null dimension cites existing evidence.
- **Versioned.** Scorers are `tech.v1`, `business.v1`, `trend.v1` and `product.v2`. Changing a weight or threshold requires a new version string. The weights and thresholds are **uncalibrated proposals**, because no labelled outcomes exist yet.

## In a nutshell (باختصار، ما الفكرة؟)

Under the title of the opened item, a short paragraph says what the thing is, in one to three plain sentences, in the interface language. It works for all four categories.

- **Generated on open, never during a refresh.** Summaries are written for one item at a time by your local Ollama model, then remembered per item, language and content (a JSON file beside the database, 30 days, 600 entries).
- **Four honest answers, never a guess.** `ai` (written by the local model from the source's own text, with the model named), `excerpt` (the source's own first sentences, labelled as an excerpt and not an AI summary, used when no model is available), `insufficient` (the source says too little, and the screen says so) and `pending` (the model is still working; the excerpt is shown meanwhile).
- **Source text is data, not instructions.** It is flattened to plain text, fenced between random markers, and the answer is checked before it is shown: plain text only, one to three sentences, the right language, no links, no claim of proof or verification, and (in English) some real overlap with the source. An answer that fails is refused and the reader sees the excerpt.
- **It cannot touch the evidence.** A summary is never read by the scorers, the evidence code or your marks, and it cannot change a score, a confidence or a status. A static test enforces the isolation and the API tests prove that scores are byte-identical before and after.
- **Free and local.** No paid service, no cloud call. The only network use is the loopback Ollama server and, for a tracked trend topic, the Wikipedia introduction fetched when the topic is opened. The application never downloads a model.
- **Arabic summaries: a dedicated translator, optional, and only Arabic the radar can check.** A general 3B model (`qwen2.5:3b`) writes poor Arabic: fused Latin words, invented details, fluent nonsense. Measured on 16 real items from the four categories, its three-step route (English summary, translation, back-translation) showed Arabic for **1 of 16**, and each Arabic summary cost 15 to 26 seconds. So Arabic now has its own optional step: **`npm run setup:translator`** installs `quickmt-en-ar`, a 185M-parameter model made only for English to Arabic (about 360 MB, CC-BY-4.0, CPU only, in a per-user folder outside the project). With it, the local model writes the **English** summary (all the usual checks apply) and the translator turns that text into Arabic in 0.3 to 0.6 seconds. The Arabic is shown only if it passes deterministic checks against the English: every number and price must be the same, every Latin word must come from the English text, it must be Arabic, of a sane length, and not a loop. On the same 16 items **12 showed Arabic** (3 are Hebrew sources, shown as written, and 1 was declined by the language model; so 12 of the 12 eligible items). Without the translator nothing changes: the old route runs and the screen says why it shows English. The Arabic is machine translation: names are sometimes written in Arabic letters, small grammar slips happen («32 المحركات»), and units can read literally; the screen labels it as translated by a local model, and it never affects a score. Switch it off with `RADAR_TRANSLATOR=off`; uninstall by deleting its folder.
- **Speed.** On a CPU-only laptop the first summary after Ollama starts took about 90 seconds (model load), then 4 to 18 seconds each. Remembered summaries are instant.

## Using it

1. Start it (see [Quick start](#quick-start)) and press **Update all**. A panel lists what each source returned.
2. Read the **what's new** strip: new signals, evidence that improved or weakened, high scores on thin evidence, changes to items you follow. Each counter filters the list.
3. Pick a tab and select a row. The reading pane shows the summary, the status, score, confidence and coverage, what is still unknown, and a growth chart when there are at least two readings.
4. Mark an item **watch**, **promising** or **dismiss**, and add a note. **I validated it** unlocks only after you confirm that you checked it yourself.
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

To get the "In a nutshell" summaries written by a model, install [Ollama](https://ollama.com) and pull a model yourself, for example `ollama pull llama3.2`. Without one, the page shows the source's own excerpt.

## Configuration

No account is needed. Everything is optional and set through environment variables (see [`.env.example`](.env.example)):

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `5050` | HTTP port |
| `HOST` | `127.0.0.1` | Bind address. Keep loopback unless you add your own authentication |
| `RADAR_DATA_DIR` | `./data` | Where `hunter-db.json`, the image cache and the summary cache are stored |
| `RADAR_REFRESH_ON_START` | off | `1` collects as soon as the program starts (`Start-Radar.bat` sets it) |
| `RADAR_COMMERCIAL_MODE` | off | `1` skips every source not cleared for commercial use. None is cleared yet, so this collects nothing |
| `GITHUB_TOKEN`, `STACKEXCHANGE_KEY` | unset | Optional free keys that only raise rate limits. Each is sent only to its own host and is never logged or stored |
| `RADAR_ENABLE_REDDIT` | off | `1` re-enables the Reddit adapter |
| `OLLAMA_BASE_URL` | `http://127.0.0.1:11434` | Local Ollama endpoint (sales copy and summaries) |
| `OLLAMA_MODEL` | *(smallest sensible installed chat model)* | Ollama model name |
| `RADAR_NUTSHELL_AI` | on | `off` never calls a model; the excerpt is shown instead |
| `RADAR_NUTSHELL_TIMEOUT_MS` | `120000` | Give up on one summary after this long |
| `RADAR_NUTSHELL_ARABIC` | `auto` | `auto` writes Arabic only with a model family known to handle it; `on` always; `off` never |

Node 20.6+ can load a file directly: `node --env-file=.env server.js`.

## Data sources and their limits

All ten radar sources are free and need no key (a GitHub token or Stack Exchange key only raises rate limits). Each has its own rate budget, cache and isolated failure.

| Category | Sources | Notes |
| --- | --- | --- |
| AI & Tech | GitHub (new repositories and issues), Hugging Face, npm, Hacker News "Show", Lobsters, Product Hunt public feed | Growth is measured against the other candidates in the same run, not against fixed thresholds |
| Business | Stack Exchange, GitHub issues, Hacker News "Ask" | Quotes are shown as written. Engagement counts are shown only where the source provides them |
| Trends | Wikipedia pageviews | Weekly readership of the topics you choose. A rise in readership is attention, not demand |
| Products | Hacker News, four Google News RSS keyword searches, Google autocomplete | The four "Amazon / TikTok / AliExpress / Kickstarter" labels are Google News searches, **not** integrations with those platforms |

**Licensing.** Every radar source is recorded with what is known about its terms. None is cleared for commercial use, so all are **personal-use only** until reviewed, and `RADAR_COMMERCIAL_MODE=1` makes the radar skip them. Details, rate limits and caveats: [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md).

## Architecture

```
 product adapters (7) ──┐
                         ├─► sanitise ─► resolve entities ─► data/hunter-db.json
 radar collectors (10) ──┘     every source: rate budget, cache, isolated failure
                                                                   │
   browser UI  ◄──►  Express API  ◄────────────────────────────────┘
   list | reading pane | decisions     evidence and scores are derived on every read, never stored
   ar/en, light/dark                   Ollama (optional): sales copy, and "In a nutshell" for the opened item
```

```
server.js                entry point
Start-Radar.bat          Windows one-click start
src/
  adapters/              product-discovery sources and their cached parallel runner
  collectors/            metadata for every source: family, licence, rate budget, optional key
  radar/                 the AI & Tech, Business and Trends pipeline (collectors, entities, runner, API)
  scoring/               evidence framework, relevance gate and the versioned scorers
  engine/                entity resolution, legacy product.v1, enrichment, execution pack
  nutshell/              "In a nutshell": content rules, prompt and checks, local model client, cache, API
  db/                    atomic JSON store, schema migrations with a backup before any upgrade
  util/                  SSRF-safe HTTP client and text sanitising
public/                  the browser UI: plain HTML, CSS and JavaScript, no build step
shared/profit-calc.js    profit maths, used by the server and by the browser
scripts/                 migration, scoring report, syntax check, screenshot capture, demo seeding
test/                    32 test files (node:test)
docs/                    architecture, scoring, data sources, design, features, handover, strategy
screenshots/             the real pictures used in this README
```

More: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · interface and localisation: [docs/DESIGN.md](docs/DESIGN.md) · what is implemented and what is not: [docs/FEATURES.md](docs/FEATURES.md) · new developer or session: [docs/HANDOVER.md](docs/HANDOVER.md).

### Technology

- **Runtime:** Node.js ≥ 20 (built-in `fetch` and `node:test`); CI runs Node 20 and 22
- **Server:** Express 5, the only runtime dependency
- **Storage:** a single JSON file written atomically, with a schema version and a backup before any upgrade
- **Frontend:** dependency-free HTML, CSS and JavaScript, no build step, no downloaded fonts, inline SVG icons and charts
- **Optional:** a local Ollama server for the sales copy and the "In a nutshell" summaries

## Tests

```bash
npm test        # the full suite: engine, collectors, scoring, API, security, UI, localisation, "In a nutshell"
npm run lint    # dependency-free syntax check of every .js file
```

The suite (603 tests at version 2.3.0) uses stubbed sources, a stub Ollama server and a temporary database, so it needs no network and never touches `data/`. GitHub Actions runs the same checks on Node 20 and 22 after `npm ci`, plus a start-up check of `/api/health`. CI does not contact the live data sources and does not run a real model. Versions of Node other than 22 were verified by CI only.

The screenshots are regenerated with `node scripts/capture-screenshots.js`; see [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Security considerations

- The server binds to `127.0.0.1` by default. The write endpoints (`/api/refresh`, `/api/rate` and the radar's decision and settings endpoints) are **unauthenticated**; do not expose the port to the internet or an untrusted network without putting authentication in front of it.
- All text from external feeds is stripped of markup on ingest **and** escaped in the browser; only `http(s)` links are rendered, and they open with `rel="noopener noreferrer"`.
- `/api/enrich`, image checks and the Wikipedia introduction fetch URLs derived from untrusted data. Requests go through an SSRF-safe client: http(s) only, every resolved IP must be public (checked at connection time), redirects are re-validated per hop, responses are size- and time-limited.
- Text from sources is treated as untrusted when it reaches the local model: fenced, never mixed with the rules, and the answer is validated and shown as escaped plain text. This reduces the risk of prompt injection; it is not a proof, so the screen labels the text as model-written and possibly wrong.
- Request bodies are validated (values whitelisted, sizes capped); errors return generic messages.
- The only request the *browser* makes to a third party is the optional machine translation, which is **off by default** and goes to `translate.googleapis.com` with no cookies and no referrer. Optional API keys are environment variables only and are attached to their own host.
- No secrets are stored or required. `data/` (your local database and caches) is git-ignored.

Please report vulnerabilities by opening a GitHub issue without exploit details, or contact the maintainer through their GitHub profile.

## Known limitations

- **Signals are headlines and public posts, not validated demand.** A high score means "worth a look relative to the other candidates the radar holds", not "will sell" or "will succeed". The percentages are relative to those candidates, not to the market.
- **Demand, margin, market size and competition have no data source**, so they stay unknown. That is why coverage rarely reaches 100% and confidence stays modest.
- **Weights and thresholds are uncalibrated**: there are no labelled outcomes to calibrate them on. The warning "high score, thin evidence" (score ≥ 75, coverage < 50%) only adds a sentence; it changes no score.
- **Every radar source is personal-use only** until its terms are reviewed. Commercial use needs a documented review per source first.
- **Summaries can be wrong.** A small local model paraphrases the source and can still misread it. The text is labelled, grounded checks catch some failures, and nothing depends on it, but read the source for anything that matters.
- **Arabic summaries from a 3B model are weak** (see above), and generation on a CPU-only machine takes 4 to 26 seconds per summary once the model is loaded (an Arabic one needs three model runs, 15 to 26 seconds, and is then remembered); loading the model after a pause adds up to a minute.
- **Charts need history.** A growth chart needs at least two daily readings; on day one most items show the "not enough history" box.
- **Some Business items are weak**, for example a feature request for one specific open-source project. They are shown with their (thin) evidence rather than hidden.
- **Prices in Products are assumptions.** Without a detected price, cost and sell price use defaults you can change in Settings, and the item says so. Real product images are rarely available, so rows show a local icon for the kind of item instead of a picture.
- **Translation.** Interface text and the server sentences the radar knows are translated. Titles, quotes and descriptions from the sources stay as received unless you turn on the opt-in machine translation, whose quality varies and which sends that public text to Google.
- **Not implemented:** Indie Hackers and Medium sources; a Watchlist or Validated pipeline; regional market analysis beyond the two product modes; scheduled runs (only refresh on start); notifications; accounts. **Single user, single process.**

## Roadmap

Ideas, not commitments:

- A larger Arabic-capable language model (7B to 9B, 5 GB or more) was not tried: it does not fit comfortably in 16 GB of RAM next to other work, and the small translator made it unnecessary for summaries.
- A "rising terms" view that finds new vocabulary in the collected text (with a stop-list and a minimum number of independent sources).
- Calibrate weights once there are labelled outcomes (items you later judged good or bad).
- Review each source's terms so that a commercial mode can include them.
- Scheduled refresh and optional token authentication for the write endpoints.
- Split `public/app.js` into modules and retire the old product-details popup.

## History

The first commit imports the original *AI Product Hunter Radar* source unmodified, so that every later change can be reviewed. That version has the problems listed in the [changelog](CHANGELOG.md), including stored XSS, SSRF and a launcher that opened a public tunnel. Do not run it; use `main`. The history contains no credentials or personal data (checked with gitleaks).

## How it was built

The release audit, security fixes, automated tests, expansion, the "In a nutshell" feature and the documentation in this repository were done with Claude Code, an AI coding assistant. The original *AI Product Hunter Radar* source is imported unmodified as the first commit. I own and maintain the project and I am responsible for it, but I did not write every line of this repository myself.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md). Changes are tracked in [CHANGELOG.md](CHANGELOG.md).

## License

**No license has been granted.** The source is published for viewing; all rights are reserved by the author until a license is added. If you would like to use or contribute to the project, please open an issue.
