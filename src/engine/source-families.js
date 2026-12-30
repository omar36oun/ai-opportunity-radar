'use strict';
/**
 * Source families: the unit of independence for evidence.
 *
 * Two adapters that read the same underlying index are NOT independent
 * corroboration. All four "Google News" adapters are one family.
 * An unknown label maps to the single 'unclassified' family, so a source we
 * cannot classify never inflates the independent count.
 */
const registry = require('../collectors/registry');

const FEED_FAMILIES = require('../collectors/feeds').FAMILY_LABELS;

const FAMILIES = Object.freeze(Object.assign({}, FEED_FAMILIES, {
  'reddit': { label: 'Reddit', reliability: 'C' },
  'hacker-news': { label: 'Hacker News', reliability: 'B' },
  'google-autocomplete': { label: 'Google Autocomplete', reliability: 'B' },
  'google-news': { label: 'Google News (one search index)', reliability: 'D' },
  'github': { label: 'GitHub', reliability: 'B' },
  'huggingface': { label: 'Hugging Face', reliability: 'B' },
  'npm': { label: 'npm registry', reliability: 'B' },
  'lobsters': { label: 'Lobsters', reliability: 'C' },
  'producthunt': { label: 'Product Hunt', reliability: 'C' },
  'stackexchange': { label: 'Stack Exchange', reliability: 'B' },
  'wikipedia': { label: 'Wikipedia pageviews', reliability: 'A' },
  'sample': { label: 'Shipped sample data (illustrative)', reliability: 'D' },
  'unclassified': { label: 'Unclassified source', reliability: 'D' }
}));

/** Map any stored or live source label to a family id. Deterministic. */
function familyOfSource(label) {
  const text = String(label == null ? '' : label).trim();
  if (!text) return 'unclassified';
  const known = registry.bySourceLabel(text);
  if (known) return known.family;
  if (text.indexOf(registry.SAMPLE_SOURCE_LABEL_PREFIX) === 0) return 'sample';
  if (/^google news/i.test(text)) return 'google-news';
  if (/^reddit/i.test(text)) return 'reddit';
  if (/^hacker news/i.test(text)) return 'hacker-news';
  if (/^google buyer-intent/i.test(text)) return 'google-autocomplete';
  return 'unclassified';
}

function familyInfo(id) {
  return FAMILIES[id] || FAMILIES.unclassified;
}

module.exports = { FAMILIES, familyOfSource, familyInfo };
