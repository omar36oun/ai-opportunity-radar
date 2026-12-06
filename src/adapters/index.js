const { sanitizeText, safeHttpUrl } = require('../util/text');

const USER_AGENT = 'ai-opportunity-radar/1.0 (+https://github.com/omar36oun/ai-opportunity-radar)';
const adapterCache = new Map();
const adapterLastRun = new Map();
const adapterLogs = [];
const CACHE_MS = 3 * 60 * 1000;

async function fetchWithTimeoutAndRetry(url, options, timeoutMs, maxRetries) {
  let lastErr = null;
  const retries = maxRetries || 1;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(function() { ctrl.abort(); }, timeoutMs || 5500);
    try {
      const res = await fetch(url, Object.assign({}, options || {}, { signal: ctrl.signal }));
      clearTimeout(timer);
      if (res.ok) return res;
      lastErr = new Error('HTTP ' + res.status);
    } catch (e) {
      clearTimeout(timer);
      lastErr = e;
    }
  }
  throw lastErr || new Error('Adapter fetch failed');
}

function parseRssFeed(xml, sourceName, mode, season, limit) {
  const out = [];
  const max = limit || 3;
  const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
  let m;
  while ((m = itemRegex.exec(String(xml || ''))) !== null && out.length < max) {
    const block = m[1];
    const tMatch = block.match(/<title><!\[CDATA\[([\s\S]*?)\]\]><\/title>|<title>([\s\S]*?)<\/title>/i);
    const lMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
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
        timestamp: new Date().toISOString()
      });
    }
  }
  return out;
}

const ADAPTERS = [
  {
    name: 'Reddit Viral Gadgets',
    run: async function() {
      const res = await fetchWithTimeoutAndRetry('https://www.reddit.com/r/DidntKnowIWantedThat/hot.json?limit=4', {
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
          timestamp: new Date().toISOString()
        };
      });
    }
  },
  {
    name: 'Hacker News Show/Hardware',
    run: async function() {
      const res = await fetchWithTimeoutAndRetry('https://hn.algolia.com/api/v1/search_by_date?query=smart+gadget+OR+hardware+OR+sensor&tags=story&hitsPerPage=3', {}, 5000, 1);
      const j = await res.json();
      return (j.hits || []).filter(function(h) { return h && h.title; }).map(function(h) {
        return {
          title: sanitizeText(h.title, 300),
          source: 'Hacker News Hardware Signal',
          url: safeHttpUrl(h.url) || ('https://news.ycombinator.com/item?id=' + encodeURIComponent(h.objectID)),
          mode: 'dropship',
          season: 'winter',
          timestamp: new Date().toISOString()
        };
      });
    }
  },
  {
    name: 'Google Buyer-Intent Autocomplete',
    run: async function() {
      const res = await fetchWithTimeoutAndRetry('https://suggestqueries.google.com/complete/search?client=firefox&q=' + encodeURIComponent('best portable winter '), {}, 4500, 1);
      const j = await res.json();
      const list = (j && j[1]) || [];
      return list.slice(0, 2).map(function(s) {
        return {
          title: sanitizeText(s, 200),
          source: 'Google Buyer-Intent Signal',
          url: 'https://www.aliexpress.com/w/wholesale-' + encodeURIComponent(s.replace(/\s+/g, '-')) + '.html',
          mode: 'local',
          season: 'winter',
          timestamp: new Date().toISOString()
        };
      });
    }
  },
  {
    name: 'Google News: Amazon trend headlines',
    run: async function() {
      const res = await fetchWithTimeoutAndRetry('https://news.google.com/rss/search?q=Amazon+Movers+OR+Best+Sellers+winter+home+gadget+heater+dehumidifier&hl=en-US&gl=US&ceid=US:en', {}, 5000, 1);
      const xml = await res.text();
      return parseRssFeed(xml, 'Google News: Amazon trend headlines', 'local', 'winter');
    }
  },
  {
    name: 'Google News: TikTok / gift trend headlines',
    run: async function() {
      const res = await fetchWithTimeoutAndRetry('https://news.google.com/rss/search?q=TikTok+Made+Me+Buy+It+Christmas+gift+gadget+2026&hl=en-US&gl=US&ceid=US:en', {}, 5000, 1);
      const xml = await res.text();
      return parseRssFeed(xml, 'Google News: TikTok / gift trend headlines', 'dropship', 'christmas');
    }
  },
  {
    name: 'Google News: AliExpress / Alibaba headlines',
    run: async function() {
      const res = await fetchWithTimeoutAndRetry('https://news.google.com/rss/search?q=AliExpress+OR+Alibaba+trending+dropshipping+winter+products&hl=en-US&gl=US&ceid=US:en', {}, 5000, 1);
      const xml = await res.text();
      return parseRssFeed(xml, 'Google News: AliExpress / Alibaba headlines', 'dropship', 'winter');
    }
  },
  {
    name: 'Google News: Kickstarter / smart-home headlines',
    run: async function() {
      const res = await fetchWithTimeoutAndRetry('https://news.google.com/rss/search?q=Kickstarter+OR+Made-in-China+smart+home+gadget+winter&hl=en-US&gl=US&ceid=US:en', {}, 5000, 1);
      const xml = await res.text();
      return parseRssFeed(xml, 'Google News: Kickstarter / smart-home headlines', 'local', 'winter');
    }
  }
];

/**
 * Run every adapter in parallel. A failing adapter never affects the others.
 * Results are cached per adapter for 3 minutes to stay polite to the sources.
 * @param {Array} [adapters] override the adapter list (used by tests)
 */
async function runAllAdaptersIsolated(adapters) {
  const list = adapters || ADAPTERS;
  const now = Date.now();

  const results = await Promise.all(list.map(async function(adapter) {
    const cached = adapterCache.get(adapter.name);
    const lastTime = adapterLastRun.get(adapter.name) || 0;
    if (cached && (now - lastTime < CACHE_MS)) {
      return { items: cached, report: { adapter: adapter.name, status: 'cached', count: cached.length } };
    }
    const startMs = Date.now();
    try {
      const items = await adapter.run();
      const validItems = Array.isArray(items) ? items.filter(function(i) { return i && i.title; }) : [];
      adapterCache.set(adapter.name, validItems);
      adapterLastRun.set(adapter.name, now);
      return { items: validItems, report: { adapter: adapter.name, status: 'ok', count: validItems.length, latencyMs: Date.now() - startMs } };
    } catch (err) {
      return { items: [], report: { adapter: adapter.name, status: 'isolated_failure', error: String(err && err.message || err), latencyMs: Date.now() - startMs } };
    }
  }));

  const allSignals = [];
  const statusReport = [];
  results.forEach(function(r) {
    allSignals.push.apply(allSignals, r.items);
    statusReport.push(r.report);
    if (r.report.status !== 'cached') adapterLogs.unshift(r.report);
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
  parseRssFeed: parseRssFeed,
  fetchWithTimeoutAndRetry: fetchWithTimeoutAndRetry,
  resetAdapterCache: resetAdapterCache
};
