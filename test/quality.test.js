'use strict';
/**
 * The quality gate: which items go to the main view and which to the review list, and the four dates.
 * Regression for the 2026-12 report: an undated dehumidifier headline first seen on the 6th stayed on top for weeks.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { assess, findDuplicates, isSearchPage } = require('../src/quality');

const NOW = Date.parse('2026-12-30T12:00:00Z');
const daysAgo = (n) => new Date(NOW - n * 86400000).toISOString();
const product = (o) => Object.assign({ title: 'Compact heater with a timer', firstSeen: daysAgo(2), lastSeen: daysAgo(0), canonicalUrl: 'https://example.com/heater' }, o);
const run = (item, extra) => assess(item, Object.assign({ category: 'product', signals: item.sources || [], level: 'described', nowMs: NOW }, extra));

test('a recent, dated, described product is in the main view', () => {
  const r = run(product({ sources: [{ source: 'Gadget Flow', observedAt: daysAgo(3), collectorId: 'x' }] }));
  assert.equal(r.tier, 'main');
  assert.deepEqual(r.reasons, []);
  assert.equal(r.dates.publishedAt, daysAgo(3));
});

test('REGRESSION: an undated headline seen weeks ago is not shown as current just because the radar saw it again', () => {
  const dehumidifier = product({ title: "'Best thing since sliced bread' dehumidifier drops from £150 to £115 with code", firstSeen: '2026-12-06T17:37:42.658Z', lastSeen: '2026-12-29T20:00:00Z', sources: [{ source: 'Google News', observedAt: null }] });
  const r = run(dehumidifier);
  assert.equal(r.tier, 'review');
  assert.ok(r.reasons.includes('undated-old'));
  assert.equal(r.dates.publishedAt, null, 'an unknown publication date stays unknown');
  assert.equal(r.dates.firstSeenAt, '2026-12-06T17:37:42.658Z');
  assert.equal(r.dates.lastSeenAt, '2026-12-29T20:00:00.000Z');
});

test('the four dates are kept apart: seeing an old article again does not change when it was published', () => {
  const old = product({ firstSeen: daysAgo(5), lastSeen: daysAgo(0), sources: [{ source: 'Wired', observedAt: '2023-06-20T00:00:00Z', collectorId: 'x' }], linkCheck: { at: daysAgo(1), ok: true } });
  const r = run(old);
  assert.equal(r.dates.publishedAt, '2023-06-20T00:00:00.000Z');
  assert.equal(r.dates.firstSeenAt, daysAgo(5));
  assert.equal(r.dates.lastSeenAt, daysAgo(0));
  assert.equal(r.dates.lastCheckedAt, daysAgo(1));
  assert.ok(r.reasons.includes('stale'));
  assert.ok(r.ageDays > 1000);
});

test('a date that only says when the radar asked is not a publication date', () => {
  const r = run(product({ firstSeen: daysAgo(1), sources: [{ source: 'Google Buyer-Intent Autocomplete', collectorId: 'google-autocomplete', observedAt: daysAgo(0) }] }));
  assert.equal(r.dates.publishedAt, null);
});

test('evergreen listicles, outdated years and shop search pages are review items, not products', () => {
  assert.ok(run(product({ title: '27 Viral TikTok Finds That Make Great Gift Ideas' })).reasons.includes('evergreen'));
  assert.ok(run(product({ title: 'Best Vacuum for Pet Hair (2026): Cordless, Handheld, Robot' })).reasons.includes('evergreen'));
  assert.ok(!run(product({ title: 'Klipsch The Sevens II Review (2026): The Goldilocks of Home Speakers' })).reasons.includes('evergreen'), 'a review of one product is not a list');
  assert.ok(run(product({ title: 'I Found 61 Gifts for Brothers That Still Arrive on Time' })).reasons.includes('evergreen'));
  assert.ok(run(product({ title: 'Use it or lose it: 23 shockingly cool FSA/HSA-eligible gifts to buy' })).reasons.includes('evergreen'));
  assert.ok(!run(product({ title: 'Dehumidifier drops from 150 to 115 euros with a code' })).reasons.includes('evergreen'));
  assert.ok(run(product({ title: 'The Best New Gadgets and Hi-Fi Releases of 2025 (Updated)' })).reasons.includes('outdated-year'));
  assert.ok(!run(product({ title: 'CES 2026 highlights: new gadgets you can already buy' })).reasons.includes('outdated-year'), 'this year is not outdated');
  const kw = run(product({ title: 'best portable winter shelter', canonicalUrl: 'https://www.aliexpress.com/w/wholesale-best-portable-winter-shelter.html' }));
  assert.ok(kw.reasons.includes('not-a-product'));
  assert.equal(isSearchPage('https://www.aliexpress.com/item/1005001.html'), false);
});

test('sample data, irrelevant items, dead links and headline-only items go to review', () => {
  assert.ok(run(product({ sample: true })).reasons.includes('sample-data'));
  assert.ok(run(product(), { assessment: { status: 'irrelevant' } }).reasons.includes('irrelevant'));
  assert.ok(run(product({ linkCheck: { at: daysAgo(0), ok: false, permanent: true, status: 404 } })).reasons.includes('dead-link'));
  assert.ok(!run(product({ linkCheck: { at: daysAgo(0), ok: false, permanent: false, status: 503 } })).reasons.includes('dead-link'), 'a temporary error is not a dead link');
  assert.ok(run(product(), { level: 'headline' }).reasons.includes('thin'));
  assert.ok(run(product(), { level: 'bare' }).reasons.includes('thin'));
  assert.ok(!run(product(), { level: 'facts' }).reasons.includes('thin'));
});

test('radar items use their category window; trends are never stale', () => {
  const repo = { title: 'agent-kit', firstSeen: daysAgo(3), lastSeen: daysAgo(0), signals: [{ collectorId: 'github-new-repos', facts: { createdAt: daysAgo(100) }, observedAt: daysAgo(0) }] };
  const r = assess(repo, { category: 'ai-tech', signals: repo.signals, level: 'described', nowMs: NOW });
  assert.equal(r.dates.publishedAt, daysAgo(100), 'a repository is as old as its creation date, not as old as the last look');
  assert.ok(r.reasons.includes('stale'));
  const topic = { title: 'Some topic', firstSeen: daysAgo(400), lastSeen: daysAgo(0), signals: [] };
  assert.equal(assess(topic, { category: 'market-trend', signals: [], level: 'described', nowMs: NOW }).tier, 'main');
});

test('a business item that is only one comment is review; backed by a story or an issue it is not', () => {
  const comment = { title: 'I wish there was a good source for subscription usage', firstSeen: daysAgo(2), lastSeen: daysAgo(0), signals: [{ collectorId: 'hacker-news-asks', observedAt: daysAgo(2), facts: { commentHit: true } }] };
  const lone = assess(comment, { category: 'business', signals: comment.signals, level: 'described', nowMs: NOW });
  assert.ok(lone.reasons.includes('comment-only'));
  const backed = Object.assign({}, comment, { signals: comment.signals.concat([{ collectorId: 'github-issue-demand', observedAt: daysAgo(3), facts: {} }]) });
  assert.ok(!assess(backed, { category: 'business', signals: backed.signals, level: 'described', nowMs: NOW }).reasons.includes('comment-only'));
});

test('a trend topic is not "thin" just because its description is fetched later', () => {
  const topic = { title: 'Some topic', firstSeen: daysAgo(3), lastSeen: daysAgo(0), signals: [] };
  assert.equal(assess(topic, { category: 'market-trend', signals: [], level: 'bare', nowMs: NOW }).tier, 'main');
});

test('duplicates: same link or the same headline words point at the first sighting', () => {
  const list = [
    { id: 'b', title: 'Aldi bestselling dehumidifier is finally back in stores', url: 'https://a.example/1', firstSeen: daysAgo(1) },
    { id: 'a', title: 'Aldi’s bestselling dehumidifier is finally back in stores', url: 'https://b.example/2', firstSeen: daysAgo(3) },
    { id: 'c', title: 'A completely different robot vacuum story today', url: 'https://c.example/3', firstSeen: daysAgo(2) },
    { id: 'd', title: 'Unrelated words here', url: 'https://a.example/1', firstSeen: daysAgo(0) }
  ];
  const dup = findDuplicates(list);
  assert.equal(dup.get('b'), 'a', 'the later sighting repeats the earlier');
  assert.equal(dup.get('d'), 'a', 'the same link as a repeat of the first sighting');
  assert.equal(dup.has('a'), false);
  assert.equal(dup.has('c'), false);
});

test('a duplicate goes to review with its reason', () => {
  assert.ok(run(product(), { duplicateOf: 'other' }).reasons.includes('duplicate'));
});

test('how-to articles, company news, comparisons and promotions are review items; real product deals and launches are not caught', () => {
  const reasons = (title) => run(product({ title })).reasons;
  assert.ok(reasons("Why your GoPro Webcam app won't open and how to fix it").includes('how-to'));
  assert.ok(reasons('Should you back up your security camera to an external drive?').includes('how-to'));
  assert.ok(reasons('Anthropic removes device fingerprinting code from Claude apps following public backlash').includes('news'));
  assert.ok(reasons('A Vacuum Company Made These Popular LED Face Masks. Now the FDA Is Looking Into Burns').includes('news'));
  assert.ok(reasons('Chromebook vs. PC Laptop: Chrome OS, Windows, and Googlebooks').includes('evergreen'));
  assert.ok(reasons('Sponsored: the pillow everyone is talking about').includes('ad'));
  ['Dehumidifier drops from €150 to €115 with code', 'bHaptics TactSuit Pro Haptic Vest', 'Beanbag Book Stand Holds Pages Open Without Using Your Hands', 'Birdfy Cam Curator Birdwatching Camera'].forEach((t) => {
    const r = reasons(t);
    ['how-to', 'news', 'ad', 'evergreen'].forEach((x) => assert.ok(!r.includes(x), t + ' must not be flagged ' + x));
  });
});
