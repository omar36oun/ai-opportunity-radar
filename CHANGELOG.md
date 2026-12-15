# Changelog

## Unreleased

### Security
- Refreshed `package-lock.json` for two advisories in transitive dependencies of Express: `body-parser` (denial of service, high) and `qs` (denial of service, moderate). `npm audit --omit=dev` now reports 0 vulnerabilities. Express itself stays at 5.2.1.

### Fixed
- `npm test` failed on Node 20 because `node --test "test/*.test.js"` needs glob support that only exists from Node 21, although the project states Node 20 or later. The script is now `node --test`, which works on Node 20 and 22. The new CI run on Node 20 found this.
- Misleading freshness claims: the cross-source text said a signal appeared "within the last 48 hours" without checking any date, and the timing explanation fell back to a hard-coded date. The observation window is now computed from real timestamps or reported as unknown.
- The UI showed `88/100` when no score existed. It now shows `—`.
- Several adapters reading the same index (the four Google News searches) were presented as independent sources. Independence is now counted by source family.

### Added
- GitHub Actions workflow: `npm ci`, syntax check, the 36 tests and a start-up check of `/api/health`, on Node 20 and 22.
- README sections on the repository history and on how the project was built.
- **Phase 0 of the expansion plan** ([docs/strategy](docs/strategy/EXPANSION_PLAN.md)):
  - Collector registry (`src/collectors/registry.js`) with source family, licence and commercial-use status; `GET /api/v2/collectors`; `RADAR_COMMERCIAL_MODE` isolates personal-use-only sources.
  - `retrievedAt` and `observedAt` on every signal; `familyCount` / `families` on every entity; deterministic ids for new entities.
  - Database schema versioning with backup-before-upgrade and reversible migrations (`scripts/migrate-db.js`). Reads never write.
  - Adapter contract tests with synthetic fixtures, golden and characterisation tests for the legacy score, and a test-layout guard (41 new tests; the original 36 are unchanged).
  - [Legacy scoring defects](docs/strategy/LEGACY_SCORING_DEFECTS.md), measured.

### Changed
- README: one real CI status badge replaces four static badges; the Reddit HTTP 403 note is dated.
- `docs/DATA_SOURCES.md`: documents that the autocomplete adapter's link is a generated AliExpress search URL, source families, timestamps and licensing.
- The six-factor score is now labelled **Legacy score (product.v1), not validated** in the UI and API; its numbers are unchanged. The "Top Opportunities" filter is now "Top (legacy)" and "Multi-source" is "Multi-family".
- Adapters now fetch through the SSRF-safe client (size and time caps) instead of bare `fetch`.
- The Reddit adapter is disabled by default (HTTP 403/404 when probed 2026-12-15); `RADAR_ENABLE_REDDIT=1` re-enables it.
- Database files now carry `schemaVersion` (1). Older files are upgraded on first save, after a backup.

## 1.0.0 – 2026-12-06 – First public release

Release audit and hardening of the existing *AI Product Hunter Radar (Super 4X)* project (imported unmodified as the first commit).

### Fixed
- **Crash on any entity with an image:** `server.js` imported `isUrlStructurallyValidProductImage` / `selectBestCrossSourceImage`, which did not exist in `image-validator.js`. The original test file failed at test 8 for the same reason.
- **Stored XSS:** feed titles, source names and AI output were inserted into `innerHTML` unescaped. They are now sanitised on ingest and escaped in the UI.
- **SSRF:** `/api/enrich` checked DNS once and then followed redirects with `fetch`, so a redirect or DNS rebinding could reach internal addresses; the image HEAD check had no protection at all. Both now use an SSRF-safe client.
- **Misleading "6 Factors" panel:** the details sheet displayed hard-coded numbers; it now shows the real computed factors and their explanations.
- **Misleading data:** seed products claimed "Verified wholesale tier … across 14 suppliers" and invented per-source timestamps; they are now flagged as illustrative samples. The browser carried a second, different seed list that is removed. Price chips for items without price data say "Default assumptions" instead of "Estimated".
- **Misleading source labels:** Amazon / TikTok / AliExpress / Kickstarter "adapters" were Google News searches and are labelled as such.
- `GET /api/products` rewrote the database on every read; `/api/refresh` could overwrite ratings saved while it ran; the page fetched data twice on load; the viewport meta tag disabled zoom.

### Changed
- Server restructured into `createApp()` + `server.js`; configuration centralised in `src/config.js`.
- Binds to `127.0.0.1` by default; the public Cloudflare-tunnel launcher was removed.
- Adapters run in parallel (worst case was ~70 s sequentially).
- Atomic database writes with corrupt-file recovery; runtime data moved to git-ignored `data/`.
- Request validation (rating whitelist, size limits), JSON error handler, basic security headers.
- Auto-translation via Google Translate is now opt-in.
- UI branding renamed to "AI Opportunity Radar".
- `package.json`: license set to `UNLICENSED` (npm's default `ISC` was never a deliberate choice), dependency `cors` removed.

### Removed
- One-shot code-generator scripts (`build-super4x.js`, `deploy-*.js`, `fix-now.js`, `setup-upgrade.js`) that overwrote source files when run.
- Duplicated files (`enrich.js`, `sales-kit.js`, `public/shared/profit-calc.js`), an unused UI file (`public/radar-ui.js`), a non-functional Drizzle schema stub, and a write-only cache.

### Added
- 36 automated tests, `npm run lint`, `.env.example`, documentation, real screenshots and a screenshot script.
