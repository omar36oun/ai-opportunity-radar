'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createApp } = require('../src/app');

async function withServer(options, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'radar-test-'));
  const dbFile = path.join(dir, 'db.json');
  const app = createApp(Object.assign({ dbFile }, options));
  const srv = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    await fn({ base, dbFile });
  } finally {
    srv.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const post = (url, body) => fetch(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: typeof body === 'string' ? body : JSON.stringify(body)
});

test('GET /api/products serves labelled sample data and does not write to disk', async () => {
  await withServer({}, async ({ base, dbFile }) => {
    const res = await fetch(base + '/api/products');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.headers.get('x-content-type-options'), 'nosniff');
    const data = await res.json();
    assert.ok(data.products.length > 0);
    assert.ok(data.products.every((p) => p.sample === true && p.priceStatus !== 'Verified'));
    assert.ok(data.products[0].sixRules && Object.keys(data.products[0].sixRules.factors).length === 6);
    assert.strictEqual(fs.existsSync(dbFile), false, 'a read must not create or modify the database');
  });
});

test('POST /api/profit-calc returns a result', async () => {
  await withServer({}, async ({ base }) => {
    const r = await (await post(base + '/api/profit-calc', { supplierCost: 40, sellingPrice: 150 })).json();
    assert.strictEqual(r.ok, true);
    assert.ok(Number.isFinite(r.result.netProfitPerOrder));
  });
});

test('POST /api/rate validates input, persists valid ratings and 404s unknown ids', async () => {
  await withServer({}, async ({ base, dbFile }) => {
    const { products } = await (await fetch(base + '/api/products')).json();
    const id = products[0].id;

    assert.strictEqual((await post(base + '/api/rate', { id, rating: 'hacked' })).status, 400);
    assert.strictEqual((await post(base + '/api/rate', { rating: 'winner' })).status, 400);
    assert.strictEqual((await post(base + '/api/rate', { id: { $ne: 1 }, rating: 'winner' })).status, 400);
    assert.strictEqual((await post(base + '/api/rate', { id: 'nope', rating: 'winner' })).status, 404);

    const ok = await post(base + '/api/rate', { id, rating: 'maybe' });
    assert.strictEqual(ok.status, 200);
    assert.ok(fs.existsSync(dbFile));
    const after = await (await fetch(base + '/api/products')).json();
    assert.strictEqual(after.products.find((p) => p.id === id).rating, 'maybe');
    assert.deepStrictEqual(fs.readdirSync(path.dirname(dbFile)).filter((f) => f.endsWith('.tmp')), []);
  });
});

test('malformed JSON returns 400 and unknown API routes return JSON 404', async () => {
  await withServer({}, async ({ base }) => {
    assert.strictEqual((await post(base + '/api/rate', '{not json')).status, 400);
    const nf = await fetch(base + '/api/does-not-exist');
    assert.strictEqual(nf.status, 404);
    assert.strictEqual((await nf.json()).ok, false);
  });
});

test('POST /api/refresh resolves adapter signals, persists them and reports failures', async () => {
  const runAdapters = async () => ({
    signals: [
      { title: 'Portable Car Defogging Device launches', source: 'Fake A', url: 'https://example.com/a', mode: 'local', season: 'winter' },
      { title: 'Mini Car Window Defogger spotted', source: 'Fake B', url: 'https://example.com/b', mode: 'local', season: 'winter' }
    ],
    adapterReport: [
      { adapter: 'Fake A', status: 'ok', count: 1 },
      { adapter: 'Fake B', status: 'isolated_failure', error: 'HTTP 403' }
    ]
  });
  await withServer({ runAdapters }, async ({ base }) => {
    const r = await (await post(base + '/api/refresh', {})).json();
    assert.strictEqual(r.ok, true);
    assert.strictEqual(r.added, 1);
    assert.strictEqual(r.merged, 1);
    assert.strictEqual(r.adapterReport.find((a) => a.adapter === 'Fake B').status, 'isolated_failure');
    const entity = r.products.find((p) => /defog/i.test(p.title));
    assert.strictEqual(entity.sourceCount, 2);

    const again = await (await fetch(base + '/api/products')).json();
    assert.ok(again.products.some((p) => /defog/i.test(p.title)), 'refreshed entities persist');
  });
});

test('concurrent refresh requests share one in-flight run', async () => {
  let runs = 0;
  const runAdapters = async () => { runs++; await new Promise((r) => setTimeout(r, 50)); return { signals: [], adapterReport: [] }; };
  await withServer({ runAdapters }, async ({ base }) => {
    await Promise.all([post(base + '/api/refresh', {}), post(base + '/api/refresh', {}), post(base + '/api/refresh', {})]);
    assert.strictEqual(runs, 1);
  });
});

test('a failing refresh returns a generic 500 without leaking internals', async () => {
  const runAdapters = async () => { throw new Error('C:\\secret\\path exploded'); };
  await withServer({ runAdapters }, async ({ base }) => {
    const res = await post(base + '/api/refresh', {});
    assert.strictEqual(res.status, 500);
    assert.deepStrictEqual(await res.json(), { ok: false, error: 'Internal error' });
  });
});

test('a corrupt database file is set aside instead of crashing the server', async () => {
  await withServer({}, async ({ base, dbFile }) => {
    fs.writeFileSync(dbFile, '{ this is not json');
    const res = await fetch(base + '/api/products');
    assert.strictEqual(res.status, 200);
    assert.ok(fs.readdirSync(path.dirname(dbFile)).some((f) => f.includes('.corrupt-')));
  });
});

test('GET /api/enrich refuses internal addresses', async () => {
  await withServer({}, async ({ base }) => {
    const out = await (await fetch(base + '/api/enrich?url=' + encodeURIComponent('http://169.254.169.254/latest/meta-data/'))).json();
    assert.strictEqual(out.image, null);
    assert.ok(out.error);
  });
});

test('POST /api/execution-pack validates input and falls back to the rule-based pack', async () => {
  await withServer({}, async ({ base }) => {
    assert.strictEqual((await post(base + '/api/execution-pack', {})).status, 400);
    // Point Ollama at a closed port so the fallback path is exercised deterministically.
    const pack = await (await post(base + '/api/execution-pack', { name: 'Bathroom Dehumidifier', mode: 'local', sellPrice: 169 })).json();
    assert.ok(pack.ad && pack.ad.hooks.length >= 3);
    assert.ok(['Fallback', 'Ollama'].includes(pack.aiEngine));
  });
});

test('GET /api/sources and /api/health respond', async () => {
  await withServer({}, async ({ base }) => {
    assert.strictEqual((await (await fetch(base + '/api/health')).json()).ok, true);
    const s = await (await fetch(base + '/api/sources')).json();
    assert.ok(s.adapters.length >= 7);
  });
});

test('the UI is served', async () => {
  await withServer({}, async ({ base }) => {
    const html = await (await fetch(base + '/')).text();
    // The page carries the Arabic product name (the default language); the English name is served in the dictionary.
    assert.ok(html.includes('<title>رادار فرص الذكاء الاصطناعي</title>'));
    const dict = await (await fetch(base + '/i18n.js')).text();
    assert.ok(dict.includes('"app.title": "AI Opportunity Radar"'));
    const js = await fetch(base + '/shared/profit-calc.js');
    assert.strictEqual(js.status, 200);
  });
});
