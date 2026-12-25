'use strict';
/**
 * Scorer registry. One active evidence-based scorer per opportunity category.
 * A category with no scorer is reported as unsupported, never scored with a
 * borrowed methodology.
 */
const framework = require('./framework');
const { deriveProductEvidence } = require('./derive');
const radar = require('./derive-radar');
const { buildCohort } = require('./radar-measures');
const productV1 = require('./scorers/product-v1');
const productV2 = require('./scorers/product-v2');
const techV1 = require('./scorers/tech-v1');
const businessV1 = require('./scorers/business-v1');
const trendV1 = require('./scorers/trend-v1');

const SCORERS = [productV1, productV2, techV1, businessV1, trendV1];
const ACTIVE_BY_CATEGORY = Object.freeze({ product: productV2, 'ai-tech': techV1, business: businessV1, 'market-trend': trendV1 });
const CATEGORIES = Object.freeze(['product', 'ai-tech', 'business', 'market-trend']);

function describeScorer(s) {
  return {
    id: s.id,
    version: s.version,
    category: s.category,
    status: s.status,
    validated: false,
    description: s.description,
    dimensions: s.dimensions ? s.dimensions.map(function (d) { return { id: d.id, label: d.label, weight: d.weight }; }) : undefined,
    thresholds: s.thresholds || undefined,
    active: ACTIVE_BY_CATEGORY[s.category] === s
  };
}

function list() {
  return SCORERS.map(describeScorer);
}

function activeFor(category) {
  return ACTIVE_BY_CATEGORY[category] || null;
}

/**
 * Opportunity category of a stored entity. Radar entities (they carry `signals`) name their own
 * category; every older entity is a physical product.
 */
function categoryOf(entity) {
  const c = entity && (entity.opportunityCategory || (Array.isArray(entity.signals) ? entity.category : null));
  return CATEGORIES.includes(c) ? c : 'product';
}

/**
 * Context shared by every radar assessment of one request: the cohort that percentiles are ranked
 * against and the corpus a trend topic is looked up in. Build it once per request, not per entity.
 * @param {object[]} entities radar entities
 */
function buildContext(entities, now) {
  const radarEntities = (entities || []).filter(function (e) { return Array.isArray(e.signals); });
  return { cohort: buildCohort(radarEntities, now), corpus: radar.buildCorpus(radarEntities) };
}

/**
 * Assess one stored entity with the active scorer of its category.
 * @param {object} entity   hydrated product entity or radar entity
 * @param {number} now      epoch ms
 * @param {object} [context] from buildContext(); without it, rank-based dimensions stay unknown
 */
function assess(entity, now, context) {
  const category = categoryOf(entity);
  const scorer = activeFor(category);
  if (!scorer) {
    return {
      category: category, status: 'unsupported_category', methodology: null,
      score: null, rankScore: null, confidence: 0, coverage: 0, evidence: [], dimensions: {}, missing: [],
      statusReasons: ['No evidence-based scorer exists for category "' + category + '" yet.']
    };
  }
  const derived = category === 'product'
    ? deriveProductEvidence(entity)
    : radar.derive(entity, { now: now, category: category, cohort: context && context.cohort, corpus: context && context.corpus });
  const result = framework.evaluate(scorer, derived.evidence, { relevance: derived.relevance, entity: entity }, now);
  result.category = category;
  result.relevance = {
    label: derived.relevance.label, score: derived.relevance.score,
    matched: derived.relevance.matched, reasons: derived.relevance.reasons, method: derived.relevance.method
  };
  result.skippedEvidence = derived.skipped;
  result.sample = Boolean(derived.sample);
  result.verifyNext = result.missing.map(function (m) { return m.label + ': ' + m.reason; });
  return result;
}

module.exports = { SCORERS, CATEGORIES, list, activeFor, categoryOf, assess, buildContext, describeScorer };
