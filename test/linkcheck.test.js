'use strict';
/** "Is the original page still there?": what is checked, what counts as dead, and what it changes. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { checkLinks, isCheckable, verdict, MAX_PER_RUN } = require('../src/quality/linkcheck');
const { createApp } = require('../src/app');

const NOW = Date.parse('2026-12-30T12:00:00Z');
const deps = (fetch) => ({ fetch, now: () => NOW });

test('only real article pages are checked: not Google News redirects, not shop search pages', () => {
  assert.equal(isCheckable('https://example.com/a'), true);
  assert.equal(isCheckable('https://news.google.com/rss/articles/CBMi123'), false);
  assert.equal(isCheckable('https://www.aliexpress.com/w/wholesale-heater.html'), false);
  assert.equal(isCheckable(null), false);
  assert.equal(isCheckable('javascript:alert(1)'), false);
});

test('404 and 410 are dead for good; a timeout, 403, 429 or 503 is only a bad moment', () => {
  const at = new Date(NOW).toISOString();
  assert.deepEqual(verdict({ status: 200 }, null, at), { at, ok: true, status: 200, permanent: false });
  assert.equal(verdict({ status: 404 }, null, at).permanent, true);
  assert.equal(verdict({ status: 410 }, null, at).permanent, true);
  [403, 429, 500, 503].forEach((s) => { const v = verdict({ status: s }, null, at); assert.equal(v.ok, false); assert.equal(v.permanent, false, String(s)); });
  assert.equal(verdict(null, Object.assign(new Error('x'), { code: 'ENOTFOUND' }), at).permanent, true);
  assert.equal(verdict(null, Object.assign(new Error('x'), { code: 'ETIMEDOUT' }), at).permanent, false);
});

test('a bounded number per run, newest first, a few at a time, and recent checks are not repeated', async () => {
  const items = Array.from({ length: 40 }, (_, i) => ({ id: 'i' + String(i).padStart(2, '0'), url: 'https://example.com/' + i, lastSeen: '2026-12-' + String(1 + (i % 28)).padStart(2, '0') }));
  items.push({ id: 'checked', url: 'https://example.com/c', lastSeen: '2026-12-31', linkCheck: { at: new Date(NOW - 3600000).toISOString(), ok: true } });
  let active = 0; let peak = 0; const asked = [];
  const out = await checkLinks(items, deps(async (url) => { active++; peak = Math.max(peak, active); asked.push(url); await new Promise((r) => setTimeout(r, 5)); active--; return { status: 200 }; }));
  assert.equal(out.size, MAX_PER_RUN);
  assert.ok(peak <= 5, 'at most five at once, saw ' + peak);
  assert.ok(!asked.includes('https://example.com/c'), 'checked an hour ago: left alone');
});

test('a failing check never throws and is recorded', async () => {
  const out = await checkLinks([{ id: 'a', url: 'https://gone.example/x', lastSeen: '2026-12-29' }], deps(async () => { throw Object.assign(new Error('nope'), { code: 'ENOTFOUND' }); }));
  assert.equal(out.get('a').permanent, true);
});

async function withApp(checkFetch, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'radar-link-'));
  const dbFile = path.join(dir, 'db.json');
  const signal = (title, url) => ({ title, source: 'Gadget Flow', url, mode: 'dropship', timestamp: new Date(NOW).toISOString(), observedAt: new Date(NOW - 86400000).toISOString(), text: 'A short description written by the publisher about this gadget.', family: 'gadgetflow' });
  const app = createApp({ dbFile, now: () => NOW, radarRunner: null,
    runAdapters: async () => ({ signals: [signal('Smart desk lamp with a built-in charger', 'https://shop.example/lamp'), signal('Foldable keyboard for tablets', 'https://shop.example/keyboard')], adapterReport: [] }),
    checkFetch });
  const srv = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + srv.address().port;
  try { await fn({ base, dbFile }); } finally { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
}

test('a refresh records when each link was checked, and a page that is gone moves the item to review', async () => {
  await withApp(async (url) => ({ status: /keyboard/.test(url) ? 404 : 200 }), async ({ base, dbFile }) => {
    const r = await (await fetch(base + '/api/refresh', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json();
    assert.equal(r.linkCheck.checked, 2);
    assert.equal(r.linkCheck.dead, 1);
    const saved = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
    const lamp = saved.products.find((p) => /lamp/.test(p.title));
    assert.equal(lamp.linkCheck.ok, true);
    const list = await (await fetch(base + '/api/v2/opportunities?category=product')).json();
    const kb = list.opportunities.find((o) => /keyboard/.test(o.title));
    const ln = list.opportunities.find((o) => /lamp/.test(o.title));
    assert.equal(kb.quality.tier, 'review');
    assert.ok(kb.quality.reasons.includes('dead-link'));
    assert.equal(kb.quality.dates.lastCheckedAt !== null, true, 'the last check is shown as its own date');
    assert.equal(ln.quality.tier, 'main');
    assert.equal(ln.sourceLink.direct, true);
    assert.match(ln.blurb.text, /short description written by the publisher/);
  });
});
