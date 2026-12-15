'use strict';
/**
 * Derive evidence records from a stored product entity.
 *
 * Nothing here is written to the database: evidence is rebuilt on every read from
 * the stored sources, so freshness always reflects "now" and the stored data stays
 * the single source of truth. Observations (what a collector saw) are kept apart
 * from inferences (what we conclude from them) by evidence class.
 */
const { createEvidence } = require('./evidence');
const { assessRelevance, matchTerms } = require('./relevance');
const { familyInfo } = require('../engine/source-families');

const PAIN_TERMS = ['mold', 'mildew', 'damp', 'humidity', 'cold', 'freezing', 'frost', 'draft', 'leak', 'stain', 'clog', 'tangle', 'fog', 'energy bill', 'heating bill', 'save energy'];
const VISUAL_TERMS = ['led', 'light', 'lamp', 'projector', 'lantern', 'glow', 'lint', 'scraper', 'spray', 'foam', 'faucet', 'display'];
const RISK_TERMS = ['shoe', 'legging', 'dress', 'jean', 'glass', 'ceramic mug', 'liquid', 'cream', 'serum', 'fragile'];

const FAMILY_LIMITS = {
  'google-news': 'Google News is one search index: several matching items are still one source family.',
  'hacker-news': 'A developer-community audience: not representative of general consumers.',
  'google-autocomplete': 'Autocomplete suggestions show query phrasing, not search volume.',
  'reddit': 'Self-selected community; posts are not purchases.',
  'unclassified': 'The source could not be classified, so it counts as a single shared family.'
};

function isSample(entity) {
  return Boolean(entity.sample) || (Array.isArray(entity.sources) && entity.sources.length > 0 &&
    entity.sources.every(function (s) { return s.family === 'sample'; }));
}

function safe(fn) {
  try { return fn(); } catch (e) { return null; }
}

/**
 * @returns {{evidence:object[], relevance:object, skipped:string[], text:string, originFamily:string}}
 */
function deriveProductEvidence(entity) {
  const e = entity || {};
  const sources = Array.isArray(e.sources) ? e.sources : [];
  const skipped = [];
  const evidence = [];
  const sample = isSample(e);
  // The origin is the earliest-seen source (ties broken by family then url), so the result
  // does not depend on the order in which sources happen to be stored.
  const stamp = function (s) { return Date.parse(s.observedAt || s.retrievedAt || s.timestamp || '') || Infinity; };
  const origin = sources.slice().sort(function (a, b) {
    return stamp(a) - stamp(b) || String(a.family).localeCompare(String(b.family)) || String(a.url).localeCompare(String(b.url));
  })[0] || null;
  const originFamily = sample ? 'sample' : ((origin && origin.family) || 'unclassified');
  // English title only: problem/solution text on shipped samples is Arabic and the lexicon is English.
  const text = String(e.title || '');

  // 1) Observations: one measurement per source mention. A shipped sample is not an observation.
  if (sample) {
    const a = safe(function () {
      return createEvidence({
        class: 'assumption', kind: 'sample-entry',
        claim: 'Illustrative sample entry shipped with the app; no collector observed it.',
        provenance: { family: 'sample', method: 'seed-data' },
        limitations: ['Written by the project authors as an example. It says nothing about current demand.'],
        enteredBy: 'system', reliability: 'D'
      });
    });
    if (a) evidence.push(a);
  } else {
    sources.forEach(function (s, i) {
      const family = s.family || 'unclassified';
      const info = familyInfo(family);
      const rec = safe(function () {
        return createEvidence({
          class: 'measurement', kind: 'signal-mention',
          claim: 'Mentioned in ' + (s.source || info.label) + ': ' + (s.title || e.title || 'untitled'),
          provenance: { collectorId: s.collectorId, family: family, url: s.url, method: 'collector:' + (s.collectorId || 'legacy-stored') },
          observedAt: s.observedAt || null,
          retrievedAt: s.retrievedAt || s.timestamp || null,
          reliability: info.reliability,
          limitations: [
            'A mention of the topic, not proof of demand or of a buyer.',
            'Only the headline text was read; the linked page was not.',
            FAMILY_LIMITS[family] || 'Single-source mention.'
          ].concat(s.observedAt ? [] : ['The source did not give a publication time, so freshness is unknown.']),
          enteredBy: 'collector'
        });
      });
      if (rec) evidence.push(rec); else skipped.push('source #' + i + ' (' + (s.source || 'unknown') + '): missing retrieval time or invalid fields');
    });
  }

  // 2) Inference: is this text about a product at all?
  const relevance = assessRelevance(text, 'product');
  const retrievedAt = (origin && (origin.retrievedAt || origin.timestamp)) || null;
  const relEv = safe(function () {
    return createEvidence({
      class: 'inference', kind: 'relevance',
      claim: 'Relevance to the product category: ' + relevance.label + (relevance.matched.length ? ' (' + relevance.matched.slice(0, 4).join(', ') + ')' : ''),
      value: relevance.label, quote: text,
      provenance: { family: originFamily, url: origin && origin.url, method: 'relevance.lexicon.v1' },
      observedAt: (origin && origin.observedAt) || null,
      retrievedAt: retrievedAt,
      reliability: 'D',
      limitations: ['English word-list classification of the headline text. It can be wrong in both directions.'].concat(relevance.reasons),
      enteredBy: 'model'
    });
  });
  if (relEv) evidence.push(relEv);

  // 3) Inferences about the product itself, only when it is a relevant product text.
  if (relevance.label === 'relevant') {
    [['pain-driver', PAIN_TERMS, 'a recognisable problem or cost driver'],
      ['visual-demo', VISUAL_TERMS, 'something that shows clearly on video'],
      ['return-risk', RISK_TERMS, 'a size, fragility or liquid concern']].forEach(function (k) {
      const hits = matchTerms(text, k[1]);
      if (hits.length === 0) return; // absence of a keyword is not evidence of anything
      const rec = safe(function () {
        return createEvidence({
          class: 'inference', kind: k[0],
          claim: 'Text mentions ' + k[2] + ': ' + hits.slice(0, 4).join(', '),
          value: hits, quote: text,
          provenance: { family: originFamily, url: origin && origin.url, method: 'keyword.lexicon.v1' },
          observedAt: (origin && origin.observedAt) || null,
          retrievedAt: retrievedAt,
          reliability: 'D',
          limitations: ['Keyword match on the headline. It does not verify the claim.'],
          enteredBy: 'model'
        });
      });
      if (rec) evidence.push(rec);
    });
  }

  // 4) Price: a verified price is a measurement; anything else is an assumption and carries no weight.
  if (e.priceStatus === 'Verified' && typeof e.detectedPrice === 'number') {
    const rec = safe(function () {
      return createEvidence({
        class: 'measurement', kind: 'price',
        claim: 'Price observed on the supplier listing: ' + e.detectedPrice + ' ' + (e.currency || ''),
        value: e.detectedPrice, unit: e.currency || null,
        provenance: { family: 'supplier-listing', url: e.sourceUrl, method: 'enrich:json-ld/open-graph' },
        observedAt: e.lastSeen || null, retrievedAt: e.lastSeen || e.firstSeen || null,
        reliability: 'C', limitations: ['Listing price at one moment; excludes shipping, tax and discounts.'], enteredBy: 'collector'
      });
    });
    if (rec) evidence.push(rec);
  } else {
    const rec = safe(function () {
      return createEvidence({
        class: 'assumption', kind: 'price',
        claim: 'Cost and selling price are placeholders (' + (e.priceStatus || 'Unverified') + ').',
        provenance: { family: 'user-input', method: 'default-profit-inputs' },
        limitations: ['The profit calculator uses default shipping, ad cost and return rates that are not measured for this product.'],
        enteredBy: 'system'
      });
    });
    if (rec) evidence.push(rec);
  }

  return { evidence: evidence, relevance: relevance, skipped: skipped, text: text, originFamily: originFamily, sample: sample };
}

module.exports = { deriveProductEvidence, isSample, PAIN_TERMS, VISUAL_TERMS, RISK_TERMS };
