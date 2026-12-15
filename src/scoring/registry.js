'use strict';
/**
 * Scorer registry. One active evidence-based scorer per opportunity category.
 * A category with no scorer is reported as unsupported, never scored with a
 * borrowed methodology.
 */
const framework = require('./framework');
const { deriveProductEvidence } = require('./derive');
const productV1 = require('./scorers/product-v1');
const productV2 = require('./scorers/product-v2');

const SCORERS = [productV1, productV2];
const ACTIVE_BY_CATEGORY = Object.freeze({ product: productV2 });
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

/** Opportunity category of a stored entity. Existing entities are physical products. */
function categoryOf(entity) {
  const c = entity && entity.opportunityCategory;
  return CATEGORIES.includes(c) ? c : 'product';
}

/**
 * Assess one stored entity with the active scorer of its category.
 * @param {object} entity  hydrated product entity
 * @param {number} now     epoch ms
 */
function assess(entity, now) {
  const category = categoryOf(entity);
  const scorer = activeFor(category);
  if (!scorer) {
    return {
      category: category, status: 'unsupported_category', methodology: null,
      score: null, rankScore: null, confidence: 0, coverage: 0, evidence: [], dimensions: {}, missing: [],
      statusReasons: ['No evidence-based scorer exists for category "' + category + '" yet.']
    };
  }
  const derived = deriveProductEvidence(entity);
  const result = framework.evaluate(scorer, derived.evidence, { relevance: derived.relevance, entity: entity }, now);
  result.category = category;
  result.relevance = {
    label: derived.relevance.label, score: derived.relevance.score,
    matched: derived.relevance.matched, reasons: derived.relevance.reasons, method: derived.relevance.method
  };
  result.skippedEvidence = derived.skipped;
  result.sample = derived.sample;
  result.verifyNext = result.missing.map(function (m) { return m.label + ': ' + m.reason; });
  return result;
}

module.exports = { SCORERS, CATEGORIES, list, activeFor, categoryOf, assess, describeScorer };
