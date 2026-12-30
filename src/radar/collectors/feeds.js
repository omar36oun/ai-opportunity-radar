'use strict';
/**
 * Radar collectors for public feeds (AI and technology news, Israeli technology news) and two open JSON listings
 * (Hugging Face daily papers, DEV Community). See src/collectors/feeds.js for the list, the licence notes and why.
 *
 * A feed entry becomes a "story" signal: the headline, the direct link, the publisher's own date and a short
 * description. Nothing is scored here; the evidence framework judges relevance and support as for every source.
 */
const { makeSignal, htmlToText } = require('../signal');
const { parseFeed } = require('../../util/feed');
const { RADAR_FEEDS, RELEVANCE } = require('../../collectors/feeds');

const MAX_AGE_DAYS = 30;       // an entry older than this is not "new": the source still lists it, the radar does not
const PER_FEED = 25;

function recent(publishedAt, nowMs) {
  if (!publishedAt) return false;   // no date: cannot be shown to be recent
  const t = Date.parse(publishedAt);
  return Number.isFinite(t) && nowMs - t <= MAX_AGE_DAYS * 86400000 && t <= nowMs + 86400000;
}

function storySignal(meta, entry, feed, nowIso) {
  return makeSignal(meta, {
    category: feed.category,
    kind: 'story',
    identity: entry.url ? ['url:' + new URL(entry.url).hostname.replace(/^www\./, '') + new URL(entry.url).pathname.replace(/\/$/, '')] : [],
    title: entry.title,
    text: entry.text,
    url: entry.url,
    tags: feed.lang === 'he' ? ['israel', 'hebrew'] : [],
    metrics: {},
    facts: feed.lang === 'he' ? { language: 'he' } : {},
    observedAt: entry.publishedAt
  }, nowIso);
}

const feedCollectors = RADAR_FEEDS.map(function (feed) {
  return {
    id: feed.id,
    async collect(ctx) {
      const nowMs = ctx.now();
      const nowIso = new Date(nowMs).toISOString();
      const { text } = await ctx.http.getText(feed.url, { budget: 'feeds', accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*', maxBytes: 1500000 });
      const rule = feed.relevant ? RELEVANCE[feed.relevant] : null;
      return parseFeed(text, { limit: 60 })
        .filter(function (e) { return e.url && recent(e.publishedAt, nowMs) && (!rule || rule.test(e.title + ' ' + e.text)); })
        .slice(0, PER_FEED)
        .map(function (e) { return storySignal(ctx.meta, e, feed, nowIso); })
        .filter(Boolean);
    }
  };
});

const paperCollector = {
  id: 'huggingface-papers',
  async collect(ctx) {
    const nowIso = new Date(ctx.now()).toISOString();
    const { json } = await ctx.http.getJson('https://huggingface.co/api/daily_papers?limit=30', { budget: 'huggingface' });
    return (Array.isArray(json) ? json : []).map(function (row) {
      const p = row && row.paper;
      if (!p || !p.id || !/^[0-9.]+$/.test(String(p.id))) return null;
      return makeSignal(ctx.meta, {
        category: 'ai-tech',
        kind: 'paper',
        identity: ['arxiv:' + p.id, 'url:huggingface.co/papers/' + p.id],
        title: row.title || p.title,
        text: htmlToText(p.summary || row.summary, 400),
        url: 'https://huggingface.co/papers/' + p.id,
        tags: ['paper'],
        metrics: { upvotes: p.upvotes },
        facts: { arxiv: 'https://arxiv.org/abs/' + p.id },
        observedAt: p.publishedAt || row.publishedAt
      }, nowIso);
    }).filter(Boolean);
  }
};

const devtoCollector = {
  id: 'devto-top',
  async collect(ctx) {
    const nowIso = new Date(ctx.now()).toISOString();
    const { json } = await ctx.http.getJson('https://dev.to/api/articles?tag=ai&top=7&per_page=30', { budget: 'feeds' });
    return (Array.isArray(json) ? json : []).map(function (a) {
      if (!a || !a.url || !a.title) return null;
      return makeSignal(ctx.meta, {
        category: 'ai-tech',
        kind: 'story',
        identity: ['url:dev.to' + new URL(a.url).pathname],
        title: a.title,
        text: htmlToText(a.description, 300),
        url: a.url,
        tags: (a.tag_list || []).slice(0, 5),
        metrics: { reactions: a.positive_reactions_count, comments: a.comments_count },
        facts: {},
        observedAt: a.published_timestamp
      }, nowIso);
    }).filter(Boolean);
  }
};

module.exports = { collectors: feedCollectors.concat([paperCollector, devtoCollector]), recent, storySignal };
