'use strict';
/**
 * product.v2 – first evidence-based product scorer.
 *
 * It scores only what the evidence supports. Demand and margin have weight but
 * no collector yet, so they stay null and are listed as "what to verify next".
 * The result is an early-signal assessment, never a validated opportunity:
 * "validated" is a human decision (Phase 4), not something this file can output.
 *
 * Weights, thresholds and the value mappings below are proposals to be calibrated.
 * Any change to them requires a new version string.
 */
const ev = require('../evidence');

const VERSION = '2.0.0';

const BREADTH_SCORE = { 1: 35, 2: 70, 3: 100 }; // independent source families -> signal breadth
const TEXT_DIM_VALUE = (hits) => Math.min(95, 60 + 15 * Math.min(hits, 2));

const THRESHOLDS = Object.freeze({
  earlySignalCoverage: 0.4,
  corroboratedCoverage: 0.6,
  corroboratedFamilies: 2
});

function newest(list) {
  return list.slice().sort(function (a, b) {
    const x = a.observedAt ? Date.parse(a.observedAt) : -Infinity;
    const y = b.observedAt ? Date.parse(b.observedAt) : -Infinity;
    return y - x || (a.id < b.id ? -1 : 1);
  })[0];
}

function textDimension(kind, label, valueOf, why) {
  return function (ctx) {
    const rec = ctx.ofKind(kind)[0];
    if (!rec) return { value: null, missing: 'No ' + label + ' wording found. Absence of a keyword is not treated as evidence either way.' };
    return { value: valueOf(Array.isArray(rec.value) ? rec.value.length : 1), evidenceIds: [rec.id], explanation: why + ' ' + rec.claim };
  };
}

const DIMENSIONS = [
  {
    id: 'relevance', label: 'Relevance to physical products', weight: 0.20,
    compute: function (ctx) {
      const rel = ctx.relevance;
      const rec = ctx.ofKind('relevance')[0];
      if (!rec || rel.score === null) return { value: null, missing: rel.reasons.join(' ') || 'Relevance could not be assessed.' };
      return { value: rel.score, evidenceIds: [rec.id], explanation: rel.reasons.join(' ') };
    }
  },
  {
    id: 'breadth', label: 'Signal breadth (independent source families)', weight: 0.20,
    compute: function (ctx) {
      const mentions = ctx.ofKind('signal-mention').filter(function (e) { return ctx.observedFamilies.includes(e.provenance.family); });
      if (ctx.observedFamilies.length === 0) return { value: null, missing: 'No current observed signal from any source family.' };
      const ids = ctx.observedFamilies.map(function (f) {
        return newest(mentions.filter(function (e) { return e.provenance.family === f; })).id;
      });
      const n = ctx.observedFamilies.length;
      return {
        value: BREADTH_SCORE[Math.min(3, n)], evidenceIds: ids,
        explanation: n + ' independent source ' + (n === 1 ? 'family' : 'families') + ' (' + ctx.observedFamilies.join(', ') + '). Several items from one family count once.'
      };
    }
  },
  {
    id: 'freshness', label: 'Recency of the newest dated signal', weight: 0.10,
    compute: function (ctx) {
      const dated = ctx.ofKind('signal-mention').filter(function (e) { return e.observedAt; });
      if (dated.length === 0) return { value: null, missing: 'No signal carries a publication date, so recency is unknown.' };
      const latest = newest(dated);
      const age = Math.round(ev.ageDays(latest, ctx.now));
      return { value: 100 * (ev.isStale(latest, ctx.now) ? 0 : ev.freshness(latest, ctx.now)), evidenceIds: [latest.id], explanation: 'Newest dated signal is ' + age + ' day(s) old.' };
    }
  },
  { id: 'painDriver', label: 'Recognisable problem or cost driver', weight: 0.10, compute: textDimension('pain-driver', 'problem/cost-driver', TEXT_DIM_VALUE, 'Keyword inference only.') },
  { id: 'visualDemo', label: 'Easy to show on video', weight: 0.05, compute: textDimension('visual-demo', 'visual', TEXT_DIM_VALUE, 'Keyword inference only.') },
  {
    id: 'returnRisk', label: 'Return and shipping risk', weight: 0.05,
    compute: function (ctx) {
      const rec = ctx.ofKind('return-risk')[0];
      if (!rec) return { value: null, missing: 'No risk wording found. That does not mean the product is safe to ship, only that nothing was detected.' };
      return { value: 30, evidenceIds: [rec.id], explanation: 'Risk wording detected, which lowers this dimension. ' + rec.claim };
    }
  },
  {
    id: 'demand', label: 'Measured demand (search volume, marketplace rank)', weight: 0.15,
    compute: function () { return { value: null, missing: 'No demand measurement is collected yet (no search-volume or marketplace-rank source is integrated).' }; }
  },
  {
    id: 'margin', label: 'Verified margin', weight: 0.15,
    compute: function (ctx) {
      const price = ctx.ofKind('price').find(function (e) { return e.class === 'measurement'; });
      if (!price) return { value: null, missing: 'No verified price. Cost and selling price are placeholders, so margin is unknown.' };
      return { value: null, missing: 'A price was observed, but a verified supplier cost is also required to estimate margin.' };
    }
  }
];

function classify(result, ctx) {
  const rel = ctx.relevance;
  const reasons = [];
  if (rel.label === 'irrelevant' || rel.label === 'off_category') {
    return { status: 'irrelevant', reasons: rel.reasons };
  }
  if (rel.label === 'article') return { status: 'insufficient_evidence', reasons: rel.reasons };
  if (rel.label === 'weak' || rel.label === 'unknown') return { status: 'insufficient_evidence', reasons: rel.reasons };
  if (ctx.observedFamilies.length === 0) {
    const old = ctx.ofKind('signal-mention');
    return {
      status: 'insufficient_evidence',
      reasons: [old.length > 0
        ? 'Every observed signal is stale (older than ' + ev.STALE_AFTER_HALF_LIVES + ' half-lives), so none counts as current evidence.'
        : 'Nothing was observed by any collector (shipped sample data is illustrative, not an observation).']
    };
  }
  if (result.coverage >= THRESHOLDS.corroboratedCoverage && ctx.observedFamilies.length >= THRESHOLDS.corroboratedFamilies) {
    reasons.push('At least ' + THRESHOLDS.corroboratedFamilies + ' independent source families agree and ' + Math.round(result.coverage * 100) + '% of the methodology is evidenced. Demand and margin are still unverified.');
    return { status: 'corroborated', reasons: reasons };
  }
  if (result.coverage >= THRESHOLDS.earlySignalCoverage) {
    reasons.push('A relevant signal from ' + ctx.observedFamilies.length + ' source family. Not independently corroborated; demand and margin are unverified.');
    return { status: 'early_signal', reasons: reasons };
  }
  return { status: 'insufficient_evidence', reasons: ['Only ' + Math.round(result.coverage * 100) + '% of the methodology is supported by evidence.'] };
}

module.exports = Object.freeze({
  id: 'product.v2',
  version: VERSION,
  category: 'product',
  status: 'initial',
  description: 'Evidence-based early-signal assessment for physical products. Not a validation of commercial viability.',
  dimensions: DIMENSIONS,
  thresholds: THRESHOLDS,
  classify: classify
});
