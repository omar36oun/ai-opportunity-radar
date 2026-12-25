'use strict';
/**
 * Lobsters collector: the "hottest" front page as JSON (no key).
 * A small, curated programming community; useful as an independent second
 * opinion on what developers are paying attention to.
 */
const { makeSignal, htmlToText } = require('../signal');
const { identityOfUrl } = require('./hackernews');

function storySignal(meta, item, nowIso) {
  if (!item || !item.title) return null;
  return makeSignal(meta, {
    category: 'ai-tech',
    kind: 'story',
    identity: (item.url ? identityOfUrl(item.url) : []).concat(item.short_id ? ['lobsters:' + item.short_id] : []),
    title: htmlToText(item.title, 240),
    text: htmlToText(item.description_plain, 300),
    url: item.url || item.short_id_url,
    tags: item.tags || [],
    metrics: { score: item.score, comments: item.comment_count },
    facts: { discussion: item.comments_url || item.short_id_url || '' },
    observedAt: item.created_at
  }, nowIso);
}

module.exports = {
  collectors: [{
    id: 'lobsters-hottest',
    async collect(ctx) {
      const nowIso = new Date(ctx.now()).toISOString();
      const { json } = await ctx.http.getJson('https://lobste.rs/hottest.json', { budget: 'lobsters' });
      return (Array.isArray(json) ? json : []).filter(function (i) { return i && i.score >= 10; })
        .map(function (i) { return storySignal(ctx.meta, i, nowIso); }).filter(Boolean);
    }
  }],
  storySignal
};
