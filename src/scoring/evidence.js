'use strict';
/**
 * Evidence records.
 *
 * Every claim the scoring framework relies on is an Evidence record with a
 * class, provenance, two timestamps and stated limitations. A record that
 * claims to be observed but cannot say by whom or when is rejected: an
 * unsupported claim must not be able to enter a score.
 *
 * Classes (see docs/SCORING.md):
 *   fact        directly verifiable record from the authoritative source
 *   measurement a dated quantity or observation reported by a collector
 *   estimate    derived by a documented formula from other evidence
 *   inference   heuristic or model classification; the quote/method is kept
 *   assumption  a default or guess; never backs a score on its own
 */
const crypto = require('crypto');

const CLASSES = Object.freeze(['fact', 'measurement', 'estimate', 'inference', 'assumption']);

/** How much each class contributes to confidence. An assumption contributes nothing. */
const CLASS_QUALITY = Object.freeze({ fact: 1, measurement: 0.9, estimate: 0.5, inference: 0.4, assumption: 0 });

/** Freshness half-life per class, in days. Evidence older than STALE_AFTER_HALF_LIVES half-lives is stale. */
const HALF_LIFE_DAYS = Object.freeze({ fact: 90, measurement: 14, estimate: 30, inference: 30, assumption: 365 });
const STALE_AFTER_HALF_LIVES = 6;

/** Freshness factor used when the observation time is unknown. A penalty, not a favourable default. */
const UNKNOWN_AGE_FRESHNESS = 0.5;

const RELIABILITY = Object.freeze(['A', 'B', 'C', 'D']);
const ENTERED_BY = Object.freeze(['collector', 'user', 'model', 'system']);
const DAY_MS = 86400000;

class EvidenceError extends Error {
  constructor(message) {
    super(message);
    this.name = 'EvidenceError';
  }
}

function isoOrNull(value) {
  if (value === undefined || value === null || value === '') return null;
  const t = Date.parse(value);
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined; // undefined = present but invalid
}

function clean(value, max) {
  return String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max || 500);
}

/**
 * Validate and normalise an evidence record. Returns a frozen object.
 * @throws {EvidenceError} when the record would be an unsupported claim.
 */
function createEvidence(input) {
  const e = input || {};
  if (!CLASSES.includes(e.class)) throw new EvidenceError('Unknown evidence class: ' + e.class);
  const claim = clean(e.claim, 400);
  if (!claim) throw new EvidenceError('Evidence needs a claim');
  const prov = e.provenance || {};
  const family = clean(prov.family, 60);
  const method = clean(prov.method, 80);
  if (!family) throw new EvidenceError('Evidence needs a source family');
  if (!method) throw new EvidenceError('Evidence needs a method');

  const observedAt = isoOrNull(e.observedAt);
  const retrievedAt = isoOrNull(e.retrievedAt);
  if (observedAt === undefined || retrievedAt === undefined) throw new EvidenceError('Invalid timestamp in evidence: ' + claim);
  const limitations = Array.isArray(e.limitations) ? e.limitations.map(function (l) { return clean(l, 300); }).filter(Boolean) : null;
  if (!limitations) throw new EvidenceError('Evidence needs a limitations array (it may be empty only for facts)');

  if (e.class === 'assumption') {
    if (limitations.length === 0) throw new EvidenceError('An assumption must state what it assumes (limitations)');
  } else {
    // Anything presented as observed, measured, estimated or inferred must be traceable.
    if (!retrievedAt) throw new EvidenceError('Non-assumption evidence needs retrievedAt: ' + claim);
    if (e.class !== 'fact' && limitations.length === 0) throw new EvidenceError(e.class + ' evidence must state its limitations: ' + claim);
  }

  const reliability = e.reliability === undefined ? 'D' : e.reliability;
  if (!RELIABILITY.includes(reliability)) throw new EvidenceError('Invalid reliability: ' + reliability);
  const enteredBy = e.enteredBy || 'collector';
  if (!ENTERED_BY.includes(enteredBy)) throw new EvidenceError('Invalid enteredBy: ' + enteredBy);
  const expiresAt = isoOrNull(e.expiresAt);
  if (expiresAt === undefined) throw new EvidenceError('Invalid expiresAt');

  const kind = clean(e.kind, 60) || 'general';
  const url = prov.url ? clean(prov.url, 500) : null;
  const id = 'ev-' + crypto.createHash('sha1')
    .update([e.class, kind, claim, family, url || '', observedAt || ''].join('|'))
    .digest('hex').slice(0, 12);

  return Object.freeze({
    id: id,
    class: e.class,
    kind: kind,
    claim: claim,
    value: e.value === undefined ? null : e.value,
    unit: e.unit ? clean(e.unit, 20) : null,
    quote: e.quote ? clean(e.quote, 300) : null,
    provenance: Object.freeze({
      collectorId: prov.collectorId ? clean(prov.collectorId, 80) : null,
      family: family,
      url: url,
      method: method
    }),
    observedAt: observedAt,
    retrievedAt: retrievedAt,
    reliability: reliability,
    limitations: Object.freeze(limitations),
    enteredBy: enteredBy,
    expiresAt: expiresAt
  });
}

/** Age in days of the observation, or null when the observation time is unknown. Never negative. */
function ageDays(evidence, now) {
  if (!evidence.observedAt) return null;
  return Math.max(0, (now - Date.parse(evidence.observedAt)) / DAY_MS);
}

/** 0..1. Unknown observation time is penalised (UNKNOWN_AGE_FRESHNESS), never rewarded. */
function freshness(evidence, now) {
  const age = ageDays(evidence, now);
  if (age === null) return UNKNOWN_AGE_FRESHNESS;
  return Math.pow(0.5, age / HALF_LIFE_DAYS[evidence.class]);
}

function isStale(evidence, now) {
  if (evidence.expiresAt && Date.parse(evidence.expiresAt) < now) return true;
  const age = ageDays(evidence, now);
  return age !== null && age > STALE_AFTER_HALF_LIVES * HALF_LIFE_DAYS[evidence.class];
}

/**
 * Collapse repeated statements of the same claim.
 * Two records with the same class, kind, source family, URL and claim are one piece of
 * evidence seen more than once. Only the most recent observation is kept (a record with an
 * unknown observation time loses to any dated one; remaining ties break on id), so repeating
 * a claim can never add weight, and an older repeat can never change the result.
 */
function contentKey(e) {
  return [e.class, e.kind, e.provenance.family, e.provenance.url || '', e.claim.toLowerCase()].join('|');
}
function dedupe(list) {
  const best = new Map();
  (list || []).forEach(function (e) {
    const k = contentKey(e);
    const cur = best.get(k);
    if (!cur) { best.set(k, e); return; }
    const a = cur.observedAt ? Date.parse(cur.observedAt) : -Infinity;
    const b = e.observedAt ? Date.parse(e.observedAt) : -Infinity;
    if (b > a || (b === a && e.id < cur.id)) best.set(k, e);
  });
  return Array.from(best.values()).sort(function (x, y) { return x.id < y.id ? -1 : x.id > y.id ? 1 : 0; });
}

/** Families of non-assumption evidence, ignoring the shipped-sample family. */
function independentFamilies(list) {
  return Array.from(new Set((list || [])
    .filter(function (e) { return e.class !== 'assumption' && e.provenance.family !== 'sample'; })
    .map(function (e) { return e.provenance.family; }))).sort();
}

module.exports = {
  CLASSES, CLASS_QUALITY, HALF_LIFE_DAYS, STALE_AFTER_HALF_LIVES, UNKNOWN_AGE_FRESHNESS,
  EvidenceError, createEvidence, ageDays, freshness, isStale, dedupe, independentFamilies
};
