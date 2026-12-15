# Strategic expansion plan – from product radar to opportunity radar

Status: **APPROVED by the owner on 2026-12-15** with the binding decisions in §10. Implementation is authorised for **Phase 0 and Phase 1 only**; Phase 2 onward needs further approval. What is built so far is tracked in [CHECKPOINT.md](CHECKPOINT.md); anything below that the checkpoint does not list as done is still a proposal.
Written 2026-12-15 against the repository state described there.
Evidence and sources: [RESEARCH.md](RESEARCH.md).

Decision recorded by the owner: expand the project into a general-purpose opportunity discovery platform covering **business opportunities, products and e-commerce, AI and technology, and market trends**, while keeping the existing product-discovery engine.

---

## 1. Current-state assessment

Verified by reading the code and running it on 2026-12-15. About 1,600 lines of server code, 1,270 lines of UI, 450 lines of tests, one runtime dependency (Express 5).

### 1.1 What exists and works

Parallel, failure-isolated discovery adapters; entity resolution; six-factor product score with explanations; profit calculator; ratings; execution pack (Ollama or rule-based); SSRF-safe fetching; XSS-safe rendering; atomic JSON storage; Arabic RTL responsive UI; 36 passing tests. Details: [FEATURES.md](../FEATURES.md).

### 1.2 Reuse map

| Component | Reuse for the broader vision | Action |
| --- | --- | --- |
| `util/safe-fetch.js` (SSRF-safe client, size and time caps) | All new collectors | **Reuse as is.** Existing adapters call bare `fetch` with a timeout but no response-size cap; move them over. |
| `util/text.js` (sanitise on ingest) | All new collectors | Reuse as is. |
| `db/store.js` (atomic write, corrupt-file recovery) | Phases 0–2 | Keep behind an interface; storage change decided in Phase 3. |
| `adapters/index.js` (parallel runner, isolation, cache) | Collector runner | Extend the adapter contract (family, categories, budget, terms). Keep the runner. |
| `engine/entity-resolution.js` | Topic clustering | Keep normalise + Jaccard for titles. Add typed identity keys (see §4.3). Fix source counting (§1.3). |
| `engine/scoring.js` (six factors) | Product category only | **Freeze as `product.v1`.** Not applicable to tech, trends or business. |
| `shared/profit-calc.js` | Product category | Reuse; its inputs become labelled evidence (assumption vs verified). |
| `engine/execution-pack.js` (Ollama + rule fallback) | "Next-step pack" per category | Reuse the pattern; add validation checklists per category. |
| `engine/enrich.js`, `image-validator.js` | Product and tool pages | Reuse as is. |
| `public/app.js` (642 lines, one file) | UI | Split into native ES modules (no build step) before adding category views. |
| Test suite | Regression net | Keep unchanged; it becomes the guard for "preserve existing behaviour". |

### 1.3 Weaknesses that matter for the expansion (measured, not assumed)

1. **The score barely discriminates.** Running the real `evaluateSixRules` on a single-source headline with no relevant words gives **77/100** for *"Stock market closes higher on Tuesday"* and for *"Quarterly report on the history of philosophy"*, and **77** for *"Founders say B2B invoicing software is broken"*. Measured on the real scorer, single-source scores span only **70 to 93** (94 with three sources), so almost everything lands in a 24-point band. Missing information is replaced by mid-range defaults (e.g. 60 for unknown price, 95 for "no return risk found").
2. **"Timing" is source count in disguise.** `min(98, 80 + 5·sourceCount)`: one source already scores 85, regardless of dates.
3. **`signalVelocity` is not a velocity.** It is `min(100, 28·sources + 15)`. No time series exists.
4. **Hard-coded claim.** The cross-source explanation says the signal appeared "within the last 48 hours" without checking any timestamps.
5. **Source independence is not modelled.** Sources are counted by adapter label, so the four Google News adapters count as four sources although they are one family. This inflates "multi-source" confidence (2 sources → 82).
6. **No evidence taxonomy.** `evidenceBacked` booleans come from keyword matches. Profit inputs (shipping, ad cost, return rate) are defaults that the UI labels "Default assumptions", but the API does not carry that class per number.
7. **No history.** Each refresh merges into one JSON record. Growth, persistence and fad detection are impossible.
8. **Unstable ids.** New entities get `ent-<timestamp>-<random>`.
9. **Signals are mostly listicle headlines**, so "entities" are headline clusters ([DATA_SOURCES.md](../DATA_SOURCES.md)).
10. **One dead source.** Reddit returns 403 (and its RSS 404) on every run.
11. **Nothing models a problem, a market or a tool.** The only category data is a free-text Arabic label plus `mode` (local/dropship).
12. **Manual refresh only; UI is Arabic only.**
13. **`npm test` does not work on every Node version the project claims.** `package.json` says `engines: node >=20` but the test script is `node --test "test/*.test.js"`; glob patterns need Node 21 or newer. Another Claude session reported on 2026-12-15 that the GitHub Actions run on branch `polish/ci-and-docs` (`23a03e6`) failed on Node 20 only, at the test step with "Could not find …/test/*.test.js", while Node 22 passed. I could not reproduce it (only Node 22 is installed here), but the cause matches the script. The script was introduced in the original release audit because `node --test test/` failed on Node 22.

None of these is a bug to hide. They define Phase 0 and Phase 1.

### 1.4 Capability status (original concept vs code)

| Concept item | Status |
| --- | --- |
| Product Hunt, GitHub | Not implemented. Feasible (Phase 2). |
| Indie Hackers, Medium | Not implemented. **Not feasible legitimately** (no public API found). Dropped. |
| Watchlist / Emerging / Validated | Not implemented. Proposed as user lifecycle states plus evidence-derived "Emerging" flags (§6). |
| Hardware / B2B SaaS / AI-workflow categories | Not implemented. Replaced by the four categories below. |
| Scheduling, notifications | Not implemented. Scheduler in Phase 3; notifications deliberately deferred. |

---

## 2. Vision and positioning

**AI Opportunity Radar is a free, local-first research workbench that turns public signals into *ranked, evidence-backed opportunity hypotheses* and tells you what to verify next.**

It is not an oracle, a "winning product" generator or a news aggregator. A radar shows blips; the user decides which are worth validating.

Principles:

1. **Every number has a class** (fact, measurement, estimate, assumption, inference) and a source with a date.
2. **Unknown stays unknown.** Missing evidence lowers coverage; it never becomes an average score.
3. **Rank by evidence-adjusted score**, and show confidence next to every score.
4. **Free and local.** No paid APIs, no accounts, optional free keys only, optional local LLM.
5. **Humans validate.** "Validated" can only be set by the user, with their own evidence attached.
6. **Honest scope.** README and UI claim only what is built.

Where "AI" is used (and not): an optional local LLM may *extract and classify* text with the supporting quote stored, and write next-step copy. It never produces a number, a price, a market size or a prediction.

Primary user: a solo founder, dropshipper or researcher working in Arabic or English, locally or globally. Existing local (₪) and global ($) modes are kept.

---

## 3. Opportunity categories

| | Products & e-commerce | AI & technology | Market trends | Business opportunities |
| --- | --- | --- | --- | --- |
| **Entity** | Product concept | Tool, repo, model, package | Topic / query | Problem hypothesis (who, pain, workaround) |
| **Question answered** | "Is there demand and margin worth testing?" | "What is gaining real adoption, and where is the gap?" | "Is it growing, durable, and relevant to my region?" | "Is a real, unmet, reachable problem visible?" |
| **Evidence available free** | Search demand, discussion, recall risk. Margin is mostly assumption | Downloads, stars, trending, launches, discussion, issues | Pageviews with history, trending searches, mentions | Complaints, unanswered questions, app reviews, high-reaction issues. Monetisation is not observable |
| **Honesty ceiling** | Cannot see sales or supplier prices | Cannot see revenue or funding | Interest ≠ purchase intent | Cannot validate demand; produces **leads** and a validation checklist |
| **Scorer** | `product.v1` (frozen), `product.v2` (Phase 1, evidence-based), `product.v3` (Phase 5) | `tech.v1` | `trend.v1` | `business.v1` |
| **First delivered** | Exists | Phase 2 | Phase 3 | Phase 4 |

Cross-links (Phase 5): a trend topic can point to related products and tools; a tool can point to the business problems it appears to address.

---

## 4. Architecture

Evolution, not rewrite. Existing `/api/*` routes keep their shape (additive fields only); new routes live under `/api/v2`.

```
collectors/  (family, categories, kind, budget, terms, run)
    │  Signal[]  (raw observation + provenance + metrics)
    ▼
resolver     typed identity keys → exact match; titles → fuzzy cluster; stable ids
    ▼
snapshots    append-only metric history (time series)
    ▼
evidence ledger   Evidence[] attached to each Opportunity, each with class, source, date
    ▼
scorers      registry: product.v1 | product.v2 | product.v3 | tech.v1 | trend.v1 | business.v1
    ▼
API /api/v2  →  UI (category tabs, evidence drawer, confidence badges)
```

### 4.1 Collector contract (extends today's `{name, run}`)

```
{ id, family, categories[], kind: 'measurement'|'discussion'|'listing'|'catalog',
  termsUrl, verifiedOn, requiresKey: false|'optional'|'required',
  budget: { perMinute, perHour, perDay },   // enforced, never exceeded
  cacheMs, run(ctx) → Signal[] }
```

`family` is the independence unit: *all Google News feeds = one family*; *GitHub*, *npm*, *Hugging Face*, *Wikimedia*, *HN* are separate. Corroboration counts **families**, not adapters.

### 4.2 Data model

```
Signal      { id, collectorId, family, fetchedAt, url, title, excerpt?, metrics{}, identityKeys[] }
Evidence    { id, class, claim, value?, unit?, source{collectorId, family, url}, observedAt,
              method, reliability: A|B|C|D, quote?, enteredBy: collector|user|model, expiresAt? }
Opportunity { id (stable hash of canonical identity), category, title, identityKeys[],
              firstSeen, lastSeen, evidenceIds[], scorer:'tech.v1', dimensions[], score,
              confidence, coverage, status (user-set), notes }
```

Existing products migrate to `Opportunity{category:'product', scorer:'product.v1'}` with their current ids preserved. The JSON database gains `schemaVersion`; migration makes a timestamped backup first and is idempotent.

### 4.3 Entity resolution upgrade

Typed keys give exact matches where titles fail: `github:owner/repo`, `npm:name`, `hf:org/model`, `wiki:en:Title`, `app:itunes:id`, `url:<canonical>`. Titles fall back to today's Jaccard (≥0.5). Add an **article-vs-entity filter** (rule-based: "best …", "top N", "how to …") that demotes listicles before scoring; this also addresses weakness 9.

### 4.4 Storage

Phases 0–2: keep the JSON store. Phase 3 needs history. Options, to be settled in a short ADR with measurements, not now:

| Option | Pros | Cons |
| --- | --- | --- |
| Append-only JSONL snapshots + JSON for entities | Zero dependencies, simple, atomic enough | Manual queries, compaction needed |
| `node:sqlite` (built into Node 22; present on this machine, prints an *experimental* warning) | Zero dependencies, real queries | Experimental in Node 22; CI also runs Node 20, where it is absent |
| `better-sqlite3` | Mature | Native dependency (contradicts "lightweight") |

Default recommendation: JSONL first, SQLite only if queries prove painful. Node 20's scheduled end of life was April 2026 (from memory, not re-checked), so raising `engines` to ≥22 is reasonable, and it would also resolve weakness 13. It is an owner decision.

### 4.5 Scheduler

Opt-in, in-process, off by default. Per-collector intervals within each budget; no overlapping runs; stops with the process. No daemon, no cloud.

### 4.6 Security rules carried forward

- Every outbound request goes through `safe-fetch` (a static check fails the build on bare `fetch(` under `src/collectors`).
- Keys only from environment variables, never returned by the API, never logged.
- Untrusted text sanitised on ingest, escaped on output (unchanged).
- Write endpoints stay loopback-only; optional token when `HOST` changes (Phase 6).

---

## 5. Evidence and scoring methodology

### 5.1 Five evidence classes

| Class | Definition | Example | Weight in confidence |
| --- | --- | --- | --- |
| **Fact** | Directly verifiable record from the authoritative source | "Repository `x/y` exists; last push 2026-12-14" (GitHub) | 1.0 |
| **Measurement** | A dated quantity observed by a collector; a proxy for the market, not the market | "Wikipedia views, 7 days: 41,200, +38% vs prior 28-day average" | 0.9 |
| **Estimate** | Derived by a documented formula from measurements and parameters; formula and inputs shown | "Break-even ROAS 2.1 given cost, price, fees" | 0.5 |
| **Inference** | Classification or extraction by heuristic or model; stores the quote and method version | "This thread expresses a pain point (rule `pain.v1`)" | 0.4 |
| **Assumption** | A value not backed by observation (defaults, guesses) | "Shipping cost $6" | 0 |

User-entered evidence (interview quote, price check) is `Fact` if the user states it as observed, with `enteredBy: user`. Evidence **expires**: each class has a freshness half-life (e.g. daily metrics 7 days, discussions 30 days).

### 5.2 Source reliability and corroboration

Reliability (simplified Admiralty): **A** official primary record/API; **B** reputable aggregate or index; **C** user-generated discussion (good for language, poor for volume); **D** unverified or listicle headline. Corroboration: **1** two or more independent *families* agree; **2** single family, consistent with history; **3** single, unconfirmed.

### 5.3 Score, coverage, confidence

Each scorer defines dimensions `{id, weight}`. For an opportunity:

- Dimension score is `0–100` **or `null`** when no non-assumption evidence supports it. Every score lists its `evidenceIds`.
- `coverage` = weight of dimensions that have a score ÷ total weight.
- `score` = weighted mean over non-null dimensions. If `coverage < 0.4` the item is shown as **"Insufficient evidence"** and is not ranked.
- `confidence` = `100 × coverage × corroboration × freshness × quality`, with corroboration 0.6 / 0.85 / 1.0 for 1 / 2 / ≥3 families, freshness the mean decay of the evidence used, quality the class-weighted mean.
- `rankScore` = `score × (0.5 + 0.5 × confidence/100)`.

These constants are **proposals to calibrate in Phase 1**, then frozen per scorer version and documented in `docs/SCORING.md`.

### 5.4 Required properties (become property tests)

| ID | Property |
| --- | --- |
| P1 | Missing evidence yields `null`, never a mid-range default. |
| P2 | Adding an assumption never raises confidence. |
| P3 | Duplicate evidence from the same family never raises corroboration. |
| P4 | Older evidence never scores higher than identical fresher evidence. |
| P5 | A fixture of 20 irrelevant headlines all land "Insufficient evidence" or in the bottom quartile (today: 77/100). |
| P6 | Deterministic: same inputs and scorer version give the same output. |
| P7 | Every non-null dimension cites at least one evidence id. |

### 5.5 Dimensions per scorer (initial, weights tunable)

**`product.v1`** – unchanged six factors; wrapped so output is identical (golden-tested). Its confidence is computed *beside* it, and its profit inputs gain evidence classes.

**`product.v2`** (shipped in Phase 1) – relevance 0.20, breadth 0.20, freshness 0.10, problem driver 0.10, visual 0.05, return risk 0.05, demand 0.15 and margin 0.15 (the last two are unknown until a collector exists). See [SCORING.md](../SCORING.md).

**`product.v3`** (Phase 5; renamed from "product.v2" in the first draft of this plan) – Demand 0.25 (autocomplete presence, trending, pageviews); Margin 0.20 (null unless price/cost verified or user-entered); Saturation 0.15 (usually null); Return/safety risk 0.15 (recall matches, category rules); Visual demonstrability 0.10 (inference); Timing/seasonality 0.10; Bundle 0.05.

**`tech.v1`** – Momentum 0.30 (download, trending-score or star change over 7/28 days); Adoption 0.20 (cohort-relative percentile, stated as relative); Builder activity 0.15 (fact: recency of push/release); Discussion 0.15 (HN, Lobsters, Dev.to across families); Gap 0.20 (open high-reaction issues, few alternatives; often null). **No monetisation dimension** – no reliable free source, so it is shown as "unknown".

**`trend.v1`** – Growth 0.30; Persistence 0.25 (days above baseline; spike that decays in <7 days is flagged *fad*); Breadth 0.20 (independent families); Seasonality context 0.10 (year-over-year, using Wikimedia history); Regional relevance 0.15 (geo/language availability).

**`business.v1`** – Pain intensity 0.25; Unmet-ness 0.20 (unanswered/old issues, workarounds); Competition density 0.10 – collector-backed. Audience reachability 0.15, Monetisation evidence 0.20, Solo feasibility 0.10 – **user-entered only**. Without user input coverage stays under ~55%, so items remain **"Lead"** by design.

### 5.6 Limits we state openly

- No ground truth for products or business ideas; only tech and trend scores can be back-tested (record scores, compare metrics 30 days later). We make **no predictive-validity claim** before that exists.
- Percentile-based dimensions depend on the collected cohort.
- Free signals are proxies. A rising chart is a reason to investigate, never proof.

---

## 6. UX evolution (Arabic RTL retained)

- **Category switcher:** All · Products · AI & Tech · Trends · Business. The current dashboard becomes the *Products* tab, unchanged by default.
- **Opportunity card:** title, category, score with confidence badge, evidence-class chips (counts of fact/measurement/estimate/inference/assumption), freshness, inline SVG sparkline from snapshots.
- **Why-this-score drawer:** each dimension with its score, weight, evidence links, and a **"What to verify next"** list generated from the null dimensions.
- **Assumptions look different** (dashed, labelled) so a default number can never pass for a measurement.
- **Filters:** category, min confidence, freshness, coverage, region, status.
- **Lifecycle (user-set):** Lead → Researching → Validated → Dropped (old ratings map across). *Validated* requires at least one user-entered evidence item. "Emerging" is an evidence-derived flag (e.g. momentum and persistence above thresholds), explained in the drawer.
- **Source health page** (extends Settings): per collector status, last success, budget used, terms link, `verifiedOn`.
- **Manual evidence entry** (Phase 4): interview notes, price checks, links.
- **i18n:** a dictionary file (`ar`, `en`); Arabic stays default; new components use logical CSS (start/end) so RTL and LTR both work; screenshots in both directions.
- **UI refactor first:** split `app.js` into modules, keep `esc()` for all external text.

---

## 7. Risks and limitations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Free signals are noisy proxies | Misleading rankings | Evidence classes, confidence, article filter, honest labels |
| Platform gatekeeping (Reddit, Product Hunt API, Meta) | Source disappears or terms forbid use | Replaceable collectors, `termsUrl`/`verifiedOn`, avoid gated sources, record decisions |
| Cold start: growth needs history | Weak momentum at first | Backfill from sources with history (Wikimedia, npm); say "insufficient history" until enough days |
| Unauthenticated rate limits (GitHub 60/h core, 10/min search; Stack Exchange 300/day) | Partial data | Enforced budgets, caching, optional free keys, degrade to "no data" never to guesses |
| Score miscalibration | False confidence | Property tests, fixtures, versioned scorers, backtest where possible |
| LLM hallucination | Invented claims | Extraction only, quote anchored, off by default, never numeric |
| Storage migration | Data loss | Backup before migrate, idempotent migration, round-trip tests |
| Larger outbound surface | SSRF, secrets | `safe-fetch` only, static check, keys in env |
| Scope creep and reputation | Public README over-claims | Docs describe only built features; each phase ends with a docs and claims audit |
| Listicle-dominated news feeds | Entities are not products | Article filter; Google News stays low-weight context |
| Terms of unofficial endpoints (Trends RSS, Autocomplete, review RSS) | May break or be restricted | Light use, caching, canary script, fail isolated |
| Maintainer time | Stalled project | Phases are independently shippable; stop after any phase |

---

## 8. Roadmap

Sizes: S ≤ 2 days, M ≈ 3–6 days, L ≈ 1–2 weeks of focused work. All phases are free to build and run. Each phase ships independently and must leave `main` green.

| Phase | Name | Value | Feasibility | Cost | Size |
| --- | --- | --- | --- | --- | --- |
| 0 | Foundations and honesty fixes | High | High | Free | S–M |
| 1 | Evidence ledger and scoring framework | Very high | High | Free | M |
| 2 | AI & Technology | Very high | High | Free | L |
| 3 | History and Trends | High | Medium | Free | L |
| 4 | Business opportunities | Medium-high | Medium-low | Free | L |
| 5 | Product engine v2 and cross-links | Medium | Medium | Free | M |
| 6 | Hardening and productisation | Medium | High | Free | M |

Global **definition of done** for every phase: `npm test` and `npm run lint` pass; the original 36 tests pass **unmodified**; `npm audit --omit=dev` clean; no secrets (gitleaks); docs describe only what exists; CHANGELOG updated; screenshots (if UI changed) come from the running app; every new source has `termsUrl` and `verifiedOn`.

Test types: **U** unit · **C** contract (recorded fixture, no network) · **P** property · **G** golden (output equals known file) · **I** API integration · **L** live canary (manual, not CI) · **V** visual (real screenshot, reviewed) · **M** manual review.

### Phase 0 – Foundations and honesty fixes (additive, no score changes)

Work: collector metadata registry; additive `familyCount` (keep `sourceCount` so `product.v1` scores stay identical); replace the hard-coded "48 hours" text with computed or neutral wording; add `sourceBreadth` and mark `signalVelocity` deprecated in the OpenAPI document; stable ids for new entities only; Reddit adapter disabled by default behind `RADAR_ENABLE_REDDIT=1` and shown as "blocked"; route adapters through `safe-fetch`; make `npm test` work on every Node version in `engines` (either a test script that does not rely on globs and still passes on Node 22, or raise `engines`; owner decides); `schemaVersion` plus backup-before-migrate; recorded fixtures for all adapters; propose a manual probe script from [RESEARCH.md §4](RESEARCH.md).

Acceptance:
- All 36 existing tests pass unmodified. **G:** `/api/products` on the seed fixture equals today's output except documented additive fields.
- **C:** each of the 7 adapters has a fixture test; failure isolation retained.
- **U:** `familyCount` counts the four Google News adapters as 1; ids stable across two runs.
- **I:** Reddit disabled → `/api/sources` reports `blocked`, refresh makes no Reddit request.
- **U/static:** no bare `fetch(` outside `safe-fetch`.
- **CI:** the GitHub Actions test job is green on every Node version listed in `engines`.
- **M:** README/FEATURES updated; CHANGELOG entry.

### Phase 1 – Evidence ledger and scoring framework

Work: schema v2 and migration; Opportunity wrapper for products; scorer registry; `product.v1` frozen; coverage, corroboration, freshness, confidence; evidence classes on profit inputs; read-only `/api/v2/opportunities`; UI: class legend, badges, why-drawer on the Products tab; `docs/SCORING.md`; UI split into modules; English/Arabic dictionary scaffold.

Acceptance:
- **G:** `product.v1` score and factor output identical for the seed products and 20 recorded fixtures.
- **P:** P1–P7 pass for the framework (using a test scorer).
- **U:** migration of a v1 database is idempotent, makes a backup, and round-trips.
- **I:** every evidence item in `/api/v2` has class, source, observedAt; no item has class `assumption` without being labelled in the UI payload.
- **V:** details sheet shows a class label next to every number; RTL screenshot reviewed.
- **M:** constants calibrated on fixtures and recorded in SCORING.md.

#### Phase 1 – as implemented (2026-12-15)

Delivered: evidence records, relevance gate, framework, `product.v2`, registry, `assessment` and `/api/v2/*`, UI evidence panel and chips, i18n scaffold, `docs/SCORING.md`, P1 to P7 tests. Deviations from the plan above, on purpose:
- **No schema v2.** Evidence is derived on every read from the stored sources, so nothing new is persisted and no migration was needed. A persisted ledger (user-entered evidence) moves to Phase 4, where it is first needed. The database stays at schema v1.
- **Status name:** `corroborated` replaces "supported", because it says what is true (independent sources agree) and not that the opportunity is validated.
- **"Insufficient evidence"** applies below coverage 0.4 and also when relevance fails, nothing is observed, or all signals are stale.
- **UI split into modules: not done.** The UI is still one script; only `i18n.js` was separated.
- **Calibration (M):** constants are recorded in SCORING.md but **not calibrated**: no labelled outcomes exist. They are behaviour-checked on fixtures only.
- Profit inputs gain an `assumption` evidence record, but the profit calculator itself is unchanged.

### Phase 2 – AI & Technology (first new category)

Work: collectors – Hugging Face trending, GitHub search (optional token), npm downloads, HN Show HN, Product Hunt feed; optional Lobsters and Dev.to. Typed identity keys (GitHub repo ↔ npm package ↔ HF model). Snapshot store (JSONL). `tech.v1`. Tech tab with sparklines.

Acceptance:
- **C:** fixture test per collector; budgets enforced with a fake clock (GitHub unauthenticated search never exceeds 10/min, core 60/h).
- **L:** on one day at least 4 of 5 collectors answer.
- **U:** entity resolution precision ≥ 0.90 on 50 hand-labelled pairs (recall reported, not hidden).
- **P:** P1–P7 for `tech.v1`; an item with no usable evidence is "Insufficient evidence".
- **I:** no API response or log contains a configured key.
- **U/static:** all new requests via `safe-fetch`.
- **V:** Tech tab screenshot from live data; empty and error states shown.
- **M:** README lists exactly which collectors work.

### Phase 3 – History and Trends

Work: storage ADR with measurements; Wikimedia pageviews (with backfill, `en` and `ar`), Google Trends trending RSS (several geos), Autocomplete expansions with `hl`; opt-in scheduler; `trend.v1`; fad filter; region setting.

Acceptance:
- **U:** synthetic series – a one-day spike decaying in <7 days is flagged *fad*; a sustained ramp is *trend*; persistence computed correctly across restarts.
- **C:** pageview and trends fixtures; **L:** at least 3 geos return data.
- **I:** scheduler never overlaps runs and respects budgets (fake timers); killing the process mid-write leaves a valid database.
- **M:** measured storage growth after a 7-day run recorded in docs (target: bounded and documented).
- **V:** RTL and LTR screenshots with sparklines.

### Phase 4 – Business opportunities (leads, not verdicts)

Work: collectors – HN Ask HN, Stack Exchange unanswered high-vote questions, GitHub high-reaction issues, iTunes review text; rule-based problem extraction (optional local LLM, quote-anchored, off by default); problem clustering; manual evidence entry; `business.v1`; lifecycle states; validation checklist as the "next-step pack".

Acceptance:
- **I:** every displayed pain claim carries quote, URL and date.
- **U:** an opportunity cannot become *Validated* without ≥1 user-entered evidence item.
- **M:** precision spot-check of 50 classified items, result published (target ≥ 70%, whatever the actual figure).
- **I:** the whole feature works with the LLM off.
- **P:** P1–P7; user-only dimensions stay `null` until entered.
- **V:** Business tab screenshots, including a "Lead needing validation" state.

### Phase 5 – Product engine v2 and cross-links

Work: `product.v3` alongside `v1` and `v2` with a compare toggle; CPSC recall risk check; trend ↔ product ↔ tool links; article/entity filter applied to products.

Acceptance: **G** `product.v1` untouched; **P5** passes for `v3` (irrelevant headlines < 40 or insufficient); **M** documented list of v1/v2/v3 differences on fixtures.

### Phase 6 – Hardening and productisation

Work: English UI; export (Markdown/CSV/JSON); optional write-token; CI additions (bare-`fetch` check, scheduled `npm audit`); Playwright smoke test (optional); release notes.

Acceptance: CI green on the supported Node versions; export round-trip test; token required for writes when `HOST` is not loopback (**I**); screenshots regenerated from the running app.

---

## 9. Honest recommendation

**What it should become:** an **evidence-first opportunity research workbench** that is free and local – the transparent alternative to opaque trend subscriptions. Its value is not that it "finds winners" (no free data can) but that it shows *why* something deserves your validation time, what is still unknown, and keeps your own research in one place.

**Build first:** Phase 0 and Phase 1 together (the spine), then **AI & Technology**. It has the best free data (all probed and working), needs no keys, can be back-tested against later metrics, and gives credible output soonest. Trends follow because history storage is then justified. Business opportunities come last: the evidence is weakest, so they must ship honestly as *leads plus a validation workflow*.

**Deliberately avoid:**

- Scraping Amazon, AliExpress, TikTok, Meta, Reddit or any gated site; sales or revenue estimates for marketplaces.
- "AI-generated business ideas" without linked evidence; any LLM-produced number.
- Default or neutral scores that look like findings; an automatic "Validated" label.
- Paid APIs; accounts, multi-tenant SaaS, cloud deployment; embeddings or vector databases for now.
- Indie Hackers and Medium collectors (no public APIs); a generic news feed.
- A framework or build-step rewrite of the UI.
- Notifications and push infrastructure until the data is trustworthy.

## 10. Owner decisions (resolved 2026-12-15)

The owner approved the roadmap and set these binding decisions. The original six questions are kept below with the answers.

| # | Question | Default if unanswered |
| --- | --- | --- |
| 1 | Approve phase order (0+1 → 2 → 3 → 4 → 5 → 6)? | **Approved.** Authorised now: Phase 0, then Phase 1. Stop before Phase 2 |
| 2 | Is use personal/non-commercial? Affects Product Hunt API and similar terms | **Personal research now, possible commercial use later.** Every integration documents its licence and commercial-use status; personal-use-only sources stay isolated and labelled (`RADAR_COMMERCIAL_MODE`, registry `license`) |
| 3 | Optional free keys (GitHub token, OpenAlex, Stack Exchange)? | **Permitted, always optional.** Paid APIs, subscriptions and mandatory paid services are not permitted |
| 4 | Raise `engines` to Node ≥22, or keep ≥20 and rewrite the test script? | **Keep Node 20 and 22.** Fix the test runner, do not raise the minimum. Done upstream in `543f889` (plain `node --test`) and guarded by `test/hygiene.test.js` |
| 5 | Regions beyond the current "local" mode? | **Global scope with configurable regional filters and Middle East support.** Collectors declare `regions`; the filter itself arrives with the Trends work (Phase 3) |
| 6 | May these docs and later work be committed and pushed? | **Local commits authorised. Pushes, merges into `main`, releases and deployments are not** |
