'use strict';
/**
 * The introduction of a trend topic, for the "In a nutshell" block.
 *
 * A trend entry is a Wikipedia article whose readership the radar follows. The collector stores its page-view
 * counts and nothing about what the article IS, so there is no source-written description to summarise.
 * Wikipedia itself has one: the first paragraph of the article, served as a "page summary". It is fetched here,
 * only when someone OPENS such a topic (never while refreshing), asked for once per topic and edition, and kept
 * for 30 days in the summary cache.
 *
 *   endpoint  https://{en|ar}.wikipedia.org/api/rest_v1/page/summary/{Title}      no key, public
 *   licence   Wikipedia text is CC BY-SA 4.0: it is shown with its origin ("Wikipedia (en)") and a link to the
 *             article, and is never stored with the opportunity or used by a scorer.
 *   limits    its own request budget (30 a minute), separate from the page-view collector's.
 *   client    the SSRF-safe client, so only public addresses are ever contacted; descriptive User-Agent.
 *
 * What comes back is untrusted text like any other source text: it only ever reaches the model between the
 * data markers (see prompt.js) and is checked again on the way out.
 */
const { createHttp } = require('../radar/http');
const { createBudgets } = require('../radar/budget');

const LANGS = Object.freeze(['en', 'ar']);
const BUDGET = 'wikipedia-intro';
const LIMITS = Object.freeze({ [BUDGET]: { anonymous: [{ windowMs: 60 * 1000, max: 30 }] } });
const MIN_EXTRACT_CHARS = 40;
const NEGATIVE_FOR_MS = 10 * 60 * 1000;   // "not found / ambiguous" is remembered for ten minutes, in memory only

/**
 * The tracked topic behind a trend entity: its article title and Wikipedia edition, or null when the entity
 * is not a Wikipedia topic (or its title is not something a Wikipedia title can be).
 * @returns {{title:string, lang:'en'|'ar'}|null}
 */
function topicOf(entity) {
  const s = entity && Array.isArray(entity.signals) ? entity.signals.find(function (x) { return x && x.family === 'wikipedia' && x.kind === 'topic-series'; }) : null;
  if (!s || typeof s.title !== 'string') return null;
  const lang = s.facts && LANGS.indexOf(s.facts.lang) !== -1 ? s.facts.lang : null;
  const title = s.title.replace(/[\u0000-\u001f<>#?/\\]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!lang || title.length < 2 || title.length > 80) return null;
  return { title: title, lang: lang };
}

function summaryUrl(topic) {
  return 'https://' + topic.lang + '.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(topic.title.replace(/ /g, '_'));
}
function pageUrl(topic) {
  return 'https://' + topic.lang + '.wikipedia.org/wiki/' + encodeURIComponent(topic.title.replace(/ /g, '_'));
}

/**
 * @param {{http?:object, cache?:object, now?:Function}} [options]
 *   http   a createHttp() result (tests pass one with a fake fetch)
 *   cache  the summary cache; without one every lookup goes to the network
 */
function createIntro(options) {
  const opts = options || {};
  const now = opts.now || Date.now;
  const http = opts.http || createHttp({ budgets: createBudgets({ now: now, limits: LIMITS }) });
  const cache = opts.cache || null;
  const negative = new Map();   // key -> { until, reason }

  /**
   * @param {{title:string, lang:'en'|'ar'}} topic
   * @param {AbortSignal} [signal]  a reader who left: nothing is fetched or stored for them
   * @returns {Promise<{ok:true, text:string, from:string, url:string, lang:string, cached:boolean}|{ok:false, reason:'not-found'|'ambiguous'|'no-extract'|'unavailable'|'aborted'}>}
   */
  async function lookup(topic, signal) {
    if (!topic || LANGS.indexOf(topic.lang) === -1 || typeof topic.title !== 'string' || !topic.title) return { ok: false, reason: 'not-found' };
    const key = 'intro|' + topic.lang + '|' + topic.title.toLowerCase();
    if (cache) {
      const hit = cache.get(key);
      if (hit && typeof hit.text === 'string') return { ok: true, text: hit.text, from: hit.from, url: hit.url, lang: topic.lang, cached: true };
    }
    const no = negative.get(key);
    if (no && no.until > now()) return { ok: false, reason: no.reason };
    if (signal && signal.aborted) return { ok: false, reason: 'aborted' };

    let body;
    try {
      body = (await http.getJson(summaryUrl(topic), { budget: BUDGET, timeoutMs: 6000, maxBytes: 300000 })).json;
    } catch (err) {
      if (signal && signal.aborted) return { ok: false, reason: 'aborted' };
      const status = /^HTTP (\d{3})/.exec(String(err && err.message || ''));
      if (status && status[1] === '404') { negative.set(key, { until: now() + NEGATIVE_FOR_MS, reason: 'not-found' }); return { ok: false, reason: 'not-found' }; }
      return { ok: false, reason: 'unavailable' };   // no network, a rate limit, a server error: not remembered, so a later open retries
    }
    if (signal && signal.aborted) return { ok: false, reason: 'aborted' };

    const type = body && typeof body.type === 'string' ? body.type : '';
    const extract = body && typeof body.extract === 'string' ? body.extract.replace(/\s+/g, ' ').trim() : '';
    if (type === 'disambiguation') { negative.set(key, { until: now() + NEGATIVE_FOR_MS, reason: 'ambiguous' }); return { ok: false, reason: 'ambiguous' }; }
    if (type !== 'standard' || extract.length < MIN_EXTRACT_CHARS) { negative.set(key, { until: now() + NEGATIVE_FOR_MS, reason: 'no-extract' }); return { ok: false, reason: 'no-extract' }; }

    const result = { text: extract.slice(0, 1200), from: 'Wikipedia (' + topic.lang + ')', url: pageUrl(topic) };
    if (cache) cache.set(key, result);
    return Object.assign({ ok: true, lang: topic.lang, cached: false }, result);
  }

  return { lookup: lookup };
}

module.exports = { createIntro, topicOf, summaryUrl, pageUrl, BUDGET, LIMITS };
