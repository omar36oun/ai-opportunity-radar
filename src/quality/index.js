'use strict';
/**
 * Quality gate: decides which items belong in the main view and which go to the review list.
 *
 * The radar used to show everything it had ever collected, ordered by evidence. An old article that the
 * radar saw again today looked brand new, and a headline with nothing behind it looked as important as a
 * well-described launch. This module keeps four different dates apart and gives every item a tier:
 *
 *   main    shown in the main view
 *   review  kept, counted, and shown only when the reader asks for the review list, with the reasons
 *
 * Dates (never invented; unknown stays null):
 *   publishedAt   when the SOURCE says the thing was published or created
 *   firstSeenAt   when the radar first saw it
 *   lastSeenAt    when the radar last collected it (a refresh that found it again)
 *   lastCheckedAt when the radar last tested that the source link still works (null until it has)
 *
 * It only reads. It never changes an item, a score or a status: an item in the review list is exactly as
 * scored as before, it is just not offered as a finished opportunity.
 */
const registry = require('../collectors/registry');

const DAY = 86400000;

/** How old (days since publication) an item may be and still count as "recent" for its category. */
const FRESH_DAYS = Object.freeze({ product: 21, 'ai-tech': 60, business: 120, 'market-trend': null });

/** Review reasons, in the order they are reported. The screen translates each code. */
const REASONS = Object.freeze([
  'sample-data', 'irrelevant', 'dead-link', 'not-a-product', 'how-to', 'news', 'ad', 'evergreen', 'outdated-year', 'stale', 'undated-old', 'thin', 'comment-only', 'duplicate'
]);

const EVERGREEN = [
  /\b(?:best|top)\b[^.]{0,60}\b(?:of|in|for)\s+20\d\d\b/i,
  /^\s*(?:the\s+)?\d{1,3}\+?\s+(?:best|top|viral|hottest|trending|amazing|useful|gadgets?|gifts?|products?|ideas?|finds)\b/i,
  /\b(?:guide|ideas to sell|how to find|how to choose|buying guide)\b/i,
  /\b(?:best|top)\b[^.]{0,80}\(20\d\d\)/i,
  /\b(?:gift ideas|gift guide|wishlist)\b/i,
  // Comparison articles ("X vs. Y", "A and B, compared") are guides, not one product on offer.
  /\s(?:vs\.?|versus)\s/i,
  /\bcompared\b/i,
  // "I found 61 gifts", "I tested 105 products", "23 shockingly cool FSA-eligible gifts": personal lists, not one product.
  /^\s*I\s+(?:found|tested|tried|reviewed|ranked)\s+\d+/i,
  /\b\d{1,3}\+?\s+(?:[\w/'’-]+\s+){0,4}(?:gifts?|ideas)\b/i
];

// Troubleshooting and how-to articles, news about a company or a safety problem, and promotional posts: none of them is
// a product someone could sell. Product category only (the same words can be a real need in the business category).
const HOW_TO = [/^\s*(?:how|why|what|when|should|can|could|do|does|is|are)\b/i, /\b(?:how to|won'?t (?:open|start|work)|not working|troubleshoot\w*|step[- ]by[- ]step)\b/i];
const NEWS = [/\b(?:lawsuit|sues?|sued|backlash|recall(?:s|ed)?|investigat\w+|probe[sd]?|fined|banned|layoffs?|acquires?|acquisition|antitrust|privacy|fingerprint\w*|breach|hack(?:ed|ers?)?|FDA|FTC)\b/i];
const AD = [/\b(?:sponsored|advertis\w*|partner content|paid (?:post|partnership)|promoted)\b/i];

function ms(v) {
  const t = typeof v === 'number' ? v : Date.parse(v);
  return Number.isFinite(t) ? t : null;
}
const iso = (t) => (t === null ? null : new Date(t).toISOString());

/** Does this product link go to a shop's search page (a keyword, not a product)? */
function isSearchPage(url) {
  try {
    const u = new URL(url);
    const h = u.hostname.replace(/^www\./, '');
    if (/(^|\.)(aliexpress|alibaba)\.com$/.test(h)) return /\/w\/wholesale-|\/trade\/search|\/wholesale/i.test(u.pathname + u.search);
    return /(^|\.)(amazon|ebay)\./.test(h) && /\/s(\?|\/)|\/sch\//.test(u.pathname + u.search);
  } catch (e) { return false; }
}

/** True when the publication date of a signal is a real publication date for its source (not "when we asked"). */
function isPublicationDate(signal) {
  const meta = registry.byId(signal.collectorId) || registry.byAdapterName(signal.source);
  const basis = (meta && meta.observedAtBasis) || 'publication';
  return basis === 'publication';
}

/** The earliest date at which the source itself says the item exists, or null. */
function publishedAtOf(item, signals) {
  const found = [];
  (signals || []).forEach(function (s) {
    if (!s) return;
    const created = ms(s.facts && s.facts.createdAt);
    const observed = ms(s.observedAt);
    if (created !== null) found.push(created);
    else if (observed !== null && isPublicationDate(s)) found.push(observed);
  });
  if (!found.length && ms(item && item.publishedAt) !== null) found.push(ms(item.publishedAt));
  return found.length ? Math.min.apply(null, found) : null;
}

function titleOf(item) { return String((item && (item.title || item.titleEn)) || ''); }

/**
 * @param {object} item     a stored radar entity or product
 * @param {{category:string, signals?:object[], level?:string, assessment?:object, nowMs:number, duplicateOf?:string|null}} o
 *   category   'product' | 'ai-tech' | 'business' | 'market-trend'
 *   signals    the item's signals / product sources
 *   level      the "In a nutshell" source level: 'described' | 'headline' | 'facts' | 'bare'
 * @returns {{tier:'main'|'review', reasons:string[], dates:object, ageDays:(number|null), freshnessDays:(number|null)}}
 */
function assess(item, o) {
  const now = o.nowMs;
  const category = o.category;
  const signals = o.signals || [];
  const windowDays = Object.prototype.hasOwnProperty.call(FRESH_DAYS, category) ? FRESH_DAYS[category] : null;
  const published = publishedAtOf(item, signals);
  const firstSeen = ms(item.firstSeen);
  const lastSeen = ms(item.lastSeen);
  const checked = ms(item.linkCheck && item.linkCheck.at);
  const ageDays = published === null ? null : Math.max(0, (now - published) / DAY);
  const reasons = [];
  const title = titleOf(item);
  const add = (r) => { if (!reasons.includes(r)) reasons.push(r); };

  if (item.sample === true) add('sample-data');
  if (o.assessment && o.assessment.status === 'irrelevant') add('irrelevant');
  if (item.linkCheck && item.linkCheck.ok === false && item.linkCheck.permanent === true) add('dead-link');

  if (category === 'product') {
    if (isSearchPage(item.canonicalUrl || item.url)) add('not-a-product');
    if (HOW_TO.some((re) => re.test(title))) add('how-to');
    if (NEWS.some((re) => re.test(title))) add('news');
    if (AD.some((re) => re.test(title))) add('ad');
    if (EVERGREEN.some((re) => re.test(title))) add('evergreen');
    const years = (title.match(/\b(20\d\d)\b/g) || []).map(Number);
    const thisYear = new Date(now).getUTCFullYear();
    if (years.length && Math.max.apply(null, years) < thisYear) add('outdated-year');
  }

  if (windowDays !== null) {
    if (ageDays !== null && ageDays > windowDays) add('stale');
    // No publication date: the radar cannot show it is recent, and seeing it again is not publication.
    if (ageDays === null && firstSeen !== null && (now - firstSeen) / DAY > windowDays) add('undated-old');
  }

  // Nothing the source wrote about it beyond a headline or a name: not enough to explain what it is.
  // (A trend topic is a time series: its description, the Wikipedia introduction, is fetched when it is opened.)
  if (o.level && o.level !== 'described' && o.level !== 'facts' && category !== 'market-trend') add('thin');
  // One person's comment is chatter, not a market need, unless something else (a story, an issue, another source) backs it.
  if (category === 'business' && signals.length > 0 && signals.every(function (s) { return s && s.facts && s.facts.commentHit === true; })) add('comment-only');
  if (o.duplicateOf) add('duplicate');

  return {
    tier: reasons.length ? 'review' : 'main',
    reasons: REASONS.filter((r) => reasons.includes(r)),
    ageDays: ageDays === null ? null : Math.round(ageDays * 10) / 10,
    freshnessDays: windowDays,
    dates: { publishedAt: iso(published), firstSeenAt: iso(firstSeen), lastSeenAt: iso(lastSeen), lastCheckedAt: iso(checked) }
  };
}

/** Normalised words of a title, for finding the same story reported by two sources. */
function titleKey(title) {
  return String(title || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 2).sort().join(' ');
}

function similar(a, b) {
  const x = new Set(a.split(' ').filter(Boolean));
  const y = new Set(b.split(' ').filter(Boolean));
  if (x.size < 4 || y.size < 4) return a === b && a !== '';
  let both = 0;
  x.forEach((w) => { if (y.has(w)) both++; });
  return both / Math.min(x.size, y.size) >= 0.8;
}

/**
 * Which items repeat an earlier one? The first of each group (the one with the earliest first sighting, then
 * the smaller id) stays; the others point at it. Same link, or the same headline words (80%), counts as the same.
 * @param {{id:string, title:string, url:(string|null), firstSeen:(string|null)}[]} list
 * @returns {Map<string,string>} duplicate id -> id it repeats
 */
function findDuplicates(list) {
  const sorted = list.slice().sort((a, b) => (ms(a.firstSeen) || 0) - (ms(b.firstSeen) || 0) || (a.id < b.id ? -1 : 1));
  const keepers = [];
  const out = new Map();
  sorted.forEach(function (it) {
    const key = titleKey(it.title);
    const hit = keepers.find((k) => (it.url && k.urls.has(it.url)) || similar(key, k.key));
    if (hit) { out.set(it.id, hit.id); if (it.url) hit.urls.add(it.url); }   // a repeat's link also points at the first sighting
    else keepers.push({ id: it.id, urls: new Set(it.url ? [it.url] : []), key: key });
  });
  return out;
}

module.exports = { assess, findDuplicates, titleKey, isSearchPage, publishedAtOf, FRESH_DAYS, REASONS, EVERGREEN };
