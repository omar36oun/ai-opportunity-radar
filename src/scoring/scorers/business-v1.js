'use strict';
/**
 * business.v1 – evidence-based assessment of a stated problem or unmet need.
 *
 * What it measures:  how many people voiced it (reactions, votes, views, points relative to the other
 *                    candidates), whether independent communities voiced it, how recent it is, whether
 *                    users say nobody solved it, and whether anyone mentions paying.
 * What it cannot:    size the market. "Market size" has weight but no data source, so it is always
 *                    unknown. A single anecdote with no measured support is never an early signal.
 *
 * Weights and thresholds are proposals to be calibrated. Changing any requires a new version.
 */
const h = require('./helpers');

const THRESHOLDS = Object.freeze({ earlySignalCoverage: 0.5, corroboratedCoverage: 0.6, corroboratedFamilies: 2 });
const RECURRENCE = { 1: 35, 2: 75, 3: 100 };

function listOf(ctx, kind) {
  return h.current(ctx, kind);
}

const DIMENSIONS = [
  { id: 'painIntensity', label: 'Measured intensity (relative to candidates)', weight: 0.30,
    compute: h.meanOfKind('pain-intensity', 'No measured intensity (reactions, votes, views, points) could be ranked. A percentile needs at least 5 comparable candidates.') },
  { id: 'recurrence', label: 'Independent voices (source families)', weight: 0.20,
    compute: h.familyBreadth(['pain-intensity', 'unmet-need', 'signal-mention'], RECURRENCE, 'No current statement of this problem from any source family.') },
  { id: 'recency', label: 'Recency of the latest activity', weight: 0.10,
    compute: h.recencyOfActivity('No dated activity was reported, so recency is unknown.') },
  { id: 'unmetNeed', label: 'Stated as unsolved', weight: 0.15,
    compute: function (ctx) {
      const recs = listOf(ctx, 'unmet-need');
      if (!recs.length) return { value: null, missing: 'Nothing indicates the problem is unsolved: no open feature request, unanswered question or "is there a tool" wording was found.' };
      const top = Math.max.apply(null, recs.map(function (r) { return r.value; }));
      return { value: Math.min(100, top + (recs.length > 1 ? 10 : 0)), evidenceIds: recs.map(function (r) { return r.id; }), explanation: recs.map(function (r) { return r.claim; }).join('; ') + '.' };
    } },
  { id: 'willingnessToPay', label: 'Mentions of paying', weight: 0.15,
    compute: function (ctx) {
      const recs = listOf(ctx, 'willingness-to-pay');
      if (!recs.length) return { value: null, missing: 'No wording about paying was found. Absence of a phrase is not evidence either way.' };
      return { value: Math.min(90, 60 + 10 * (recs.length - 1)), evidenceIds: recs.map(function (r) { return r.id; }), explanation: 'Keyword inference only: ' + recs.map(function (r) { return '"' + r.quote + '"'; }).join('; ') + '.' };
    } },
  { id: 'marketSize', label: 'Market size', weight: 0.10,
    compute: h.alwaysUnknown('No market-size data source is integrated, so the size of the audience is unknown.') }
];

function classify(result, ctx) {
  return h.classifyByCoverage(result, ctx, THRESHOLDS, {
    before: function (r, c) {
      if (c.relevance.label !== 'pain_statement') return { status: 'insufficient_evidence', reasons: c.relevance.reasons };
      if (r.dimensions.painIntensity.score === null) {
        return { status: 'insufficient_evidence', reasons: ['An anecdote: nothing measures how many people share this problem (no reactions, votes, views or points could be ranked).'] };
      }
      return null;
    }
  });
}

module.exports = Object.freeze({
  id: 'business.v1', version: '1.0.0', category: 'business', status: 'initial',
  description: 'Evidence-based assessment of a stated problem or unmet need. Not a validation of a business opportunity.',
  dimensions: DIMENSIONS, thresholds: THRESHOLDS, classify: classify
});
