'use strict';
// Static checks of the browser code without a browser: the page stays Arabic/RTL by default,
// both languages cover every key the code uses, and attacker-controlled feed text cannot
// become markup in the evidence views.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
const html = read('index.html');
const appJs = read('app.js');
const i18nJs = read('i18n.js');

function load() {
  const store = {};
  const sandbox = {
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    document: { readyState: 'loading', addEventListener() {}, getElementById: () => null, querySelectorAll: () => [], documentElement: {} },
    fetch: () => Promise.reject(new Error('offline')),
    setTimeout: () => 0,
    console: console
  };
  sandbox.window = sandbox;
  sandbox.addEventListener = () => {};
  vm.createContext(sandbox);
  vm.runInContext(i18nJs, sandbox);
  vm.runInContext(appJs, sandbox);
  return sandbox;
}

test('the page is still Arabic and right-to-left by default, with the language scripts loaded', () => {
  assert.ok(/<html lang="ar" dir="rtl">/.test(html));
  assert.ok(html.indexOf('<script src="/i18n.js"></script>') !== -1);
  assert.ok(html.indexOf('<script src="/i18n.js"></script>') < html.indexOf('<script src="/app.js"></script>'), 'i18n must load before the app');
});

test('Arabic and English dictionaries have exactly the same keys, none empty', () => {
  const { I18N } = load();
  const ar = Object.keys(I18N.dictionary.ar).sort();
  const en = Object.keys(I18N.dictionary.en).sort();
  assert.deepStrictEqual(ar, en);
  ar.forEach((k) => {
    assert.ok(I18N.dictionary.ar[k].trim() && I18N.dictionary.en[k].trim(), k);
  });
});

test('every translation key used by the page and the app exists', () => {
  const { I18N } = load();
  const keys = new Set(Object.keys(I18N.dictionary.en));
  const used = new Set();
  (html.match(/data-i18n(?:-title)?="([^"]+)"/g) || []).forEach((m) => used.add(m.match(/"([^"]+)"/)[1]));
  (appJs.match(/\bt\("([a-zA-Z0-9_.]+)"\s*[,)]/g) || []).forEach((m) => used.add(m.match(/"([^"]+)"/)[1]));
  ['irrelevant', 'insufficient_evidence', 'early_signal', 'corroborated', 'unsupported_category'].forEach((s) => used.add('status.' + s));
  ['fact', 'measurement', 'estimate', 'inference', 'assumption'].forEach((c) => used.add('ev.class.' + c));
  ['relevance', 'breadth', 'freshness', 'painDriver', 'visualDemo', 'returnRisk', 'demand', 'margin'].forEach((d) => used.add('dim.' + d));
  used.forEach((k) => assert.ok(keys.has(k), 'missing translation key: ' + k));
});

test('t() falls back to English, then to the key, and substitutes parameters', () => {
  const { I18N, t } = load();
  assert.strictEqual(I18N.getLang(), 'ar');
  assert.strictEqual(t('does.not.exist'), 'does.not.exist');
  I18N.dictionary.en['x.y'] = 'Hello {name}';
  assert.strictEqual(t('x.y', { name: 'Omar' }), 'Hello Omar', 'English fallback with parameters');
  I18N.setLang('xx');
  assert.strictEqual(I18N.getLang(), 'ar', 'an unsupported language is ignored');
});

const EVIL = '<img src=x onerror=alert(1)>"><script>alert(2)</script>';

test('XSS: feed text in evidence, reasons and titles is escaped in every evidence view', () => {
  const box = load();
  box.EVIL = EVIL;
  const out = vm.runInContext(`
    var p = { id: 'a"b', title: EVIL, assessment: {
      status: 'early_signal', statusReasons: [EVIL], methodology: EVIL, coverage: 0.5, confidence: 20, score: 60, rankScore: 40, partialScore: null,
      verifyNext: [EVIL],
      dimensions: { relevance: { label: EVIL, weight: 0.2, score: null, missingReason: EVIL, explanation: EVIL } }
    } };
    var ev = { class: 'measurement', claim: EVIL, provenance: { family: EVIL, url: 'javascript:alert(3)' }, observedAt: EVIL, retrievedAt: null, limitations: [EVIL] };
    assessRow(p) + assessmentBlock(p) + evidenceItem(ev) + statusChip({ status: EVIL, statusReasons: [EVIL] });
  `, box);
  assert.ok(!/<img/i.test(out), 'raw <img> reached the markup');
  assert.ok(!/<script/i.test(out), 'raw <script> reached the markup');
  assert.ok(!/href="javascript:/i.test(out), 'a javascript: URL became a link');
  assert.ok(/&lt;img/.test(out), 'the text is shown, escaped');
});

test('XSS: only http(s) provenance URLs become links, and they open safely', () => {
  const box = load();
  const good = vm.runInContext(`evidenceItem({ class: 'fact', claim: 'c', provenance: { family: 'f', url: 'https://example.com/a?b=1&c=2' }, observedAt: null, retrievedAt: '2026-12-01T00:00:00Z', limitations: [] })`, box);
  assert.ok(/href="https:\/\/example\.com\/a\?b=1&amp;c=2"/.test(good));
  assert.ok(/rel="noopener noreferrer"/.test(good));
  const bad = vm.runInContext(`evidenceItem({ class: 'fact', claim: 'c', provenance: { family: 'f', url: 'data:text/html,<b>x</b>' }, observedAt: null, retrievedAt: null, limitations: [] })`, box);
  assert.ok(!/href=/.test(bad));
});

test('unknown values are rendered as "unknown", never as a number', () => {
  const box = load();
  const out = vm.runInContext(`assessmentBlock({ id: 'x', title: 't', assessment: { status: 'insufficient_evidence', statusReasons: [], coverage: 0.2, confidence: 0, score: null, rankScore: null, partialScore: 75,
    dimensions: { demand: { label: 'Measured demand', weight: 0.15, score: null, missingReason: 'No demand measurement is collected yet.', explanation: null } }, verifyNext: ['Measured demand: nothing collected'] } })`, box);
  assert.ok(/dim-unknown/.test(out));
  assert.ok(!/demand[^]*?\/100/i.test(out.split('dim-unknown')[0]), 'no score is printed for the unknown dimension');
  assert.ok(/Partial score|درجة جزئية/.test(out));
});
