'use strict';
/**
 * The feed reader and the new feed sources: direct links, real publication dates, recent entries only,
 * relevance filtering, and nothing invented. Also the Hacker News "unmet needs" collector, which used to run its
 * six searches one after another and time out as a whole.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseFeed } = require('../src/util/feed');
const feeds = require('../src/radar/collectors/feeds');
const hn = require('../src/radar/collectors/hackernews');
const registry = require('../src/collectors/registry');

const NOW = Date.parse('2026-12-30T12:00:00Z');
const RSS = `<?xml version="1.0"?><rss version="2.0"><channel>
<item><title><![CDATA[OpenAI launches a new agent API for developers]]></title><link>https://news.example/a1</link><pubDate>Mon, 28 Dec 2026 09:00:00 GMT</pubDate><description><![CDATA[<p>The API lets <b>developers</b> run agents. <script>alert(1)</script></p>]]></description></item>
<item><title>Weather in Haifa tomorrow</title><link>https://news.example/a2</link><pubDate>Mon, 28 Dec 2026 10:00:00 GMT</pubDate><description>Sunny.</description></item>
<item><title>An AI model released in the autumn</title><link>https://news.example/old</link><pubDate>Wed, 01 Oct 2026 10:00:00 GMT</pubDate><description>old</description></item>
<item><title>An AI story with no date at all</title><link>https://news.example/undated</link><description>no date</description></item>
<item><title>An AI story with a bad link</title><link>javascript:alert(1)</link><pubDate>Mon, 28 Dec 2026 11:00:00 GMT</pubDate></item>
</channel></rss>`;
const ATOM = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Atom entry about an AI agent</title><link rel="alternate" href="https://atom.example/e1"/><updated>2026-12-29T08:00:00Z</updated><summary>Short summary.</summary></entry></feed>`;

test('parseFeed: RSS and Atom, markup stripped, unknown stays unknown, only http(s) links', () => {
  const items = parseFeed(RSS);
  assert.equal(items[0].title, 'OpenAI launches a new agent API for developers');
  assert.equal(items[0].url, 'https://news.example/a1');
  assert.equal(items[0].publishedAt, '2026-12-28T09:00:00.000Z');
  assert.ok(!/[<>]|script|alert/.test(items[0].text), 'no markup or script survives: ' + items[0].text);
  assert.equal(items[3].publishedAt, null, 'a missing date is null, never invented');
  assert.equal(items[4].url, null, 'a javascript: link is dropped');
  const atom = parseFeed(ATOM);
  assert.equal(atom[0].url, 'https://atom.example/e1');
  assert.equal(atom[0].publishedAt, '2026-12-29T08:00:00.000Z');
  assert.deepEqual(parseFeed('not xml at all'), []);
});

function ctxFor(id, body) {
  const meta = registry.byId(id);
  return { meta: meta, now: () => NOW, warn() {}, http: { getText: async () => ({ text: body }), getJson: async () => ({ json: body }) } };
}
const collector = (id) => feeds.collectors.find((c) => c.id === id);

test('a news feed keeps recent, dated, relevant entries with a direct link; the rest is dropped', async () => {
  const signals = await collector('feed-techcrunch').collect(ctxFor('feed-techcrunch', RSS));
  assert.deepEqual(signals.map((s) => s.url), ['https://news.example/a1'], 'old, undated, off-topic and bad-link entries are not signals');
  const s = signals[0];
  assert.equal(s.kind, 'story');
  assert.equal(s.category, 'ai-tech');
  assert.equal(s.family, 'techcrunch');
  assert.equal(s.observedAt, '2026-12-28T09:00:00.000Z');
  assert.match(s.text, /developers run agents/);
});

test('a feed with no relevance rule keeps every recent entry (research and company blogs)', async () => {
  const signals = await collector('feed-hf-blog').collect(ctxFor('feed-hf-blog', RSS));
  assert.deepEqual(signals.map((s) => s.url).sort(), ['https://news.example/a1', 'https://news.example/a2']);
});

test('Israeli feeds: Hebrew relevance, business category, region tags and a language fact', async () => {
  const body = `<rss><channel><item><title>סטארט-אפ ישראלי גייס 20 מיליון דולר לפיתוח כלי בינה מלאכותית</title><link>https://www.geektime.co.il/x</link><pubDate>Tue, 29 Dec 2026 08:00:00 GMT</pubDate><description>החברה מפתחת כלי לניהול הזמנות.</description></item>
<item><title>תחזית מזג האוויר לשבוע הקרוב</title><link>https://www.geektime.co.il/y</link><pubDate>Tue, 29 Dec 2026 09:00:00 GMT</pubDate></item></channel></rss>`;
  const signals = await collector('feed-geektime').collect(ctxFor('feed-geektime', body));
  assert.equal(signals.length, 1);
  assert.equal(signals[0].category, 'business');
  assert.ok(signals[0].tags.includes('israel'));
  assert.equal(signals[0].facts.language, 'he');
  assert.deepEqual(registry.byId('feed-geektime').regions, ['IL', 'middle-east']);
});

test('Hugging Face papers and DEV articles become dated, linked signals', async () => {
  const papers = await collector('huggingface-papers').collect(ctxFor('huggingface-papers', [
    { paper: { id: '2612.41409', title: 'A video method', summary: 'We swap characters in long videos.', publishedAt: '2026-12-24T00:00:00.000Z', upvotes: 12 }, title: 'A video method' },
    { paper: { id: '../evil' }, title: 'bad id' }
  ]));
  assert.equal(papers.length, 1);
  assert.equal(papers[0].url, 'https://huggingface.co/papers/2612.41409');
  assert.equal(papers[0].observedAt, '2026-12-24T00:00:00.000Z');
  assert.equal(papers[0].metrics.upvotes, 12);
  const dev = await collector('devto-top').collect(ctxFor('devto-top', [{ title: 'Agents in practice', url: 'https://dev.to/a/agents', description: 'How teams use agents.', published_timestamp: '2026-12-28T10:07:35Z', positive_reactions_count: 38, comments_count: 3, tag_list: ['ai'] }, { title: 'no url' }]));
  assert.equal(dev.length, 1);
  assert.equal(dev[0].url, 'https://dev.to/a/agents');
});

test('every new source is registered as personal-use, with a licence note and its own family', () => {
  ['feed-gadgetflow', 'feed-yanko', 'feed-engadget', 'feed-gizmodo', 'feed-wired', 'feed-techcrunch', 'feed-verge', 'feed-arstechnica', 'feed-hf-blog', 'feed-geektime', 'feed-techtime', 'feed-globes', 'huggingface-papers', 'devto-top'].forEach((id) => {
    const c = registry.byId(id);
    assert.ok(c, id + ' is registered');
    assert.equal(c.license.commercialUse, 'unverified', id);
    assert.ok(c.license.notes && c.verifiedOn, id);
    assert.equal(registry.isPersonalUseOnly(c), true, id);
  });
  assert.notEqual(registry.byId('feed-techcrunch').family, registry.byId('feed-verge').family);
});

test('REGRESSION: the "unmet needs" searches run side by side, not one after another', async () => {
  let active = 0; let peak = 0;
  const ctx = {
    meta: registry.byId('hacker-news-asks'), now: () => NOW, warn() {},
    http: { getJson: async () => { active++; peak = Math.max(peak, active); await new Promise((r) => setTimeout(r, 30)); active--; return { json: { hits: [] } }; } }
  };
  const impl = hn.collectors.find((c) => c.id === 'hacker-news-asks');
  const started = Date.now();
  await impl.collect(ctx);
  assert.ok(peak >= 6, 'at least six searches were in flight at once, saw ' + peak);
  assert.ok(Date.now() - started < 250, 'six 30 ms searches finish together');
});

test('the same headline seen again fills in a missing publication date but never changes a known one', () => {
  const { deduplicateAndResolveEntities } = require('../src/engine/entity-resolution');
  const first = deduplicateAndResolveEntities([], [{ title: 'Dehumidifier drops from £150 to £115', source: 'Google News: Amazon trend headlines', url: 'https://news.google.com/rss/articles/x', timestamp: '2026-12-06T10:00:00Z', observedAt: null }]);
  const second = deduplicateAndResolveEntities(first.products, [{ title: 'Dehumidifier drops from £150 to £115', source: 'Google News: Amazon trend headlines', url: 'https://news.google.com/rss/articles/x', timestamp: '2026-12-29T10:00:00Z', observedAt: '2026-12-05T08:00:00.000Z', text: 'A short description' }]);
  const src = second.products[0].sources[0];
  assert.equal(src.observedAt, '2026-12-05T08:00:00.000Z');
  assert.equal(src.text, 'A short description');
  const third = deduplicateAndResolveEntities(second.products, [{ title: 'Dehumidifier drops from £150 to £115', source: 'Google News: Amazon trend headlines', url: 'https://news.google.com/rss/articles/x', timestamp: '2026-12-30T10:00:00Z', observedAt: '2026-12-29T00:00:00.000Z' }]);
  assert.equal(third.products[0].sources[0].observedAt, '2026-12-05T08:00:00.000Z', 'a known date is never overwritten');
});
