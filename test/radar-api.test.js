'use strict';
/**
 * HTTP-level tests for the radar API: refresh orchestration, listing, user state, settings,
 * export and the security properties of each. A fake runner replaces the network.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/app');
const { makeSignal } = require('../src/radar/signal');
const registry = require('../src/collectors/registry');
const { csvCell } = require('../src/radar/api');

const NOW = Date.parse('2026-12-25T12:00:00Z');
const NOW_ISO = new Date(NOW).toISOString();
const DAY = 86400000;
const meta = (id) => registry.COLLECTORS.find((c) => c.id === id);
const sig = (collector, f) => makeSignal(meta(collector), f, NOW_ISO);

function signals() {
  const out = [];
  for (let i = 0; i < 8; i++) {
    out.push(sig('github-new-repos', { category: 'ai-tech', kind: 'repo', identity: ['github:o/r' + i], title: 'o/r' + i, text: 'An agent toolkit', url: 'https://github.com/o/r' + i, metrics: { stars: 100 + i * 120 }, facts: { createdAt: new Date(NOW - 6 * DAY).toISOString(), pushedAt: new Date(NOW - DAY).toISOString(), license: 'MIT' }, observedAt: NOW_ISO }));
  }
  out.push(sig('github-new-repos', { category: 'ai-tech', kind: 'repo', identity: ['github:evil/x'], title: '=HYPERLINK("http://evil.example","click")', text: '<img src=x onerror=alert(1)>', url: 'javascript:alert(1)', metrics: { stars: 5 }, observedAt: NOW_ISO }));
  out.push(sig('wikipedia-pageviews', { category: 'market-trend', kind: 'topic-series', identity: ['topic:en:heat pump'], title: 'Heat pump', metrics: { lastWeek: 4400, baselineWeek: 2100, total28d: 10700, weeklyGrowth: 1.095 }, facts: { weekly: [2000, 2100, 2200, 4400], lang: 'en' }, observedAt: new Date(NOW - 2 * DAY).toISOString() }));
  return out;
}

function fakeRunner(state) {
  return {
    budgets: { status: (k) => ({ key: k, windows: [] }) },
    run: async (o) => {
      state.calls.push(o);
      if (state.throws) throw new Error('collectors exploded at C:\\secret');
      return { signals: state.signals, report: [{ collectorId: 'github-new-repos', status: 'ok', count: state.signals.length, warnings: [] }] };
    }
  };
}

async function withApp(extra, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'radar-api-'));
  const dbFile = path.join(dir, 'db.json');
  const state = { calls: [], signals: signals(), throws: false };
  const adapterRuns = { n: 0 };
  const app = createApp(Object.assign({
    dbFile, now: () => NOW, radarRunner: fakeRunner(state),
    runAdapters: async () => { adapterRuns.n++; return { signals: [], adapterReport: [] }; }
  }, extra));
  const srv = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + srv.address().port;
  try { await fn({ base, dbFile, state, adapterRuns }); } finally { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
}
const send = (method, url, body) => fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body || {}) });
const post = (u, b) => send('POST', u, b);

test('refresh runs products and radar together and persists the entities', async () => {
  await withApp({}, async ({ base, dbFile, adapterRuns, state }) => {
    const r = await (await post(base + '/api/refresh', {})).json();
    assert.equal(r.ok, true);
    assert.equal(adapterRuns.n, 1);
    assert.equal(state.calls.length, 1);
    assert.equal(r.radar.ran, true);
    assert.equal(r.radar.total, 10);
    assert.equal(r.radar.byCategory['ai-tech'], 9);
    assert.equal(r.radar.byCategory['market-trend'], 1);
    const saved = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
    assert.equal(saved.schemaVersion, 2);
    assert.equal(saved.opportunities.length, 10);
    assert.equal(saved.settings.lastRefresh.total, 10);
  });
});

test('scope limits what a refresh touches', async () => {
  await withApp({}, async ({ base, adapterRuns, state }) => {
    await post(base + '/api/refresh', { scope: 'products' });
    assert.equal(state.calls.length, 0, 'products scope never contacts radar collectors');
    await post(base + '/api/refresh', { scope: 'radar', force: true });
    assert.equal(adapterRuns.n, 1, 'radar scope never runs product adapters');
    assert.equal(state.calls.length, 1);
    assert.equal(state.calls[0].force, true);
  });
});

test('a radar crash is isolated: the refresh still succeeds and says so', async () => {
  await withApp({}, async ({ base, state }) => {
    state.throws = true;
    const res = await post(base + '/api/refresh', {});
    assert.equal(res.status, 200);
    const r = await res.json();
    assert.equal(r.radar.report[0].status, 'isolated_failure');
    assert.ok(!/secret|exploded/.test(JSON.stringify(r)), 'internal error text must not reach the client');
  });
});

test('an app without a radar runner (offline/test mode) reports that radar did not run', async () => {
  await withApp({ radarRunner: null }, async ({ base }) => {
    const r = await (await post(base + '/api/refresh', {})).json();
    assert.equal(r.radar.ran, false);
    const o = await (await fetch(base + '/api/v2/radar/overview')).json();
    assert.equal(o.enabled, false);
  });
});

test('opportunities list covers every category and filters by category, status and text', async () => {
  await withApp({}, async ({ base }) => {
    await post(base + '/api/refresh', {});
    const all = await (await fetch(base + '/api/v2/opportunities')).json();
    assert.ok(all.opportunities.some((o) => o.category === 'product'));
    assert.ok(all.opportunities.some((o) => o.category === 'ai-tech'));
    const tech = await (await fetch(base + '/api/v2/opportunities?category=ai-tech')).json();
    assert.equal(tech.count, 9);
    assert.ok(tech.opportunities.every((o) => o.category === 'ai-tech'));
    const trend = await (await fetch(base + '/api/v2/opportunities?category=market-trend')).json();
    assert.equal(trend.opportunities[0].title, 'Heat pump');
    const q = await (await fetch(base + '/api/v2/opportunities?category=ai-tech&q=o%2Fr3')).json();
    assert.equal(q.count, 1);
    const early = await (await fetch(base + '/api/v2/opportunities?category=ai-tech&status=early_signal')).json();
    assert.ok(early.opportunities.every((o) => o.assessment.status === 'early_signal'));
    assert.ok(early.opportunities.every((o) => o.assessment.evidence === undefined), 'list responses omit the evidence records');
  });
});

test('detail view of a radar opportunity returns every evidence record with its limitations', async () => {
  await withApp({}, async ({ base }) => {
    await post(base + '/api/refresh', {});
    const list = await (await fetch(base + '/api/v2/opportunities?category=ai-tech&q=o%2Fr7')).json();
    const d = await (await fetch(base + '/api/v2/opportunities/' + list.opportunities[0].id)).json();
    assert.equal(d.ok, true);
    assert.ok(d.assessment.evidence.length > 0);
    assert.ok(d.assessment.evidence.filter((e) => e.class !== 'fact').every((e) => e.limitations.length > 0));
    assert.equal((await fetch(base + '/api/v2/opportunities/opp-000000000000')).status, 404);
  });
});

test('user state: saved, persisted, never overwritten by a refresh, and validated only by the user', async () => {
  await withApp({}, async ({ base, dbFile }) => {
    await post(base + '/api/refresh', {});
    const list = await (await fetch(base + '/api/v2/opportunities?category=ai-tech&q=o%2Fr7')).json();
    const id = list.opportunities[0].id;
    assert.notEqual(list.opportunities[0].assessment.status, 'validated');
    const ok = await post(base + '/api/v2/opportunities/' + id + '/state', { state: 'watch', note: 'revisit in January' });
    assert.equal(ok.status, 200);
    await post(base + '/api/refresh', { force: true });
    const saved = await (await fetch(base + '/api/v2/opportunities?state=saved')).json();
    assert.equal(saved.count, 1);
    assert.equal(saved.opportunities[0].user.note, 'revisit in January');
    assert.equal(JSON.parse(fs.readFileSync(dbFile, 'utf8')).opportunities.find((o) => o.id === id).user.state, 'watch');
    await post(base + '/api/v2/opportunities/' + id + '/state', { state: 'validated', note: 'I interviewed three buyers' });
    assert.equal((await (await fetch(base + '/api/v2/opportunities/' + id)).json()).opportunity.user.state, 'validated');
  });
});

test('user state: invalid ids, states and unknown opportunities are rejected', async () => {
  await withApp({}, async ({ base }) => {
    await post(base + '/api/refresh', {});
    assert.equal((await post(base + '/api/v2/opportunities/not-an-id/state', { state: 'watch' })).status, 400);
    assert.equal((await post(base + '/api/v2/opportunities/opp-aaaaaaaaaaaa/state', { state: 'watch' })).status, 404);
    const list = await (await fetch(base + '/api/v2/opportunities?category=ai-tech')).json();
    const id = list.opportunities[0].id;
    assert.equal((await post(base + '/api/v2/opportunities/' + id + '/state', { state: 'approved' })).status, 400);
    assert.equal((await post(base + '/api/v2/opportunities/' + id + '/state', '{broken')).status, 400);
  });
});

test('dismissed items are hidden from the default list but not deleted', async () => {
  await withApp({}, async ({ base }) => {
    await post(base + '/api/refresh', {});
    const id = (await (await fetch(base + '/api/v2/opportunities?category=ai-tech&q=o%2Fr1')).json()).opportunities[0].id;
    await post(base + '/api/v2/opportunities/' + id + '/state', { state: 'dismissed' });
    assert.equal((await (await fetch(base + '/api/v2/opportunities?category=ai-tech')).json()).count, 8);
    assert.equal((await (await fetch(base + '/api/v2/opportunities?category=ai-tech&includeDismissed=1')).json()).count, 9);
    assert.equal((await (await fetch(base + '/api/v2/opportunities?state=dismissed')).json()).count, 1);
  });
});

test('settings: validated, persisted, and unknown keys or collectors are rejected', async () => {
  await withApp({}, async ({ base, state }) => {
    const d = await (await fetch(base + '/api/v2/settings')).json();
    assert.equal(d.settings.usingDefaultTopics, true);
    assert.ok(d.settings.trendTopics.length >= 10);
    const put = (b) => send('PUT', base + '/api/v2/settings', b);
    assert.equal((await put({ nonsense: 1 })).status, 400);
    assert.equal((await put({ disabledCollectors: ['made-up'] })).status, 400);
    assert.equal((await put({ refreshOnStart: 'yes' })).status, 400);
    assert.equal((await put([])).status, 400);
    const r = await (await put({ trendTopics: [{ title: 'Quantum computing', lang: 'en' }, { title: 'x', lang: 'en' }, { title: '<b>', lang: 'zz' }], disabledCollectors: ['lobsters-hottest'], refreshOnStart: true })).json();
    assert.equal(r.ok, true);
    assert.equal(r.rejectedTopics, 2, '"x" is too short and "<b>" is reduced to a single letter');
    assert.deepEqual(r.settings.trendTopics.map((t) => t.title), ['Quantum computing']);
    await post(base + '/api/refresh', {});
    assert.deepEqual(state.calls[0].settings.disabledCollectors, ['lobsters-hottest']);
    assert.equal(state.calls[0].settings.trendTopics.length, 1);
    const again = await (await fetch(base + '/api/v2/settings')).json();
    assert.equal(again.settings.refreshOnStart, true);
  });
});

test('saving settings never disturbs stored products or radar entities', async () => {
  await withApp({}, async ({ base, dbFile }) => {
    await post(base + '/api/refresh', {});
    const before = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
    await send('PUT', base + '/api/v2/settings', { refreshOnStart: true });
    const after = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
    assert.deepEqual(after.products, before.products);
    assert.deepEqual(after.opportunities, before.opportunities);
  });
});

test('overview reports counts per category and the last refresh per collector', async () => {
  await withApp({}, async ({ base }) => {
    const empty = await (await fetch(base + '/api/v2/radar/overview')).json();
    assert.equal(empty.lastRefresh, null);
    await post(base + '/api/refresh', {});
    const o = await (await fetch(base + '/api/v2/radar/overview')).json();
    assert.equal(o.counts['ai-tech'].total, 9);
    assert.equal(o.lastRefresh.report[0].collectorId, 'github-new-repos');
    assert.match(o.note, /not a verdict|Nothing here is a validated/i);
  });
});

test('export: CSV neutralises spreadsheet formulas, quotes commas, and carries the methodology', async () => {
  await withApp({}, async ({ base }) => {
    await post(base + '/api/refresh', {});
    const res = await fetch(base + '/api/v2/export?format=csv&category=ai-tech');
    assert.match(res.headers.get('content-type'), /text\/csv/);
    const text = await res.text();
    assert.ok(!/(^|,)=HYPERLINK/m.test(text), 'a cell must never start with = in the export');
    assert.ok(text.includes("'=HYPERLINK"));
    assert.ok(text.includes('tech.v1@1.0.0'));
    assert.equal(csvCell('a,b'), '"a,b"');
    assert.equal(csvCell('+1'), "'+1");
    assert.equal(csvCell('-1'), "'-1");
    assert.equal(csvCell('@x'), "'@x");
    assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  });
});

test('export: markdown and JSON work and keep the not-a-verdict note', async () => {
  await withApp({}, async ({ base }) => {
    await post(base + '/api/refresh', {});
    const md = await (await fetch(base + '/api/v2/export?format=md&category=market-trend')).text();
    assert.match(md, /Heat pump/);
    assert.match(md, /not a verdict|not validated|evidence levels/i);
    const js = await (await fetch(base + '/api/v2/export?format=json&category=market-trend')).json();
    assert.equal(js.count, 1);
  });
});

test('XSS and unsafe links: markup is stripped at the contract and javascript: URLs are dropped', async () => {
  await withApp({}, async ({ base }) => {
    await post(base + '/api/refresh', {});
    const list = await (await fetch(base + '/api/v2/opportunities?category=ai-tech&q=hyperlink')).json();
    const row = list.opportunities[0];
    assert.equal(row.url, null);
    assert.ok(!/<img|onerror/.test(JSON.stringify(row)));
  });
});

test('collectors endpoint now lists the radar sources with licence status and key presence only', async () => {
  await withApp({}, async ({ base }) => {
    const c = await (await fetch(base + '/api/v2/collectors')).json();
    const radar = c.collectors.filter((x) => x.pipeline === 'radar');
    assert.equal(radar.length, 18);   // 10 original sources + 6 feeds + Hugging Face papers + DEV Community
    radar.forEach((x) => { assert.equal(x.personalUseOnly, true); assert.equal(typeof x.keyConfigured, 'boolean'); });
    assert.ok(!JSON.stringify(c).match(/ghp_|Bearer /));
  });
});
