# Data sources

Each adapter returns at most 2–3 items per run and is cached for 3 minutes. Adapters are defined in [`src/adapters/index.js`](../src/adapters/index.js); their static metadata (family, licensing, enabled state) lives in [`src/collectors/registry.js`](../src/collectors/registry.js). Live status of recent runs is at `GET /api/sources`, and the registry is at `GET /api/v2/collectors`.

| Adapter (label shown in the UI) | Family | What it really queries | Status |
| --- | --- | --- | --- |
| Reddit r/DidntKnowIWantedThat | `reddit` | `reddit.com/r/DidntKnowIWantedThat/hot.json` | **Disabled by default.** Reddit answered HTTP 403 (JSON) and 404 (RSS) when probed on 2026-12-15. `RADAR_ENABLE_REDDIT=1` turns it on |
| Hacker News Hardware Signal | `hacker-news` | HN Algolia search `smart gadget OR hardware OR sensor` | ok (live run 2026-12-15: 2 items) |
| Google Buyer-Intent Autocomplete | `google-autocomplete` | `suggestqueries.google.com`, prefix *"best portable winter "* | ok (2 items) |
| Google News: Amazon trend headlines | `google-news` | Google News RSS search for *Amazon Movers / Best Sellers winter home gadget …* | ok (3 items) |
| Google News: TikTok / gift trend headlines | `google-news` | Google News RSS search for *TikTok Made Me Buy It Christmas gift gadget 2026* | ok (3 items) |
| Google News: AliExpress / Alibaba headlines | `google-news` | Google News RSS search for *AliExpress OR Alibaba trending dropshipping winter products* | ok (3 items) |
| Google News: Kickstarter / smart-home headlines | `google-news` | Google News RSS search for *Kickstarter OR Made-in-China smart home gadget winter* | ok (3 items) |

All requests go through the SSRF-safe client in `src/util/safe-fetch.js` (public addresses only, redirects re-validated, response size and time capped).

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
| Google News RSS (×4) | `unverified` | Terms of the feed not located |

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
