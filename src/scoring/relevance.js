'use strict';
/**
 * Relevance assessment: "is this text a signal about a thing in the category
 * being scored?" It runs BEFORE any scoring, because a headline that is not
 * about a product must never be able to earn a product score.
 *
 * Differences from the legacy substring heuristics (product.v1):
 *  - whole-word matching on stemmed tokens ("scheduled" no longer contains "led");
 *  - an explicit "unknown" result for text we cannot judge (non-Latin script,
 *    too short), never a favourable default;
 *  - listicles / guides are recognised as articles, not as products;
 *  - text that belongs to another category is reported as such.
 *
 * The lexicons are English-only and deliberately small and inspectable.
 * Arabic and other languages return "unknown" until a lexicon is added.
 */

const CATEGORIES = Object.freeze(['product', 'ai-tech', 'business']);

// Concrete physical-product nouns. A match here is the strongest relevance cue.
const PRODUCT_NOUNS = [
  'dehumidifier', 'humidifier', 'heater', 'lamp', 'projector', 'faucet', 'shaver', 'trimmer', 'charger',
  'earbud', 'headphone', 'scraper', 'diffuser', 'kettle', 'blender', 'mug', 'bottle', 'tumbler', 'backpack',
  'shelf', 'remover', 'doorbell', 'cooler', 'massager', 'blanket', 'sock', 'glove', 'vest', 'jacket', 'slipper',
  'cushion', 'pillow', 'bulb', 'lantern', 'flashlight', 'thermometer', 'timer', 'dispenser', 'sprayer', 'sealer',
  'colander', 'strainer', 'stopper', 'defogger', 'applicator', 'adapter', 'tripod', 'power bank', 'light strip',
  'night light', 'desk lamp', 'phone case', 'car mount', 'door stopper', 'lint remover', 'air purifier',
  'water bottle', 'lunch box', 'cutting board', 'storage box', 'cable organizer', 'desk organizer',
  'drawer organizer', 'closet organizer', 'storage bag', 'sleep mask', 'grooming glove', 'tree light', 'led light', 'string light', 'extension cord'
];
// Words that also mean something else in news text (fan, mount, wallet, cable...). On their own they are
// not enough: they count only together with another noun or a product attribute.
const AMBIGUOUS_NOUNS = [
  'fan', 'stand', 'mount', 'mat', 'roller', 'brush', 'holder', 'strip', 'plug', 'hook', 'rack', 'case', 'camera',
  'sensor', 'cable', 'speaker', 'vacuum', 'wallet'
];
// Generic words that show commerce context but do not name a product by themselves.
const GENERIC_PRODUCT_WORDS = ['gadget', 'gizmo', 'device', 'accessory', 'appliance', 'tool', 'kit', 'set', 'product'];
// Attributes that support (never establish) product relevance.
const PRODUCT_ATTRIBUTES = [
  'rechargeable', 'portable', 'wireless', 'compact', 'foldable', 'waterproof', 'magnetic', 'silicone', 'usb',
  'usb-c', 'smart', 'electric', 'heated', 'auto shut-off', 'mini', 'led', 'cordless', 'handheld', 'adjustable',
  'reusable', 'leakproof', 'bluetooth', 'insulated', 'stainless'
];
// Commerce-intent cues.
const COMMERCE_CUES = ['buy', 'dropship', 'dropshipping', 'aliexpress', 'amazon', 'shopify', 'temu', 'tiktok made me buy'];

// Article / listicle patterns. A match means "this is writing about products", not a product.
const ARTICLE_PATTERNS = [
  /^\s*(?:the\s+)?(?:top|best)\s+\d+\b/i,
  /^\s*\d+\s+(?:best|top|amazing|cool|useful|things|ways|tiktok|finds?|gadgets?|products?|tools?)\b/i,
  /\b(?:top|best)\s+\d+\b/i,
  /\bhow to\b/i,
  /\bbuyer'?s guide\b/i,
  /\bgift guide\b/i,
  /\bguide to\b/i,
  /\b(?:tested and ranked|ranked)\b/i,
  /\bexpert picks?\b/i,
  /\bour favou?rites?\b/i,
  /\bbest sellers?\b/i,
  /\bworth (?:it|your money)\b/i,
  /\bwhat to buy\b/i,
  /\bwhat shoppers are buying\b/i,
  /\b(?:vs\.?|versus)\b/i,
  /^\s*(?:the\s+)?(?:best|top|ultimate|hottest)\s+[a-z]/i,
  /\bwhich\b.*\b(?:best|better|should|right|one|needs?|to (?:buy|choose))\b/i,
  /\b(?:complete|ultimate|beginner'?s?|\d{4})\s+guide\b/i,
  /\b\d{1,3}\+?\s+(?:[a-z']+\s+){0,2}(?:gifts?|gadgets?|products?|ideas?|tools?|items?|finds?|tips?|hacks?|reasons?|trends?|picks?|things?|ways?|deals?)\b/i
];

// Cues for other categories. Used only to say "this belongs elsewhere".
const AI_TECH_CUES = ['open-source', 'open source', 'language model', 'llm', 'saas', 'api', 'sdk', 'framework', 'library', 'developer', 'startup', 'ai agent', 'machine learning', 'code hosting', 'software'];
const BUSINESS_CUES = ['b2b', 'founders', 'invoicing', 'business model', 'market gap', 'underserved', 'remote work', 'freelancers', 'small business', 'pricing page', 'subscription'];

function stem(word) {
  let w = String(word);
  if (w.length > 4 && /ies$/.test(w)) return w.slice(0, -3) + 'y';
  if (w.length > 4 && /(?:ss|x|z|ch|sh)es$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && /s$/.test(w) && !/(?:ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
}

function tokenize(text) {
  return (String(text == null ? '' : text).toLowerCase().match(/[a-z0-9]+(?:[-'][a-z0-9]+)*/g) || []).map(stem);
}

function phraseKey(phrase) {
  return tokenize(phrase).join(' ');
}

function lexicon(list) {
  return Array.from(new Set(list.map(phraseKey).filter(Boolean)));
}

const LEX = {
  nouns: lexicon(PRODUCT_NOUNS),
  ambiguous: lexicon(AMBIGUOUS_NOUNS),
  generic: lexicon(GENERIC_PRODUCT_WORDS),
  attributes: lexicon(PRODUCT_ATTRIBUTES),
  commerce: lexicon(COMMERCE_CUES),
  aiTech: lexicon(AI_TECH_CUES),
  business: lexicon(BUSINESS_CUES)
};

/** Whole-token / whole-phrase matches of a lexicon inside a stemmed token stream. */
function matches(tokens, terms) {
  const hay = ' ' + tokens.join(' ') + ' ';
  return terms.filter(function (t) { return hay.indexOf(' ' + t + ' ') !== -1; });
}

function isMostlyLatin(text) {
  const letters = String(text || '').match(/\p{L}/gu) || [];
  if (letters.length === 0) return false;
  const latin = letters.filter(function (c) { return /[A-Za-z]/.test(c); }).length;
  return latin / letters.length >= 0.7;
}

function articleSignals(text) {
  return ARTICLE_PATTERNS.filter(function (re) { return re.test(String(text || '')); }).length;
}

/**
 * @param {string} text  title (plus problem/solution when available)
 * @param {string} [category='product']
 * @returns {{category:string, label:'relevant'|'weak'|'irrelevant'|'article'|'off_category'|'unknown',
 *            score:(number|null), matched:string[], reasons:string[], method:string}}
 */
function assessRelevance(text, category) {
  const cat = CATEGORIES.includes(category) ? category : 'product';
  const base = { category: cat, method: 'lexicon.v1', matched: [], reasons: [] };
  const raw = String(text == null ? '' : text).trim();

  if (cat !== 'product') {
    return Object.assign(base, { label: 'unknown', score: null, reasons: ['No relevance lexicon exists for category "' + cat + '" yet.'] });
  }
  const tokens = tokenize(raw);
  if (tokens.length < 3) {
    return Object.assign(base, { label: 'unknown', score: null, reasons: ['Text too short to judge relevance.'] });
  }
  if (!isMostlyLatin(raw)) {
    return Object.assign(base, { label: 'unknown', score: null, reasons: ['Relevance is only assessed for English text; this text is not mostly Latin script.'] });
  }

  const strongNouns = matches(tokens, LEX.nouns);
  const ambiguous = matches(tokens, LEX.ambiguous).filter(function (a) { return strongNouns.every(function (n) { return n.indexOf(a) === -1; }); });
  const generic = matches(tokens, LEX.generic);
  const attrs = matches(tokens, LEX.attributes);
  const commerce = matches(tokens, LEX.commerce);
  const aiTech = matches(tokens, LEX.aiTech);
  const business = matches(tokens, LEX.business);
  const article = articleSignals(raw);
  // An ambiguous noun counts as a product noun only with corroborating wording in the same text.
  const ambiguousCounts = ambiguous.length > 0 && (attrs.length > 0 || strongNouns.length > 0 || ambiguous.length > 1);
  const nouns = strongNouns.concat(ambiguousCounts ? ambiguous : []);
  const matched = nouns.concat(generic, attrs, commerce, ambiguousCounts ? [] : ambiguous);

  // Another category's language and no product noun: it belongs elsewhere.
  if (nouns.length === 0 && (aiTech.length > 0 || business.length > 0)) {
    return Object.assign(base, {
      label: 'off_category', score: null, matched: aiTech.concat(business),
      reasons: ['Reads as ' + (aiTech.length ? 'an AI/technology' : 'a business') + ' topic, not a physical product. It is not scored by a product methodology.']
    });
  }

  if (article > 0) {
    return Object.assign(base, {
      label: 'article', score: nouns.length > 0 ? 35 : 15, matched: matched,
      reasons: ['Looks like a guide, ranking or listicle about products, not one specific product. It can be market context but is not a product candidate.']
    });
  }

  if (nouns.length > 0) {
    // Concrete noun: relevant. Supporting cues raise the number a little, capped well below certainty.
    const score = Math.min(90, 60 + 10 * Math.min(nouns.length, 2) + 5 * Math.min(attrs.length, 2));
    return Object.assign(base, {
      label: 'relevant', score: score, matched: matched,
      reasons: ['Names a concrete product type: ' + nouns.slice(0, 3).join(', ') + '.']
    });
  }

  if (generic.length > 0 || commerce.length > 0 || attrs.length >= 2 || ambiguous.length > 0) {
    return Object.assign(base, {
      label: 'weak', score: 30, matched: matched,
      reasons: ['Shows commerce or product-style wording (or an ambiguous noun) but names no concrete product type.']
    });
  }

  return Object.assign(base, {
    label: 'irrelevant', score: 0, matched: [],
    reasons: ['No product noun, product attribute or commerce cue found.']
  });
}

/** Whole-word / whole-phrase matches of arbitrary terms in text (same stemming as the lexicons). */
function matchTerms(text, terms) {
  return matches(tokenize(text), lexicon(terms));
}

module.exports = { CATEGORIES, assessRelevance, matchTerms, tokenize, stem };
