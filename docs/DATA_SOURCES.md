# Data sources

Each adapter returns at most 2–3 items per run and is cached for 3 minutes. Adapters are defined in [`src/adapters/index.js`](../src/adapters/index.js); their static metadata (family, licensing, enabled state) lives in [`src/collectors/registry.js`](../src/collectors/registry.js). Live status of recent runs is at `GET /api/sources`, and the registry is at `GET /api/v2/collectors`.

| Adapter (label shown in the UI) | Family | What it really queries | Status |
| --- | --- | --- | --- |
| Reddit r/DidntKnowIWantedThat | `reddit` | `reddit.com/r/DidntKnowIWantedThat/hot.json` | **Disabled by default.** Reddit answered HTTP 403 (JSON) and 404 (RSS) when probed on 2026-12-15. `RADAR_ENABLE_REDDIT=1` turns it on |
| Hacker News Hardware Signal | `hacker-news` | HN Algolia search `smart gadget OR hardware OR sensor` | ok (live run 2026-12-15: 2 items) |
| Google Buyer-Intent Autocomplete | `google-autocomplete` | `suggestqueries.google.com`, prefix *"best portable winter "* | ok (2 items) |
| Google News: Amazon trend headlines | `google-news` | Google News RSS search for *Amazon Movers / Best Sellers winter home gadget …*, last 14 days | ok, but often 0 items: checked 2026-12-30, a 7-day window returns 0 to 2 items per query |
| Google News: TikTok / gift trend headlines | `google-news` | Google News RSS search for *TikTok Made Me Buy It Christmas gift gadget 2026*, last 14 days | ok (8 items on 2026-12-30) |
| Google News: AliExpress / Alibaba headlines | `google-news` | Google News RSS search for *AliExpress OR Alibaba trending dropshipping winter products* | ok (3 items) |
| Google News: Kickstarter / smart-home headlines | `google-news` | Google News RSS search for *Kickstarter OR Made-in-China smart home gadget winter* | ok (3 items) |

All requests go through the SSRF-safe client in `src/util/safe-fetch.js` (public addresses only, redirects re-validated, response size and time capped).

### Feeds added in 2.1.0 (checked live 2026-12-30)

Direct links to the original article, the publisher's own date and a short description (at most 400 characters; never the article body). Each publisher is its own family. All are personal-use only: published for feed readers, terms not reviewed for commercial reuse. Defined in `src/collectors/feeds.js`.

| Source | Pipeline | Region / language | Result of the live run |
| --- | --- | --- | --- |
| Gadget Flow, Yanko Design, Engadget, Gizmodo, WIRED | product | global, English | 8, 8, 6, 2, 8 recent product entries |
| TechCrunch, The Verge, Ars Technica, Hugging Face blog | AI & Tech | global, English | 13, 8, 2, 25 recent entries (general feeds are limited to AI and developer headlines) |
| Hugging Face daily papers, DEV Community (tag ai) | AI & Tech | global, English | 30, 30 |
| Geektime, Globes | Business | Israel, Hebrew | 19, 7 recent entries about startups, products and technology |

Not added, and why: Calcalist (HTTP 403 to automated clients), Reddit (HTTP 403), Indie Hackers (no feed), VentureBeat (HTTP 429), a Hebrew Google News search (HTTP 429 after a few requests). Israeli *product deals* remain a gap: no free, public, terms-friendly source was found.

## Source families and independence

A **family** is the unit of independence. Two adapters that read the same index are not two witnesses. All four *Google News* adapters are one family, so a headline seen by all four has `sourceCount = 4` (adapter hits, a legacy number) but `familyCount = 1`. The UI and the evidence framework count families. A source label the app cannot classify falls into one shared `unclassified` family, so it can never inflate independence.

## Timestamps

Every signal carries two times and they are never conflated:

- `retrievedAt` – when this app fetched it (always known).
- `observedAt` – when the source says it happened (RSS `pubDate`, HN `created_at`, Reddit `created_utc`), or `null` when unknown. The autocomplete source has no publication date, so its observation time equals the retrieval time; the registry records this as `observedAtBasis: "retrieval"`.

## Licensing and commercial use

The project may be used for personal research now and possibly commercially later, so each source records what is known about its terms. **No source is cleared for commercial use**: nobody has reviewed the terms yet, and the registry never marks a source `allowed` without that review.

| Collector | Commercial-use status | Notes |
| --- | --- | --- |
| Reddit | `restricted` | Reddit's Data API reportedly needs approval for commercial use (vendor-reported, not read from Reddit). Keep disabled unless you have legitimate access |
| Hacker News (Algolia API) | `unverified` | Rate limit documented (10,000 requests per hour per IP); commercial terms not checked |
| Google Autocomplete | `unverified` | Unofficial endpoint; no terms located |
| Google News RSS (×4) | `unverified` | The feed's own notice says it is for personal, non-commercial use in a feed reader (read 2026-12-30): treat as personal-use only |
| Publisher feeds, Hugging Face papers, DEV (13) | `unverified` | Public feeds/listings; terms not reviewed for commercial reuse |

**Local models (not data sources).** `quickmt-en-ar` (optional translator, https://huggingface.co/quickmt/quickmt-en-ar) is licensed **CC-BY-4.0**: commercial use is allowed with attribution, which the installer prints and records in `INSTALLED.json`. It runs only on this computer; no text is sent anywhere. `ctranslate2` (MIT) and `sentencepiece` (Apache-2.0) are installed from PyPI at pinned versions. The language models used through Ollama keep their own licences (Llama 3.2: Llama community licence; Qwen 2.5 3B: Qwen research licence): check them before any commercial use.

Every collector without `allowed` is **personal-use-only**. This is enforced, not just documented: with `RADAR_COMMERCIAL_MODE=1` the runner makes no request to such a source and reports it as `excluded_commercial_mode`. Today that means commercial mode collects nothing, which is the honest result until terms are reviewed. The API and UI label these sources as personal-use-only.

## Important caveats

- **Four of the seven adapters are keyword searches on Google News.** They do not read Amazon, TikTok, AliExpress, Alibaba or Kickstarter. Earlier versions labelled them as if they did; the labels now say "Google News".
- The link attached to each *Google Buyer-Intent Autocomplete* item is an AliExpress search URL generated from the suggested phrase. It is a convenience link, not evidence that the product exists there.
- Results are headlines (frequently listicles and unrelated news), so an "entity" is a headline cluster, not a verified product. See [strategy/LEGACY_SCORING_DEFECTS.md](strategy/LEGACY_SCORING_DEFECTS.md).
- Queries contain fixed seasonal terms (*winter*, *Christmas*, *2026*) and fixed `mode`/`season` tags. Edit the adapter definitions to change them.
- Sources can change or block access at any time; every failure is isolated and reported rather than breaking a refresh.
- Be a good citizen: the 3-minute cache is a floor, not a schedule. Respect each service's terms.

## Adding a source

1. Add an entry to `src/collectors/registry.js`: a unique `id`, a `family`, `categories`, `reliability`, `observedAtBasis`, `license` (with notes, even if the answer is "unverified") and `verifiedOn`.
2. Add the adapter to `src/adapters/index.js`: an object `{ id, name, run(ctx) }` where `run` resolves to an array of `{ title, source, url, mode, season, timestamp, observedAt }`. Use `ctx.fetch` for HTTP, pass external text through `sanitizeText` and links through `safeHttpUrl` (`src/util/text.js`).
3. Add a synthetic fixture under `test/fixtures/adapters/` and make `test/adapters-contract.test.js` cover it. Tests never use the network.

---

# Radar sources (AI & Tech, Business, Trends)

Verified live on **2026-12-25**. All are free and need no key. Every one is registered as
`commercialUse: unverified`, so each is **personal-use only** until its terms are reviewed, and
`RADAR_COMMERCIAL_MODE=1` excludes all of them (no request is made). Registry:
[src/collectors/radar-sources.js](../src/collectors/radar-sources.js).

| Collector | Endpoint | Gives | Limit used | Optional key |
| --- | --- | --- | --- | --- |
| github-new-repos | GitHub REST search/repositories | new repos ≥40 stars (7 d and 8–30 d windows) | 10/min anonymous (enforced) | `GITHUB_TOKEN` (raises to 30/min) |
| github-issue-demand | GitHub REST search/issues | open enhancement issues with >100 reactions | shares the above | `GITHUB_TOKEN` |
| huggingface-trending | Hub API models/spaces by trendingScore | likes, downloads, trending | 20/min | none |
| npm-ai-packages | registry.npmjs.org search | weekly/monthly downloads | 30/min | none |
| hacker-news-show / -asks | hn.algolia.com | Show HN traction; "is there a tool" posts | 10 000/h | none |
| lobsters-hottest | lobste.rs/hottest.json | hot stories | 6/min | none |
| producthunt-feed | public Atom feed | launches (no vote counts) | 6/min | none |
| stackexchange-unmet | api.stackexchange.com, site softwarerecs | unanswered high-vote tool requests (CC BY-SA, attribution kept in `facts.license`) | 300/day anonymous | `STACKEXCHANGE_KEY` |
| wikipedia-pageviews | wikimedia.org REST pageviews | weekly readership of tracked topics | 60/min | none |

Not used, on purpose: Product Hunt GraphQL (needs a token), Reddit (403 without auth), Dev.to
(tutorial-heavy), arXiv (slow, off-topic), Google Trends (no official API). Keys, if set, are
environment variables only, attached to their own host, never logged, stored or returned.
Per-source terms links are shown in Settings. **Before any commercial use, review each source's
terms and change its `commercialUse` only with a documented decision.**

---

# Network use of "In a nutshell"

| What | Where it goes | Notes |
| --- | --- | --- |
| The summary itself | A local Ollama server on loopback (`OLLAMA_BASE_URL`, default `http://127.0.0.1:11434`) | Nothing leaves the machine. The address comes from the environment only, never from a request. No model is ever downloaded by the app |
| The introduction of a tracked trend topic | `https://{en,ar}.wikipedia.org/api/rest_v1/page/summary/{title}`, through the SSRF-safe client, at most 30 requests a minute, only when such a topic is opened | Public, no key. Wikipedia text is available under CC BY-SA 4.0; the page shows the source name and a link. Stored only in the local summary cache. Personal use until reviewed, like the other radar sources |

# Third-party service used by the browser: machine translation (opt-in)

The only request the *browser* makes to a third party is the optional translation of source titles and descriptions
([public/radar-translate.js](../public/radar-translate.js), design in [DESIGN.md](DESIGN.md#5-machine-translation-of-content-opt-in)).

| Item | Value |
| --- | --- |
| Service | Google Translate's free web endpoint, `https://translate.googleapis.com/translate_a/single?client=gtx` |
| Status | **Unofficial**: no key, no account, no published terms for this use. It can slow down, change or stop at any time |
| Off by default | Enabled only by the user (Settings, or the once-per-session banner). Stored in `localStorage` (`ph_autotranslate`) |
| What is sent | The text of one public source item (title, summary or quote), the target language, and nothing else: `credentials: "omit"`, `referrerPolicy: "no-referrer"`. Never the user's notes, marks or settings |
| Limits | 3 requests at a time, at most 500 per page load, text over 600 characters skipped, a pause of ten minutes after three failures in a row, answers cached (400 entries) |
| Checked | 2026-12-25, once, from a real browser page: HTTP 200, CORS allowed, response shape as parsed. The request used a neutral public sentence |
| Licence and commercial use | **Not reviewed.** Treat as personal use, like every radar source. A commercial deployment needs its own review or a different service |

The translation is display only: the stored data, the exports and the evidence keep the original text.
