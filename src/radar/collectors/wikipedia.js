'use strict';
/**
 * Wikipedia pageviews collector (Wikimedia analytics API, no key).
 *
 * For each tracked topic it fetches 35 days of daily "user" views and reduces
 * them to four consecutive weekly sums. Growth is the latest week against the
 * average of the three weeks before it. The raw weekly sums are kept as a fact
 * so the interface can draw them and a reviewer can recompute the ratio.
 *
 * The newest day is two days old because Wikimedia publishes with a delay.
 */
const { makeSignal } = require('../signal');
const { DEFAULT_TOPICS, cleanTopics } = require('../topics');

const DAY = 86400000;
const compact = function (ms) { return new Date(ms).toISOString().slice(0, 10).replace(/-/g, ''); };

/**
 * Reduce a daily series to weekly sums, oldest first. Needs at least 28 days.
 * @param {number[]} views daily view counts, oldest first
 */
function weeklySums(views) {
  if (!Array.isArray(views) || views.length < 28) return null;
  const last28 = views.slice(-28);
  const sums = [];
  for (let w = 0; w < 4; w++) sums.push(last28.slice(w * 7, w * 7 + 7).reduce(function (a, b) { return a + b; }, 0));
  return sums;
}

function topicSignal(meta, topic, items, nowIso) {
  const views = (items || []).map(function (i) { return i.views; }).filter(function (v) { return Number.isFinite(v); });
  const weeks = weeklySums(views);
  if (!weeks) return null;
  const baseline = (weeks[0] + weeks[1] + weeks[2]) / 3;
  const last = items[items.length - 1];
  const ts = String(last.timestamp || '');
  const lastDay = ts.length >= 8 ? ts.slice(0, 4) + '-' + ts.slice(4, 6) + '-' + ts.slice(6, 8) + 'T00:00:00Z' : null;
  return makeSignal(meta, {
    category: 'market-trend',
    kind: 'topic-series',
    identity: ['topic:' + topic.lang + ':' + topic.title.toLowerCase()],
    title: topic.title,
    text: 'Wikipedia (' + topic.lang + ') daily pageviews, four weekly sums.',
    url: 'https://' + topic.lang + '.wikipedia.org/wiki/' + encodeURIComponent(topic.title.replace(/ /g, '_')),
    tags: ['wikipedia', topic.lang],
    metrics: Object.assign({ lastWeek: weeks[3], baselineWeek: baseline, total28d: weeks.reduce(function (a, b) { return a + b; }, 0) },
      baseline > 0 ? { weeklyGrowth: weeks[3] / baseline - 1 } : {}),
    facts: { weekly: weeks, lang: topic.lang },
    observedAt: lastDay
  }, nowIso);
}

module.exports = {
  collectors: [{
    id: 'wikipedia-pageviews',
    async collect(ctx) {
      const now = ctx.now();
      const nowIso = new Date(now).toISOString();
      const end = compact(now - 2 * DAY);
      const start = compact(now - 36 * DAY);
      const topics = cleanTopics(ctx.settings && ctx.settings.trendTopics && ctx.settings.trendTopics.length ? ctx.settings.trendTopics : DEFAULT_TOPICS);
      const out = [];
      let missing = 0;
      // Four at a time: polite, and the whole list still finishes in a few seconds.
      for (let i = 0; i < topics.length; i += 4) {
        await Promise.all(topics.slice(i, i + 4).map(async function (t) {
          const article = encodeURIComponent(t.title.replace(/ /g, '_'));
          const url = 'https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/' + t.lang + '.wikipedia/all-access/user/' + article + '/daily/' + start + '/' + end;
          try {
            const { json } = await ctx.http.getJson(url, { budget: 'wikipedia' });
            const s = topicSignal(ctx.meta, t, json.items, nowIso);
            if (s) out.push(s); else missing++;
          } catch (e) {
            if (e.code === 'budget_exhausted') throw e;
            missing++;
          }
        }));
      }
      // Every topic failing means the source is unreachable, not that nothing is trending:
      // report a failure so the runner keeps the last good data instead of replacing it with nothing.
      if (!out.length && missing) throw new Error('No pageview data could be fetched for any of ' + missing + ' topic(s)');
      if (missing) ctx.warn(missing + ' topic(s) had no usable data (unknown article or too little history)');
      return out;
    }
  }],
  weeklySums, topicSignal
};
