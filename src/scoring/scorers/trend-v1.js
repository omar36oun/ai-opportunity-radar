'use strict';
/**
 * trend.v1 – evidence-based assessment of a tracked topic's attention curve.
 *
 * What it measures:  growth of Wikipedia readership over the last week against the three weeks before,
 *                    how large the topic is among tracked topics, whether the rise persists, whether
 *                    other sources also mention the topic, and how fresh the data is.
 * What it cannot:    prove demand. Readers of an article are not buyers. A topic whose views did not grow
 *                    is reported as "no_signal": the evidence is sufficient and shows no rise.
 *
 * Weights and thresholds are proposals to be calibrated. Changing any requires a new version.
 */
const h = require('./helpers');

const THRESHOLDS = Object.freeze({ earlySignalCoverage: 0.5, corroboratedCoverage: 0.6, corroboratedFamilies: 2 });
const BREADTH = { 1: 35, 2: 70, 3: 100 };

const DIMENSIONS = [
  { id: 'momentum', label: 'Growth of the latest week', weight: 0.35,
    compute: function (ctx) {
      const recs = h.current(ctx, 'trend-momentum');
      if (!recs.length) return { value: null, missing: 'Too few pageviews (under 1000 in 28 days) or no series: a growth ratio on so little traffic is noise.' };
      const r = recs[0];
      // 0% growth maps to 50, +50% or more to 100, -50% or less to 0: a documented linear mapping.
      return { value: Math.max(0, Math.min(100, 50 + r.value)), evidenceIds: [r.id], explanation: r.claim + '. Mapping: 0% growth = 50, +50% = 100, -50% = 0.' };
    } },
  { id: 'scale', label: 'Size among tracked topics', weight: 0.15, compute: h.meanOfKind('trend-scale', 'Fewer than 5 tracked topics have data, so a size ranking is not possible.') },
  { id: 'persistence', label: 'Persistence of the rise', weight: 0.15, compute: h.meanOfKind('trend-persistence', 'No weekly series was available.') },
  { id: 'breadth', label: 'Independent sources showing it', weight: 0.20,
    compute: h.familyBreadth(['trend-momentum', 'trend-persistence', 'trend-corpus', 'signal-mention'], BREADTH, 'No current source shows this topic.') },
  { id: 'recency', label: 'Freshness of the data', weight: 0.15, compute: h.recencyOfActivity('The series carries no date.') }
];

function classify(result, ctx) {
  return h.classifyByCoverage(result, ctx, THRESHOLDS, {
    before: function (r, c) {
      if (c.relevance.label !== 'tracked_topic') return { status: 'insufficient_evidence', reasons: c.relevance.reasons };
      if (r.dimensions.momentum.score === null) return { status: 'insufficient_evidence', reasons: [r.dimensions.momentum.missingReason] };
      if (r.dimensions.momentum.score <= 50) {
        return { status: 'no_signal', reasons: ['Measured: the latest week did not grow against the previous three weeks, so there is no rising signal.'] };
      }
      return null;
    }
  });
}

module.exports = Object.freeze({
  id: 'trend.v1', version: '1.0.0', category: 'market-trend', status: 'initial',
  description: 'Evidence-based assessment of a tracked topic\'s attention curve. Reader interest is not market demand.',
  dimensions: DIMENSIONS, thresholds: THRESHOLDS, classify: classify
});
