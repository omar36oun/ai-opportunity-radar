'use strict';
// Contract tests: every adapter, fed a recorded-shape fixture through an injected fetch,
// must return clean, correctly attributed signals. No network is used.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const adapters = require('../src/adapters/index');
const registry = require('../src/collectors/registry');

const FIX = path.join(__dirname, 'fixtures', 'adapters');
const read = (name) => fs.readFileSync(path.join(FIX, name), 'utf8');

function bodyFor(url) {
  if (/reddit\.com/.test(url)) return read('reddit.json');
  if (/hn\.algolia\.com/.test(url)) return read('hacker-news.json');
  if (/suggestqueries\.google\.com/.test(url)) return read('autocomplete.json');
  if (/news\.google\.com/.test(url)) return read('google-news.xml');
  if (/thegadgetflow|yankodesign|engadget|gizmodo|wired\.com/.test(url)) return read('feed.xml');
  throw new Error('unexpected URL in test: ' + url);
}

function makeFetch(calls) {
  return async function (url) {
    if (calls) calls.push(url);
    const body = bodyFor(url);
    return { ok: true, status: 200, text: async () => body, json: async () => JSON.parse(body) };
  };
}

// The fixtures are dated December 2026; the adapters only keep what is recent, so they are asked as of this day.
const NOW = () => Date.parse('2026-12-20T00:00:00Z');
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

test('every adapter has a registry entry whose labels match what it emits', async () => {
  for (const adapter of adapters.listAdapters()) {
    const meta = registry.byId(adapter.id);
    assert.ok(meta, 'no registry entry for adapter id ' + adapter.id);
    assert.strictEqual(meta.adapterName, adapter.name);
    const items = await adapter.run({ fetch: makeFetch(), now: NOW });
    assert.ok(Array.isArray(items) && items.length > 0, adapter.id + ' returned no items from its fixture');
    items.forEach((i) => assert.strictEqual(i.source, meta.sourceLabel, adapter.id + ' emitted an unregistered source label'));
  }
});

test('adapter output obeys the signal contract', async () => {
  for (const adapter of adapters.listAdapters()) {
    const items = await adapter.run({ fetch: makeFetch(), now: NOW });
    assert.ok(items.length <= 8, adapter.id + ' exceeded the per-run limit');
    for (const i of items) {
      assert.strictEqual(typeof i.title, 'string');
      assert.ok(i.title.length > 0);
      assert.ok(!/[<>]/.test(i.title), adapter.id + ': markup survived in title: ' + i.title);
      assert.ok(!i.url || /^https?:\/\//.test(i.url), adapter.id + ': non-http(s) url survived: ' + i.url);
      assert.match(i.timestamp, ISO);
      assert.ok(i.observedAt === null || ISO.test(i.observedAt), adapter.id + ': observedAt must be ISO or null');
      assert.ok(['local', 'dropship'].includes(i.mode));
    }
  }
});

test('reddit: drops pinned posts, strips markup, refuses javascript: links, uses the post date', async () => {
  const reddit = adapters.listAdapters().find((a) => a.id === 'reddit-didntknowiwantedthat');
  const items = await reddit.run({ fetch: makeFetch() });
  assert.strictEqual(items.length, 2);
  assert.ok(!items.some((i) => /rules/i.test(i.title)));
  assert.ok(items.every((i) => !/script/i.test(i.title)));
  assert.ok(items.every((i) => /^https:\/\//.test(i.url)));
  assert.strictEqual(items[0].observedAt, new Date(1765800000 * 1000).toISOString());
});

test('hacker news: skips untitled hits, falls back to the discussion link, keeps the story date', async () => {
  const hn = adapters.listAdapters().find((a) => a.id === 'hacker-news-search');
  const items = await hn.run({ fetch: makeFetch() });
  assert.strictEqual(items.length, 2);
  assert.strictEqual(items[1].url, 'https://news.ycombinator.com/item?id=102');
  assert.strictEqual(items[0].observedAt, '2026-12-14T10:00:00.000Z');
});

test('autocomplete: observation time is the retrieval time, because the source has no date', async () => {
  const ac = adapters.listAdapters().find((a) => a.id === 'google-autocomplete');
  const items = await ac.run({ fetch: makeFetch() });
  assert.strictEqual(items.length, 2);
  items.forEach((i) => assert.strictEqual(i.observedAt, i.timestamp));
  assert.strictEqual(registry.byId('google-autocomplete').observedAtBasis, 'retrieval');
});

test('google news: removes publisher suffix and markup, drops short titles, parses pubDate', async () => {
  const gn = adapters.listAdapters().find((a) => a.id === 'google-news-amazon');
  const items = await gn.run({ fetch: makeFetch(), now: NOW });
  assert.strictEqual(items.length, 4, 'every valid recent entry is kept (up to 8)');
  assert.strictEqual(items[0].title, 'Compact heater with tip-over protection');
  assert.strictEqual(items[0].observedAt, '2026-12-14T08:30:00.000Z');
  assert.ok(!items.some((i) => i.title === 'Short one'));
  const noDate = items.find((i) => /Smart plug/.test(i.title));
  assert.strictEqual(noDate.observedAt, null, 'missing pubDate stays unknown');
  assert.ok(!noDate.url || /^https?:/.test(noDate.url));
});

test('runner: signals leave with collector, family, retrievedAt and observedAt', async () => {
  adapters.resetAdapterCache();
  const { signals } = await adapters.runAllAdaptersIsolated(undefined, { fetch: makeFetch(), env: {}, now: NOW });
  assert.ok(signals.length > 0);
  for (const s of signals) {
    assert.ok(s.collectorId, 'collectorId missing');
    assert.ok(s.family, 'family missing');
    assert.match(s.retrievedAt, ISO);
    assert.ok('observedAt' in s);
  }
  const newsFamilies = new Set(signals.filter((s) => /^Google News/.test(s.source)).map((s) => s.family));
  assert.deepStrictEqual(Array.from(newsFamilies), ['google-news'], 'all Google News adapters are one family');
});

test('runner: reddit is disabled by default and makes no request; env switch enables it', async () => {
  adapters.resetAdapterCache();
  const calls = [];
  const off = await adapters.runAllAdaptersIsolated(undefined, { fetch: makeFetch(calls), env: {} });
  const rep = off.adapterReport.find((r) => r.adapter === 'Reddit Viral Gadgets');
  assert.strictEqual(rep.status, 'disabled');
  assert.ok(!calls.some((u) => /reddit\.com/.test(u)));

  adapters.resetAdapterCache();
  const on = await adapters.runAllAdaptersIsolated(undefined, { fetch: makeFetch(calls), env: { RADAR_ENABLE_REDDIT: '1' } });
  assert.strictEqual(on.adapterReport.find((r) => r.adapter === 'Reddit Viral Gadgets').status, 'ok');
  assert.ok(calls.some((u) => /reddit\.com/.test(u)));
});

test('runner: commercial mode excludes every source that is not cleared and makes no request', async () => {
  adapters.resetAdapterCache();
  const calls = [];
  const res = await adapters.runAllAdaptersIsolated(undefined, { fetch: makeFetch(calls), env: { RADAR_COMMERCIAL_MODE: '1', RADAR_ENABLE_REDDIT: '1' } });
  assert.strictEqual(calls.length, 0);
  assert.strictEqual(res.signals.length, 0);
  res.adapterReport.forEach((r) => assert.strictEqual(r.status, 'excluded_commercial_mode'));
});

test('runner: a failing or malformed source is isolated and the others still deliver', async () => {
  adapters.resetAdapterCache();
  const flaky = async function (url) {
    if (/hn\.algolia\.com/.test(url)) throw new Error('HTTP 503');
    if (/suggestqueries/.test(url)) return { ok: true, status: 200, text: async () => 'not json', json: async () => JSON.parse('not json') };
    return makeFetch()(url);
  };
  const { signals, adapterReport } = await adapters.runAllAdaptersIsolated(undefined, { fetch: flaky, env: {} });
  const by = Object.fromEntries(adapterReport.map((r) => [r.adapter, r.status]));
  assert.strictEqual(by['Hacker News Show/Hardware'], 'isolated_failure');
  assert.strictEqual(by['Google Buyer-Intent Autocomplete'], 'isolated_failure');
  assert.strictEqual(by['Google News: Amazon trend headlines'], 'ok');
  assert.ok(signals.length > 0);
});
