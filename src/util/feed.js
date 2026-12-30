'use strict';
/**
 * A small, dependency-free reader for RSS 2.0 and Atom feeds.
 *
 * It returns only what a feed itself states about each entry: title, link, publication date and the short
 * description. Nothing is guessed: a missing date stays null, and a link that is not http(s) is dropped.
 * Text is flattened to plain words (no markup survives), so feed content can never carry script or HTML
 * into the page, and it is only ever shown as data, never followed as an instruction.
 */
const { htmlToText } = require('../radar/signal');
const { safeHttpUrl } = require('./text');

function unwrap(s) {
  const m = String(s || '').match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
  return m ? m[1] : String(s || '');
}

function decodeEntities(s) {
  return String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

function tag(block, names) {
  for (const n of names) {
    const m = block.match(new RegExp('<' + n + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + n + '>', 'i'));
    if (m) return unwrap(m[1]);
  }
  return '';
}

/** Script and style blocks carry no words for a reader: drop them whole, not just their tags. */
function dropCode(s) {
  return String(s || '').replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ' ');
}

function dateOf(value) {
  const t = Date.parse(String(value || '').trim());
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/**
 * @param {string} xml
 * @param {{limit?:number, maxTextLength?:number}} [o]
 * @returns {{title:string, url:(string|null), publishedAt:(string|null), text:string, publisher:(string|null), publisherUrl:(string|null)}[]}
 */
function parseFeed(xml, o) {
  const opts = o || {};
  const limit = opts.limit || 30;
  const maxText = opts.maxTextLength || 400;
  const src = String(xml || '');
  const out = [];
  const re = /<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi;
  let m;
  while ((m = re.exec(src)) !== null && out.length < limit) {
    const b = m[2];
    const title = htmlToText(decodeEntities(tag(b, ['title'])), 240);
    if (!title) continue;
    let link = decodeEntities(tag(b, ['link']).trim());
    if (!link) {
      const alt = b.match(/<link\b[^>]*\brel=["']alternate["'][^>]*\bhref=["']([^"']+)["']/i) || b.match(/<link\b[^>]*\bhref=["']([^"']+)["']/i);
      link = alt ? decodeEntities(alt[1]) : '';
    }
    const description = tag(b, ['description', 'summary', 'content:encoded', 'content']);
    const source = b.match(/<source(?:\s+url=["']([^"']*)["'])?[^>]*>([\s\S]*?)<\/source>/i);
    out.push({
      title: title,
      url: safeHttpUrl(link) || null,
      publishedAt: dateOf(tag(b, ['pubDate', 'published', 'updated', 'dc:date'])),
      text: htmlToText(dropCode(decodeEntities(description)), maxText),
      publisher: source ? htmlToText(decodeEntities(unwrap(source[2])), 80) || null : null,
      publisherUrl: source && source[1] ? safeHttpUrl(decodeEntities(source[1])) || null : null
    });
  }
  return out;
}

module.exports = { parseFeed };
