'use strict';
/**
 * The signal contract for radar collectors, enforced in one place.
 *
 * A collector never builds a raw object by hand: it calls makeSignal(), which
 * sanitises every text field, keeps only http(s) links and finite numbers, caps
 * list sizes and stamps the collector's registry metadata. That is what lets the
 * rest of the pipeline trust any signal regardless of which source produced it.
 *
 * Shape:
 *   collectorId, family, source          who produced it (from the registry)
 *   category   'ai-tech' | 'business' | 'market-trend' | 'product'
 *   kind       what the item is: repo, model, space, package, story, launch,
 *              pain-point, topic-series ...
 *   identity   typed keys such as "github:owner/repo" used to merge duplicates
 *   title, text, url, tags
 *   metrics    numbers the source reported (stars, points, views ...)
 *   facts      verifiable attributes (created date, licence, language ...)
 *   observedAt when the event or publication happened (or null if unknown)
 *   retrievedAt when we fetched it
 */
const { sanitizeText, safeHttpUrl } = require('../util/text');

const CATEGORIES = Object.freeze(['ai-tech', 'business', 'market-trend', 'product']);
const MAX_TAGS = 12;
const MAX_IDENTITY = 6;

/** Decode numeric/hex/named entities and strip markup: for text that arrives as HTML. */
function htmlToText(value, maxLen) {
  const decoded = String(value == null ? '' : value)
    .replace(/<\/?(?:p|br|li|div)[^>]*>/gi, ' ')
    .replace(/&#x([0-9a-f]+);/gi, function (m, h) { return safeCodePoint(parseInt(h, 16)); })
    .replace(/&#(\d+);/g, function (m, d) { return safeCodePoint(parseInt(d, 10)); })
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&');
  return sanitizeText(decoded, maxLen);
}

function safeCodePoint(n) {
  return n > 31 && n < 0x110000 && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : ' ';
}

/** ISO string or null. Unknown stays unknown: no fallback date is ever invented. */
function isoOrNull(value) {
  if (value === undefined || value === null || value === '') return null;
  const t = typeof value === 'number' ? value : Date.parse(value);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

function cleanNumbers(obj) {
  const out = {};
  Object.keys(obj || {}).slice(0, 20).forEach(function (k) {
    const v = obj[k];
    if (typeof v === 'number' && Number.isFinite(v)) out[k.slice(0, 40)] = v;
  });
  return out;
}

/** Facts may hold short strings, booleans, finite numbers and number arrays (weekly series). */
function cleanFacts(obj) {
  const out = {};
  Object.keys(obj || {}).slice(0, 20).forEach(function (k) {
    const v = obj[k];
    const key = k.slice(0, 40);
    if (typeof v === 'string') { const s = sanitizeText(v, 200); if (s) out[key] = s; }
    else if (typeof v === 'boolean') out[key] = v;
    else if (typeof v === 'number' && Number.isFinite(v)) out[key] = v;
    else if (Array.isArray(v) && v.length <= 60 && v.every(function (n) { return typeof n === 'number' && Number.isFinite(n); })) out[key] = v.slice();
  });
  return out;
}

/**
 * @param {object} meta   registry entry of the producing collector
 * @param {object} f      fields from the collector
 * @param {string} nowIso retrieval time
 * @returns {object|null} the signal, or null when it has no usable title
 */
function makeSignal(meta, f, nowIso) {
  const title = sanitizeText(f.title, 240);
  if (!title) return null;
  const category = CATEGORIES.includes(f.category) ? f.category : meta.categories[0];
  return {
    collectorId: meta.id,
    family: meta.family,
    source: meta.sourceLabel,
    category: category,
    kind: sanitizeText(f.kind, 30) || 'item',
    identity: (f.identity || []).map(function (k) { return String(k).toLowerCase().slice(0, 200); }).filter(Boolean).slice(0, MAX_IDENTITY),
    title: title,
    text: f.text ? sanitizeText(f.text, 500) : '',
    url: safeHttpUrl(f.url) || null,
    tags: (f.tags || []).map(function (t) { return sanitizeText(t, 40).toLowerCase(); }).filter(Boolean).slice(0, MAX_TAGS),
    metrics: cleanNumbers(f.metrics),
    facts: cleanFacts(f.facts),
    observedAt: isoOrNull(f.observedAt),
    retrievedAt: nowIso
  };
}

module.exports = { makeSignal, htmlToText, isoOrNull, CATEGORIES };
