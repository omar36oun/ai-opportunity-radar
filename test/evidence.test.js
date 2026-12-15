'use strict';
// Evidence records: an unsupported claim must not be able to exist, and repeated
// claims must collapse so they cannot add weight.
const test = require('node:test');
const assert = require('node:assert');
const ev = require('../src/scoring/evidence');

const NOW = Date.parse('2026-12-15T12:00:00Z');
const base = (over) => Object.assign({
  class: 'measurement', kind: 'signal-mention', claim: 'Mentioned in Hacker News: Heated vest',
  provenance: { family: 'hacker-news', method: 'collector:hacker-news-search', url: 'https://example.com/a' },
  observedAt: '2026-12-14T09:00:00Z', retrievedAt: '2026-12-15T10:00:00Z', reliability: 'B',
  limitations: ['A mention, not proof of demand.']
}, over);

test('a complete record is created, frozen and has a stable id', () => {
  const a = ev.createEvidence(base());
  const b = ev.createEvidence(base());
  assert.strictEqual(a.id, b.id);
  assert.ok(/^ev-[0-9a-f]{12}$/.test(a.id));
  assert.ok(Object.isFrozen(a) && Object.isFrozen(a.provenance) && Object.isFrozen(a.limitations));
  assert.strictEqual(a.observedAt, '2026-12-14T09:00:00.000Z');
  assert.strictEqual(a.retrievedAt, '2026-12-15T10:00:00.000Z');
});

test('UNSUPPORTED CLAIMS are rejected', () => {
  assert.throws(() => ev.createEvidence(base({ class: 'certain' })), /Unknown evidence class/);
  assert.throws(() => ev.createEvidence(base({ claim: '  ' })), /needs a claim/);
  assert.throws(() => ev.createEvidence(base({ provenance: { method: 'm' } })), /source family/);
  assert.throws(() => ev.createEvidence(base({ provenance: { family: 'f' } })), /method/);
  assert.throws(() => ev.createEvidence(base({ retrievedAt: null })), /retrievedAt/);
  assert.throws(() => ev.createEvidence(base({ limitations: undefined })), /limitations/);
  assert.throws(() => ev.createEvidence(base({ limitations: [] })), /limitations/, 'a measurement must state its limits');
  assert.throws(() => ev.createEvidence(base({ observedAt: 'not a date' })), /Invalid timestamp/);
  assert.throws(() => ev.createEvidence(base({ reliability: 'Z' })), /reliability/);
  assert.throws(() => ev.createEvidence(base({ enteredBy: 'robot' })), /enteredBy/);
});

test('an assumption needs no retrieval time but must say what it assumes', () => {
  const a = ev.createEvidence({
    class: 'assumption', kind: 'price', claim: 'Cost is a placeholder',
    provenance: { family: 'user-input', method: 'default-profit-inputs' }, limitations: ['Not measured.']
  });
  assert.strictEqual(a.retrievedAt, null);
  assert.strictEqual(a.observedAt, null);
  assert.throws(() => ev.createEvidence({ class: 'assumption', claim: 'x', provenance: { family: 'f', method: 'm' }, limitations: [] }), /assumes/);
});

test('control characters are stripped and long text is bounded', () => {
  const a = ev.createEvidence(base({ claim: 'bad\u0000claim\u001b[31m' + 'x'.repeat(2000) }));
  assert.ok(!/[\u0000-\u001f]/.test(a.claim));
  assert.ok(a.claim.length <= 400);
});

test('freshness never increases with age and unknown age is penalised, not rewarded', () => {
  let prev = Infinity;
  for (let d = 0; d <= 400; d += 10) {
    const e = ev.createEvidence(base({ observedAt: new Date(NOW - d * 86400000).toISOString() }));
    const f = ev.freshness(e, NOW);
    assert.ok(f <= prev + 1e-12, 'freshness rose at ' + d + ' days');
    assert.ok(f >= 0 && f <= 1);
    prev = f;
  }
  const unknown = ev.createEvidence(base({ observedAt: null }));
  assert.strictEqual(ev.ageDays(unknown, NOW), null);
  assert.strictEqual(ev.freshness(unknown, NOW), ev.UNKNOWN_AGE_FRESHNESS);
  const fresh = ev.createEvidence(base({ observedAt: new Date(NOW).toISOString() }));
  assert.ok(ev.freshness(unknown, NOW) < ev.freshness(fresh, NOW));
});

test('future observation times do not produce a freshness above 1', () => {
  const e = ev.createEvidence(base({ observedAt: '2030-01-01T00:00:00Z' }));
  assert.strictEqual(ev.freshness(e, NOW), 1);
});

test('stale evidence is detected by age and by expiry', () => {
  const old = ev.createEvidence(base({ observedAt: new Date(NOW - 200 * 86400000).toISOString() }));
  assert.strictEqual(ev.isStale(old, NOW), true);
  const ok = ev.createEvidence(base({ observedAt: new Date(NOW - 5 * 86400000).toISOString() }));
  assert.strictEqual(ev.isStale(ok, NOW), false);
  const expired = ev.createEvidence(base({ observedAt: new Date(NOW - 1 * 86400000).toISOString(), expiresAt: '2026-12-01T00:00:00Z' }));
  assert.strictEqual(ev.isStale(expired, NOW), true);
});

test('dedupe collapses a repeated claim and keeps the newest observation', () => {
  const a = ev.createEvidence(base({ observedAt: '2026-12-01T00:00:00Z' }));
  const b = ev.createEvidence(base({ observedAt: '2026-12-10T00:00:00Z' }));
  const c = ev.createEvidence(base({ observedAt: null }));
  assert.notStrictEqual(a.id, b.id);
  assert.deepStrictEqual(ev.dedupe([a, a, a]).map((e) => e.id), [a.id]);
  assert.deepStrictEqual(ev.dedupe([a, b, c]).map((e) => e.id), [b.id]);
  assert.deepStrictEqual(ev.dedupe([c, b, a]).map((e) => e.id), [b.id], 'order must not matter');
  const other = ev.createEvidence(base({ claim: 'A different claim' }));
  assert.strictEqual(ev.dedupe([a, other]).length, 2);
});

test('independent families ignore assumptions and shipped samples', () => {
  const m1 = ev.createEvidence(base());
  const m2 = ev.createEvidence(base({ claim: 'Another', provenance: { family: 'google-news', method: 'm' } }));
  const m3 = ev.createEvidence(base({ claim: 'Third', provenance: { family: 'google-news', method: 'm' } }));
  const sample = ev.createEvidence({ class: 'assumption', claim: 's', provenance: { family: 'sample', method: 'seed' }, limitations: ['x'] });
  const assumed = ev.createEvidence({ class: 'assumption', claim: 'a', provenance: { family: 'user-input', method: 'm' }, limitations: ['x'] });
  assert.deepStrictEqual(ev.independentFamilies([m1, m2, m3, sample, assumed]), ['google-news', 'hacker-news']);
});
