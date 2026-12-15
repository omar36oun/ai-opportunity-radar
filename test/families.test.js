'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { familyOfSource, FAMILIES } = require('../src/engine/source-families');
const { computeCrossSourceMetrics, deduplicateAndResolveEntities, stableEntityId } = require('../src/engine/entity-resolution');
const registry = require('../src/collectors/registry');

const GOOGLE_NEWS_LABELS = registry.COLLECTORS.filter((c) => c.family === 'google-news').map((c) => c.sourceLabel);

test('all four Google News adapters belong to one family', () => {
  assert.strictEqual(GOOGLE_NEWS_LABELS.length, 4);
  assert.deepStrictEqual(Array.from(new Set(GOOGLE_NEWS_LABELS.map(familyOfSource))), ['google-news']);
});

test('family mapping is deterministic and never inflates independence for unknown labels', () => {
  assert.strictEqual(familyOfSource('Hacker News Hardware Signal'), 'hacker-news');
  assert.strictEqual(familyOfSource('Google Buyer-Intent Signal'), 'google-autocomplete');
  assert.strictEqual(familyOfSource('Sample data (illustrative)'), 'sample');
  assert.strictEqual(familyOfSource('Some Brand New Feed'), 'unclassified');
  assert.strictEqual(familyOfSource('Another Unknown Feed'), 'unclassified');
  assert.strictEqual(familyOfSource(''), 'unclassified');
  assert.strictEqual(familyOfSource(undefined), 'unclassified');
  Object.keys(FAMILIES).forEach((id) => assert.ok(FAMILIES[id].label));
});

test('duplicate adapters of one family count as one independent source', () => {
  const sources = GOOGLE_NEWS_LABELS.map((label) => ({ source: label, title: 'x', timestamp: '2026-12-10T10:00:00Z' }));
  const m = computeCrossSourceMetrics(sources);
  assert.strictEqual(m.sourceCount, 4, 'legacy adapter-hit count is unchanged');
  assert.strictEqual(m.familyCount, 1, 'independence is counted by family');
  assert.deepStrictEqual(m.families, ['google-news']);
});

test('different families do add up', () => {
  const m = computeCrossSourceMetrics([
    { source: GOOGLE_NEWS_LABELS[0], timestamp: '2026-12-10T10:00:00Z' },
    { source: 'Hacker News Hardware Signal', timestamp: '2026-12-11T10:00:00Z' },
    { source: 'Google Buyer-Intent Signal', timestamp: '2026-12-12T10:00:00Z' }
  ]);
  assert.strictEqual(m.familyCount, 3);
});

test('legacy numeric formulas are unchanged', () => {
  const one = computeCrossSourceMetrics([{ source: 'A' }]);
  const two = computeCrossSourceMetrics([{ source: 'A' }, { source: 'B' }]);
  const three = computeCrossSourceMetrics([{ source: 'A' }, { source: 'B' }, { source: 'C' }]);
  assert.deepStrictEqual([one.crossSourceConfidence, two.crossSourceConfidence, three.crossSourceConfidence], [64, 82, 92]);
  assert.deepStrictEqual([one.signalVelocity, two.signalVelocity, three.signalVelocity], [43, 71, 99]);
});

test('explanation reports the real observation window and never a hard-coded one', () => {
  const m = computeCrossSourceMetrics([
    { source: 'Hacker News Hardware Signal', observedAt: '2026-12-01T08:00:00Z', retrievedAt: '2026-12-15T08:00:00Z' },
    { source: 'Google Buyer-Intent Signal', observedAt: '2026-12-09T08:00:00Z', retrievedAt: '2026-12-15T08:00:00Z' }
  ]);
  assert.strictEqual(m.firstObservedAt, '2026-12-01T08:00:00.000Z');
  assert.strictEqual(m.lastObservedAt, '2026-12-09T08:00:00.000Z');
  assert.ok(m.crossSourceExplanationEn.includes('2026-12-01') && m.crossSourceExplanationEn.includes('2026-12-09'));
  assert.ok(!/48/.test(m.crossSourceExplanation + m.crossSourceExplanationEn), 'no invented time window');
  assert.ok(!/hours/i.test(m.crossSourceExplanationEn));
});

test('unknown dates are reported as unknown', () => {
  const m = computeCrossSourceMetrics([{ source: 'X' }]);
  assert.strictEqual(m.firstObservedAt, null);
  assert.match(m.crossSourceExplanationEn, /unknown/);
});

test('observation time prefers observedAt over retrievedAt over the legacy timestamp', () => {
  const m = computeCrossSourceMetrics([{ source: 'X', observedAt: '2026-01-01T00:00:00Z', retrievedAt: '2026-12-01T00:00:00Z', timestamp: '2026-12-02T00:00:00Z' }]);
  assert.strictEqual(m.firstObservedAt, '2026-01-01T00:00:00.000Z');
});

test('new entities get a deterministic id and carry family, collector and both timestamps', () => {
  const sig = {
    title: 'Compact heater with tip-over protection', source: GOOGLE_NEWS_LABELS[0], url: 'https://example.com/heater',
    collectorId: 'google-news-amazon', family: 'google-news', retrievedAt: '2026-12-15T10:00:00.000Z', observedAt: '2026-12-14T08:30:00.000Z'
  };
  const a = deduplicateAndResolveEntities([], [sig]).products[0];
  const b = deduplicateAndResolveEntities([], [Object.assign({}, sig, { retrievedAt: '2026-12-16T10:00:00.000Z' })]).products[0];
  assert.strictEqual(a.id, b.id, 'same signal, same id on a fresh database');
  assert.match(a.id, /^ent-[0-9a-f]{12}$/);
  assert.deepStrictEqual(
    [a.sources[0].family, a.sources[0].collectorId, a.sources[0].retrievedAt, a.sources[0].observedAt],
    ['google-news', 'google-news-amazon', '2026-12-15T10:00:00.000Z', '2026-12-14T08:30:00.000Z']
  );
  assert.strictEqual(a.familyCount, 1);
  assert.notStrictEqual(a.id, stableEntityId('', 'something else', 'x'));
});

test('a second adapter of the same family raises sourceCount but not familyCount', () => {
  const base = { title: 'Compact heater with tip-over protection', url: 'https://example.com/heater', family: 'google-news' };
  const r = deduplicateAndResolveEntities([], [
    Object.assign({}, base, { source: GOOGLE_NEWS_LABELS[0] }),
    Object.assign({}, base, { source: GOOGLE_NEWS_LABELS[1] })
  ]);
  assert.strictEqual(r.products.length, 1);
  assert.strictEqual(r.products[0].sourceCount, 2);
  assert.strictEqual(r.products[0].familyCount, 1);
});
