'use strict';
/**
 * Stack Exchange collector: unanswered, high-vote questions on "software
 * recommendations". A question nobody could answer, that
 * many people voted for and viewed, is a measured unmet need.
 *
 * 300 requests per day are allowed without a key (the response says so), so the
 * collector makes one request per refresh and also stops when the API sends
 * `backoff` or reports no quota left.
 */
const { makeSignal, htmlToText } = require('../signal');

// Only "software recommendations": every question there asks for a tool. "webapps" was tried and
// dropped: it is mostly how-to questions about one product's settings, which are not opportunities.
const SITES = ['softwarerecs'];

function questionSignal(meta, q, site, nowIso) {
  if (!q || !q.title || !q.link) return null;
  return makeSignal(meta, {
    category: 'business',
    kind: 'pain-point',
    identity: ['se:' + site + ':' + q.question_id],
    title: htmlToText(q.title, 200),
    text: 'Unanswered question on ' + site + ' (' + q.score + ' votes, ' + q.view_count + ' views, ' + q.answer_count + ' answers).',
    url: q.link,
    tags: q.tags || [],
    metrics: { votes: q.score, views: q.view_count, answers: q.answer_count },
    facts: { site: site, isAnswered: Boolean(q.is_answered), createdAt: q.creation_date ? new Date(q.creation_date * 1000).toISOString() : '', license: q.content_license || '' },
    observedAt: q.creation_date ? q.creation_date * 1000 : null
  }, nowIso);
}

module.exports = {
  collectors: [{
    id: 'stackexchange-unmet',
    async collect(ctx) {
      const now = ctx.now();
      const nowIso = new Date(now).toISOString();
      // The newest unanswered requests of the last 90 days, not the most-voted of the last year: a request from
      // eight months ago is stale evidence of a need, and the quality gate rightly keeps it out of the main view.
      const from = Math.floor(now / 1000) - 90 * 86400;
      const out = [];
      for (const site of SITES) {
        const url = 'https://api.stackexchange.com/2.3/questions/unanswered?order=desc&sort=creation&pagesize=40&site=' + site + '&fromdate=' + from;
        const { json } = await ctx.http.getJson(url, { budget: 'stackexchange' });
        if (json.backoff) ctx.http.budgets.blockUntil('stackexchange', now + json.backoff * 1000);
        (json.items || []).forEach(function (q) {
          const s = questionSignal(ctx.meta, q, site, nowIso);
          if (s) out.push(s);
        });
        if (json.quota_remaining === 0) { ctx.http.budgets.blockUntil('stackexchange', now + 3600000); break; }
      }
      return out;
    }
  }],
  questionSignal
};
