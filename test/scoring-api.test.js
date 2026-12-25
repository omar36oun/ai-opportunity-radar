'use strict';
// HTTP contract of the evidence-based views, and proof that derived assessments are never persisted.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createApp } = require('../src/app');
const { writeAtomic } = require('../src/db/store');

const NOW = Date.parse('2026-12-15T12:00:00Z');
const iso = (d) => new Date(NOW - d * 86400000).toISOString();
const src = (label, family, title, days) => ({
  source: label, family: family, title: title, url: 'https://example.com/' + encodeURIComponent(title), domain: 'example.com',
  timestamp: iso(0), retrievedAt: iso(0), observedAt: days === null ? null : iso(days)
});
const live = (id, title, sources) => ({ id: id, title: title, mode: 'global', firstSeen: '2026-12-10', lastSeen: '2026-12-14', rating: 'none', sources: sources });

const SEED = [
  live('live-vest', 'Heated vest powered by a power bank for cold winter days', [
    src('Hacker News', 'hacker-news', 'Heated vest powered by a power bank for cold winter days', 1),
    src('Google News: Amazon', 'google-news', 'Heated vest powered by a power bank for cold winter days', 2)
  ]),
  live('live-lamp', 'Rechargeable LED desk lamp with wireless charging base', [src('Hacker News', 'hacker-news', 'Rechargeable LED desk lamp with wireless charging base', 1)]),
  live('live-news', 'Central bank holds interest rates steady', [src('Google News: Amazon', 'google-news', 'Central bank holds interest rates steady', 1)]),
  live('live-guide', 'Best portable heaters of 2026, tested and ranked', [src('Hacker News', 'hacker-news', 'Best portable heaters of 2026, tested and ranked', 1)])
];

async function withServer(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'radar-scoring-'));
  const dbFile = path.join(dir, 'db.json');
  writeAtomic(dbFile, { products: SEED });
  const app = createApp({ dbFile, now: () => NOW });
  const srv = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try {
    await fn({ base: 'http://127.0.0.1:' + srv.address().port, dbFile });
  } finally {
    srv.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('/api/products adds a lean assessment and keeps every legacy field', async () => {
  await withServer(async ({ base }) => {
    const { products } = await (await fetch(base + '/api/products')).json();
    const vest = products.find((p) => p.id === 'live-vest');
    assert.ok(vest.sixRules && vest.sixRules.scorer.status === 'legacy-baseline', 'legacy score still present and labelled');
    assert.strictEqual(vest.assessment.methodology, 'product.v2@2.0.0');
    assert.strictEqual(vest.assessment.status, 'corroborated');
    assert.strictEqual(vest.assessment.evidence, undefined, 'list payload stays lean');
    assert.ok(vest.assessment.evidenceCount > 0);
    assert.strictEqual(products.find((p) => p.id === 'live-news').assessment.status, 'irrelevant');
  });
});

test('/api/v2/opportunities ranks only ranked statuses first and hides nothing', async () => {
  await withServer(async ({ base }) => {
    const r = await (await fetch(base + '/api/v2/opportunities')).json();
    assert.strictEqual(r.ok, true);
    assert.strictEqual(r.count, SEED.length + require('../src/data/seed-products').length, 'live entities plus the shipped samples');
    const ids = r.opportunities.map((o) => o.id);
    assert.deepStrictEqual(ids.slice(0, 2), ['live-vest', 'live-lamp'], 'corroborated outranks a single-family early signal');
    r.opportunities.slice(2).forEach((o) => assert.strictEqual(o.assessment.rankScore, null));
    assert.ok(r.opportunities.every((o) => o.legacy.validated === false));
    assert.ok(/none of them is a validated commercial opportunity/.test(r.note));

    const only = await (await fetch(base + '/api/v2/opportunities?status=irrelevant')).json();
    assert.deepStrictEqual(only.opportunities.map((o) => o.id), ['live-news']);
    const none = await (await fetch(base + '/api/v2/opportunities?category=business')).json();
    assert.strictEqual(none.count, 0);
  });
});

test('/api/v2/opportunities/:id returns the evidence and the labelled legacy score', async () => {
  await withServer(async ({ base }) => {
    const r = await (await fetch(base + '/api/v2/opportunities/live-vest')).json();
    assert.strictEqual(r.ok, true);
    const types = new Set(r.assessment.evidence.map((e) => e.class));
    assert.ok(types.has('measurement') && types.has('inference') && types.has('assumption'));
    r.assessment.evidence.forEach((e) => {
      assert.ok(e.provenance.family);
      assert.ok('observedAt' in e && 'retrievedAt' in e);
      assert.ok(Array.isArray(e.limitations));
    });
    assert.strictEqual(r.legacy.scorer.validated, false);
    assert.ok(/not validated/i.test(r.legacy.note));
  });
});

test('/api/v2/opportunities/:id rejects bad ids and 404s unknown ones without echoing them', async () => {
  await withServer(async ({ base }) => {
    const missing = await fetch(base + '/api/v2/opportunities/%3Cscript%3Ealert(1)%3C%2Fscript%3E');
    assert.strictEqual(missing.status, 404);
    assert.ok(!(await missing.text()).includes('<script>'));
    assert.strictEqual((await fetch(base + '/api/v2/opportunities/' + 'x'.repeat(200))).status, 400);
    assert.strictEqual((await fetch(base + '/api/v2/opportunities/..%2F..%2Fetc%2Fpasswd')).status, 404);
  });
});

test('/api/v2/scorers lists every methodology and marks none as validated', async () => {
  await withServer(async ({ base }) => {
    const r = await (await fetch(base + '/api/v2/scorers')).json();
    assert.deepStrictEqual(r.scorers.map((s) => s.id).sort(), ['business.v1', 'product.v1', 'product.v2', 'tech.v1', 'trend.v1']); // radar scorers added in phase 2-4
    assert.ok(r.scorers.every((s) => s.validated === false));
    assert.ok(r.categories.includes('ai-tech') && r.categories.includes('business'));
  });
});

test('assessments are derived on read and never written to the database', async () => {
  await withServer(async ({ base, dbFile }) => {
    await fetch(base + '/api/products');
    await fetch(base + '/api/v2/opportunities');
    assert.ok(!/"assessment"/.test(fs.readFileSync(dbFile, 'utf8')), 'reads must not persist derived data');
    const res = await post(base + '/api/rate', { id: 'live-vest', rating: 'winner' });
    assert.strictEqual(res.status, 200);
    assert.strictEqual((await res.json()).product.assessment.status, 'corroborated');
    const stored = fs.readFileSync(dbFile, 'utf8');
    assert.ok(!/"assessment"/.test(stored), 'a rating write must not persist the assessment');
    assert.strictEqual(JSON.parse(stored).products.find((p) => p.id === 'live-vest').rating, 'winner');
  });
});

test('a user rating of "winner" does not change the evidence status', async () => {
  await withServer(async ({ base }) => {
    await post(base + '/api/rate', { id: 'live-news', rating: 'winner' });
    const r = await (await fetch(base + '/api/v2/opportunities/live-news')).json();
    assert.strictEqual(r.assessment.status, 'irrelevant');
    assert.strictEqual(r.assessment.rankScore, null);
  });
});

test('OpenAPI document lists the new endpoints', async () => {
  await withServer(async ({ base }) => {
    const paths = Object.keys((await (await fetch(base + '/api/openapi.json')).json()).paths);
    ['/api/v2/opportunities', '/api/v2/opportunities/{id}', '/api/v2/scorers', '/api/v2/collectors'].forEach((p) => assert.ok(paths.includes(p), p));
  });
});
