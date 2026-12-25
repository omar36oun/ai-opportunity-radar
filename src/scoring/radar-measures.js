'use strict';
/**
 * Numeric measures of radar entities, and the cohort they are ranked against.
 *
 * A raw number such as "900 stars" means nothing without context, and a fixed
 * threshold would be an invented one. Instead, a measure is expressed as a
 * percentile among the candidates this radar currently holds for the SAME
 * measure ("more stars than 88% of the 24 repositories collected"). That is an
 * honest, self-calibrating statement, and its limits are written into the
 * evidence: the cohort is made of items a search already filtered for traction,
 * so a percentile says "strong among candidates", not "strong in the market".
 *
 * Measure keys are "<family>.<kind>.<metric>". A cohort needs at least
 * MIN_COHORT values; below that the percentile is unknown, never guessed.
 */
const DAY_MS = 86400000;
const MIN_COHORT = 5;

/** Which measures answer which question. Everything else a signal reports is shown but not scored. */
const SCALE_KEYS = Object.freeze(['github.repo.stars', 'huggingface.model.likes', 'huggingface.model.downloads', 'huggingface.space.likes', 'npm.package.weeklyDownloads']);
const VELOCITY_KEYS = Object.freeze(['github.repo.starsPerDay', 'huggingface.model.trendingScore', 'huggingface.space.trendingScore', 'npm.package.weeklyGrowth']);
const PAIN_KEYS = Object.freeze(['github.pain-point.reactions', 'stackexchange.pain-point.votes', 'stackexchange.pain-point.views', 'hacker-news.pain-point.points', 'hacker-news.pain-point.comments']);
const TREND_SCALE_KEY = 'wikipedia.topic-series.total28d';
const COHORT_KEYS = Object.freeze(SCALE_KEYS.concat(VELOCITY_KEYS, PAIN_KEYS, [TREND_SCALE_KEY]));

/**
 * All numeric measures of an entity, as { key: { value, signal } } (largest value wins when
 * several signals report the same measure). Adds "stars per day since creation", an estimate
 * that assumes stars accumulated evenly, which the evidence states.
 */
function measuresOf(entity, now) {
  const out = {};
  function put(key, value, signal) {
    if (!Number.isFinite(value)) return;
    if (!out[key] || value > out[key].value) out[key] = { value: value, signal: signal };
  }
  (entity.signals || []).forEach(function (s) {
    Object.keys(s.metrics || {}).forEach(function (m) { put(s.family + '.' + s.kind + '.' + m, s.metrics[m], s); });
    const created = Date.parse(s.facts && s.facts.createdAt);
    if (s.family === 'github' && s.kind === 'repo' && Number.isFinite(created) && s.metrics && s.metrics.stars > 0) {
      const ageDays = Math.max(1, (now - created) / DAY_MS);
      put('github.repo.starsPerDay', s.metrics.stars / ageDays, s);
    }
  });
  return out;
}

/**
 * Build the cohort from every radar entity. `percentile(key, value)` returns
 * { pct, n } or null when fewer than MIN_COHORT comparable values exist.
 */
function buildCohort(entities, now) {
  const lists = new Map();
  (entities || []).forEach(function (e) {
    const m = measuresOf(e, now);
    COHORT_KEYS.forEach(function (k) {
      if (m[k]) { if (!lists.has(k)) lists.set(k, []); lists.get(k).push(m[k].value); }
    });
  });
  lists.forEach(function (list) { list.sort(function (a, b) { return a - b; }); });
  return {
    size: function (key) { return (lists.get(key) || []).length; },
    percentile: function (key, value) {
      const list = lists.get(key);
      if (!list || list.length < MIN_COHORT || !Number.isFinite(value)) return null;
      let below = 0;
      let equal = 0;
      list.forEach(function (v) { if (v < value) below++; else if (v === value) equal++; });
      return { pct: Math.round(((below + equal / 2) / list.length) * 1000) / 10, n: list.length };
    }
  };
}

/** Cohort used when none is supplied (single-entity detail view without context). */
const EMPTY_COHORT = Object.freeze({ size: function () { return 0; }, percentile: function () { return null; } });

module.exports = { measuresOf, buildCohort, EMPTY_COHORT, MIN_COHORT, SCALE_KEYS, VELOCITY_KEYS, PAIN_KEYS, TREND_SCALE_KEY, COHORT_KEYS };
