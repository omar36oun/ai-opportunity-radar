'use strict';
// Static checks of the browser code without a browser.
//
// The browser files are loaded into a vm sandbox with a tiny fake DOM, so the HTML builders can be called
// and their output inspected. What is checked, in order:
//   1. the page frame: Arabic/RTL by default, scripts and stylesheets in dependency order, a theme set early;
//   2. both languages cover every key the code uses, and the two lists match exactly;
//   3. XSS: text that comes from a feed cannot become markup or a link in any view;
//   4. honesty: unknown stays unknown, thin evidence is flagged in words, "validated" is only ever the user's;
//   5. the charts never invent a line;
//   6. sorting and filtering are stable and put the best-supported items first;
//   7. the stylesheets: colour only through tokens, enough contrast in both themes, mirrored icons only in English.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
const html = read('index.html');
const appJs = read('app.js');
const i18nJs = read('i18n.js');
// The radar workspace is several small files that share one namespace, RadarUI. Order = dependency order.
const radarFiles = ['i18n-radar.js', 'radar-core.js', 'radar-icons.js', 'radar-charts.js', 'radar-rows.js', 'radar-nutshell.js', 'radar-detail.js', 'radar-view.js', 'radar-settings.js'];
const radarJs = radarFiles.map((f) => read(f));

function load() {
  const store = {};
  const sandbox = {
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    document: {
      readyState: 'loading', addEventListener() {}, getElementById: () => null, querySelectorAll: () => [], querySelector: () => null,
      documentElement: { getAttribute: () => null, setAttribute() {}, style: { setProperty() {} } }, body: { setAttribute() {} }
    },
    fetch: () => Promise.reject(new Error('offline')),
    setTimeout: () => 0,
    matchMedia: () => ({ matches: true }),
    console: console
  };
  sandbox.window = sandbox;
  sandbox.addEventListener = () => {};
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'shared', 'profit-calc.js'), 'utf8'), sandbox);   // window.ProfitCalc, used by the product pane
  vm.runInContext(i18nJs, sandbox);
  vm.runInContext(read('i18n-radar.js'), sandbox);   // extends the dictionary; must load right after i18n.js
  vm.runInContext(read('i18n-reasons.js'), sandbox); // Arabic wording of the scorers' English explanations
  vm.runInContext(read('i18n-products.js'), sandbox); // product screens, sheets, toasts, legacy engine sentences
  vm.runInContext(read('radar-translate.js'), sandbox); // opt-in machine translation of source text
  vm.runInContext(appJs, sandbox);
  radarFiles.slice(1).forEach((f) => vm.runInContext(read(f), sandbox, { filename: f }));
  return sandbox;
}

/** Run an expression in the sandbox with some values handed in. */
function run(box, code, vars) {
  Object.keys(vars || {}).forEach((k) => { box['__' + k] = vars[k]; });
  return vm.runInContext(code, box);
}

const EVIL = '<img src=x onerror=alert(1)>"><script>alert(2)</script>';

// A row as the server sends it (GET /api/v2/opportunities), with overrides.
function radarRow(over) {
  const dims = {
    momentum: { label: 'Growth momentum', weight: 0.4, score: 80, explanation: 'x' },
    adoption: { label: 'Adoption so far', weight: 0.3, score: null, missingReason: 'No adoption data' },
    builderActivity: { label: 'Builder activity', weight: 0.3, score: 60, explanation: 'x' }
  };
  return Object.assign({
    id: 'opp-0123456789ab', category: 'ai-tech', kind: 'repo', title: 'acme/agent-toolkit', summary: 'A toolkit for agents', url: 'https://github.com/acme/agent-toolkit',
    tags: ['agents'], highlights: [{ key: 'github.repo.stars', label: 'GitHub stars', value: 1200 }],
    sources: [{ family: 'github', source: 'github-new-repos', url: 'https://github.com/acme/agent-toolkit' }],
    trend: null, user: { state: 'none', note: '' }, firstSeen: '2026-12-20T10:00:00Z', lastSeen: '2026-12-25T10:00:00Z',
    series: null, flags: { highScoreLowCoverage: false }, diff: null,
    assessment: { status: 'early_signal', statusReasons: ['one family'], score: 70, rankScore: 50, partialScore: null, confidence: 40, coverage: 0.6, families: ['github'], methodology: 'tech.v1', dimensions: dims, verifyNext: [] }
  }, over || {});
}
const withAssessment = (a, over) => radarRow(Object.assign({ assessment: Object.assign({}, radarRow().assessment, a) }, over || {}));

// ---------------------------------------------------------------- 1. the page frame --

test('the page is still Arabic and right-to-left by default, with scripts and styles in dependency order', () => {
  assert.ok(/<html lang="ar" dir="rtl">/.test(html));
  assert.ok(html.indexOf('<script src="/i18n.js"></script>') < html.indexOf('<script src="/app.js"></script>'), 'i18n must load before the app');
  const order = ['/i18n.js', '/i18n-radar.js', '/i18n-reasons.js', '/i18n-products.js', '/app.js', '/radar-translate.js'].concat(radarFiles.slice(1).map((f) => '/' + f)).map((s) => html.indexOf('<script src="' + s + '"></script>'));
  assert.ok(order.every((i) => i !== -1), 'every script is included');
  assert.deepStrictEqual(order.slice().sort((a, b) => a - b), order, 'scripts load in dependency order');
  // radar.css and theme.css override the base styles, so they must come after the inline <style>, in this order.
  const base = html.lastIndexOf('</style>');
  const radar = html.indexOf('href="/radar.css"');
  const theme = html.indexOf('href="/theme.css"');
  assert.ok(base !== -1 && radar > base && theme > radar, 'stylesheet order: base style, radar.css, theme.css');
});

test('the bottom navigation is translated and drawn with the local icons (no emoji, no English-only labels)', () => {
  const nav = html.slice(html.indexOf('<nav class="bottom-nav">'), html.indexOf('</nav>', html.indexOf('<nav class="bottom-nav">')));
  assert.ok(!/[\u{1F300}-\u{1FAFF}\u2699]/u.test(nav), 'no emoji in the navigation');
  const box = load();
  ['radar', 'saved', 'profit', 'settings'].forEach((n) => {
    assert.ok(nav.includes('data-nav-icon="' + n + '"') && nav.includes('data-i18n="nav.' + n + '"'), n + ': icon and translated label');
    assert.ok(box.RadarUI.iconNames.includes('nav-' + n), n + ': the icon exists');
    assert.ok(box.I18N.dictionary.ar['nav.' + n] && box.I18N.dictionary.en['nav.' + n]);
  });
});

test('the status sentence isolates its date and count so it stays readable when it wraps on a phone', () => {
  const box = load();
  const node = { textContent: '', innerHTML: '' };
  box.document.getElementById = (id) => (id === 'scanStatusText' ? node : null);
  run(box, 'RadarUI.state.overview = { enabled: true, lastRefresh: { at: "2026-12-25T02:10:33Z", total: 346 } }; RadarUI.renderStatusLine();');
  assert.ok(node.innerHTML.includes('<bdi dir="ltr">2026-12-25 02:10 UTC</bdi>') && node.innerHTML.includes('<bdi>346</bdi>'), node.innerHTML);
  run(box, 'RadarUI.state.overview = { enabled: true, lastRefresh: { at: "<img src=x>", total: "<b>1</b>" } }; RadarUI.renderStatusLine();');
  assert.ok(!/<img|<b>/.test(node.innerHTML), 'values from the server are escaped');
});

test('the theme is chosen before the page paints, and the header has the toggle and the what\'s-new strip', () => {
  const first = html.indexOf('setAttribute("data-theme"');
  assert.ok(first !== -1 && first < html.indexOf('<style>'), 'the theme script runs before the stylesheets');
  assert.ok(/localStorage\.getItem\("ph_theme"\)/.test(html) && /prefers-color-scheme: dark/.test(html), 'saved choice first, then the system setting');
  assert.ok(/id="themeBtn"[^>]*data-act="theme"/.test(html), 'a theme button');
  assert.ok(/id="deltaStrip"/.test(html), 'the what\'s-new strip has a place');
});

// ------------------------------------------------------------ 2. translation keys --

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
  // Keys the screens build from a value at run time. Each family below matches a "t(prefix + value)" in the code.
  ['repo', 'model', 'space', 'package', 'launch', 'story', 'pain-point', 'topic-series', 'rising-term', 'product'].forEach((k) => used.add('kind.' + k));
  ['evidence', 'corroborated', 'weak', 'flat', 'all'].forEach((k) => used.add('filter.' + k));
  ['honesty', 'strength', 'suspicious', 'changed', 'newest'].forEach((k) => used.add('sort.' + k));
  ['new', 'upgraded', 'downgraded', 'suspicious', 'watched'].forEach((k) => used.add('focus.' + k));
  ['high', 'medium', 'low'].forEach((k) => used.add('conf.' + k));
  ['winner', 'maybe', 'skip'].forEach((k) => used.add('rating.' + k));
  ['reactions', 'comments', 'votes', 'views', 'answers', 'points', 'score'].forEach((k) => used.add('eng.' + k));
  ['ai-tech', 'business', 'market-trend'].forEach((k) => used.add('intro.' + k));
  ['watch', 'emerging', 'validated', 'dismissed'].forEach((k) => { used.add('user.' + k); used.add('user.' + k + '.hint'); });
  ['ok', 'cached', 'budget_exhausted', 'isolated_failure', 'disabled_by_user', 'excluded_commercial_mode', 'disabled', 'not_implemented'].forEach((k) => used.add('rp.status.' + k));
  ['momentum', 'adoption', 'builderActivity', 'discussion', 'gap', 'painIntensity', 'recurrence', 'recency', 'unmetNeed', 'willingnessToPay', 'marketSize', 'scale', 'persistence'].forEach((d) => used.add('dim.' + d));
  ['card.score', 'card.partial', 'empty.firstRun', 'empty.afterRun', 'rs.keySet', 'rs.keyNotSet', 'cat.product', 'cat.aiTech', 'cat.business', 'cat.trend'].forEach((k) => used.add(k));
  ['fact', 'measurement', 'estimate', 'inference', 'assumption'].forEach((c) => used.add('ev.class.' + c));
  ['relevance', 'breadth', 'freshness', 'painDriver', 'visualDemo', 'returnRisk', 'demand', 'margin'].forEach((d) => used.add('dim.' + d));
  // Every number the server can label (highlights and chart series) has a name in both languages.
  const { LABELS } = require('../src/scoring/derive-radar');
  const { METRIC_LABELS } = require('../src/radar/api');
  Object.keys(LABELS).concat(Object.keys(METRIC_LABELS)).forEach((k) => used.add('metric.' + k));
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

test('the radar introduction of every category exists in both languages', () => {
  const { I18N } = load();
  ['ai-tech', 'business', 'market-trend'].forEach((c) => {
    assert.ok(I18N.dictionary.ar['intro.' + c].length > 20 && I18N.dictionary.en['intro.' + c].length > 20, c);
  });
  assert.ok(/ليس|not/i.test(I18N.dictionary.ar['caveat.notVerdict'] + I18N.dictionary.en['caveat.notVerdict']));
});

// ----------------------------------------------------------------------- 3. XSS --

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

/** Hostile versions of everything a feed can put in a row, a detail view and its evidence. */
function evilRow(category, kind) {
  return radarRow({
    id: 'opp-0123456789ab', category: category, kind: kind, title: EVIL, summary: EVIL, url: 'javascript:alert(1)', tags: [EVIL],
    highlights: [{ key: EVIL, label: EVIL, value: 5 }], sources: [{ family: EVIL, source: EVIL, url: 'javascript:alert(2)' }],
    trend: { weekly: [1, 2, 3, 4], growth: 0.5 }, user: { state: 'none', note: EVIL },
    series: { metric: EVIL, label: EVIL, points: [{ date: EVIL, value: 1 }, { date: '2026-12-02', value: 2 }], baseline: 1 },
    flags: { highScoreLowCoverage: true }, diff: { isNew: false, previousStatus: EVIL, evidenceChanged: true, changed: true, direction: 'up', scoreDelta: 3, since: EVIL },
    assessment: {
      status: 'early_signal', statusReasons: [EVIL], score: 90, partialScore: null, confidence: 40, coverage: 0.2, families: [EVIL], methodology: EVIL, verifyNext: [EVIL],
      dimensions: { momentum: { label: EVIL, weight: 0.5, score: null, missingReason: EVIL, explanation: EVIL } },
      evidence: [
        { class: 'fact', kind: 'unmet-need', claim: EVIL, quote: EVIL, value: EVIL, provenance: { family: EVIL, url: 'javascript:alert(3)' }, observedAt: EVIL, retrievedAt: null, limitations: [EVIL] },
        { class: 'inference', kind: 'trend-corpus', claim: EVIL, value: EVIL, provenance: { family: EVIL, url: null }, observedAt: EVIL, retrievedAt: null, limitations: [] }
      ]
    }
  });
}
function evilDetail(row) {
  return Object.assign({}, row, {
    signals: [{ kind: 'pain-point', family: 'hacker-news', source: EVIL, title: EVIL, text: EVIL, url: 'javascript:alert(4)', observedAt: EVIL,
      metrics: { points: 3, [EVIL]: 7 }, facts: { license: EVIL, pushedAt: EVIL, createdAt: EVIL, gated: false } }]
  });
}
function assertNoMarkup(out, where) {
  assert.ok(!/<img/i.test(out) && !/<script/i.test(out), where + ': raw markup reached the page');
  assert.ok(!/href="javascript:/i.test(out), where + ': a javascript: URL became a link');
  assert.ok(!/ onerror=/i.test(out.replace(/&lt;img[^]*?&gt;/g, '')), where + ': an event-handler attribute reached the page');
  assert.ok(/&lt;img/.test(out), where + ': the text is displayed, escaped');
}

test('XSS: a hostile row, reading pane and decision column are escaped in every category', () => {
  const box = load();
  [['ai-tech', 'repo'], ['business', 'pain-point'], ['market-trend', 'topic-series']].forEach(([cat, kind]) => {
    const row = evilRow(cat, kind);
    const out = run(box, 'var i = RadarUI.fromRadar(__row); RadarUI.rowHtml(i, null) + RadarUI.paneHtml(i, null) + RadarUI.paneHtml(i, __detail) + RadarUI.decideHtml(i)', { row: row, detail: evilDetail(row) });
    assertNoMarkup(out, cat);
  });
});

test('XSS: a hostile product, its row and its pane are escaped too', () => {
  const box = load();
  const product = { id: 'p"1', title: EVIL, titleAr: EVIL, problem: EVIL, mode: 'local', imageUrl: 'javascript:alert(1)', sources: [], assessment: { status: 'insufficient_evidence', statusReasons: [EVIL], score: null, partialScore: 40, confidence: 5, coverage: 0.1, families: [], dimensions: {} } };
  const out = run(box, 'var i = RadarUI.fromProduct(__p); RadarUI.rowHtml(i, null) + RadarUI.paneHtml(i, null) + RadarUI.decideHtml(i)', { p: product });
  assertNoMarkup(out, 'product');
  assert.ok(!/<img/i.test(out), 'an unsafe image URL must never be put in an <img>');
});

test('radar: only http(s) links render, and they open safely', () => {
  const box = load();
  assert.strictEqual(vm.runInContext("RadarUI.safeUrl('javascript:alert(1)')", box), null);
  assert.strictEqual(vm.runInContext("RadarUI.safeUrl('data:text/html,x')", box), null);
  assert.strictEqual(vm.runInContext("RadarUI.safeUrl('https://example.com/a')", box), 'https://example.com/a');
  const out = vm.runInContext("RadarUI.link('https://example.com/?a=1&b=2', 'x')", box);
  assert.ok(/rel="noopener noreferrer"/.test(out) && /target="_blank"/.test(out));
  assert.ok(/a=1&amp;b=2/.test(out));
});

test('radar: the client files only call the local API (no hard-coded third-party URLs)', () => {
  radarJs.slice(1).forEach((src, i) => {
    assert.ok(!/https?:\/\/(?!www\.w3\.org)[a-z0-9.-]+\.[a-z]{2,}\/[^"']*"/i.test(src.replace(/\/\*[^]*?\*\//g, '')), radarFiles[i + 1] + ' must only call the local API');
  });
});

test('radar: the new modules attach no inline handlers; everything goes through data-act / data-bind', () => {
  radarFiles.slice(1).forEach((f, i) => {
    if (f === 'radar-settings.js') return;   // older screen, not part of the workspace
    // Comments may mention the rule ("no onclick=..."), so only code is checked.
    const code = radarJs[i + 1].replace(/\/\*[^]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '');
    assert.ok(!/\bon(click|change|input|error|load)\s*=/.test(code), f + ' must not use inline event handlers');
  });
});

test('every data-act the workspace emits has a handler registered', () => {
  const box = load();
  const acts = new Set();
  radarFiles.slice(1).forEach((f) => {
    (read(f).match(/data-act=\\"([a-z-]+)\\"/g) || []).forEach((m) => acts.add(m.match(/\\"([a-z-]+)\\"/)[1]));
  });
  assert.ok(acts.size >= 12, 'found the actions: ' + [...acts].join(', '));
  acts.forEach((a) => assert.strictEqual(typeof box.RadarUI.actions[a], 'function', 'no handler for data-act="' + a + '"'));
  ['query', 'sort', 'mincov', 'verifyGate'].forEach((b) => assert.strictEqual(typeof box.RadarUI.bindings[b], 'function', 'no binding ' + b));
});

// ------------------------------------------------------------ 4. honesty in the rows --

test('unknown values are rendered as "unknown", never as a number', () => {
  const box = load();
  const out = vm.runInContext(`assessmentBlock({ id: 'x', title: 't', assessment: { status: 'insufficient_evidence', statusReasons: [], coverage: 0.2, confidence: 0, score: null, rankScore: null, partialScore: 75,
    dimensions: { demand: { label: 'Measured demand', weight: 0.15, score: null, missingReason: 'No demand measurement is collected yet.', explanation: null } }, verifyNext: ['Measured demand: nothing collected'] } })`, box);
  assert.ok(/dim-unknown/.test(out));
  assert.ok(!/demand[^]*?\/100/i.test(out.split('dim-unknown')[0]), 'no score is printed for the unknown dimension');
  assert.ok(/Partial score|درجة جزئية/.test(out));
});

test('row: no score and no coverage are written "unknown", with no zero and no empty bar', () => {
  const box = load();
  const { I18N } = box;
  const row = withAssessment({ status: 'insufficient_evidence', score: null, partialScore: null, confidence: null, coverage: null, dimensions: {} });
  const out = run(box, 'RadarUI.rowHtml(RadarUI.fromRadar(__row), null)', { row: row });
  assert.ok(out.includes(I18N.dictionary.ar['details.unknown']), 'says unknown');
  assert.ok(!/inline-size:0%/.test(out) && !/>0%</.test(out), 'unknown coverage is not drawn as 0%');
  assert.ok(!/rx-score"[^>]*><span class="ltr">0</.test(out), 'unknown score is not 0');
});

test('row: a partial score is faded and labelled partial; an irrelevant item has no score at all', () => {
  const box = load();
  const partial = run(box, 'RadarUI.rowHtml(RadarUI.fromRadar(__row), null)', { row: withAssessment({ status: 'insufficient_evidence', score: null, partialScore: 75, coverage: 0.15 }) });
  assert.ok(/rx-score--partial/.test(partial), 'faded');
  assert.ok(box.I18N.dictionary.ar['card.partial'] && partial.includes(box.I18N.dictionary.ar['card.partial']), 'labelled partial');
  const irrelevant = run(box, 'RadarUI.rowHtml(RadarUI.fromRadar(__row), null)', { row: withAssessment({ status: 'irrelevant', score: null, partialScore: 88, coverage: 0.5 }) });
  assert.ok(irrelevant.includes(box.I18N.dictionary.ar['score.na']) && !/>88</.test(irrelevant), 'no score for an irrelevant item');
});

test('row: a high score on thin evidence is flagged in words, and the flag changes nothing else', () => {
  const box = load();
  const flagged = run(box, 'RadarUI.rowHtml(RadarUI.fromRadar(__row), null)', { row: withAssessment({ score: 88, coverage: 0.3 }, { flags: { highScoreLowCoverage: true } }) });
  assert.ok(/class="rx-warn"/.test(flagged) && flagged.includes(box.I18N.dictionary.ar['flag.short']), 'a plain-text warning, not colour alone');
  assert.ok(/>88</.test(flagged), 'the score itself is untouched');
  const calm = run(box, 'RadarUI.rowHtml(RadarUI.fromRadar(__row), null)', { row: withAssessment({ score: 88, coverage: 0.9 }) });
  assert.ok(!/rx-warn/.test(calm) && !/data-flag/.test(calm));
});

test('row: the stripe carries the evidence level, and the score text carries no status colour', () => {
  const box = load();
  ['corroborated', 'early_signal', 'insufficient_evidence', 'no_signal', 'irrelevant'].forEach((st) => {
    const out = run(box, 'RadarUI.rowHtml(RadarUI.fromRadar(__row), null)', { row: withAssessment({ status: st }) });
    assert.ok(out.includes('data-status="' + st + '"'), st);
  });
  assert.ok(!/style="[^"]*color/i.test(run(box, 'RadarUI.rowHtml(RadarUI.fromRadar(__row), null)', { row: withAssessment({}) })), 'no inline colours');
});

test('row: the evidence signature has one square per dimension, filled only when measured', () => {
  const box = load();
  const out = run(box, 'RadarUI.rowHtml(RadarUI.fromRadar(__row), null)', { row: radarRow() });
  assert.strictEqual((out.match(/<i class="on">/g) || []).length, 2);
  assert.strictEqual((out.match(/<i class="off">/g) || []).length, 1);
  assert.ok(/2\/3/.test(out));
});

test('row: a product shows the icon of its kind unless it has a verified image, and a bad image falls back', () => {
  const box = load();
  const base = { id: 'p1', title: 'Smart lamp', titleAr: '', mode: 'local', sources: [], assessment: { status: 'insufficient_evidence', statusReasons: [], score: null, partialScore: 40, confidence: 5, coverage: 0.1, families: [], dimensions: {} } };
  const plain = run(box, 'RadarUI.rowHtml(RadarUI.fromProduct(__p), null)', { p: base });
  assert.ok(!/<img/.test(plain) && /rx-tile/.test(plain), 'no image: the kind icon');
  const stock = run(box, 'RadarUI.rowHtml(RadarUI.fromProduct(__p), null)', { p: Object.assign({}, base, { imageUrl: 'https://images.unsplash.com/x.jpg', imageConfidence: 'High' }) });
  assert.ok(!/<img/.test(stock), 'a stock-photo host is never trusted');
  const good = run(box, 'RadarUI.rowHtml(RadarUI.fromProduct(__p), null)', { p: Object.assign({}, base, { imageUrl: 'https://shop.example/lamp.jpg', imageConfidence: 'High' }) });
  assert.ok(/<img[^>]*referrerpolicy="no-referrer"/.test(good), 'a verified image is shown, without a referrer');
});

// ------------------------------------------------------------- the reading pane --

test('pane: the top is the same for every category, with the four honesty cells in order', () => {
  const box = load();
  const { I18N } = box;
  [['ai-tech', 'repo'], ['business', 'pain-point'], ['market-trend', 'topic-series']].forEach(([cat, kind]) => {
    const out = run(box, 'RadarUI.paneHtml(RadarUI.fromRadar(__row), null)', { row: radarRow({ category: cat, kind: kind }) });
    const labels = ['pane.status', 'card.score', 'card.confidence', 'card.coverage'].map((k) => out.indexOf('>' + I18N.dictionary.ar[k] + '<'));
    assert.ok(labels.every((i) => i !== -1), cat + ': the four cells exist');
    assert.deepStrictEqual(labels.slice().sort((a, b) => a - b), labels, cat + ': in the same order');
    assert.ok(/data-status="early_signal"/.test(out));
  });
});

test('pane: unknown confidence, score and coverage are words in the matrix', () => {
  const box = load();
  const out = run(box, 'RadarUI.matrixHtml({ a: __a, flags: {} })', { a: { status: 'insufficient_evidence', score: null, partialScore: null, confidence: null, coverage: null, dimensions: {} } });
  assert.ok(out.includes(box.I18N.dictionary.ar['details.unknown']));
  assert.ok(!/rx-val"><span class="ltr">0</.test(out));
});

test('pane: the scorers\' English explanations are shown in Arabic on the Arabic screen and as written in English', () => {
  const box = load();
  const reason = 'Evidence from 1 source family. Not independently corroborated; the missing dimensions are unverified.';
  const a = { status: 'early_signal', statusReasons: [reason], score: 70, confidence: 40, coverage: 0.6, dimensions: {} };
  const ar = run(box, 'RadarUI.matrixHtml({ a: __a, flags: {} })', { a: a });
  assert.ok(ar.includes('عدد عائلات المصادر: 1'), 'the Arabic wording is shown');
  assert.ok(!ar.includes('Not independently corroborated'), 'the English sentence is not shown next to it');
  box.onLangChange = () => {};   // the app's own redraw needs a real page; only the wording matters here
  box.I18N.setLang('en');
  assert.ok(run(box, 'RadarUI.matrixHtml({ a: __a, flags: {} })', { a: a }).includes(reason), 'English screen: the sentence as written');
});

test('pane: a sentence nobody translated is still shown (in English), never dropped or invented', () => {
  const box = load();
  const a = { status: 'early_signal', statusReasons: ['A sentence the scorers may write one day.'], score: 70, confidence: 40, coverage: 0.6, dimensions: {} };
  assert.ok(run(box, 'RadarUI.matrixHtml({ a: __a, flags: {} })', { a: a }).includes('A sentence the scorers may write one day.'));
});

test('pane: what we do not know lists each unknown once, translated, without a second English copy', () => {
  const box = load();
  const missing = [{ dimension: 'discussion', label: 'Independent discussion', weight: 0.15, reason: 'No forum discussion (Hacker News, Lobsters) was found for this item.' }];
  const row = radarRow({ assessment: Object.assign({}, radarRow().assessment, { missing: missing, verifyNext: ['Independent discussion: No forum discussion (Hacker News, Lobsters) was found for this item.'] }) });
  const out = run(box, 'RadarUI.paneHtml(RadarUI.fromRadar(__row), null)', { row: row });
  assert.ok(out.includes('لم يُعثر على أي نقاش في المنتديات'), 'the reason is in Arabic');
  assert.ok(!out.includes('No forum discussion'), 'no English copy of it');
  assert.ok(!out.includes(box.I18N.dictionary.ar['details.verifyNext']), 'the duplicate "verify next" list is gone from the radar pane');
});

test('product card: the "verify next" list is built from the unknown dimensions, so label and reason are both translated', () => {
  const box = load();
  const p = { id: 'p1', assessment: { status: 'insufficient_evidence', statusReasons: [], score: null, partialScore: null, coverage: 0.3, confidence: 0, dimensions: {},
    missing: [{ dimension: 'verifiedMargin', label: 'Verified margin', weight: 0.15, reason: 'No verified price. Cost and selling price are placeholders, so margin is unknown.' }],
    verifyNext: ['Verified margin: No verified price. Cost and selling price are placeholders, so margin is unknown.'] } };
  const out = run(box, 'assessmentBlock(__p)', { p: p });
  assert.ok(out.includes('لا يوجد سعر موثَّق من مصدر'), 'the reason is in Arabic');
  assert.ok(!out.includes('No verified price'), 'and not in English');
});

test('pane: the warning appears only for a flagged item, and says what to do', () => {
  const box = load();
  assert.strictEqual(run(box, 'RadarUI.flagBannerHtml({ a: __a, flags: { highScoreLowCoverage: false } })', { a: {} }), '');
  const out = run(box, 'RadarUI.flagBannerHtml({ a: __a, flags: { highScoreLowCoverage: true } })', { a: {} });
  assert.ok(out.includes(box.I18N.dictionary.ar['flag.long']));
});

test('pane (business): the quote is the source\'s own title, with the original wording kept and no rewrite', () => {
  const box = load();
  const row = radarRow({ category: 'business', kind: 'pain-point', title: 'Is there a tool for client bookings?' });
  const detail = Object.assign({}, row, { signals: [
    { kind: 'pain-point', family: 'hacker-news', source: 'hn-ask', title: 'Is there a tool for client bookings?', text: 'I run a small clinic and juggle WhatsApp.', url: 'https://news.ycombinator.com/item?id=1', observedAt: '2026-12-25T00:00:00Z', metrics: { points: 40, comments: 22 }, facts: {} },
    { kind: 'pain-point', family: 'github', source: 'gh', title: 'Add calendar sync', text: 'A line the collector wrote, not the author', url: 'https://github.com/x/y/issues/1', observedAt: '2026-12-25T00:00:00Z', metrics: { reactions: 12 }, facts: {} }
  ] });
  const out = run(box, 'RadarUI.paneHtml(RadarUI.fromRadar(__row), __detail)', { row: row, detail: detail });
  assert.ok(/<blockquote class="rx-quote"><p dir="auto" data-tr="below">Is there a tool for client bookings\?<\/p>/.test(out), 'the quote is the original text, marked as translatable below it (never replaced)');
  assert.ok(out.includes('I run a small clinic and juggle WhatsApp.'), 'Ask HN keeps the author\'s own text');
  assert.ok(!out.includes('A line the collector wrote'), 'a collector-written line is never shown as a quote');
  assert.ok(/40/.test(out) && /22/.test(out), 'engagement numbers appear');
});

test('pane (business): with no detail yet it says it is loading, not "no quotes"', () => {
  const box = load();
  const out = run(box, 'RadarUI.paneHtml(RadarUI.fromRadar(__row), null)', { row: radarRow({ category: 'business', kind: 'pain-point' }) });
  assert.ok(out.includes(box.I18N.dictionary.ar['details.loading']));
});

test('pane (trends): cross-source capsules come only from evidence, else it says "a single source so far"', () => {
  const box = load();
  const row = radarRow({ category: 'market-trend', kind: 'topic-series', trend: { weekly: [800, 820, 900, 1500], growth: 0.78 } });
  const lone = run(box, 'RadarUI.paneHtml(RadarUI.fromRadar(__row), __d)', { row: row, d: Object.assign({}, row, { signals: [] }) });
  assert.ok(lone.includes(box.I18N.dictionary.ar['trend.single']) && /\+78%/.test(lone));
  const shared = JSON.parse(JSON.stringify(row));
  shared.assessment.evidence = [{ class: 'measurement', kind: 'trend-corpus', claim: 'seen on Hacker News', value: 12, provenance: { family: 'hacker-news', url: null }, observedAt: '2026-12-25T00:00:00Z', limitations: [] }];
  const both = run(box, 'RadarUI.paneHtml(RadarUI.fromRadar(__row), __d)', { row: row, d: Object.assign({}, shared, { signals: [] }) });
  assert.ok(/rx-capsule/.test(both) && !both.includes(box.I18N.dictionary.ar['trend.single']));
});

test('pane (trends): growth is "unknown" when the server sent none, never 0%', () => {
  const box = load();
  const row = radarRow({ category: 'market-trend', kind: 'topic-series', trend: { weekly: [1, 2, 3, 4], growth: null } });
  const out = run(box, 'RadarUI.paneHtml(RadarUI.fromRadar(__row), __d)', { row: row, d: Object.assign({}, row, { signals: [] }) });
  assert.ok(!/>0%</.test(out) && !/\+0%/.test(out));
});

test('pane (tech): with no history it shows the empty box and facts that are unknown stay unknown', () => {
  const box = load();
  const out = run(box, 'RadarUI.paneHtml(RadarUI.fromRadar(__row), __d)', { row: radarRow(), d: Object.assign(radarRow(), { signals: [{ kind: 'repo', family: 'github', source: 'gh', title: 'x', url: null, observedAt: null, metrics: {}, facts: {} }] }) });
  assert.ok(/rx-chart--empty/.test(out) && out.includes(box.I18N.dictionary.ar['chart.notEnough']));
  assert.ok(!/<path class="rx-line"/.test(out) && !/rx-chart-svg/.test(out), 'no line is drawn');
});

test('pane: the diff line says "nothing to compare" without a baseline, and names the move with one', () => {
  const box = load();
  const none = run(box, 'RadarUI.diffTextOf(RadarUI.fromRadar(__row))', { row: radarRow({ diff: null }) });
  assert.strictEqual(none, box.I18N.dictionary.ar['diff.none']);
  const moved = run(box, 'RadarUI.diffTextOf(RadarUI.fromRadar(__row))', { row: radarRow({ diff: { isNew: false, previousStatus: 'insufficient_evidence', evidenceChanged: true, changed: true, direction: 'up', scoreDelta: 12, since: '2026-12-24T10:00:00Z' } }) });
  assert.ok(moved.includes(box.I18N.dictionary.ar['status.insufficient_evidence']) && moved.includes('+12'));
  // A signed number inside right-to-left text must stay in one piece (a lone minus sign would drift behind the digits).
  const down = run(box, 'RadarUI.diffTextOf(RadarUI.fromRadar(__row))', { row: radarRow({ diff: { isNew: false, previousStatus: 'early_signal', evidenceChanged: false, changed: true, direction: 'down', scoreDelta: -0.4, since: '2026-12-24T10:00:00Z' } }) });
  assert.ok(down.includes('\u2066-0.4\u2069'), 'the delta is isolated: ' + JSON.stringify(down));
});

// ----------------------------------------------------------- the decision column --

test('decisions: three marks for the radar, and "I validated it" stays locked until the user confirms', () => {
  const box = load();
  const out = run(box, 'RadarUI.decideHtml(RadarUI.fromRadar(__row))', { row: radarRow() });
  const states = (out.match(/data-state="([a-z]+)"/g) || []).map((m) => m.match(/"([a-z]+)"/)[1]);
  assert.deepStrictEqual(states, ['watch', 'emerging', 'dismissed', 'validated']);
  assert.ok(/id="rxVerifyBtn"/.test(out) && /disabled/.test(out.slice(out.indexOf('data-state="validated"'))), 'the button starts disabled');
  assert.ok(/<input type="checkbox" id="rxVerifyBox" data-bind="verifyGate" \/>/.test(out), 'a checkbox is the only way to unlock it');
  assert.ok(!/ checked/.test(out), 'not pre-ticked');
});

test('decisions: a mark the user made shows as pressed; the radar itself never sets "validated"', () => {
  const box = load();
  const mine = run(box, 'RadarUI.decideHtml(RadarUI.fromRadar(__row))', { row: radarRow({ user: { state: 'validated', note: 'called two clinics' } }) });
  assert.ok(/data-state="validated" aria-pressed="true"/.test(mine));
  assert.ok(mine.includes('called two clinics'));
  // No assessment status, label or word the client can produce is "validated".
  const { I18N } = box;
  // "unverified" is an honest word; a claim of being verified or validated is not. \b keeps "unverified" out.
  Object.keys(I18N.dictionary.en).filter((k) => /^status\.[a-z_]+$/.test(k)).forEach((k) => {
    assert.ok(!/\b(validated|verified|proven)\b/i.test(I18N.dictionary.en[k]), k + ' (en) must not claim validation: ' + I18N.dictionary.en[k]);
    assert.ok(!/(?<!غير )(متحقق|مُتحقَّق|مثبت)/.test(I18N.dictionary.ar[k]), k + ' (ar) must not claim validation: ' + I18N.dictionary.ar[k]);
  });
});

test('decisions: a product keeps its own three ratings and its two tools', () => {
  const box = load();
  const out = run(box, 'RadarUI.decideHtml(RadarUI.fromProduct(__p))', { p: { id: 'p1', title: 'x', mode: 'local', sources: [], assessment: {} } });
  assert.deepStrictEqual((out.match(/data-rating="([a-z]+)"/g) || []).map((m) => m.match(/"([a-z]+)"/)[1]), ['winner', 'maybe', 'skip']);
  assert.ok(/data-act="profit"/.test(out) && /data-act="exec"/.test(out));
});

// ------------------------------------------------------------------ 5. honest charts --

const pts = (vals) => vals.map((v, i) => ({ date: '2026-12-' + String(10 + i).padStart(2, '0'), value: v }));

test('chart: fewer than two readings draws no line, only the dashed box with the reason', () => {
  const box = load();
  [null, undefined, { metric: 'm', label: 'L', points: [] }, { metric: 'm', label: 'L', points: pts([5]) }, { metric: 'm', label: 'L', points: pts([null, 5]) }].forEach((s) => {
    const out = run(box, 'RadarUI.chartLine(__s, { label: "L" })', { s: s });
    assert.ok(/rx-chart--empty/.test(out) && !/<path class="rx-line"/.test(out) && !/<svg class="rx-chart-svg"/.test(out), JSON.stringify(s));
    assert.ok(out.includes(box.I18N.dictionary.ar['chart.notEnough']));
  });
});

test('chart: a missing reading breaks the line instead of being bridged or drawn as zero', () => {
  const box = load();
  const out = run(box, 'RadarUI.chartLine(__s, { label: "L" })', { s: { metric: 'm', label: 'L', points: pts([10, 20, null, 40, 50]) } });
  const d = (out.match(/<path class="rx-line" d="([^"]+)"/) || [])[1];
  assert.ok(d, 'a path exists');
  assert.strictEqual((d.match(/M/g) || []).length, 2, 'two separate segments');
  assert.strictEqual((out.match(/<circle class="rx-dot"/g) || []).length, 4, 'a dot only for each real reading');
  assert.ok(!/NaN|undefined|Infinity/.test(out));
});

test('chart: the baseline is drawn only when it is a positive number', () => {
  const box = load();
  [0, null, undefined, -5, NaN].forEach((b) => {
    const out = run(box, 'RadarUI.chartLine(__s, { label: "L" })', { s: { metric: 'm', label: 'L', points: pts([10, 20, 30]), baseline: b } });
    assert.ok(!/rx-baseline/.test(out), 'no baseline for ' + b);
  });
  const ok = run(box, 'RadarUI.chartLine(__s, { label: "L" })', { s: { metric: 'm', label: 'L', points: pts([10, 20, 30]), baseline: 15 } });
  assert.strictEqual((ok.match(/class="rx-baseline"/g) || []).length, 1);
});

test('chart: time runs left to right in both languages, the numbers are printed, and a table view exists', () => {
  const box = load();
  const out = run(box, 'RadarUI.chartLine(__s, { label: "L" })', { s: { metric: 'm', label: 'L', points: pts([10, 20, 30]) } });
  assert.ok(/<figure class="rx-chart" dir="ltr">/.test(out), 'the chart is never mirrored');
  assert.ok(/<details class="rx-chart-data">[^]*<table>/.test(out), 'a table view of the same numbers');
  assert.ok(/2026-12-10/.test(out) && /2026-12-12/.test(out), 'first and last dates are printed');
  assert.ok(/<title>2026-12-11: 20<\/title>/.test(out), 'each point has a native tooltip');
  assert.ok(!/scaleX\(-1\)/.test(radarJs.join('\n')), 'no script mirrors a chart');
});

test('chart: a flat series does not divide by zero or invent a slope', () => {
  const box = load();
  const out = run(box, 'RadarUI.chartLine(__s, { label: "L" })', { s: { metric: 'm', label: 'L', points: pts([7, 7, 7]) } });
  assert.ok(!/NaN|Infinity/.test(out) && /<path class="rx-line"/.test(out));
});

test('chart: the row sparkline is five dots when there is no history, a line when there is', () => {
  const box = load();
  const none = run(box, 'RadarUI.chartSpark(__s)', { s: null });
  assert.ok(/rx-spark--none/.test(none) && !/<path/.test(none) && !/<svg/.test(none));
  const some = run(box, 'RadarUI.chartSpark(__s)', { s: { metric: 'm', label: 'L', points: pts([1, 5, 9]) } });
  assert.ok(/<path class="rx-line"/.test(some) && !/rx-spark--none/.test(some));
});

// -------------------------------------------------- 6. sorting, filtering, formatting --

function item(id, a, extra) {
  return Object.assign({ id: id, title: 't ' + id, summary: '', src: 'radar', a: Object.assign({ status: 'early_signal', coverage: 0.5, score: 50, partialScore: null, rankScore: null }, a), flags: {}, diff: null, user: { state: 'none' }, seenIso: null, raw: {} }, extra || {});
}

test('sort (honesty first): stronger evidence outranks a higher score, unknowns go last, ties are stable', () => {
  const { RadarUI } = load();
  const list = [
    item('d', { status: 'insufficient_evidence', coverage: 0.9, score: null, partialScore: 99 }),
    item('b', { status: 'early_signal', coverage: 0.3, score: 95 }),
    item('a', { status: 'corroborated', coverage: 0.4, score: 40 }),
    item('c', { status: 'early_signal', coverage: 0.3, score: 95 }),
    item('e', { status: 'early_signal', coverage: null, score: 99 }),
    item('f', { status: 'early_signal', coverage: 0.6, score: null, partialScore: null })
  ];
  const ids = (m) => RadarUI.sortItems(list, m).map((i) => i.id).join('');
  assert.strictEqual(ids('honesty'), 'afbced', 'corroborated first; then early by coverage, ties by id, unknown coverage after known; weak evidence last');
  assert.strictEqual(ids('honesty'), ids('honesty'), 'stable');
  assert.strictEqual(list[0].id, 'd', 'the input is not mutated');
});

test('sort (suspicious first) lists the flagged items first; (changed) puts new above upgraded above unchanged', () => {
  const { RadarUI } = load();
  const list = [
    item('a', { score: 60 }), item('b', { score: 90 }, { flags: { highScoreLowCoverage: true } }), item('c', { score: 95 }, { flags: { highScoreLowCoverage: true } })
  ];
  assert.strictEqual(RadarUI.sortItems(list, 'suspicious').map((i) => i.id).join(''), 'cba');
  const diffs = [
    item('a', {}, { diff: { isNew: false, evidenceChanged: false, changed: false } }),
    item('b', {}, { diff: { isNew: false, evidenceChanged: true, changed: true } }),
    item('c', {}, { diff: { isNew: true } }),
    item('d', {}, { diff: null })
  ];
  assert.strictEqual(RadarUI.sortItems(diffs, 'changed').map((i) => i.id).join(''), 'cbad');
});

test('filter: evidence buckets, minimum coverage (unknown excluded), search and the strip\'s focus filters agree', () => {
  const { RadarUI } = load();
  const list = [
    item('a', { status: 'corroborated', coverage: 0.8 }, { title: 'Alpha agent', diff: { isNew: true, direction: null, changed: true } }),
    item('b', { status: 'early_signal', coverage: 0.3 }, { title: 'Beta', diff: { direction: 'up', changed: true } }),
    item('c', { status: 'insufficient_evidence', coverage: null }, { title: 'Gamma' }),
    item('d', { status: 'no_signal', coverage: 0.7 }, { title: 'Delta', user: { state: 'watch' }, diff: { direction: 'down', changed: true } }),
    item('e', { status: 'irrelevant', coverage: 0.7 }, { title: 'Echo' })
  ];
  const ids = (f) => RadarUI.filterItems(list, f).map((i) => i.id).join('');
  assert.strictEqual(ids({ bucket: 'evidence' }), 'ab');
  assert.strictEqual(ids({ bucket: 'corroborated' }), 'a');
  assert.strictEqual(ids({ bucket: 'weak' }), 'ce');
  assert.strictEqual(ids({ bucket: 'flat' }), 'd');
  assert.strictEqual(ids({ bucket: 'all' }), 'abcde');
  assert.strictEqual(ids({ minCov: 0.5 }), 'ade', 'unknown coverage never passes a coverage minimum');
  assert.strictEqual(ids({ q: 'ALPHA' }), 'a');
  assert.strictEqual(ids({ focus: 'new' }), 'a');
  assert.strictEqual(ids({ focus: 'upgraded' }), 'b');
  assert.strictEqual(ids({ focus: 'downgraded' }), 'd');
  assert.strictEqual(ids({ focus: 'watched' }), 'd', 'a followed item that changed');
  assert.strictEqual(RadarUI.bucketCount(list, 'weak'), 2);
  assert.strictEqual(RadarUI.bucketCount(list, 'all'), 5);
});

test('formatting: an unknown number is a dash (never 0), and an unknown time is empty (never "now")', () => {
  const { RadarUI } = load();
  assert.strictEqual(RadarUI.fmtNum(null), '—');
  assert.strictEqual(RadarUI.fmtNum(undefined), '—');
  assert.strictEqual(RadarUI.fmtNum(''), '—');
  assert.strictEqual(RadarUI.fmtNum(NaN), '—');
  assert.strictEqual(RadarUI.fmtNum(0), '0');
  assert.strictEqual(RadarUI.fmtNum(1234), '1,234');
  assert.strictEqual(RadarUI.timeAgo('not a date'), '');
  assert.strictEqual(RadarUI.timeAgo(null), '');
  assert.ok(RadarUI.timeAgo('2026-12-24T10:00:00Z', Date.parse('2026-12-25T10:00:00Z')).length > 0);
  assert.strictEqual(RadarUI.confWord(null), null);
  assert.deepStrictEqual([70, 40, 10].map((c) => RadarUI.confWord(c)), ['high', 'medium', 'low']);
});

// ------------------------------------------------------------ 7. the stylesheets --

const radarCss = read('radar.css');
const themeCss = read('theme.css');
const stripComments = (s) => s.replace(/\/\*[^]*?\*\//g, '');

/** The custom properties declared in the first block that starts with `selector`. */
function tokens(css, selector) {
  const start = css.indexOf(selector + ' {');
  assert.ok(start !== -1, 'block not found: ' + selector);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('\n}', start));
  const out = {};
  (stripComments(body).match(/--[a-z0-9-]+:\s*[^;]+;/g) || []).forEach((d) => {
    const m = d.match(/^(--[a-z0-9-]+):\s*([^;]+);$/);
    out[m[1]] = m[2].trim();
  });
  return out;
}
const lightTokens = tokens(themeCss, 'html:root');
const darkTokens = Object.assign({}, lightTokens, tokens(themeCss, 'html[data-theme="dark"]'));

function rgb(hex) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}
/** A token value as [r, g, b]: a hex, or a color-mix(in srgb, <colour> N%, <colour>) of hexes. */
function colour(map, value) {
  const v = value.trim();
  if (v.startsWith('#')) return rgb(v);
  if (v.startsWith('var(')) return colour(map, map[v.slice(4, -1)]);
  const m = v.match(/^color-mix\(in srgb,\s*(#[0-9a-fA-F]{3,6})\s+(\d+)%,\s*(#[0-9a-fA-F]{3,6})\)$/);
  assert.ok(m, 'cannot read colour: ' + value);
  const a = rgb(m[1]), b = rgb(m[3]), p = Number(m[2]) / 100;
  return a.map((x, i) => x * p + b[i] * (1 - p));
}
function luminance(c) {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
}
function contrast(a, b) {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
const mixOver = (fg, pct, bg) => fg.map((x, i) => x * pct / 100 + bg[i] * (1 - pct / 100));

test('theme: the dark theme only overrides tokens the light theme defines, and every evidence token exists in both', () => {
  const dark = tokens(themeCss, 'html[data-theme="dark"]');
  Object.keys(dark).forEach((k) => assert.ok(k in lightTokens, k + ' is dark-only'));
  ['--bg', '--card', '--surface-2', '--border', '--text', '--muted', '--primary', '--on-primary', '--accent', '--focus',
    '--ev-corroborated', '--ev-early', '--ev-insufficient', '--ev-nosignal', '--ev-irrelevant', '--ev-warn', '--ev-verified'].forEach((k) => {
    assert.ok(k in dark, k + ' must be set again for the dark theme');
  });
});

test('theme: text is readable (4.5:1) and evidence marks are visible (3:1) on their own backgrounds, in both themes', () => {
  [['light', lightTokens], ['dark', darkTokens]].forEach(([name, map]) => {
    const c = (k) => colour(map, map[k]);
    const card = c('--card'), bg = c('--bg'), soft = c('--surface-2');
    const text = (label, fg, back) => assert.ok(contrast(fg, back) >= 4.5, name + ': ' + label + ' is ' + contrast(fg, back).toFixed(2) + ':1');
    text('text on card', c('--text'), card);
    text('text on screen', c('--text'), bg);
    text('muted on card', c('--muted'), card);
    text('muted on screen', c('--muted'), bg);
    text('muted on soft surface', c('--muted'), soft);
    text('primary on card', c('--primary'), card);
    text('primary on its soft tint', c('--primary'), c('--primary-soft'));
    text('button text on primary', c('--on-primary'), c('--primary'));
    // The user's own "verified" mark is drawn on a stronger 16% tint (see radar.css), so check it there too.
    text('verified mark on its 16% tint', c('--ev-verified'), mixOver(c('--ev-verified'), 16, card));
    // A chip is its evidence colour as text on an 11% tint of itself over the card.
    ['corroborated', 'early', 'insufficient', 'nosignal', 'irrelevant', 'warn', 'verified'].forEach((e) => {
      const ev = c('--ev-' + e);
      text('chip --ev-' + e, ev, mixOver(ev, 11, card));
      assert.ok(contrast(ev, card) >= 3, name + ': stripe --ev-' + e + ' on card is ' + contrast(ev, card).toFixed(2) + ':1');
    });
  });
});

test('theme: the dark surfaces and borders are neutral greys, not navy', () => {
  // The owner asked for black and dark grey instead of navy. HSL saturation measures that directly: a navy
  // surface such as #111827 is about 39% saturated, while these greys stay below 6%.
  ['--bg', '--card', '--surface-2', '--border', '--border-strong'].forEach((k) => {
    const rgbValues = colour(darkTokens, darkTokens[k]);
    const max = Math.max.apply(null, rgbValues), min = Math.min.apply(null, rgbValues);
    const saturation = (max - min) / (max + min); // HSL saturation of a colour darker than mid-grey
    assert.ok(saturation <= 0.08, k + ' (' + darkTokens[k] + ') is ' + Math.round(saturation * 100) + '% saturated');
  });
});

test('css: colours come only from tokens (one white tile background aside), so both themes stay in step', () => {
  const code = stripComments(radarCss);
  const literals = (code.match(/[:\s,(]#[0-9a-fA-F]{3,8}\b(?![^{]*\{)/g) || []).map((s) => s.trim().replace(/^[:,(]/, '').toUpperCase());
  assert.deepStrictEqual(literals.filter((l) => l !== '#FFFFFF'), [], 'hard-coded colours in radar.css');
  assert.ok(!/rgba?\(/.test(code), 'rgb()/rgba() in radar.css');
});

test('css: red and the old green/amber are not used for ranking opportunities in the workspace', () => {
  const code = stripComments(radarCss);
  assert.ok(!/var\(--red/.test(code), 'red is reserved for errors');
  assert.ok(!/var\(--green/.test(code) && !/var\(--amber/.test(code), 'evidence colours come from --ev-* only');
});

test('css: the only mirrored element is the "back" arrow icon, and only in English', () => {
  const code = stripComments(radarCss);
  const uses = code.match(/[^{}]*\{[^}]*scaleX\(-1\)[^}]*\}/g) || [];
  assert.strictEqual(uses.length, 1);
  assert.ok(/html\[dir="ltr"\]\s+\.rx-icon-dir/.test(uses[0]));
});

test('css: every class the workspace builders emit is styled (nothing renders unstyled by accident)', () => {
  const box = load();
  const row = radarRow({ series: { metric: 'github.stars', label: 'GitHub stars', points: pts([1, 4, 9]) }, flags: { highScoreLowCoverage: true },
    diff: { isNew: false, previousStatus: 'insufficient_evidence', evidenceChanged: true, changed: true, direction: 'up', scoreDelta: 5, since: '2026-12-24T10:00:00Z' } });
  const detail = Object.assign({}, row, { signals: [{ kind: 'pain-point', family: 'hacker-news', source: 's', title: 'q', text: 'more', url: 'https://x.example/', observedAt: '2026-12-25T00:00:00Z', metrics: { points: 1 }, facts: { license: 'MIT' } }] });
  const out = run(box, 'var i = RadarUI.fromRadar(__row); RadarUI.rowHtml(i, i.id) + RadarUI.paneHtml(i, __d) + RadarUI.decideHtml(i) + RadarUI.chartLine(null, {}) + RadarUI.chartSpark(null)', { row: row, d: detail });
  const css = stripComments(radarCss) + stripComments(html.slice(html.indexOf('<style>'), html.lastIndexOf('</style>')));
  const seen = new Set();
  (out.match(/class="([^"]+)"/g) || []).forEach((m) => m.slice(7, -1).split(/\s+/).forEach((c) => seen.add(c)));
  // Classes that only mark a state: the pressed look of a mark button comes from aria-pressed, not from its modifier.
  const exempt = new Set(['ltr', 'on', 'off', 'rx-dbtn--watch', 'rx-dbtn--emerging']);
  const missing = [...seen].filter((c) => !exempt.has(c) && !new RegExp('\\.' + c.replace(/[-]/g, '\\-') + '(?![\\w-])').test(css));
  assert.deepStrictEqual(missing, [], 'classes with no CSS rule');
});

// ------------------------------------------------------------ refresh panel: per-source rows --

test('refresh panel: sources are named in the interface language, technical ids stay LTR, and diagnostics follow the language', () => {
  const box = load();
  const panel = { style: {}, innerHTML: '' };
  box.document.getElementById = (id) => (id === 'refreshPanel' ? panel : null);
  box.onLangChange = () => {};   // the app's own redraw needs a real page; only the wording matters here
  box.RadarUI.state.lastReport = [
    { collectorId: 'github-new-repos', adapter: 'GitHub new repositories', status: 'ok', count: 12, latencyMs: 340, warnings: [] },
    { collectorId: 'npm-ai-packages', adapter: 'npm AI and agent packages', status: 'isolated_failure', count: 0, error: 'HTTP 503 from registry.npmjs.org', warnings: ['spaces: timeout'] },
    { collectorId: 'radar', status: 'isolated_failure', count: 0, error: 'Radar collection failed unexpectedly; see the server log.', warnings: [] },
    { collectorId: 'future-source', adapter: 'A source added later', status: 'ok', count: 1, warnings: ['Some new warning'] }
  ];
  box.I18N.setLang('ar');
  box.RadarUI.renderRefreshPanel();
  let html = panel.innerHTML;
  assert.match(html, /<b>مستودعات GitHub الجديدة<\/b> <small class="ltr rx-muted">github-new-repos<\/small>/);
  assert.match(html, /ردّ registry\.npmjs\.org برمز HTTP 503/);
  assert.match(html, /spaces: انتهت مهلة الاتصال/);
  assert.match(html, /تعذّر جمع بيانات الرادار بشكل غير متوقع/);
  assert.match(html, /<b class="ltr">radar<\/b>/, 'a row without a registry label shows its id');
  assert.match(html, /<b>A source added later<\/b>/, 'an unknown label is shown as received');
  assert.match(html, /Some new warning/, 'an unknown warning is shown as received');
  assert.doesNotMatch(html, /class="rp-detail[^"]*" dir="ltr"/, 'Arabic diagnostics must not be forced to left-to-right');
  assert.doesNotMatch(html, /Radar collection failed|HTTP 503 from/, 'no known English diagnostic remains on the Arabic screen');

  box.I18N.setLang('en');
  box.RadarUI.renderRefreshPanel();
  html = panel.innerHTML;
  assert.match(html, /<b>GitHub new repositories<\/b>/);
  assert.match(html, /HTTP 503 from registry\.npmjs\.org · spaces: timeout/);
  assert.match(html, /Radar collection failed unexpectedly; see the server log\./);
});
