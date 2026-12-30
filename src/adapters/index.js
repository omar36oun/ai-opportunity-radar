const { sanitizeText, safeHttpUrl } = require('../util/text');
const { safeFetch } = require('../util/safe-fetch');
const registry = require('../collectors/registry');
const feeds = require('../collectors/feeds');
const { parseFeed } = require('../util/feed');
const { familyOfSource } = require('../engine/source-families');

const USER_AGENT = 'ai-opportunity-radar/1.0 (+https://github.com/omar36oun/ai-opportunity-radar)';
const adapterCache = new Map();
const adapterLastRun = new Map();
const adapterLogs = [];
const CACHE_MS = 3 * 60 * 1000;
const MAX_RESPONSE_BYTES = 400000;

function toIso(value) {
  if (value === undefined || value === null || value === '') return null;
  const t = typeof value === 'number' ? value : Date.parse(value);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/** A minimal Response-like object so adapters can keep using .json() / .text(). */
function toResponse(res) {
  return {
    ok: res.status >= 200 && res.status < 300,
    status: res.status,
    text: async function() { return res.body; },
    json: async function() { return JSON.parse(res.body); }
  };
}

/**
 * HTTP GET through the SSRF-safe client (public addresses only, redirects
 * re-validated, response size and time capped), with one retry.
 */
async function fetchWithTimeoutAndRetry(url, options, timeoutMs, maxRetries) {
  let lastErr = null;
  const retries = maxRetries || 1;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await safeFetch(url, {
        headers: Object.assign({ 'user-agent': USER_AGENT }, (options && options.headers) || {}),
        timeoutMs: timeoutMs || 5500,
        maxBytes: MAX_RESPONSE_BYTES
      });
      if (res.status >= 200 && res.status < 300) return toResponse(res);
      lastErr = new Error('HTTP ' + res.status);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('Adapter fetch failed');
}

const NEWS_MAX_AGE_DAYS = 30;   // a search result older than this is not "new", whatever the search ranks first

function parseRssFeed(xml, sourceName, mode, season, limit) {
  const out = [];
  const max = limit || 3;
  const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
  let m;
  while ((m = itemRegex.exec(String(xml || ''))) !== null && out.length < max) {
    const block = m[1];
    const tMatch = block.match(/<title><!\[CDATA\[([\s\S]*?)\]\]><\/title>|<title>([\s\S]*?)<\/title>/i);
    const lMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
    const dMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
    const srcMatch = block.match(/<source(?:\s[^>]*)?>([\s\S]*?)<\/source>/i);
    let title = tMatch ? (tMatch[1] || tMatch[2] || '') : '';
    // Google News appends " - Publisher"; drop it.
    title = sanitizeText(title, 300).replace(/ - [^-]+$/, '').trim();
    const link = safeHttpUrl(lMatch ? lMatch[1] : '');
    if (title && title.length > 12) {
      out.push({
        title: title,
        source: sourceName,
        url: link,
        mode: mode,
        season: season,
        timestamp: new Date().toISOString(),
        observedAt: toIso(dMatch ? dMatch[1].trim() : null),
        publisher: srcMatch ? sanitizeText(srcMatch[1], 80) || null : null
      });
    }
  }
  return out;
}

function googleNewsAdapter(id, query, sourceName, mode, season) {
  return {
    id: id,
    name: sourceName,
    run: async function(ctx) {
      const get = (ctx && ctx.fetch) || fetchWithTimeoutAndRetry;
      // "when:14d" asks Google for the last two weeks only (checked 2026-12-30: a week returns 0-2 items per query): without it the same few best-ranked (often months-old) pages come back every time.
      const res = await get('https://news.google.com/rss/search?q=' + query + '+when:14d&hl=en-US&gl=US&ceid=US:en', {}, 5000, 1);
      const xml = await res.text();
      const cutoff = ((ctx && ctx.now) ? ctx.now() : Date.now()) - NEWS_MAX_AGE_DAYS * 86400000;
      return parseRssFeed(xml, sourceName, mode, season, 12).filter(function(i) { return !i.observedAt || Date.parse(i.observedAt) >= cutoff; }).slice(0, 8);
    }
  };
}

/** A publisher feed as a product source: direct link, the publisher's own date and description, recent entries about products only. */
function feedAdapter(feed) {
  const rule = feed.relevant ? feeds.RELEVANCE[feed.relevant] : null;
  return {
    id: feed.id,
    name: feed.label,
    run: async function(ctx) {
      const get = (ctx && ctx.fetch) || fetchWithTimeoutAndRetry;
      const res = await get(feed.url, {}, 6000, 1);
      const xml = await res.text();
      const cutoff = ((ctx && ctx.now) ? ctx.now() : Date.now()) - NEWS_MAX_AGE_DAYS * 86400000;
      return parseFeed(xml, { limit: 60 })
        .filter(function(e) { return e.url && e.publishedAt && Date.parse(e.publishedAt) >= cutoff && (!rule || rule.test(e.title + ' ' + e.text)); })
        .slice(0, 8)
        .map(function(e) {
          return { title: e.title, source: feed.label, url: e.url, text: e.text, mode: 'dropship', season: null, timestamp: new Date().toISOString(), observedAt: e.publishedAt };
        });
    }
  };
}

const ADAPTERS = [
  {
    id: 'reddit-didntknowiwantedthat',
    name: 'Reddit Viral Gadgets',
    run: async function(ctx) {
      const get = (ctx && ctx.fetch) || fetchWithTimeoutAndRetry;
      const res = await get('https://www.reddit.com/r/DidntKnowIWantedThat/hot.json?limit=4', {
        headers: { 'User-Agent': USER_AGENT }
      }, 5000, 1);
      const j = await res.json();
      const posts = (j.data && j.data.children) || [];
      return posts.filter(function(p) { return p.data && !p.data.stickied && p.data.title; }).slice(0, 3).map(function(p) {
        const d = p.data;
        const thumb = null; // Strict rule: never blindly use Reddit post thumbnails as product images
        return {
          title: sanitizeText(d.title, 300),
          source: 'Reddit r/DidntKnowIWantedThat',
          url: safeHttpUrl(d.url) || safeHttpUrl('https://www.reddit.com' + d.permalink),
          imageUrl: thumb,
          mode: 'local',
          season: 'winter',
          timestamp: new Date().toISOString(),
          observedAt: toIso(typeof d.created_utc === 'number' ? d.created_utc * 1000 : null)
        };
      });
    }
  },
  {
    id: 'hacker-news-search',
    name: 'Hacker News Show/Hardware',
    run: async function(ctx) {
      const get = (ctx && ctx.fetch) || fetchWithTimeoutAndRetry;
      const res = await get('https://hn.algolia.com/api/v1/search_by_date?query=smart+gadget+OR+hardware+OR+sensor&tags=story&hitsPerPage=10', {}, 5000, 1);
      const j = await res.json();
      return (j.hits || []).filter(function(h) { return h && h.title; }).map(function(h) {
        return {
          title: sanitizeText(h.title, 300),
          source: 'Hacker News Hardware Signal',
          url: safeHttpUrl(h.url) || ('https://news.ycombinator.com/item?id=' + encodeURIComponent(h.objectID)),
          mode: 'dropship',
          season: 'winter',
          timestamp: new Date().toISOString(),
          observedAt: toIso(h.created_at)
        };
      });
    }
  },
  {
    id: 'google-autocomplete',
    name: 'Google Buyer-Intent Autocomplete',
    run: async function(ctx) {
      const get = (ctx && ctx.fetch) || fetchWithTimeoutAndRetry;
      const res = await get('https://suggestqueries.google.com/complete/search?client=firefox&q=' + encodeURIComponent('best portable winter '), {}, 4500, 1);
      const j = await res.json();
      const list = (j && j[1]) || [];
      return list.slice(0, 2).map(function(s) {
        const now = new Date().toISOString();
        return {
          title: sanitizeText(s, 200),
          source: 'Google Buyer-Intent Signal',
          url: 'https://www.aliexpress.com/w/wholesale-' + encodeURIComponent(s.replace(/\s+/g, '-')) + '.html',
          mode: 'local',
          season: 'winter',
          timestamp: now,
          observedAt: now // autocomplete has no publication date: the time we asked is the only time known
        };
      });
    }
  },
  googleNewsAdapter('google-news-amazon', 'Amazon+Movers+OR+Best+Sellers+winter+home+gadget+heater+dehumidifier',
    'Google News: Amazon trend headlines', 'local', 'winter'),
  googleNewsAdapter('google-news-tiktok-gifts', 'TikTok+Made+Me+Buy+It+Christmas+gift+gadget+2026',
    'Google News: TikTok / gift trend headlines', 'dropship', 'christmas'),
  googleNewsAdapter('google-news-aliexpress', 'AliExpress+OR+Alibaba+trending+dropshipping+winter+products',
    'Google News: AliExpress / Alibaba headlines', 'dropship', 'winter'),
  googleNewsAdapter('google-news-kickstarter', 'Kickstarter+OR+Made-in-China+smart+home+gadget+winter',
    'Google News: Kickstarter / smart-home headlines', 'local', 'winter')
].concat(feeds.PRODUCT_FEEDS.map(feedAdapter));

/**
 * Run every enabled adapter in parallel. A failing adapter never affects the others.
 * Results are cached per adapter for 3 minutes to stay polite to the sources.
 * Every signal leaves here with its collector, source family and both timestamps
 * (retrievedAt = when we fetched it, observedAt = when the source says it happened, or null).
 *
 * @param {Array} [adapters] override the adapter list (used by tests)
 * @param {{fetch?:Function, env?:object, now?:Function, force?:boolean}} [options] injected fetch and clock (tests), environment, and force (skip the 3-minute cache)
 */
async function runAllAdaptersIsolated(adapters, options) {
  const list = adapters || ADAPTERS;
  const opts = options || {};
  const env = opts.env || process.env;
  const now = Date.now();
  const nowIso = new Date(now).toISOString();

  const results = await Promise.all(list.map(async function(adapter) {
    const meta = (adapter.id && registry.byId(adapter.id)) || registry.byAdapterName(adapter.name);
    const policy = meta ? registry.collectorPolicy(meta, env) : { enabled: true };
    if (!policy.enabled) {
      return { items: [], report: { adapter: adapter.name, collectorId: meta.id, status: policy.status, reason: policy.reason, count: 0 } };
    }
    const cached = adapterCache.get(adapter.name);
    const lastTime = adapterLastRun.get(adapter.name) || 0;
    if (cached && !opts.force && (now - lastTime < CACHE_MS)) {
      return { items: cached, report: { adapter: adapter.name, status: 'cached', count: cached.length } };
    }
    const startMs = Date.now();
    try {
      const items = await adapter.run({ fetch: opts.fetch, now: opts.now });
      const validItems = (Array.isArray(items) ? items : []).filter(function(i) { return i && i.title; }).map(function(i) {
        return Object.assign({}, i, {
          collectorId: i.collectorId || (meta && meta.id) || adapter.id || null,
          family: i.family || (meta && meta.family) || familyOfSource(i.source),
          retrievedAt: i.retrievedAt || nowIso,
          observedAt: i.observedAt || null
        });
      });
      adapterCache.set(adapter.name, validItems);
      adapterLastRun.set(adapter.name, now);
      return { items: validItems, report: { adapter: adapter.name, collectorId: meta ? meta.id : null, status: 'ok', count: validItems.length, latencyMs: Date.now() - startMs } };
    } catch (err) {
      return { items: [], report: { adapter: adapter.name, collectorId: meta ? meta.id : null, status: 'isolated_failure', error: String(err && err.message || err), latencyMs: Date.now() - startMs } };
    }
  }));

  const allSignals = [];
  const statusReport = [];
  results.forEach(function(r) {
    allSignals.push.apply(allSignals, r.items);
    statusReport.push(r.report);
    if (r.report.status === 'ok' || r.report.status === 'isolated_failure') adapterLogs.unshift(r.report);
  });
  if (adapterLogs.length > 50) adapterLogs.length = 50;
  return { signals: allSignals, adapterReport: statusReport };
}

function resetAdapterCache() {
  adapterCache.clear();
  adapterLastRun.clear();
}

module.exports = {
  runAllAdaptersIsolated: runAllAdaptersIsolated,
  getAdapterLogs: function() { return adapterLogs; },
  listAdapterNames: function() { return ADAPTERS.map(function(a) { return a.name; }); },
  listAdapters: function() { return ADAPTERS; },
  parseRssFeed: parseRssFeed,
  fetchWithTimeoutAndRetry: fetchWithTimeoutAndRetry,
  resetAdapterCache: resetAdapterCache
};
