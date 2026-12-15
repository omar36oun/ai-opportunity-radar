# Legacy scoring (`product.v1`): measured defects

`product.v1` is the original six-factor score in [`src/engine/scoring.js`](../../src/engine/scoring.js). It is **kept unchanged as a legacy baseline** so earlier results stay comparable. It is labelled `legacy-baseline`, `validated: false` in the API and the UI. Its numbers are locked by a golden test; its defects are pinned by characterisation tests ([`test/legacy-scoring.test.js`](../../test/legacy-scoring.test.js)) so that fixing them is a deliberate new scorer version, not a silent edit.

Method: the real `evaluateSixRules` was run on the labelled synthetic headlines in [`test/fixtures/headlines.json`](../../test/fixtures/headlines.json) (20 irrelevant, 10 listicles, 3 off-category, 15 product-like), each as a single-source signal. Recorded 2026-12-15 against commit `543f889`.

## Result

| Headline set | n | Min | Max | Mean |
| --- | --- | --- | --- | --- |
| Irrelevant news (politics, sport, finance …) | 20 | 77 | 84 | **77.5** |
| Listicles / buyer's guides | 10 | 77 | 87 | 80.8 |
| Off-category (business, software, trends) | 3 | 77 | 77 | 77.0 |
| Product-like headlines | 15 | 77 | 87 | **80.3** |

The score separates real product headlines from irrelevant news by **2.8 points out of 100**. Across all single-source inputs the lowest possible value is **70**.

## Defects

| # | Defect | Evidence |
| --- | --- | --- |
| 1 | **Missing information becomes a favourable number.** "No return-risk words found" scores 95 ("safe to ship"); no price scores 60; one source scores 85 for timing. Unknown is treated as good or average | `factors.returnRisk = 95`, `timingSignal = 85` for the headline *Some article* |
| 2 | **Floor of 70.** Any headline scores 70–94 regardless of content | Minimum 70 observed and derivable from the formula |
| 3 | **Substring matching.** Words match inside other words: `led` (LED lamps) matches "scheduled", giving a "visual trigger" score of 95 to a bus-timetable headline | "Council confirms bus timetable was scheduled for review" → `muteTest = 95` |
| 4 | **No relevance check.** Nothing asks whether the text describes a product at all | *Stock market closes higher on Tuesday* → **77** |
| 5 | **Articles are scored as products.** Listicles and buyer's guides score as high as concrete products | Listicle mean 80.8 vs product mean 80.3 |
| 6 | **"Timing" is source count.** `min(98, 80 + 5·sources)`; no date is examined | `timingSignal` |
| 7 | **`signalVelocity` is not a velocity.** `min(100, 28·sources + 15)`; no time series exists | `computeCrossSourceMetrics` |
| 8 | **Adapters counted as independent sources.** The four Google News adapters count as four sources (`crossSourceConfidence` 92 at three adapter hits) | Fixed in Phase 0 by source families; the legacy number is retained for comparison |
| 9 | **Hard-coded freshness claims.** The cross-source text said the signal appeared "within the last 48 hours" without checking a timestamp; the timing text fell back to a fixed date `2026-10-04` | Fixed in Phase 0: the window is computed from real timestamps, or reported as unknown |
| 10 | **Fabricated UI default.** The UI showed `88/100` whenever no score existed | Fixed in Phase 0: shows `—` |
| 11 | **`evidenceBacked` flags are keyword hits**, not evidence | `factors.*.evidenceBacked` |
| 12 | **Label overreach.** The UI called the result "Opportunity Score" and a filter "Top Opportunities" | Relabelled "Legacy score" / "Top (legacy)" in Phase 0 |

## What was changed in Phase 0 (and what was not)

Changed: freshness wording (defects 9, 10), independence accounting (8), labelling (12). Not changed: every number `product.v1` produces. Defects 1–7 and 11 remain in the legacy baseline **by design** and are addressed by the evidence framework (`src/scoring/`, Phase 1), which does not reuse these heuristics as evidence of opportunity.

## Irrelevant signals in practice

Live collection returns headlines that are not products: listicles ("best … of the year"), general news, and buyer's guides. Phase 1 adds a relevance assessment (`src/scoring/relevance.js`) that labels each signal as relevant, weak or irrelevant, with reasons, and the evidence scorer refuses to rank anything it labels irrelevant. Before/after numbers are in [CHECKPOINT.md](CHECKPOINT.md).
