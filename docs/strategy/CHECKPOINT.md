# Progress checkpoint

Last updated: **2026-12-15**. Read this first when resuming; it is written so you do not need to re-read the repository.

## Status

| Item | State |
| --- | --- |
| Strategic plan | **Approved** by the owner 2026-12-15 ([EXPANSION_PLAN.md](EXPANSION_PLAN.md), decisions in §10) |
| Authorised scope | **Phase 0 and Phase 1 only.** Do not start Phase 2 without new approval |
| Phase 0 – data integrity and foundations | **Done and committed locally** (see "Commits") |
| Phase 1 – evidence and scoring framework | **Done and committed locally** (see "Commits"). Phase 2 is **not** started |
| Remote pushes, merges into `main`, releases, deployments | **Not authorised.** Nothing has been pushed by this work |

## Where the work lives

- Isolated git worktree: `C:\Users\omara\ai-opportunity-radar-evidence`, branch **`feature/evidence-framework`**, created from `543f889` (the head of `origin/main` and `polish/ci-and-docs` at the time).
- The original working folder `C:\Users\omara\ai-opportunity-radar` was **not touched**. It is on `polish/ci-and-docs` and still holds untracked *copies* of the three strategy documents. They were copied (not moved) into this branch and committed here; if you later merge this branch into a checkout that still has those untracked originals, delete or move the originals first, or Git will refuse to overwrite them.
- The user's real database `data/hunter-db.json` was never opened for writing. The migration was rehearsed on a copy (see Phase 0 results).

## Repository coordination (resolved 2026-12-15)

- Several Claude sessions had been working near this repository: this one, a session named "github", and a separate "WUJUD AI" session. **WUJUD AI is an unrelated project and was not touched.**
- At the start of this phase the remote had changed: `origin/main` and `origin/polish/ci-and-docs` were both at `543f889` (a fast-forward of `main` from `89c1fef`). **Who pushed is not established**; commits in that range carry the repository owner's noreply identity and a Claude co-author trailer, which does not identify a session. Local `main` is still at `89c1fef` and was left alone.
- `543f889` contained the Node 20 test-runner fix (plain `node --test`). GitHub Actions run 49624441423 (commit `23a03e6`) had failed on Node 20 with `Could not find '.../test/*.test.js'`; the run on `543f889` passed on Node 20 and 22. This work verified the fix itself (below) and added a guard test instead of duplicating it.
- Three untracked strategy documents existed only in the original folder; they are preserved in this branch.
- No reset, force-push, stash or destructive cleanup was used.

## Phase 0 results (verified)

| Check | Result |
| --- | --- |
| Test suite on **Node 20.20.2** (official build, checksum verified) | 77 / 77 pass |
| Test suite on **Node 22.23.4** | 77 / 77 pass |
| Original 36 tests | unchanged and passing |
| `npm run lint` (syntax check) | 0 errors. No real linter is configured in this project |
| Live run of the real adapters through the SSRF-safe client | 6 of 6 enabled adapters ok, 16 signals, every one with `observedAt`; Reddit disabled |
| Migration rehearsal on a copy of the real 21-product database | backup byte-identical; no data lost; up then down restores the exact original; original file checksum unchanged |

Changes: collector registry with families and licence / commercial-use status; `retrievedAt` / `observedAt` on every signal; `familyCount`; deterministic ids for new entities; schema versioning with backup-before-upgrade and reversible migrations; adapters moved onto the SSRF-safe client; Reddit disabled by default; commercial-mode isolation; honest observation window; UI relabelling (legacy score, families); `product.v1` frozen and labelled `legacy-baseline`; measured defects documented in [LEGACY_SCORING_DEFECTS.md](LEGACY_SCORING_DEFECTS.md).

Defaults chosen (no owner input needed): no source is marked cleared for commercial use because no terms were reviewed; an unrecognised source label falls into one shared `unclassified` family; Reddit stays disabled because it cannot be reached.

## Phase 1 results (verified 2026-12-15)

| Check | Result |
| --- | --- |
| Test suite on **Node 20.20.2** | 140 / 140 pass |
| Test suite on **Node 22.23.4** | 140 / 140 pass |
| Tests by origin | 36 original (unchanged) + 41 from Phase 0 + 63 from Phase 1 |
| `npm run lint` (syntax check) | 0 errors in 45 files. Still no real linter configured |
| Properties P1 to P7 | each has tests in `test/scoring-framework.test.js`; see [SCORING.md](../SCORING.md) §6 |
| Security regression | the existing SSRF, sanitising and API-validation tests pass unmodified; new tests check escaping of feed text in the evidence views, that `javascript:` / `data:` URLs never become links, and that an id like `<script>` is not echoed |
| Migration | **none needed.** Schema stays v1; assessments are derived on read and never persisted (tested). Rehearsed again on a copy of the real 21-product database: reads do not write, a rating write makes a byte-identical `.bak-v0-*` backup, no `assessment` key is stored, real file checksum unchanged (62de33555ef781f0) |
| Before and after | irrelevant headlines: legacy 77.5 average (77 to 84), `product.v2` all `irrelevant`, no score; guides and listicles: legacy 80.8, v2 `insufficient_evidence`; relevant products: legacy 80.3, v2 `early_signal` with rank 39.8 to 45.7 and confidence 26 to 32 |
| Real data (copy of the user's 21 items) | 2 `irrelevant`, 18 `insufficient_evidence` (5 of them shipped samples), 1 `early_signal`, none `corroborated` (no item has two independent families). The first pass had 3 `early_signal`; two were comparison articles that the lexicon then learned to recognise. Legacy scores for the same items ranged 77 to 91 |
| Relevance accuracy | fixture 48/48 (used while tuning, so a regression guard only); held-out set 20/24 on first run, 23/24 after filling gaps and no longer held-out. See SCORING.md §7 |
| Screenshots | real, from the running app with synthetic data: `screenshots/evidence-*.png`, `settings-sources.png` |

Delivered: `src/scoring/` (evidence, relevance, derive, framework, registry, product-v1 wrapper, product-v2), `assessment` on `/api/products`, `/api/v2/opportunities`, `/api/v2/opportunities/:id`, `/api/v2/scorers`, UI status chips / evidence panel / evidence sort / "Evidence-supported" filter / collectors and methodologies in Settings, `public/i18n.js` with a language toggle, `scripts/score-report.js`, `scripts/capture-evidence-screenshots.js`, `docs/SCORING.md`.

Decisions (no owner input needed): new scorer is `product.v2` and the plan's Phase 5 scorer is renamed `product.v3`; status `corroborated` instead of "supported" so the label never claims validation; no schema v2 because evidence is derived; constants are proposals and **not calibrated** (no labelled outcomes exist).

Known limits: relevance is an English word list; `demand` and `margin` (30% of the weight) have no data source, so confidence stays below 70 and nothing can be fully covered; only the product category has a scorer; the UI is still one script and only the newer text is localised (the English toggle leaves older Arabic strings in Arabic); users cannot yet attach their own evidence.

## Commits

Local only, branch `feature/evidence-framework`, none pushed.

| Phase | Commit | Summary |
| --- | --- | --- |
| docs | `a7aed83` | approved expansion plan, research notes and checkpoint |
| 0 | `b1ca9e1` | source families, collector registry, honest freshness, schema versioning |
| 1 | see `git log` | evidence and scoring framework (the hash is not recorded here because a commit cannot contain its own hash) |

## Ready for Phase 2?

Technically yes: the framework, registry and `unsupported_category` path exist, and a new scorer needs a lexicon, a collector set and tests for P1 to P7. Phase 2 (AI and technology) is **not authorised** and nothing for it has been started. Before it starts the owner should decide: whether to merge this branch first (it is unpushed), and which free key-less sources to enable first (GitHub, Hugging Face and package registries are the candidates in the plan).

## How to resume

1. Read this file, then [EXPANSION_PLAN.md](EXPANSION_PLAN.md) §5 (evidence and scoring) and §8 for the phase in hand.
2. `git -C C:\Users\omara\ai-opportunity-radar-evidence status -sb` and `git log --oneline -8`; confirm no one else has changed the branch.
3. Run the suite on both runtimes: `node --test` (Node 22) and the Node 20 build kept in the session scratch folder (re-download from nodejs.org and verify the SHA-256 if it is gone).
4. Read only the files the next step touches. `docs/ARCHITECTURE.md` describes the layout.

## Open items and cautions

- **Licence:** still none; do not add one without the owner.
- **Commercial use:** every collector is `unverified` or `restricted`. Before commercial use, someone must read each source's terms and update `src/collectors/registry.js`.
- Research facts tagged *Vendor/3rd-party* or *Unverified* in [RESEARCH.md](RESEARCH.md) must be confirmed before a collector is built on them. Re-probe sources first; limits change.
- The README is deliberately **not** updated for the new framework until it ships in a release.
