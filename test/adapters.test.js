'use strict';
const test = require('node:test');
const assert = require('node:assert');

const {
  parseRssFeed,
  runAllAdaptersIsolated,
  resetAdapterCache,
  listAdapterNames
} = require('../src/adapters');

const RSS = [
  '<rss><channel>',
  '<item><title><![CDATA[Quiet Bathroom Dehumidifier Review - Example News]]></title><link>https://example.com/a</link></item>',
  '<item><title>Short</title><link>https://example.com/b</link></item>',
  '<item><title>Heated &amp; &quot;smart&quot; faucet launches in winter</title><link>javascript:alert(1)</link></item>',
  '<item><title><![CDATA[<img src=x onerror=alert(1)>Injected gadget headline here]]></title><link>https://example.com/d</link></item>',
  '<item><title>Fifth headline that is beyond the limit</title><link>https://example.com/e</link></item>',
  '</channel></rss>'
].join('');

test('parseRssFeed extracts, cleans and limits items', () => {
  const items = parseRssFeed(RSS, 'Test Feed', 'local', 'winter');
  assert.strictEqual(items.length, 3);
  assert.strictEqual(items[0].title, 'Quiet Bathroom Dehumidifier Review');
  assert.strictEqual(items[0].url, 'https://example.com/a');
  assert.strictEqual(items[0].source, 'Test Feed');
  // too-short titles are skipped; unsafe link schemes are dropped
  assert.ok(items.every((i) => i.title.length > 12));
  assert.strictEqual(items[1].url, '');
  assert.strictEqual(items[1].title, 'Heated & "smart" faucet launches in winter');
  assert.ok(items.every((i) => !/[<>]/.test(i.title)));
});

test('parseRssFeed tolerates empty or malformed input', () => {
  assert.deepStrictEqual(parseRssFeed('', 'S', 'local', 'winter'), []);
  assert.deepStrictEqual(parseRssFeed(null, 'S', 'local', 'winter'), []);
  assert.deepStrictEqual(parseRssFeed('<item><title>', 'S', 'local', 'winter'), []);
});

test('one failing adapter is isolated and reported; the others still deliver', async () => {
  resetAdapterCache();
  const adapters = [
    { name: 'good', run: async () => [{ title: 'A good product signal', source: 'good' }] },
    { name: 'bad', run: async () => { throw new Error('HTTP 403'); } },
    { name: 'weird', run: async () => 'not-an-array' }
  ];
  const { signals, adapterReport } = await runAllAdaptersIsolated(adapters);
  assert.strictEqual(signals.length, 1);
  const byName = Object.fromEntries(adapterReport.map((r) => [r.adapter, r]));
  assert.strictEqual(byName.good.status, 'ok');
  assert.strictEqual(byName.bad.status, 'isolated_failure');
  assert.match(byName.bad.error, /403/);
  assert.strictEqual(byName.weird.count, 0);
});

test('adapter results are cached briefly to avoid hammering sources', async () => {
  resetAdapterCache();
  let calls = 0;
  const adapters = [{ name: 'counted', run: async () => { calls++; return [{ title: 'Cached signal title', source: 'c' }]; } }];
  await runAllAdaptersIsolated(adapters);
  const second = await runAllAdaptersIsolated(adapters);
  assert.strictEqual(calls, 1);
  assert.strictEqual(second.adapterReport[0].status, 'cached');
});

test('a forced run (the Update all button) bypasses the short cache and fetches again', async () => {
  resetAdapterCache();
  let calls = 0;
  const adapters = [{ name: 'counted-forced', run: async () => { calls++; return [{ title: 'Fresh signal title', source: 'c' }]; } }];
  await runAllAdaptersIsolated(adapters);
  const forced = await runAllAdaptersIsolated(adapters, { force: true });
  assert.strictEqual(calls, 2, 'the source is asked again');
  assert.strictEqual(forced.adapterReport[0].status, 'ok');
});

test('the built-in adapter list is non-empty and honestly named', () => {
  const names = listAdapterNames();
  assert.ok(names.length >= 7);
  assert.ok(names.some((n) => n.startsWith('Google News:')));
});
