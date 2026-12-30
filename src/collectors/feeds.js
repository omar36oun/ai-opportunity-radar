'use strict';
/**
 * Feed sources: public RSS/Atom feeds and two open JSON listings, each its own source family.
 *
 * Why these were added (2026-12-30 audit): the product side relied on four Google News searches (one index,
 * redirect links, headline only), so it returned the same few headlines and nothing it could explain. These feeds
 * give DIRECT links to the original article, the publisher's own publication date and a short description.
 *
 * Every entry says honestly what is known: the feeds are published for feed readers; their terms were not read
 * for commercial reuse, so each is personal-use only (commercialUse 'unverified') and is excluded when
 * RADAR_COMMERCIAL_MODE=1. Only the headline, the link, the date and a short description (at most 400 characters)
 * are kept, never the article body. A publisher is its own family: two different publishers agreeing is real
 * (if modest) corroboration, one publisher in two feeds is not.
 *
 * `relevant` limits a general news feed to items that look like what the category is about, so the radar does not
 * fill with unrelated headlines.
 */

const VERIFIED_ON = '2026-12-30';

const unverified = (termsUrl, notes) => ({ personalUse: 'unverified', commercialUse: 'unverified', termsUrl: termsUrl, notes: notes });
const FEED_NOTE = 'Public feed offered to feed readers. Terms not reviewed for commercial reuse. Only the headline, link, date and a short description are kept.';

/** Product feeds: new gadgets and products, with prices and launches where the publisher states them. */
const PRODUCT_FEEDS = Object.freeze([
  { id: 'feed-gadgetflow', label: 'Gadget Flow', family: 'gadgetflow', url: 'https://thegadgetflow.com/feed/', home: 'https://thegadgetflow.com/', relevant: null, lang: 'en', regions: ['global'] },
  { id: 'feed-yanko', label: 'Yanko Design', family: 'yankodesign', url: 'https://www.yankodesign.com/feed/', home: 'https://www.yankodesign.com/', relevant: null, lang: 'en', regions: ['global'] },
  { id: 'feed-engadget', label: 'Engadget', family: 'engadget', url: 'https://www.engadget.com/rss.xml', home: 'https://www.engadget.com/', relevant: 'product', lang: 'en', regions: ['global'] },
  { id: 'feed-gizmodo', label: 'Gizmodo', family: 'gizmodo', url: 'https://gizmodo.com/feed', home: 'https://gizmodo.com/', relevant: 'product', lang: 'en', regions: ['global'] },
  { id: 'feed-wired', label: 'WIRED', family: 'wired', url: 'https://www.wired.com/feed/rss', home: 'https://www.wired.com/', relevant: 'product', lang: 'en', regions: ['global'] }
]);

/** Radar feeds: AI and technology news and research, and Israeli technology and business news (Hebrew). */
const RADAR_FEEDS = Object.freeze([
  { id: 'feed-techcrunch', label: 'TechCrunch', family: 'techcrunch', url: 'https://techcrunch.com/feed/', home: 'https://techcrunch.com/', category: 'ai-tech', relevant: 'ai', lang: 'en', regions: ['global'] },
  { id: 'feed-verge', label: 'The Verge', family: 'theverge', url: 'https://www.theverge.com/rss/tech/index.xml', home: 'https://www.theverge.com/', category: 'ai-tech', relevant: 'ai', lang: 'en', regions: ['global'] },
  { id: 'feed-arstechnica', label: 'Ars Technica', family: 'arstechnica', url: 'https://arstechnica.com/feed/', home: 'https://arstechnica.com/', category: 'ai-tech', relevant: 'ai', lang: 'en', regions: ['global'] },
  { id: 'feed-hf-blog', label: 'Hugging Face blog', family: 'huggingface-blog', url: 'https://huggingface.co/blog/feed.xml', home: 'https://huggingface.co/blog', category: 'ai-tech', relevant: null, lang: 'en', regions: ['global'] },
  { id: 'feed-geektime', label: 'Geektime (Israel)', family: 'geektime', url: 'https://www.geektime.co.il/feed/', home: 'https://www.geektime.co.il/', category: 'business', relevant: 'startup', lang: 'he', regions: ['IL', 'middle-east'] },
  { id: 'feed-techtime', label: 'Techtime (Israel)', family: 'techtime', url: 'https://techtime.news/feed/', home: 'https://techtime.news/', category: 'business', relevant: 'ai', lang: 'en', regions: ['IL', 'middle-east'] },
  { id: 'feed-globes', label: 'Globes (Israel)', family: 'globes', url: 'https://www.globes.co.il/webservice/rss/rssfeeder.asmx/FeederNode?iID=2', home: 'https://www.globes.co.il/', category: 'business', relevant: 'startup', lang: 'he', regions: ['IL', 'middle-east'] }
]);

/** Words that make a general-news headline relevant to a category. Deliberately plain: a miss is cheaper than noise. */
const RELEVANCE = Object.freeze({
  product: /\b(?:gadget|device|robot|vacuum|heater|purifier|humidifier|speaker|headphones?|earbuds?|camera|smartwatch|watch|phone|laptop|tablet|charger|battery|drone|kit|appliance|wearable|e-?bike|scooter|projector|monitor|keyboard|launch(?:es|ed)?|unveil(?:s|ed)?|review|deal|price[sd]?|\$\d|£\d|€\d)\b/i,
  ai: /\b(?:ai|a\.i\.|llm|gpt|model|agent|agents|openai|anthropic|claude|gemini|deepseek|mistral|open[- ]source|machine learning|neural|chatbot|copilot|developer|api|sdk|startup|raises?|funding|launch(?:es|ed)?|robot|chip|gpu|inference)\b/i,
  startup: /(?:סטארט|הייטק|בינה מלאכותית|AI|מוצר|השקה|גיוס|טכנולוגי|חברת|יזם|סייבר|רובוט|אפליקציה)/i
});

function productCollector(f) {
  return {
    id: f.id, adapterName: f.label, sourceLabel: f.label, family: f.family, pipeline: 'product',
    categories: ['product'], kind: 'listing', reliability: 'C', observedAtBasis: 'publication', regions: f.regions,
    requiresKey: false, optionalKeyEnv: null, enabledByDefault: true,
    budget: { perMinute: 30, basis: 'self-imposed politeness limit' },
    license: unverified(f.home, FEED_NOTE), verifiedOn: VERIFIED_ON, feed: { url: f.url, relevant: f.relevant, lang: f.lang }
  };
}

function radarCollector(f) {
  return {
    id: f.id, adapterName: f.label, sourceLabel: f.label, family: f.family, pipeline: 'radar',
    categories: [f.category], kind: 'listing', reliability: 'C', observedAtBasis: 'publication', regions: f.regions,
    requiresKey: false, optionalKeyEnv: null, enabledByDefault: true,
    budget: { perMinute: 30, basis: 'self-imposed politeness limit' },
    license: unverified(f.home, FEED_NOTE), verifiedOn: VERIFIED_ON, feed: { url: f.url, relevant: f.relevant, lang: f.lang, category: f.category }
  };
}

/** The two open JSON listings (not feeds): Hugging Face daily papers and dev.to articles. */
const JSON_SOURCES = Object.freeze([
  {
    id: 'huggingface-papers', adapterName: 'Hugging Face daily papers', sourceLabel: 'Hugging Face daily papers', family: 'huggingface-papers', pipeline: 'radar',
    categories: ['ai-tech'], kind: 'listing', reliability: 'B', observedAtBasis: 'publication', regions: ['global'], requiresKey: false, optionalKeyEnv: null,
    enabledByDefault: true, budget: { perMinute: 20, basis: 'shares the polite Hugging Face limit' },
    license: unverified('https://huggingface.co/terms-of-service', 'Public listing of the research papers the community picked each day (title, abstract, date, upvotes). Terms not reviewed for commercial reuse.'), verifiedOn: VERIFIED_ON
  },
  {
    id: 'devto-top', adapterName: 'DEV Community top articles', sourceLabel: 'DEV Community', family: 'devto', pipeline: 'radar',
    categories: ['ai-tech', 'business'], kind: 'listing', reliability: 'C', observedAtBasis: 'publication', regions: ['global'], requiresKey: false, optionalKeyEnv: null,
    enabledByDefault: true, budget: { perMinute: 30, basis: 'self-imposed politeness limit (DEV documents no anonymous limit)' },
    license: unverified('https://dev.to/terms', 'Public API listing of the most-liked recent articles on AI. Terms not reviewed for commercial reuse.'), verifiedOn: VERIFIED_ON
  }
]);

module.exports = {
  PRODUCT_FEEDS, RADAR_FEEDS, JSON_SOURCES, RELEVANCE,
  PRODUCT_COLLECTORS: Object.freeze(PRODUCT_FEEDS.map(productCollector)),
  RADAR_COLLECTORS: Object.freeze(RADAR_FEEDS.map(radarCollector).concat(JSON_SOURCES)),
  FAMILY_LABELS: Object.freeze(Object.fromEntries(
    PRODUCT_FEEDS.concat(RADAR_FEEDS).map((f) => [f.family, { label: f.label, reliability: 'C' }])
      .concat([['huggingface-papers', { label: 'Hugging Face papers', reliability: 'B' }], ['devto', { label: 'DEV Community', reliability: 'C' }]])
  ))
};
