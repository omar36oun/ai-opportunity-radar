'use strict';
/**
 * Small building blocks shared by the radar scorers (tech.v1, business.v1, trend.v1).
 * Each returns a dimension result in the shape the framework expects:
 *   { value, evidenceIds, explanation }   when evidence exists
 *   { value: null, missing }              when it does not (unknown stays unknown)
 */
const ev = require('../evidence');

/** Current (not stale) records of one kind that carry a numeric value. */
function current(ctx, kind) {
  return ctx.ofKind(kind).filter(function (r) { return !ev.isStale(r, ctx.now) && typeof r.value === 'number' && Number.isFinite(r.value); });
}

/** Mean of the numeric values of one kind of evidence. */
function meanOfKind(kind, missing) {
  return function (ctx) {
    const recs = current(ctx, kind);
    if (!recs.length) return { value: null, missing: missing };
    const value = recs.reduce(function (a, r) { return a + r.value; }, 0) / recs.length;
    return { value: value, evidenceIds: recs.map(function (r) { return r.id; }), explanation: recs.map(function (r) { return r.claim; }).join('; ') + '.' };
  };
}

/** Newest record of the given kinds by observation time (unknown time loses to any date). */
function newest(records) {
  return records.slice().sort(function (a, b) {
    const x = a.observedAt ? Date.parse(a.observedAt) : -Infinity;
    const y = b.observedAt ? Date.parse(b.observedAt) : -Infinity;
    return y - x || (a.id < b.id ? -1 : 1);
  })[0];
}

/** Recency of the newest dated sign of life, as the freshness of that record (100 = today). */
function recencyOfActivity(missing) {
  return function (ctx) {
    const dated = ctx.ofKind('activity').filter(function (r) { return r.observedAt; });
    if (!dated.length) return { value: null, missing: missing };
    const rec = newest(dated);
    return { value: 100 * (ev.isStale(rec, ctx.now) ? 0 : ev.freshness(rec, ctx.now)), evidenceIds: [rec.id], explanation: 'Newest dated activity is ' + Math.round(ev.ageDays(rec, ctx.now)) + ' day(s) old (' + rec.claim + ').' };
  };
}

/**
 * Breadth: how many independent source families currently show it. One family
 * counts as one, however many of its items there are. `kinds` are the evidence
 * kinds that count as showing it; the map turns a family count into a value.
 */
function familyBreadth(kinds, valueByCount, missing) {
  return function (ctx) {
    const best = new Map();
    kinds.forEach(function (kind) {
      ctx.ofKind(kind).filter(function (r) { return !ev.isStale(r, ctx.now) && r.provenance.family !== 'sample' && r.class !== 'assumption'; })
        .forEach(function (r) { if (!best.has(r.provenance.family)) best.set(r.provenance.family, r); });
    });
    if (!best.size) return { value: null, missing: missing };
    const n = best.size;
    return {
      value: valueByCount[Math.min(3, n)], evidenceIds: Array.from(best.values()).map(function (r) { return r.id; }),
      explanation: n + ' independent source ' + (n === 1 ? 'family' : 'families') + ' (' + Array.from(best.keys()).sort().join(', ') + '). Several items from one family count once.'
    };
  };
}

function alwaysUnknown(reason) {
  return function () { return { value: null, missing: reason }; };
}

/** Status for the radar scorers, from one shared rule so the three methodologies stay comparable. */
function classifyByCoverage(result, ctx, t, extra) {
  const rel = ctx.relevance.label;
  if (extra && extra.before) {
    const early = extra.before(result, ctx);
    if (early) return early;
  }
  if (result.familyCount === 0) {
    const seen = ctx.observedFamilies.filter(function (f) { return f !== 'radar-rules'; });
    return {
      status: 'insufficient_evidence',
      reasons: [seen.length
        ? 'Seen via ' + seen.join(', ') + ', but nothing that source reports (growth, adoption, discussion, votes) can be measured by this methodology, so there is nothing to score.'
        : 'No current evidence from any source family (everything seen is stale or missing).']
    };
  }
  if (result.coverage >= t.corroboratedCoverage && result.familyCount >= t.corroboratedFamilies) {
    return { status: 'corroborated', reasons: [result.familyCount + ' independent source families agree and ' + Math.round(result.coverage * 100) + '% of the methodology is evidenced. The missing dimensions are still unverified. This is not a validated opportunity.'] };
  }
  if (result.coverage >= t.earlySignalCoverage) {
    return { status: 'early_signal', reasons: ['Evidence from ' + result.familyCount + ' source family. Not independently corroborated; the missing dimensions are unverified.'] };
  }
  return { status: 'insufficient_evidence', reasons: ['Only ' + Math.round(result.coverage * 100) + '% of the methodology is supported by evidence' + (rel ? ' (relevance: ' + rel + ')' : '') + '.'] };
}

module.exports = { current, meanOfKind, newest, recencyOfActivity, familyBreadth, alwaysUnknown, classifyByCoverage };
