# Scoring and evidence

This document describes how the radar decides what it knows. It covers the **evidence-based framework** introduced in Phase 1 and the **legacy `product.v1` heuristic** that is kept only for comparison.

> **No score in this project is a validated measure of commercial opportunity.** `product.v2` reports how much *evidence* supports a signal, not whether the product will sell. "Validated" is a decision a person makes after checking demand and margin; the software never outputs it.

## 1. The two scorers

| Scorer | Status | What it is |
| --- | --- | --- |
| `product.v1` | **legacy baseline**, frozen, not validated | Keyword heuristics over a headline plus a source count. Its numbers are locked by a golden test so old results stay comparable. Defects are measured in [LEGACY_SCORING_DEFECTS.md](strategy/LEGACY_SCORING_DEFECTS.md): it gives irrelevant headlines about 77.5/100 against 80.3 for real products, and it turns missing information into favourable numbers. |
| `product.v2` | **initial**, evidence-based, not validated | Scores only what evidence supports. Unknown stays unknown. |

`/api/v2/scorers` lists both. `/api/products` still carries `sixRules` (v1) unchanged, now labelled `scorer.status = "legacy-baseline"`.

## 2. Evidence

Every claim a score relies on is an **evidence record**. It cannot exist without provenance (`src/scoring/evidence.js` rejects it).

| Class | Meaning | Confidence weight | Half-life |
| --- | --- | --- | --- |
| `fact` | Directly verifiable record from the authoritative source | 1.0 | 90 days |
| `measurement` | A dated quantity or observation reported by a collector | 0.9 | 14 days |
| `estimate` | Derived by a documented formula from other evidence | 0.5 | 30 days |
| `inference` | A heuristic or model classification (the matched words are kept) | 0.4 | 30 days |
| `assumption` | A default or guess | **0** | n/a |

Fields: `id`, `class`, `kind`, `claim`, `value`, `unit`, `quote`, `provenance {collectorId, family, url, method}`, `observedAt` (the source's own date, or `null`), `retrievedAt` (when we fetched it), `reliability` (A to D), `limitations[]`, `enteredBy`, `expiresAt`.

Rules enforced at creation:
- a non-assumption needs a source family, a method and `retrievedAt`;
- anything other than a fact must state its limitations;
- an assumption must say what it assumes;
- timestamps must parse; control characters are stripped; text is length-capped.

Evidence is **derived on every read** from the stored sources (`src/scoring/derive.js`). It is not stored, so freshness always reflects "now" and the database stays the single source of truth. Evidence of the same claim, family and URL collapses to the newest observation, so repeating it cannot add weight.

What `derive.js` produces for a product:
- one `measurement` per source mention (what a collector saw, with both timestamps);
- one `inference` for relevance, and keyword inferences (problem driver, visual, return risk) only when the text is a relevant product and a keyword matched;
- a `measurement` for a *verified* price, otherwise an `assumption` that cost and price are placeholders;
- for shipped sample data, an `assumption` only: samples are never counted as observations.

## 3. Source families and independence

Independence is counted in **source families**, never in records or adapters. All four Google News adapters are one family (`google-news`); a source that cannot be classified joins the single shared `unclassified` family; shipped samples and assumptions never count. Stale evidence does not count towards independence either.

## 4. Relevance (the gate)

`src/scoring/relevance.js` runs before any scoring. A headline that is not about the category cannot earn a score.

| Label | Meaning | Effect in `product.v2` |
| --- | --- | --- |
| `relevant` | Names a concrete product type (whole-word, stemmed match) | scored |
| `weak` | Commerce wording or an ambiguous noun only | `insufficient_evidence` |
| `article` | Guide, ranking, comparison or numbered list | `insufficient_evidence` (market context, not a candidate) |
| `off_category` | Reads as software, AI or a business topic | `irrelevant` for the product scorer |
| `irrelevant` | Nothing product-like | `irrelevant` |
| `unknown` | Not English text, too short, or a category with no lexicon | `insufficient_evidence` (never relevant, never a number) |

Ambiguous nouns (fan, mount, wallet, cable, camera...) count only together with a product attribute or another noun. The lexicon is English-only and small on purpose; Arabic text is `unknown` until a lexicon is added.

## 5. `product.v2` methodology (version 2.0.0)

| Dimension | Weight | Value | Unknown when |
| --- | --- | --- | --- |
| relevance | 0.20 | 60 to 90 from the lexicon match | the label is not `relevant`/`article`/`weak` |
| breadth | 0.20 | independent families: 1 → 35, 2 → 70, 3+ → 100 | no current observed family |
| freshness | 0.10 | 100 × decay of the newest dated signal | no signal has a publication date |
| painDriver | 0.10 | 75 or 90 for one or two keyword hits | no hit (absence is not evidence) |
| visualDemo | 0.05 | same | no hit |
| returnRisk | 0.05 | 30 when risk wording is found | no hit (not finding risk is not "safe") |
| demand | 0.15 | **always unknown today** | no search-volume or marketplace-rank collector exists |
| margin | 0.15 | **always unknown today** | no verified supplier cost exists |

- `coverage` = total weight of known dimensions. Maximum today is 0.70.
- `score` = weighted mean over **known** dimensions only. Never blended with a neutral number.
- `confidence` = 100 × coverage × corroboration × freshness × quality, where corroboration is 0.6 / 0.85 / 1.0 for 1 / 2 / 3+ independent families, and freshness and quality are means over the families, each family contributing its best evidence. Unknown observation time gets a freshness of 0.5 (a penalty). Assumptions contribute nothing.
- `rankScore` = score × (0.5 + 0.5 × confidence/100): confidence can only discount.

**Statuses**

| Status | Rule | What it means |
| --- | --- | --- |
| `irrelevant` | relevance is `irrelevant` or `off_category` | not a signal for this category; no score, no confidence |
| `insufficient_evidence` | relevance weak/article/unknown, nothing observed, all signals stale, or coverage < 0.4 | no `score` and no `rankScore`; only a labelled `partialScore` over the known dimensions |
| `early_signal` | relevant, coverage ≥ 0.4, one family | a relevant signal; demand and margin unverified |
| `corroborated` | relevant, coverage ≥ 0.6, at least 2 families | independent sources agree; demand and margin still unverified |

There is deliberately no `validated` status. A `corroborated` item still has `demand` and `margin` unknown, and the API says so (`verifyNext`).

**Versioning.** `assessment.methodology` is `product.v2@2.0.0`. Any change to a weight, threshold, value mapping or lexicon behaviour requires a new version string and updated tests. The constants are **proposals**: there are no labelled outcomes yet, so they are *not calibrated*.

## 6. Properties and where they are tested

| ID | Property | Test |
| --- | --- | --- |
| P1 | Missing evidence yields `null`, never a neutral default | `scoring-framework.test.js` (P1, four tests) |
| P2 | Adding an assumption never raises confidence | P2, two tests |
| P3 | Same-family duplicates never raise corroboration | P3, four tests (includes the four Google News adapters) |
| P4 | Older evidence never scores higher | P4 age sweep, stale test |
| P5 | Irrelevant headlines cannot score | P5, four tests over all fixture groups |
| P6 | Deterministic, independent of source order | P6 |
| P7 | Every non-null dimension cites existing evidence | P7, two tests (including a scorer that cheats) |

Further regression tests: duplicate evidence, unsupported claims, smuggled score fields on stored entities, missing retrieval time, unsupported category, sample data, and the API contract (`scoring-api.test.js`).

## 7. Measured behaviour

Reproduce with `node scripts/score-report.js [--db <file>]` (read-only).

Fixture headlines, one Hacker News mention each:

| Group | n | `product.v1` average (min to max) | `product.v2` |
| --- | --- | --- | --- |
| irrelevant | 20 | 77.5 (77 to 84) | all `irrelevant`; no score, no rank |
| listicles and guides | 10 | 80.8 (77 to 87) | all `insufficient_evidence`; no rank |
| other category | 3 | 77.0 | all `irrelevant`; no rank |
| relevant products | 15 | 80.3 (77 to 87) | all `early_signal`; rank 39.8 to 45.7, confidence 26 to 32 |

Relevance accuracy, stated honestly:
- The headline fixture (`headlines.json`) was used while building the lexicon, so its 48/48 is a regression guard, not an accuracy estimate.
- A separate set written afterwards (`headlines-heldout.json`, 24 headlines) scored **20/24 on its first run**. No irrelevant headline was classed as a relevant product, but three real products were missed (a lexicon gap in product attributes and two nouns) and one ambiguous headline was classed `weak`. After the gaps were filled the set scores 23/24 and is **no longer held-out**.
- Reviewing the first run on real stored data found comparison pieces and "The best ..." articles being treated as products. The patterns were extended and synthetic look-alikes were added as regression tests. Expect more such cases; the lexicon is a first version.

## 8. Known limitations

- Relevance is an English word list. It misses products described in unusual words and cannot read other languages.
- Keyword dimensions are inferences from a headline, not product facts.
- `demand` and `margin` carry 30% of the weight and have no data source yet, so no item can reach full coverage and confidence stays below 70.
- Weights, thresholds and value mappings are uncalibrated proposals.
- Only the `product` category has a scorer. Other categories return `unsupported_category` instead of borrowing this methodology.
- Evidence is derived, so a user cannot yet attach their own evidence (planned for Phase 4).
