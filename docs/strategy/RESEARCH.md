# Research notes – competitors, data sources, methods

Research date: **2026-12-15**. Status: input to [EXPANSION_PLAN.md](EXPANSION_PLAN.md). Nothing here is implemented.

## How to read this document

Evidence quality differs, so every claim carries a tag:

| Tag | Meaning |
| --- | --- |
| **Probed** | I sent one unauthenticated request from this machine on 2026-12-15 and observed the result myself. Valid for that machine and moment only. |
| **Official** | Stated by the service's own documentation (found through web search; the page itself was not always opened). |
| **Vendor/3rd-party** | Stated by a vendor blog, review site or competitor. Treat as unverified. |
| **Unverified** | I could not confirm it. Do not build on it without checking. |

Web search was US-only and many results are SEO or affiliate pages. Competitor claims below are what the vendors say about themselves, not audited facts.

---

## 1. Competitors and comparable tools

| Tool | What it does | Data it says it uses | How it evaluates | Lesson for us |
| --- | --- | --- | --- | --- |
| **[Exploding Topics](https://explodingtopics.com/methodology)** (owned by Semrush) | Trend discovery, subscription | Google, Reddit, X, Facebook, Amazon, TikTok, Spotify, YouTube, plus [GitHub and Kickstarter](https://explodingtopics.com/blog/new-trend-data-sources) (Official) | ML models on growth history, current trajectory and sudden surges, then human analysts "weed out fads" (Official). Reviews say source detail is unclear, coverage is US-centric, and billing complaints are common ([G2](https://www.g2.com/products/exploding-topics/reviews), [Trustpilot](https://ca.trustpilot.com/review/explodingtopics.com): user-submitted, Vendor/3rd-party) | The valuable part is **filtering fads from trends** and human review. The gap is **transparency**: we can show every source and formula for free. |
| **Ideabrowser** | One "data-backed" startup idea per day, longer reports | Not disclosed. Third parties say "Reddit threads and search data" ([mpost](https://mpost.io/from-search-trends-to-mvps-the-ai-that-builds-business-blueprints-daily/)). A competitor's page says claims are not linked to sources ([Preuve AI](https://preuve.ai/compare/ideabrowser)) | Claims a 40-step validation (Vendor/3rd-party). Price per a competitor page: $499–$2,999/year (Unverified) | LLM-written reports without linked evidence cannot be audited. **Every claim must link to an evidence item with source and date.** |
| **GummySearch** | Reddit audience research | Reddit Data API | – | **Shut down** because it could not obtain a commercial Reddit API licence ([closure notice](https://gummysearch.com/docs/articles/gummysearch-is-now-closed-6533h), [analysis](https://newsletter.failory.com/p/when-reddit-pulls-over)). Lesson: never depend on one gatekept platform; make collectors replaceable. |
| **Minea** | Ad-spy and product research for dropshippers | Meta, TikTok, Pinterest ad libraries; store and product listings; AliExpress/CJ supplier links | Filters on ad spend/activity; critics say feeds skew to saturated products and stale data ([review](https://www.trendtrack.io/blog-post/minea-review-2026), Vendor/3rd-party). From $49/month | Ad **longevity** and **number of stores** are real saturation signals, but the raw data is gated: Meta's Ad Library API returns commercial ads only for the EU/UK ([Meta](https://transparency.meta.com/researchtools/ad-library-tools), partly Official). We cannot legitimately replicate it. |
| **Kalodata / FastMoss** | TikTok Shop analytics | "Public channels" (Kalodata's [own wording](https://www.kalodata.com/knowledge.html)); FastMoss does not explain | Sales and revenue figures are modelled | Do not imitate sales estimates. If we ever show one it must be labelled *estimate* with its method. |
| **Jungle Scout** | Amazon seller research | Marketplace listing and sales-estimate data | Opportunity Score 1–10 from demand, competition and listing quality; formula unpublished ([support page](https://support.junglescout.com/hc/en-us/articles/360015964774-Extension-Understanding-the-Opportunity-Score)). One 2026 blog says the classic score was replaced (Unverified) | Composite = **demand × competition × quality** is the established shape. Publish the formula (we will). |
| **Glimpse** (Chrome extension on Google Trends) | Absolute volume estimates, growth, seasonality, forecasts | Google Trends, normalised | Method not documented in what I found ([store listing](https://chromewebstore.google.com/detail/glimpse-%E2%80%93-google-trends-s/ocmojhiloccgbpjnkeiooioedaklapap)) | Trends data is a *relative index*. Anything shown as absolute volume is an estimate and must say so. |
| **Google Trends API (alpha)** | Official Trends data | – | Application-based, rolling pilot, 5-year window, regional breakdown, **no "Trending now"** ([Official](https://developers.google.com/search/apis/trends), [announcement](https://developers.google.com/search/blog/2025/07/trends-api)) | Worth applying for, not worth depending on. Current status after 2025 not found. |
| **Product Hunt** | Launch directory | Its own submissions | Votes | Useful signal source, restrictive API terms (see §2). |
| **OSS Insight** (PingCAP) | GitHub analytics | GitHub event data | Rankings, collections | Free public API, documented 600 req/h/IP ([docs](https://ossinsight.io/docs/api/), Official). A trending route was **not** confirmed in the docs. |
| Reddit/HN "pain miners" (Problem Miner, IdeaPicker, IdeaFast, Apify actors) | Mine complaints from forums | Reddit, HN, Product Hunt | Cluster and count recurring pain ([example write-up](https://www.indiehackers.com/post/i-spent-a-month-building-a-tool-that-reads-reddit-hn-forstartup-ideas-heres-what-real-pain-actually-looks-like-d961673b21), [Apify actor](https://apify.com/ianymu/hn-reddit-pain-miner)) | Confirms demand for the "pain evidence" approach. Almost all are hosted and closed; none found as a maintained open-source project. |

### Lessons that shape the plan

1. **Transparency is the gap.** Nearly every paid tool hides sources and formulas. Showing them is a real differentiator and costs nothing.
2. **Trend ≠ fad.** Persistence over time is what separates them; it requires stored history.
3. **Interest ≠ willingness to pay.** Search growth does not prove anyone will buy. Monetisation evidence must stay explicit and mostly user-supplied.
4. **Platform risk is real.** GummySearch died on a licence. Prefer open or officially documented APIs, and keep every collector replaceable.
5. **Saturation is the second half of an opportunity.** Demand alone misleads; competition proxies are needed even when they are weak.
6. **Human review is the product.** The tools that work pair data with analyst judgement. Ours should make the user's judgement faster and recordable, not replace it.

### Frameworks reused

- **Opportunity scoring (Ulwick, Outcome-Driven Innovation):** commonly written `Importance + max(Importance − Satisfaction, 0)` ([summary](https://en.wikipedia.org/wiki/Outcome-Driven_Innovation); secondary sources, variants exist, primary book not checked). It needs survey data, so we only borrow the idea: *importance of a problem* vs *how well it is already served*, as a clearly labelled proxy.
- **Admiralty / NATO 6×6 grading:** rate **source reliability (A–F)** and **information credibility (1–6, corroboration)** separately ([overview](https://en.wikipedia.org/wiki/Admiralty_code), [SANS](https://www.sans.org/blog/enhance-your-cyber-threat-intelligence-with-the-admiralty-system)). We adopt a simplified four-level version.

---

## 2. Data source verification

"Probed" results are single requests on 2026-12-15 from one Windows machine, unauthenticated, with a descriptive User-Agent. Limits come from the cited documentation unless marked.

### 2.1 Usable now (reachable and returned real data)

| Source | Category value | Probed | Documented limits / terms | Notes |
| --- | --- | --- | --- | --- |
| **Hacker News – Algolia search** | Tech, Business (Ask HN), Trends | 200 | 10,000 req/h/IP, max 1,000 hits ([Official](https://hn.algolia.com/api)) | `tags=ask_hn` and `show_hn` queries work. Already used by the app (one query). |
| **Hacker News – Firebase** | Tech | 200 (`beststories`) | Not documented | No search; use for ranked lists. |
| **GitHub REST** | Tech, Business (issues) | 200 | Unauthenticated: **60 core/h and 10 search/min** (confirmed on `/rate_limit`, Probed); 5,000/h with a token ([Official](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)) | The unauthenticated core budget for this IP was already 43/60 used when probed (not caused by this research). Treat unauthenticated use as fragile; support an optional token via environment variable. |
| **Hugging Face Hub** | Tech (AI) | 200 (`sort=trendingScore` returned `trendingScore`, likes) | Documented as HF-wide limits, no figures ([Official](https://huggingface.co/docs/hub/rate-limits)) | No key needed for public listing. |
| **npm** (downloads API, registry search) | Tech | 200 (`downloads/point/last-week`, search with weekly/monthly counts) | Not documented in what I found | Strong adoption signal for developer tools. |
| **PyPI JSON** | Tech | 200 | – | Metadata only; download counts are not in this API. |
| **Wikimedia Pageviews** (en, ar) | Trends, Products | 200 (per-article and daily top, English and Arabic) | User-Agent required; no fixed cap in the [access policy](https://doc.wikimedia.org/generated-data-platform/aqs/analytics-api/documentation/access-policy.html); a March 2026 report mentions 429s below a published 100 req/s (Unverified) | History is available immediately, so **trend backfill needs no waiting**. Arabic Wikipedia works, which fits the RTL audience. |
| **Google Trends "Trending now" RSS** | Trends | 200 for geo US, GB, SA, EG, AE, IL, PS, JO | Unofficial public feed; no SLA; terms not verified | Daily trending searches, multi-region. Not a time series. |
| **Google Autocomplete** | Products, Trends, Business | 200, including `hl=ar` | Unofficial endpoint (already used) | Light use only. |
| **Google News RSS** | Context only | 200 | Terms not verified | Headlines, mostly listicles. All four current "news" adapters share this one family. |
| **Product Hunt Atom feed** (`/feed`) | Tech, Products | 200 | Feed terms not verified. The **GraphQL API is non-commercial by default** and needs a token; 6,250 complexity points per 15 min ([Official](https://www.producthunt.com/v2/docs)) | Use the feed, not the API, unless the project's commercial status is settled. |
| **Stack Exchange API** | Business, Tech | 200 | **300 req/day without key** (confirmed in response, Probed); 10,000 with a free key (Vendor/3rd-party, Stack Apps FAQ mirror) | Unanswered high-vote questions are unmet-need evidence. |
| **Dev.to API** | Tech | 200 | Not verified | Articles by reaction count. |
| **Lobsters** | Tech | 200 (`hottest.json`) | Not verified | Small, high-quality community. |
| **Mastodon trending links** (mastodon.social) | Trends | 200 | 300 requests per window (`x-ratelimit-limit`, Probed; Mastodon's default window is 5 minutes, not re-verified) | Per-instance; coverage is niche. |
| **iTunes Search API** | Tech (apps), Business | 200 | Not documented in what I found | App metadata, ratings. |
| **iTunes customer-review RSS** | Business | 200 | Not documented | Review text = pain-language evidence for app categories. Apple may change it. |
| **CPSC SaferProducts recalls** | Products (risk) | 200 (real recall records dated 2026-12) | Public US government API | A **risk** signal (safety recalls), not demand. |

### 2.2 Conditional, fragile or unverified

| Source | Result | Why it matters / decision |
| --- | --- | --- |
| **Bluesky search** | `public.api.bsky.app` → **403**; `api.bsky.app` → 200 (Probed). Third parties report search pagination is blocked unauthenticated ([issue](https://github.com/bluesky-social/bsky-docs/issues/332)) | One page of ≤100 posts per query at best. Optional, low priority. |
| **OpenAlex** | 200 without a key, response notice says requests share a **$0.10/day** budget per IP; official docs say keys became required on 2026-02-13 and a free key gives $1/day ([docs](https://developers.openalex.org/api-reference/authentication), [changelog](https://help.openalex.org/hc/en-us/articles/38868153578263-Changelog)) | Optional collector with a user-supplied free key. |
| **arXiv** | 200 but **15.7 s** latency | Low priority; use rarely and cache. |
| **GDELT** | **429** twice, even with spacing; 13 s latency | Unreliable here. Not planned. |
| **World Bank API** | Timed out at 25 s | Unverified. Retry before relying on it for macro data. |
| **Apple Marketing Tools RSS** (top charts) | Timed out at 25 s | Unverified. The Search API works instead. |
| **CFPB complaints** | My guessed URL returned 404 | Unverified, not necessarily down. Low priority (finance only). |
| **Google Trends official API** | Alpha, application-based ([Official](https://developers.google.com/search/apis/trends)) | Optional: apply, do not depend. |
| **Reddit** | `.json` → **403**, `.rss` → **404** (Probed). Commercial use needs approval and new clients need approval since Nov 2025; pricing claims conflict across vendor blogs ([example](https://www.cpomagazine.com/digital/reddits-2026-api-changes-what-enterprise-data-and-privacy-teams-need-to-know/), Vendor/3rd-party) | **Treat as unavailable.** The current adapter always fails; plan to disable it by default (Phase 0). |

### 2.3 Not recommended

| Source | Reason |
| --- | --- |
| Amazon product data | PA-API was deprecated in 2026; its Creators API requires an approved Associates account (qualifying-sales requirement is a Vendor/3rd-party claim) ([Amazon](https://affiliate-program.amazon.com/creatorsapi/docs/en-us/paapiv5-deprecation)). Scraping is out of bounds. |
| Meta Ad Library API | No commercial ads outside the EU/UK ([Official reference](https://developers.facebook.com/docs/graph-api/reference/ads_archive/)). |
| TikTok Creative Center, AliExpress, Alibaba, Kalodata, FastMoss, Minea | No free official API; scraping risks ToS violations; several are paid. |
| Crunchbase, PitchBook, Similarweb, Semrush | Paid. |
| Indie Hackers, Medium | No public API found. Do not scrape. (The original concept listed both.) |

---

## 3. Unverified or conflicting claims (do not rely on)

- Reddit price figures ($0.24/1,000 calls; $12,000/year or /month) and a possible 2027 shutdown of public access.
- Whether Bluesky's public-host search block is permanent.
- GitHub's authenticated search limit of 30/min (seen only in older docs samples; the unauthenticated 10/min **was** probed).
- Stack Exchange 10,000/day with key and a 30 req/s cap (secondary sources).
- Wikimedia's 100 req/s figure.
- Any competitor database size, user count, price or accuracy statement.
- Jungle Scout's current scoring after 2026.

---

## 4. Re-running the probe

A one-off probe was run with `curl` (User-Agent identifying this project, 1–2 s between requests, 15–25 s timeout). No script is committed yet; Phase 0 proposes `scripts/probe-sources.js` as a manual canary (never run in CI). Endpoints used:

```
HN Algolia   https://hn.algolia.com/api/v1/search?query=show%20hn&tags=show_hn&hitsPerPage=2
HN Firebase  https://hacker-news.firebaseio.com/v0/beststories.json
GitHub       https://api.github.com/search/repositories?q=created:>2026-12-01&sort=stars&per_page=2
             https://api.github.com/rate_limit
Hugging Face https://huggingface.co/api/models?sort=trendingScore&limit=2
Wikimedia    https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/ChatGPT/daily/20261201/20261203
             https://wikimedia.org/api/rest_v1/metrics/pageviews/top/{en|ar}.wikipedia/all-access/2026/12/10
Stack Exch.  https://api.stackexchange.com/2.3/tags?order=desc&sort=popular&site=stackoverflow&pagesize=2
npm          https://api.npmjs.org/downloads/point/last-week/express
             https://registry.npmjs.org/-/v1/search?text=ai%20agent&size=2
Bluesky      https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=dropshipping&limit=2
OpenAlex     https://api.openalex.org/works?search=agents&per-page=1
Trends RSS   https://trends.google.com/trending/rss?geo=US
Product Hunt https://www.producthunt.com/feed
Dev.to       https://dev.to/api/articles?top=7&per_page=2
Lobsters     https://lobste.rs/hottest.json
Mastodon     https://mastodon.social/api/v1/trends/links?limit=2
iTunes       https://itunes.apple.com/search?term=habit+tracker&entity=software&limit=2
             https://itunes.apple.com/us/rss/customerreviews/id=389801252/sortby=mostrecent/json
CPSC         https://www.saferproducts.gov/RestWebServices/Recall?format=json&RecallDateStart=2026-11-01
```
