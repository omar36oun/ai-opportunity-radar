# Data sources

All sources are public and need no credentials. Each adapter returns at most 2–3 items per run and is cached for 3 minutes. Adapters are defined in [`src/adapters/index.js`](../src/adapters/index.js). Live status of the last runs is available at `GET /api/sources`.

| Adapter (label shown in the UI) | What it really queries | Result in the 2026-12-06 audit run |
| --- | --- | --- |
| Reddit r/DidntKnowIWantedThat | `reddit.com/r/DidntKnowIWantedThat/hot.json` | **HTTP 403** (unauthenticated JSON is blocked) |
| Hacker News Hardware Signal | HN Algolia search `smart gadget OR hardware OR sensor` | ok (2 items) |
| Google Buyer-Intent Autocomplete | `suggestqueries.google.com`, prefix *"best portable winter "* | ok (2 items) |
| Google News: Amazon trend headlines | Google News RSS search for *Amazon Movers / Best Sellers winter home gadget …* | ok (3 items) |
| Google News: TikTok / gift trend headlines | Google News RSS search for *TikTok Made Me Buy It Christmas gift gadget 2026* | ok (3 items) |
| Google News: AliExpress / Alibaba headlines | Google News RSS search for *AliExpress OR Alibaba trending dropshipping winter products* | ok (3 items) |
| Google News: Kickstarter / smart-home headlines | Google News RSS search for *Kickstarter OR Made-in-China smart home gadget winter* | ok (3 items) |

## Important caveats

- **Four of the seven adapters are keyword searches on Google News.** They do not read Amazon, TikTok, AliExpress, Alibaba or Kickstarter. Earlier versions labelled them as if they did; the labels now say "Google News".
- The link attached to each *Google Buyer-Intent Autocomplete* item is an AliExpress search URL generated from the suggested phrase. It is a convenience link, not evidence that the product exists there.
- Results are headlines (frequently listicles), so an "entity" is a headline cluster, not a verified product.
- Queries contain fixed seasonal terms (*winter*, *Christmas*, *2026*) and fixed `mode`/`season` tags. Edit the adapter definitions to change them.
- Sources can change or block access at any time; every failure is isolated and reported rather than breaking a refresh.
- Be a good citizen: the 3-minute cache is a floor, not a schedule. Respect each service's terms.

## Adding a source

An adapter is an object `{ name, run }` where `run()` resolves to an array of `{ title, source, url, mode, season, timestamp }`. Always pass external text through `sanitizeText` and links through `safeHttpUrl` (see `src/util/text.js`), and add a test with a stubbed response.
