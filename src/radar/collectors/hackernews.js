'use strict';
/**
 * Hacker News collectors (Algolia search API, no key).
 *
 *  - hacker-news-show  recent "Show HN" posts with some traction: people launching tools.
 *  - hacker-news-asks  "Ask HN" posts and comments that state an unmet need
 *                      ("is there a tool for...", "I wish there was..."): business leads.
 *
 * A story that links to GitHub gets the same identity key as the repository, so
 * the two sources merge into one opportunity with two independent families.
 */
const { makeSignal, htmlToText } = require('../signal');

const API = 'https://hn.algolia.com/api/v1/';
const DAY = 86400;

/** Typed identity of the page a story links to. GitHub repositories get the repository key. */
function identityOfUrl(raw) {
  try {
    const u = new URL(raw);
    const host = u.hostname.replace(/^www\./, '');
    const parts = u.pathname.split('/').filter(Boolean);
    if (host === 'github.com' && parts.length >= 2) return ['github:' + parts[0] + '/' + parts[1].replace(/\.git$/, ''), 'url:github.com/' + parts[0] + '/' + parts[1]];
    return ['url:' + host + u.pathname.replace(/\/$/, '')];
  } catch (e) {
    return [];
  }
}

function showSignal(meta, hit, nowIso) {
  if (!hit || !hit.title) return null;
  const link = hit.url || 'https://news.ycombinator.com/item?id=' + hit.objectID;
  return makeSignal(meta, {
    category: 'ai-tech',
    kind: 'story',
    identity: (hit.url ? identityOfUrl(hit.url) : []).concat(['hn:' + hit.objectID]),
    title: String(hit.title).replace(/^show hn:\s*/i, ''),
    text: htmlToText(hit.story_text, 400),
    url: link,
    tags: ['show-hn'],
    metrics: { points: hit.points, comments: hit.num_comments },
    facts: { discussion: 'https://news.ycombinator.com/item?id=' + hit.objectID },
    observedAt: hit.created_at
  }, nowIso);
}

function askSignal(meta, hit, nowIso) {
  if (!hit) return null;
  const isComment = Boolean(hit.comment_text);
  const excerpt = htmlToText(isComment ? hit.comment_text : hit.story_text, 400);
  const title = isComment ? htmlToText(hit.comment_text, 140) : String(hit.title || '').replace(/^ask hn:\s*/i, '');
  return makeSignal(meta, {
    category: 'business',
    kind: 'pain-point',
    identity: ['hn:' + hit.objectID],
    title: title,
    text: excerpt,
    url: 'https://news.ycombinator.com/item?id=' + hit.objectID,
    tags: ['ask-hn'],
    metrics: isComment ? {} : { points: hit.points, comments: hit.num_comments },
    facts: isComment ? { commentHit: true, story: htmlToText(hit.story_title, 120) } : {},
    observedAt: hit.created_at
  }, nowIso);
}

const PHRASES = {
  stories: ['is there a tool', 'is there a service', 'is there an app', 'looking for a tool', 'looking for an alternative', 'what do you use for'],
  comments: ['i wish there was', 'is there a tool that', 'i would pay for']
};

module.exports = {
  collectors: [
    {
      id: 'hacker-news-show',
      async collect(ctx) {
        const nowSec = Math.floor(ctx.now() / 1000);
        const nowIso = new Date(ctx.now()).toISOString();
        const filters = encodeURIComponent('points>15,created_at_i>' + (nowSec - 14 * DAY));
        const { json } = await ctx.http.getJson(API + 'search_by_date?tags=show_hn&hitsPerPage=40&numericFilters=' + filters, { budget: 'hn' });
        return (json.hits || []).map(function (h) { return showSignal(ctx.meta, h, nowIso); }).filter(Boolean);
      }
    },
    {
      id: 'hacker-news-asks',
      async collect(ctx) {
        const nowSec = Math.floor(ctx.now() / 1000);
        const nowIso = new Date(ctx.now()).toISOString();
        const seen = new Set();
        const out = [];
        let failures = 0;
        let lastError = null;
        const queries = PHRASES.stories.map(function (q) { return { q: q, tags: 'ask_hn', filters: 'points>3,created_at_i>' + (nowSec - 180 * DAY) }; })
          .concat(PHRASES.comments.map(function (q) { return { q: q, tags: 'comment', filters: 'created_at_i>' + (nowSec - 60 * DAY) }; }));
        // The queries run side by side: one after the other, six slow answers added up to more than the 30 s the
        // whole collector is allowed, and the report showed "timed out" for a source that was only slow.
        await Promise.all(queries.map(async function (item) {
          const url = API + 'search?hitsPerPage=10&tags=' + item.tags + '&query=' + encodeURIComponent('"' + item.q + '"') + '&numericFilters=' + encodeURIComponent(item.filters);
          try {
            const { json } = await ctx.http.getJson(url, { budget: 'hn' });
            (json.hits || []).forEach(function (h) {
              if (seen.has(h.objectID)) return;
              const s = askSignal(ctx.meta, h, nowIso);
              if (s) { seen.add(h.objectID); out.push(s); }
            });
          } catch (e) { failures++; lastError = e; ctx.warn(item.q + ': ' + e.message); }
        }));
        // Every query failing is an outage, not an empty result: let the runner keep the last good data.
        if (failures === queries.length && lastError) throw lastError;
        return out;
      }
    }
  ],
  identityOfUrl, showSignal, askSignal
};
