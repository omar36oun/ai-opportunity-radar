'use strict';
/**
 * tech.v1 – evidence-based early-signal assessment for AI and technology items
 * (repositories, models, packages, launches).
 *
 * What it measures:  how fast it is growing, how large it already is (both relative to the other
 *                    candidates the radar holds), whether builders are still active, and whether
 *                    independent communities discuss it.
 * What it cannot:    tell whether anyone will pay for it, or whether the space is crowded.
 *                    The "gap" dimension has weight but no data source, so it is always unknown and
 *                    coverage can never reach 100%.
 *
 * Weights and thresholds are proposals to be calibrated. Changing any requires a new version.
 */
const h = require('./helpers');

const THRESHOLDS = Object.freeze({ earlySignalCoverage: 0.4, corroboratedCoverage: 0.6, corroboratedFamilies: 2 });

const DIMENSIONS = [
  { id: 'momentum', label: 'Growth momentum (relative to candidates)', weight: 0.30,
    compute: h.meanOfKind('momentum', 'No growth measure could be ranked. A percentile needs at least 5 comparable candidates and a reported growth figure.') },
  { id: 'adoption', label: 'Adoption so far (relative to candidates)', weight: 0.20,
    compute: h.meanOfKind('adoption', 'No adoption figure (stars, likes, downloads) could be ranked against enough comparable candidates.') },
  { id: 'builderActivity', label: 'Builder activity', weight: 0.15,
    compute: h.meanOfKind('builder-activity', 'No dated sign of maintenance (last push, update or release) was reported.') },
  { id: 'discussion', label: 'Independent discussion', weight: 0.15,
    compute: h.meanOfKind('discussion', 'No forum discussion (Hacker News, Lobsters) was found for this item.') },
  { id: 'gap', label: 'Market gap (alternatives, competition)', weight: 0.20,
    compute: h.alwaysUnknown('No competitor or alternatives data is collected, so a crowded space and an empty one look the same to this radar.') }
];

function classify(result, ctx) {
  return h.classifyByCoverage(result, ctx, THRESHOLDS, {
    before: function (r, c) {
      if (c.relevance.label === 'collection') return { status: 'irrelevant', reasons: c.relevance.reasons };
      if (c.relevance.label !== 'artifact') return { status: 'insufficient_evidence', reasons: c.relevance.reasons };
      return null;
    }
  });
}

module.exports = Object.freeze({
  id: 'tech.v1', version: '1.0.0', category: 'ai-tech', status: 'initial',
  description: 'Evidence-based early-signal assessment for AI and technology items. Not a validation of commercial viability.',
  dimensions: DIMENSIONS, thresholds: THRESHOLDS, classify: classify
});
