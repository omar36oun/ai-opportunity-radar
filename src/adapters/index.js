const adapterCache = new Map();
const adapterLastRun = new Map();
const adapterLogs = [];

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

function parseRssFeed(xml, sourceName, mode, season) {
  const out = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
  let m;
  while ((m = itemRegex.exec(xml)) !== null && out.length < 3) {
    const block = m[1];
    const tMatch = block.match(/<title><!\[CDATA\[([\s\S]*?)\]\]><\/title>|<title>([\s\S]*?)<\/title>/i);
    const lMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
    let title = tMatch ? (tMatch[1] || tMatch[2] || '') : '';
    title = title.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/ - [^-]+$/, '').trim();
    const link = lMatch ? lMatch[1].trim() : '';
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
        headers: { 'User-Agent': 'Mozilla/5.0 SuperRadar/4.0' }
      }, 5000, 1);
      const j = await res.json();
      const posts = (j.data && j.data.children) || [];
      return posts.filter(function(p) { return p.data && !p.data.stickied && p.data.title; }).slice(0, 3).map(function(p) {
        const d = p.data;
        const thumb = null; // Strict rule: never blindly use Reddit post thumbnails as product images
        return {
          title: d.title,
          source: 'Reddit r/DidntKnowIWantedThat',
          url: d.url || ('https://reddit.com' + d.permalink),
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
      return (j.hits || []).map(function(h) {
        return {
          title: h.title,
          source: 'Hacker News Hardware Signal',
          url: h.url || ('https://news.ycombinator.com/item?id=' + h.objectID),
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
          title: s,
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
    name: 'Amazon Movers & Trend Signals',
    run: async function() {
      const res = await fetchWithTimeoutAndRetry('https://news.google.com/rss/search?q=Amazon+Movers+OR+Best+Sellers+winter+home+gadget+heater+dehumidifier&hl=en-US&gl=US&ceid=US:en', {}, 5000, 1);
      const xml = await res.text();
      return parseRssFeed(xml, 'Amazon Trend Signals', 'local', 'winter');
    }
  },
  {
    name: 'TikTok & Christmas Trend Signals',
    run: async function() {
      const res = await fetchWithTimeoutAndRetry('https://news.google.com/rss/search?q=TikTok+Made+Me+Buy+It+Christmas+gift+gadget+2026&hl=en-US&gl=US&ceid=US:en', {}, 5000, 1);
      const xml = await res.text();
      return parseRssFeed(xml, 'TikTok Trend Signals', 'dropship', 'christmas');
    }
  },
  {
    name: 'AliExpress & Alibaba Wholesale Signals',
    run: async function() {
      const res = await fetchWithTimeoutAndRetry('https://news.google.com/rss/search?q=AliExpress+OR+Alibaba+trending+dropshipping+winter+products&hl=en-US&gl=US&ceid=US:en', {}, 5000, 1);
      const xml = await res.text();
      return parseRssFeed(xml, 'AliExpress / Alibaba Signal', 'dropship', 'winter');
    }
  },
  {
    name: 'Made-in-China & Kickstarter Hardware RSS',
    run: async function() {
      const res = await fetchWithTimeoutAndRetry('https://news.google.com/rss/search?q=Kickstarter+OR+Made-in-China+smart+home+gadget+winter&hl=en-US&gl=US&ceid=US:en', {}, 5000, 1);
      const xml = await res.text();
      return parseRssFeed(xml, 'Kickstarter / Made-in-China RSS', 'local', 'winter');
    }
  }
];

async function runAllAdaptersIsolated() {
  const allSignals = [];
  const statusReport = [];
  const now = Date.now();

  for (let i = 0; i < ADAPTERS.length; i++) {
    const adapter = ADAPTERS[i];
    const cached = adapterCache.get(adapter.name);
    const lastTime = adapterLastRun.get(adapter.name) || 0;

    // Rate limit & 3-minute cache guard
    if (cached && (now - lastTime < 180000)) {
      allSignals.push.apply(allSignals, cached);
      statusReport.push({ adapter: adapter.name, status: 'cached', count: cached.length });
      continue;
    }

    const startMs = Date.now();
    try {
      const items = await adapter.run();
      const validItems = Array.isArray(items) ? items : [];
      adapterCache.set(adapter.name, validItems);
      adapterLastRun.set(adapter.name, now);
      allSignals.push.apply(allSignals, validItems);
      const logEntry = { adapter: adapter.name, status: 'ok', count: validItems.length, latencyMs: Date.now() - startMs };
      statusReport.push(logEntry);
      adapterLogs.unshift(logEntry);
    } catch (err) {
      const errEntry = { adapter: adapter.name, status: 'isolated_failure', error: err.message, latencyMs: Date.now() - startMs };
      statusReport.push(errEntry);
      adapterLogs.unshift(errEntry);
    }
  }

  if (adapterLogs.length > 50) adapterLogs.length = 50;
  return { signals: allSignals, adapterReport: statusReport };
}

module.exports = {
  runAllAdaptersIsolated: runAllAdaptersIsolated,
  getAdapterLogs: function() { return adapterLogs; }
};
