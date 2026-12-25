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
// The radar screens (added in the multi-category expansion) are separate files that share RadarUI.
const radarFiles = ['i18n-radar.js', 'radar-core.js', 'radar-view.js', 'radar-settings.js'];
const radarJs = radarFiles.map((f) => read(f));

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
  vm.runInContext(read('i18n-radar.js'), sandbox);   // extends the dictionary; must load right after i18n.js
  vm.runInContext(appJs, sandbox);
  radarFiles.slice(1).forEach((f) => vm.runInContext(read(f), sandbox));
  return sandbox;
}

test('the page is still Arabic and right-to-left by default, with the language scripts loaded', () => {
  assert.ok(/<html lang="ar" dir="rtl">/.test(html));
  assert.ok(html.indexOf('<script src="/i18n.js"></script>') !== -1);
  assert.ok(html.indexOf('<script src="/i18n.js"></script>') < html.indexOf('<script src="/app.js"></script>'), 'i18n must load before the app');
  const order = ['/i18n.js', '/i18n-radar.js', '/app.js', '/radar-core.js', '/radar-view.js', '/radar-settings.js'].map((s) => html.indexOf('<script src="' + s + '"></script>'));
  assert.ok(order.every((i) => i !== -1), 'every script is included');
  assert.deepStrictEqual(order.slice().sort((a, b) => a - b), order, 'scripts load in dependency order');
  assert.ok(html.includes('href="/radar.css"'));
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
  [appJs].concat(radarJs.slice(1)).forEach((src) => {
    (src.match(/\bt\("([a-zA-Z0-9_.-]+)"\s*[,)]/g) || []).forEach((m) => used.add(m.match(/"([^"]+)"/)[1]));
  });
  ['irrelevant', 'insufficient_evidence', 'early_signal', 'corroborated', 'unsupported_category', 'no_signal'].forEach((s) => used.add('status.' + s));
  // Keys the radar builds from a value: kind, filter, intro, user state, refresh status, dimension, category.
  ['repo', 'model', 'space', 'package', 'launch', 'story', 'pain-point', 'topic-series', 'rising-term'].forEach((k) => used.add('kind.' + k));
  ['evidence', 'corroborated', 'weak', 'all'].forEach((k) => used.add('filter.' + k));
  ['ai-tech', 'business', 'market-trend'].forEach((k) => used.add('intro.' + k));
  ['watch', 'emerging', 'validated', 'dismissed'].forEach((k) => { used.add('user.' + k); used.add('user.' + k + '.hint'); });
  ['ok', 'cached', 'budget_exhausted', 'isolated_failure', 'disabled_by_user', 'excluded_commercial_mode', 'disabled', 'not_implemented'].forEach((k) => used.add('rp.status.' + k));
  ['momentum', 'adoption', 'builderActivity', 'discussion', 'gap', 'painIntensity', 'recurrence', 'recency', 'unmetNeed', 'willingnessToPay', 'marketSize', 'scale', 'persistence'].forEach((d) => used.add('dim.' + d));
  ['card.score', 'card.partial', 'empty.firstRun', 'empty.afterRun', 'rs.keySet', 'rs.keyNotSet', 'cat.product', 'cat.aiTech', 'cat.business', 'cat.trend'].forEach((k) => used.add(k));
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

// ------------------------------------------------------------ radar screens --

const EVIL_ROW = () => ({
  id: 'opp-0123456789ab', title: EVIL, summary: EVIL, kind: EVIL, url: 'javascript:alert(1)', tags: [EVIL],
  highlights: [{ label: EVIL, value: 5 }], sources: [{ family: EVIL, source: EVIL, url: 'javascript:alert(2)' }],
  trend: { weekly: [1, 2, 3, 4], growth: 0.5 }, user: { state: 'none', note: EVIL },
  assessment: { status: 'early_signal', statusReasons: [EVIL], score: 70, partialScore: null, confidence: 40, coverage: 0.6, families: [EVIL], dimensions: {} }
});

test('radar XSS: a malicious source title, summary, tag, family and URL cannot become markup or a link', () => {
  const box = load();
  box.row = EVIL_ROW();
  const out = vm.runInContext('RadarUI.cardHtml(row)', box);
  assert.ok(!/<img/i.test(out) && !/<script/i.test(out), 'raw markup reached the card');
  assert.ok(!/href="javascript:/i.test(out), 'a javascript: URL became a link');
  assert.ok(!/ onerror=/i.test(out.replace(/&lt;img[^]*?&gt;/g, '')), 'an event handler attribute reached the card');
  assert.ok(/&lt;img/.test(out), 'the text is displayed, escaped');
});

test('radar: only http(s) links render, and they open safely', () => {
  const box = load();
  assert.strictEqual(vm.runInContext("RadarUI.safeUrl('javascript:alert(1)')", box), null);
  assert.strictEqual(vm.runInContext("RadarUI.safeUrl('data:text/html,x')", box), null);
  assert.strictEqual(vm.runInContext("RadarUI.safeUrl('https://example.com/a')", box), 'https://example.com/a');
  const html = vm.runInContext("RadarUI.link('https://example.com/?a=1&b=2', 'x')", box);
  assert.ok(/rel="noopener noreferrer"/.test(html) && /target="_blank"/.test(html));
  assert.ok(/a=1&amp;b=2/.test(html));
});

test('radar: a card never prints a score for an item without one; it shows a faded partial score instead', () => {
  const box = load();
  box.row = Object.assign(EVIL_ROW(), { title: 'Plain', summary: '', kind: 'repo', url: null, tags: [], highlights: [], sources: [], trend: null, user: { state: 'none', note: '' } });
  box.row.assessment = { status: 'insufficient_evidence', statusReasons: ['Only 15% supported'], score: null, partialScore: 75, confidence: 10, coverage: 0.15, families: [], dimensions: {} };
  const out = vm.runInContext('RadarUI.cardHtml(row)', box);
  assert.ok(/meter faded/.test(out), 'the partial score is visually de-emphasised');
  assert.ok(!/>Score</.test(out) && /Partial|درجة جزئية/.test(out), 'it is labelled partial, not as the score');
});

test('radar: a user-marked "validated" item says so as the user\'s mark, never as the radar\'s verdict', () => {
  const box = load();
  box.row = Object.assign(EVIL_ROW(), { title: 'Mine', summary: '', url: null, tags: [], highlights: [], sources: [], trend: null, user: { state: 'validated', note: '' } });
  box.row.assessment = { status: 'early_signal', statusReasons: [], score: 70, confidence: 40, coverage: 0.6, families: ['github'], dimensions: {} };
  const out = vm.runInContext('RadarUI.cardHtml(row)', box);
  assert.ok(/class="mine"/.test(out));
});

test('radar: every category the page offers has an introduction in both languages', () => {
  const { I18N } = load();
  ['ai-tech', 'business', 'market-trend'].forEach((c) => {
    assert.ok(I18N.dictionary.ar['intro.' + c].length > 20 && I18N.dictionary.en['intro.' + c].length > 20, c);
  });
  assert.ok(/ليس|not/i.test(I18N.dictionary.ar['caveat.notVerdict'] + I18N.dictionary.en['caveat.notVerdict']));
});

test('radar: the page keeps Arabic right-to-left and the radar files contain no hard-coded fetches to third parties', () => {
  radarJs.slice(1).forEach((src, i) => {
    assert.ok(!/https?:\/\/(?!www\.w3\.org)[a-z0-9.-]+\.[a-z]{2,}\/[^"']*"/i.test(src.replace(/\/\*[^]*?\*\//g, '')), radarFiles[i + 1] + ' must only call the local API');
  });
});
