'use strict';
/**
 * Product Hunt collector: the public Atom feed of recent launches (no key, no token).
 * The feed has a title, a one-line tagline and a publication date, but no vote
 * counts, so a launch is evidence that a product exists and when it appeared,
 * not evidence of how well it did.
 */
const { makeSignal, htmlToText } = require('../signal');

function unescapeXml(s) {
  return String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

function pick(block, re) {
  const m = block.match(re);
  return m ? m[1] : '';
}

/** Parse the Atom feed into plain entries. Exported for tests. */
function parseAtom(xml, limit) {
  const entries = [];
  const re = /<entry>([\s\S]*?)<\/entry>/g;
  let m;
  while ((m = re.exec(String(xml || ''))) !== null && entries.length < (limit || 50)) {
    const b = m[1];
    const content = unescapeXml(pick(b, /<content[^>]*>([\s\S]*?)<\/content>/));
    // The tagline is the first paragraph; the rest is "Discussion | Link" boilerplate.
    const tagline = (content.match(/<p>([\s\S]*?)<\/p>/) || [])[1] || '';
    entries.push({
      title: htmlToText(unescapeXml(pick(b, /<title[^>]*>([\s\S]*?)<\/title>/)), 160),
      url: unescapeXml(pick(b, /<link[^>]*rel="alternate"[^>]*href="([^"]+)"/)),
      published: pick(b, /<published>([^<]+)<\/published>/),
      tagline: htmlToText(tagline, 300)
    });
  }
  return entries;
}

function launchSignal(meta, entry, nowIso) {
  if (!entry || !entry.title) return null;
  const slug = (entry.url.match(/\/products\/([a-z0-9-]+)/i) || [])[1];
  return makeSignal(meta, {
    category: 'ai-tech',
    kind: 'launch',
    identity: slug ? ['ph:' + slug, 'url:producthunt.com/products/' + slug] : [],
    title: entry.title,
    text: entry.tagline,
    url: entry.url,
    tags: ['launch'],
    metrics: {},
    facts: {},
    observedAt: entry.published
  }, nowIso);
}

module.exports = {
  collectors: [{
    id: 'producthunt-feed',
    async collect(ctx) {
      const nowIso = new Date(ctx.now()).toISOString();
      const { text } = await ctx.http.getText('https://www.producthunt.com/feed', { budget: 'producthunt', maxBytes: 400000 });
      return parseAtom(text, 40).map(function (e) { return launchSignal(ctx.meta, e, nowIso); }).filter(Boolean);
    }
  }],
  parseAtom, launchSignal
};
