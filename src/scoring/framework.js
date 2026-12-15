'use strict';
/**
 * Category-agnostic scoring framework.
 *
 * A scorer is a plain spec (see scorers/product-v2.js): an id, a version, a category
 * and a list of weighted dimensions. This file knows nothing about products. It
 * enforces the rules that make a score trustworthy:
 *
 *   P1  A dimension with no evidence is null. It is never replaced by a neutral or favourable number.
 *   P2  Assumption evidence has zero confidence weight and never counts as a source family.
 *   P3  Independence is counted in source families, not in records or adapters.
 *   P4  Older evidence never scores higher than the same evidence when fresher.
 *   P6  Deterministic: same evidence + same clock => same result.
 *   P7  A non-null dimension must cite at least one existing evidence id, or it is dropped to null.
 *
 * Constants below are PROPOSALS that still need calibration against labelled outcomes.
 * Changing any of them (or a scorer's weights/thresholds) requires a new scorer version.
 */
const ev = require('./evidence');

const CORROBORATION = Object.freeze({ 0: 0, 1: 0.6, 2: 0.85, 3: 1 });
const corroborationFactor = (n) => CORROBORATION[Math.min(3, n)] === undefined ? 0 : CORROBORATION[Math.min(3, n)];

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;

function checkSpec(spec) {
  if (!spec || !spec.id || !spec.version || !spec.category || !Array.isArray(spec.dimensions)) {
    throw new Error('Invalid scorer spec');
  }
  const total = spec.dimensions.reduce((a, d) => a + d.weight, 0);
  if (Math.abs(total - 1) > 1e-9) throw new Error('Scorer ' + spec.id + ' weights must sum to 1 (got ' + total + ')');
  spec.dimensions.forEach((d) => {
    if (!d.id || typeof d.compute !== 'function' || !(d.weight > 0)) throw new Error('Invalid dimension in ' + spec.id);
  });
}

/**
 * Evaluate evidence against a scorer.
 * @param {object} spec      scorer spec
 * @param {object[]} evidenceIn  records from createEvidence()
 * @param {object} context   scorer-specific inputs, e.g. { relevance, entity }
 * @param {number} now       epoch ms; passed in so results are deterministic
 */
function evaluate(spec, evidenceIn, context, now) {
  checkSpec(spec);
  const evidence = ev.dedupe(evidenceIn);
  const byId = new Map(evidence.map((e) => [e.id, e]));
  const ctx = Object.assign({}, context, {
    now: now,
    evidence: evidence,
    ofKind: (kind) => evidence.filter((e) => e.kind === kind),
    // Stale evidence does not count towards independence: an old mention is not current corroboration.
    observedFamilies: ev.independentFamilies(evidence.filter((e) => !ev.isStale(e, now)))
  });

  const dimensions = {};
  const missing = [];
  const violations = [];
  let knownWeight = 0;
  let weighted = 0;
  const cited = new Set();

  spec.dimensions.forEach((d) => {
    const r = d.compute(ctx) || {};
    let value = typeof r.value === 'number' && Number.isFinite(r.value) ? clamp(r.value, 0, 100) : null;
    const ids = (r.evidenceIds || []).filter((id) => byId.has(id));
    let reason = r.missing || null;
    if (value !== null && ids.length === 0) {
      // P7: a number with nothing behind it is not allowed to count.
      violations.push(d.id + ': value without cited evidence was dropped');
      value = null;
      reason = 'No evidence was cited for this dimension.';
    }
    // P2: a dimension supported only by assumptions is unknown, not a score.
    if (value !== null && ids.every((id) => byId.get(id).class === 'assumption')) {
      value = null;
      reason = 'Only assumptions were available for this dimension.';
    }
    dimensions[d.id] = {
      label: d.label,
      weight: d.weight,
      score: value === null ? null : round1(value),
      evidenceIds: value === null ? [] : ids,
      explanation: r.explanation || null,
      missingReason: value === null ? (reason || 'Not enough evidence.') : null
    };
    if (value === null) {
      missing.push({ dimension: d.id, label: d.label, weight: d.weight, reason: dimensions[d.id].missingReason });
    } else {
      knownWeight += d.weight;
      weighted += d.weight * value;
      ids.forEach((id) => cited.add(id));
    }
  });

  const coverage = knownWeight; // weights sum to 1
  const score = knownWeight > 0 ? round1(weighted / knownWeight) : null;

  // Confidence is computed only from non-assumption evidence that backs a known dimension.
  const used = Array.from(cited).map((id) => byId.get(id)).filter((e) => e.class !== 'assumption' && e.provenance.family !== 'sample' && !ev.isStale(e, now));
  const perFamily = new Map();
  used.forEach((e) => {
    const cur = perFamily.get(e.provenance.family) || { freshness: 0, quality: 0 };
    perFamily.set(e.provenance.family, {
      freshness: Math.max(cur.freshness, ev.freshness(e, now)),
      quality: Math.max(cur.quality, ev.CLASS_QUALITY[e.class])
    });
  });
  const famCount = perFamily.size;
  const mean = (key) => famCount === 0 ? 0 : Array.from(perFamily.values()).reduce((a, v) => a + v[key], 0) / famCount;
  const parts = {
    coverage: round2(coverage),
    corroboration: corroborationFactor(famCount),
    freshness: round2(mean('freshness')),
    quality: round2(mean('quality'))
  };
  const confidence = round1(100 * coverage * parts.corroboration * mean('freshness') * mean('quality'));

  const base = {
    scorer: { id: spec.id, version: spec.version, category: spec.category, status: spec.status || 'initial', validated: false },
    methodology: spec.id + '@' + spec.version,
    score: score,
    coverage: round2(coverage),
    confidence: confidence,
    confidenceParts: parts,
    families: Array.from(perFamily.keys()).sort(),
    familyCount: famCount,
    dimensions: dimensions,
    missing: missing,
    violations: violations,
    evidenceCount: evidence.length,
    evidence: evidence
  };

  const classified = typeof spec.classify === 'function' ? spec.classify(base, ctx) : { status: 'insufficient_evidence', reasons: [] };
  const ranked = classified.status === 'early_signal' || classified.status === 'corroborated';
  const hideScore = classified.status === 'irrelevant';
  return Object.assign(base, {
    status: classified.status,
    statusReasons: classified.reasons || [],
    // The headline score exists only for ranked statuses. For anything else the weighted mean of the
    // few known dimensions is exposed as partialScore, with coverage, so it cannot pass for a verdict.
    partialScore: hideScore ? null : base.score,
    score: ranked ? base.score : null,
    // Not applicable text has no score, so there is nothing to be confident about.
    confidence: hideScore ? null : base.confidence,
    confidenceParts: hideScore ? null : base.confidenceParts,
    // Rank score only exists for ranked statuses: confidence discounts the score, never inflates it.
    rankScore: ranked && score !== null ? round1(score * (0.5 + 0.5 * confidence / 100)) : null
  });
}

module.exports = { evaluate, checkSpec, corroborationFactor, CORROBORATION };
