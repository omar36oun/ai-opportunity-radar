'use strict';
/**
 * "In a nutshell" on the screen: the block under the title, in both languages and every state, and the small
 * controller that fetches it for the open item only.
 *
 * Like test/ui.test.js, the browser files run in a vm sandbox with a fake document. Here the sandbox also gets a
 * fake fetch (every call recorded, answered by the test), timers that only fire when the test says so, and the
 * real AbortController, so the debounce, the cancelling and the stale-answer handling can be proven.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { REASONS } = require('../src/nutshell/service');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
const radarFiles = ['i18n-radar.js', 'radar-core.js', 'radar-icons.js', 'radar-charts.js', 'radar-rows.js', 'radar-nutshell.js', 'radar-detail.js', 'radar-view.js', 'radar-settings.js'];

function load() {
  const store = {};
  const timers = [];
  const calls = [];
  const sandbox = {
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    document: {
      readyState: 'loading', addEventListener() {}, getElementById: () => null, querySelectorAll: () => [], querySelector: () => null,
      documentElement: { getAttribute: () => null, setAttribute() {}, style: { setProperty() {} } }, body: { setAttribute() {} }
    },
    matchMedia: () => ({ matches: true }),
    console: console,
    AbortController: AbortController
  };
  sandbox.window = sandbox;
  sandbox.addEventListener = () => {};
  // Timers fire only when the test calls fire(); fetch answers only when the test answers.
  sandbox.setTimeout = (fn, ms) => { timers.push({ fn, ms, done: false }); return timers.length; };
  sandbox.clearTimeout = (id) => { if (timers[id - 1]) timers[id - 1].done = true; };
  sandbox.fetch = (url, init) => {
    const call = { url: String(url), init: init || {}, aborted: false };
    calls.push(call);
    return new Promise((resolve, reject) => {
      call.answer = (body, status) => resolve({ ok: (status || 200) < 400, status: status || 200, json: async () => body });
      call.fail = () => reject(new Error('network down'));
      if (call.init.signal) call.init.signal.addEventListener('abort', () => { call.aborted = true; reject(Object.assign(new Error('aborted'), { name: 'AbortError' })); });
    });
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'shared', 'profit-calc.js'), 'utf8'), sandbox);
  ['i18n.js', 'i18n-radar.js', 'i18n-reasons.js', 'i18n-products.js', 'radar-translate.js', 'app.js'].forEach((f) => vm.runInContext(read(f), sandbox, { filename: f }));
  radarFiles.slice(1).forEach((f) => vm.runInContext(read(f), sandbox, { filename: f }));
  sandbox.onLangChange = () => {};   // the app's own redraw needs a real page; only the wording matters here
  sandbox.__calls = calls;
  sandbox.__fire = () => { timers.filter((x) => !x.done).forEach((x) => { x.done = true; x.fn(); }); };
  sandbox.__pendingTimers = () => timers.filter((x) => !x.done).length;
  return sandbox;
}
function run(box, code, vars) {
  Object.keys(vars || {}).forEach((k) => { box['__' + k] = vars[k]; });
  return vm.runInContext(code, box);
}
const flush = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };

const EVIL = '<img src=x onerror=alert(1)>"><script>alert(2)</script>';
const radarRow = (over) => Object.assign({
  id: 'opp-0123456789ab', category: 'ai-tech', kind: 'repo', title: 'acme/agent-toolkit', summary: 'A toolkit for agents', url: 'https://github.com/acme/agent-toolkit',
  tags: [], highlights: [], sources: [{ family: 'github', source: 'GitHub new repositories', url: 'https://github.com/acme/agent-toolkit' }], trend: null,
  user: { state: 'none', note: '' }, firstSeen: '2026-12-20T10:00:00Z', lastSeen: '2026-12-25T10:00:00Z', series: null, flags: { highScoreLowCoverage: false }, diff: null,
  assessment: { status: 'early_signal', statusReasons: ['one family'], score: 70, rankScore: 50, partialScore: null, confidence: 40, coverage: 0.6, families: ['github'], methodology: 'tech.v1', dimensions: {} }
}, over || {});

const body = (over) => Object.assign({
  ok: true, id: 'opp-0123456789ab', lang: 'en', mode: 'ai', text: 'A toolkit that helps software agents carry out tasks.', textScript: 'latin', from: null, sourceUrl: null,
  model: 'llama3.2:latest', reason: null, modelReason: null, basis: [{ role: 'description', from: 'GitHub new repositories' }], cached: false, generatedAt: '2026-12-25T10:00:00.000Z', next: 'done'
}, over || {});

/** Open the item as the app does (ensure, wait out the pause) and answer the requests. Returns the block's HTML. */
async function open(box, row, answers) {
  const item = run(box, 'RadarUI.fromRadar(__row)', { row: row });
  const updates = [];
  run(box, 'RadarUI.nutshell.ensure(__item, function (id) { __updates.push(id); })', { item: item, updates: updates });
  box.__fire();
  for (const a of answers) {
    await flush();
    const call = box.__calls.filter((c) => !c.answered && !c.aborted).shift();
    if (!call) break;
    call.answered = true;
    if (a === 'fail') call.fail(); else call.answer(a);
  }
  await flush();
  return { item, updates, html: () => run(box, 'RadarUI.nutshell.html(__item)', { item: item }) };
}
const textOf = (html) => html.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

/* ---------- the block in every state, in both languages ---------- */

test('before anything has arrived the block is a quiet placeholder with the title, and says it is busy', () => {
  const box = load();
  const item = run(box, 'RadarUI.fromRadar(__row)', { row: radarRow() });
  const ar = run(box, 'RadarUI.nutshell.html(__item)', { item });
  assert.match(ar, /<section class="rx-nut" id="rxNut" data-mode="loading" aria-labelledby="rxNutH" aria-busy="true">/);
  assert.ok(ar.includes('باختصار، ما الفكرة؟'));
  assert.ok(ar.includes('جارٍ تجهيز الملخص'));
  assert.ok(/class="rx-nut-skel" aria-hidden="true"/.test(ar), 'the placeholder is decoration for screen readers');
  box.I18N.setLang('en');
  const en = run(box, 'RadarUI.nutshell.html(__item)', { item });
  assert.ok(en.includes('In a nutshell') && en.includes('Preparing the summary'));
  assert.ok(!/[\u0600-\u06ff]/.test(en), 'no Arabic left on the English screen');
});

test('a summary: its text, the model that wrote it, what it was based on, and that it never affects the score', async () => {
  const box = load();
  box.I18N.setLang('en');
  const o = await open(box, radarRow(), [body({ mode: 'ai' })]);
  const h = o.html();
  assert.match(h, /data-mode="ai"/);
  assert.ok(h.includes('A toolkit that helps software agents carry out tasks.'));
  assert.ok(h.includes('llama3.2:latest'));
  assert.ok(/never affects the score, the confidence or the evidence status/.test(h));
  assert.ok(h.includes('the source&#39;s description (GitHub new repositories)') || h.includes("the source's description (GitHub new repositories)") || /Used: the source(&#39;|')s description \(GitHub new repositories\)/.test(h), h);
  assert.ok(!/data-tr=/.test(h), 'the model\'s own sentence is never sent for machine translation');
  assert.ok(/<p class="rx-nut-text" dir="auto">/.test(h));
  box.I18N.setLang('ar');
  const ar = run(box, 'RadarUI.nutshell.html(__item)', { item: o.item });
  assert.equal(ar.includes('A toolkit that helps'), false, 'a summary written for the English page is not shown on the Arabic page');
  assert.match(ar, /data-mode="loading"/, 'the Arabic page starts its own summary');
});

test('Arabic page, English summary (the installed model does not write Arabic): tagged as English, explained, and open to translation on request', async () => {
  const box = load();
  const o = await open(box, radarRow(), [body({ mode: 'ai', lang: 'ar', modelReason: 'model-no-arabic' })]);
  const h = o.html();
  assert.match(h, /data-mode="ai"/);
  assert.ok(h.includes('ملخص مكتوب بالإنجليزية'), 'it says the text is in English');
  assert.ok(h.includes('لا يكتب العربية بموثوقية'), 'and why');
  assert.match(h, /<p class="rx-nut-text" dir="auto" data-tr="block">A toolkit that helps/, 'the opt-in translation can pick it up');
  assert.ok(h.includes('llama3.2:latest') && h.includes('لا يؤثر أبداً في الدرجة'), 'the model and the "never affects the score" note stay');
});

test('Arabic page, Arabic summary from an Arabic-capable model: no English tag, no hint, no translation hook', async () => {
  const box = load();
  const o = await open(box, radarRow(), [body({ mode: 'ai', lang: 'ar', text: 'أداة تساعد وكلاء البرمجيات على تنفيذ المهام.', textScript: 'ar', model: 'qwen2.5:3b' })]);
  const h = o.html();
  assert.ok(h.includes('أداة تساعد وكلاء البرمجيات') && h.includes('qwen2.5:3b'));
  assert.ok(!h.includes('ملخص مكتوب بالإنجليزية') && !h.includes('لا يكتب العربية بموثوقية'));
  assert.ok(!/data-tr=/.test(h), 'already Arabic: nothing to translate');
});

test('English page: the English-summary tag and the Arabic hint never appear', async () => {
  const box = load();
  box.I18N.setLang('en');
  const o = await open(box, radarRow(), [body({ mode: 'ai', lang: 'en' })]);
  const h = o.html();
  assert.ok(!h.includes('Summary written in English') && !h.includes('does not write Arabic'));
  assert.ok(!/data-tr=/.test(h));
});

test('an excerpt is labelled as the source\'s own words and as not an AI summary, with the reason there is no summary', async () => {
  const box = load();
  box.I18N.setLang('en');
  const o = await open(box, radarRow(), [body({ mode: 'excerpt', text: 'An open-source controller for a robot arm.', from: 'GitHub new repositories', modelReason: 'ollama-unreachable', model: null, basis: [] })]);
  const h = o.html();
  assert.match(h, /data-mode="excerpt"/);
  assert.ok(h.includes('Excerpt from GitHub new repositories') && h.includes('not an AI summary'));
  assert.ok(h.includes('No local model (Ollama) is running right now'));
  assert.ok(/<p class="rx-nut-text" dir="auto" data-tr="block">An open-source controller/.test(h), 'the excerpt may be machine-translated when the reader opted in');
  assert.ok(/data-act="nut-retry"/.test(h), 'a model that is not running right now is worth another try');
  assert.ok(!/class="rx-nut-foot"/.test(h), 'no "written by a model" footer on an excerpt');
});

test('which reasons offer a retry: those that can pass, not those that will not', async () => {
  for (const reason of REASONS.model) {
    const box = load();
    const o = await open(box, radarRow(), [body({ mode: 'excerpt', text: 'Some words from the source about it.', from: 'GitHub new repositories', modelReason: reason, model: null })]);
    const h = o.html();
    const transient = ['ollama-unreachable', 'ollama-start-failed', 'no-model-installed', 'model-timeout', 'model-error', 'recent-failure', 'busy'].indexOf(reason) !== -1;
    assert.equal(/data-act="nut-retry"/.test(h), transient, reason);
    assert.ok(!/nut\.m\./.test(h), reason + ': a text exists, no raw key is shown');
  }
});

test('an excerpt in another language than the page says so, so it is not mistaken for a translation', async () => {
  const box = load();
  const arText = 'أداة تساعد على إدارة مواعيد العملاء تلقائياً.';
  let o = await open(box, radarRow(), [body({ mode: 'excerpt', text: 'An English description.', textScript: 'latin', from: 'GitHub new repositories', modelReason: 'disabled' })]);
  assert.ok(o.html().includes('بلغة المصدر الأصلية'), 'English text on the Arabic page');
  const box2 = load();
  box2.I18N.setLang('en');
  o = await open(box2, radarRow(), [body({ mode: 'excerpt', text: arText, textScript: 'ar', from: 'GitHub new repositories', modelReason: 'disabled' })]);
  assert.ok(o.html().includes("in the source's own language") || o.html().includes('in the source&#39;s own language'));
  const box3 = load();
  o = await open(box3, radarRow(), [body({ mode: 'excerpt', text: arText, textScript: 'ar', from: 'GitHub new repositories', modelReason: 'disabled' })]);
  assert.ok(!o.html().includes('بلغة المصدر الأصلية'), 'Arabic text on the Arabic page needs no such note');
});

test('"not enough information" is explicit for every reason, in both languages, with no raw keys', async () => {
  for (const lang of ['ar', 'en']) {
    for (const reason of REASONS.insufficient) {
      const box = load();
      box.I18N.setLang(lang);
      const o = await open(box, radarRow(), [body({ mode: 'insufficient', text: null, reason: reason, modelReason: reason === 'headline-only' ? 'ollama-unreachable' : null, model: null, basis: [] })]);
      const h = o.html();
      assert.match(h, /data-mode="insufficient"/, reason);
      assert.ok(!/nut\.[a-z]\./.test(h), lang + ' ' + reason + ': no raw key');
      assert.ok(/class="rx-nut-none"/.test(h), reason);
      assert.equal(/data-act="nut-retry"/.test(h), reason === 'intro-unavailable' || reason === 'headline-only', reason + ': retry only where trying again can help');
    }
  }
});

test('a request that failed shows a plain message and a way to try again', async () => {
  const box = load();
  const o = await open(box, radarRow(), ['fail']);
  const h = o.html();
  assert.match(h, /data-mode="failed"/);
  assert.ok(h.includes('تعذّر تحميل الملخص') && /data-act="nut-retry"/.test(h));
});

test('everything that came from a source or a model is escaped', async () => {
  const box = load();
  const o = await open(box, radarRow(), [body({ mode: 'ai', text: EVIL, model: EVIL, basis: [{ role: EVIL, from: EVIL }], sourceUrl: 'javascript:alert(1)' })]);
  const h = o.html();
  assert.ok(!h.includes('<img') && !h.includes('<script'), h);
  assert.ok(h.includes('&lt;img src=x onerror=alert(1)&gt;&quot;&gt;&lt;script&gt;'), 'shown as text, not as markup');
  const box2 = load();
  const o2 = await open(box2, radarRow(), [body({ mode: 'excerpt', text: EVIL, from: EVIL, sourceUrl: 'javascript:alert(1)', modelReason: EVIL })]);
  const h2 = o2.html();
  assert.ok(!/<img|<script/i.test(h2), h2);
  assert.ok(!/href="javascript:/i.test(h2), 'only http(s) links are ever links');
  const box3 = load();
  const o3 = await open(box3, radarRow(), [body({ mode: 'excerpt', text: 'Heat pumps move heat.', from: 'Wikipedia (en)', sourceUrl: 'https://en.wikipedia.org/wiki/Heat_pump', modelReason: 'disabled' })]);
  assert.ok(/<a href="https:\/\/en\.wikipedia\.org\/wiki\/Heat_pump" target="_blank" rel="noopener noreferrer">/.test(o3.html()));
});

test('the Arabic block has no English interface text left in it (names of models and sources excepted)', async () => {
  for (const shape of [
    body({ mode: 'ai', lang: 'ar', text: 'أداة تساعد وكلاء البرمجيات على تنفيذ المهام.', textScript: 'ar' }),
    body({ mode: 'excerpt', text: 'نص', textScript: 'ar', from: 'GitHub new repositories', modelReason: 'invalid-output', model: null }),
    body({ mode: 'insufficient', text: null, reason: 'title-only', model: null, basis: [] })
  ]) {
    const box = load();
    const o = await open(box, radarRow(), [shape]);
    const words = textOf(o.html()).replace(/llama3\.2:latest|مستودعات GitHub الجديدة|GitHub/g, '').match(/[A-Za-z]{3,}/g) || [];
    assert.deepEqual(words, [], shape.mode + ': ' + words.join(' '));
  }
});

test('every text the screen needs exists in both languages, with the same placeholders', () => {
  const box = load();
  const dict = box.I18N.dictionary;
  const keys = (d) => Object.keys(d).filter((k) => k.indexOf('nut.') === 0).sort();
  assert.deepEqual(keys(dict.ar), keys(dict.en));
  assert.ok(keys(dict.ar).length >= 39, 'the whole set is there');
  keys(dict.ar).forEach((k) => {
    const ph = (s) => (s.match(/\{[a-z]+\}/g) || []).sort().join(',');
    assert.equal(ph(dict.ar[k]), ph(dict.en[k]), k + ': same placeholders in both languages');
    assert.ok(dict.ar[k].trim() && dict.en[k].trim(), k);
  });
  REASONS.model.forEach((r) => assert.ok(('nut.m.' + r) in dict.ar && ('nut.m.' + r) in dict.en, 'text for model reason ' + r));
  REASONS.insufficient.forEach((r) => assert.ok(('nut.i.' + r) in dict.ar && ('nut.i.' + r) in dict.en, 'text for reason ' + r));
  ['description', 'tagline', 'post', 'intro', 'problem', 'solution', 'request', 'question', 'headline', 'facts', 'other'].forEach((r) => assert.ok(('nut.role.' + r) in dict.ar && ('nut.role.' + r) in dict.en, 'text for role ' + r));
});

test('the server\'s reason codes are exactly the ones the screen knows about', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'nutshell', 'service.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
  const literals = new Set((src.match(/'[a-z]+(?:-[a-z]+)+'/g) || []).map((s) => s.slice(1, -1)));
  const known = new Set([].concat(REASONS.model, REASONS.insufficient, ['wait-for-ai', 'no-model', 'bad-response']));   // the last two are the model client's own codes, mapped before they reach the screen
  literals.forEach((l) => assert.ok(known.has(l), 'service.js uses the code "' + l + '", which the screen has no text for: add it to REASONS and to the dictionaries'));
  REASONS.model.concat(REASONS.insufficient).forEach((r) => assert.ok(src.indexOf("'" + r + "'") !== -1, r + ' is listed but never sent'));
});

/* ---------- inside the pane ---------- */

test('the block sits directly under the header, before the honesty matrix, for every category and for products', () => {
  const box = load();
  const rows = [radarRow({ category: 'ai-tech' }), radarRow({ category: 'business', kind: 'pain-point' }), radarRow({ category: 'market-trend', kind: 'topic-series' })];
  rows.forEach((row) => {
    const out = run(box, 'RadarUI.paneHtml(RadarUI.fromRadar(__row), null)', { row });
    const header = out.indexOf('</header>');
    assert.ok(header > 0 && out.indexOf('<section class="rx-nut"') === header + '</header>'.length, row.category + ': right after the header');
    assert.ok(out.indexOf('rx-nut') < out.indexOf('class="rx-matrix"'), row.category + ': before the matrix');
  });
  const product = { id: 'prod-x', title: 'Lamp', titleAr: 'مصباح', category: 'product', problem: 'مشكلة', solution: 'حل', originSource: 'Sample data (illustrative)', sample: true, assessment: { status: 'insufficient_evidence', score: null, confidence: null, coverage: 0, families: [], dimensions: {} }, flags: {} };
  const out = run(box, 'RadarUI.paneHtml(RadarUI.fromProduct(__p), null)', { p: product });
  assert.ok(out.indexOf('<section class="rx-nut"') > out.indexOf('</header>'), 'products get it too');
});

test('the item\'s own summary line is not printed twice: hidden while the block repeats it, shown again under a summary', async () => {
  const box = load();
  box.I18N.setLang('en');
  const row = radarRow({ summary: 'An open-source controller for a robot arm that folds laundry.' });
  const o = await open(box, row, [body({ mode: 'excerpt', text: 'An open-source controller for a robot arm that folds laundry.', from: 'GitHub new repositories', modelReason: 'disabled' })]);
  const withExcerpt = run(box, 'RadarUI.paneHtml(__item, null)', { item: o.item });
  assert.ok(/<p class="rx-ph-sum" dir="auto" data-tr="block" hidden>/.test(withExcerpt), 'same words, hidden');
  const box2 = load();
  box2.I18N.setLang('en');
  const o2 = await open(box2, row, [body({ mode: 'ai' })]);
  const withAi = run(box2, 'RadarUI.paneHtml(__item, null)', { item: o2.item });
  assert.ok(/<p class="rx-ph-sum" dir="auto" data-tr="block">/.test(withAi), 'under a summary, the source\'s own line stays visible as the original');
  const lineOnly = load();
  const o3 = await open(lineOnly, radarRow({ summary: 'Hugging Face model for text-to-audio' }), [body({ mode: 'excerpt', text: 'Different words entirely about the model.', from: 'x', modelReason: 'disabled' })]);
  assert.ok(!/rx-ph-sum" dir="auto" data-tr="block" hidden/.test(run(lineOnly, 'RadarUI.paneHtml(__item, null)', { item: o3.item })), 'a line that says something else is kept');
});

/* ---------- the controller ---------- */

test('opening an item asks for nothing until the pause is over, and then for the open item only', async () => {
  const box = load();
  const item = run(box, 'RadarUI.fromRadar(__row)', { row: radarRow() });
  run(box, 'RadarUI.nutshell.ensure(__item, function () {})', { item });
  assert.equal(box.__calls.length, 0, 'no request while the pause runs');
  assert.equal(box.__pendingTimers(), 1);
  box.__fire();
  assert.equal(box.__calls.length, 1);
  assert.equal(box.__calls[0].url, '/api/v2/opportunities/opp-0123456789ab/nutshell?lang=ar&quick=1');
  assert.equal(box.__calls[0].init.method, 'GET');
  assert.ok(!('body' in box.__calls[0].init), 'nothing is sent, only asked for');
});

test('moving on during the pause means the first item is never requested', () => {
  const box = load();
  const a = run(box, 'RadarUI.fromRadar(__row)', { row: radarRow({ id: 'opp-aaaaaaaaaaaa' }) });
  const b = run(box, 'RadarUI.fromRadar(__row)', { row: radarRow({ id: 'opp-bbbbbbbbbbbb' }) });
  run(box, 'RadarUI.nutshell.ensure(__a, function () {}); RadarUI.nutshell.ensure(__b, function () {})', { a, b });
  box.__fire();
  assert.deepEqual(box.__calls.map((c) => c.url), ['/api/v2/opportunities/opp-bbbbbbbbbbbb/nutshell?lang=ar&quick=1']);
});

test('drawing the pane again does not ask again', () => {
  const box = load();
  const item = run(box, 'RadarUI.fromRadar(__row)', { row: radarRow() });
  for (let i = 0; i < 5; i++) run(box, 'RadarUI.nutshell.ensure(__item, function () {})', { item });
  assert.equal(box.__pendingTimers(), 1, 'one pending request, not five');
  box.__fire();
  for (let i = 0; i < 5; i++) run(box, 'RadarUI.nutshell.ensure(__item, function () {})', { item });
  assert.equal(box.__calls.length, 1);
});

test('two steps: the excerpt appears at once, then the summary replaces it', async () => {
  const box = load();
  box.I18N.setLang('en');
  const item = run(box, 'RadarUI.fromRadar(__row)', { row: radarRow() });
  const updates = [];
  run(box, 'RadarUI.nutshell.ensure(__item, function (id) { __updates.push(id); })', { item, updates });
  box.__fire();
  await flush();
  box.__calls[0].answer(body({ mode: 'excerpt', text: 'An open-source controller.', from: 'GitHub new repositories', model: null, next: 'wait-for-ai' }));
  await flush();
  assert.equal(box.__calls.length, 2, 'the second request follows by itself');
  assert.equal(box.__calls[1].url, '/api/v2/opportunities/opp-0123456789ab/nutshell?lang=en');
  const mid = run(box, 'RadarUI.nutshell.html(__item)', { item });
  assert.ok(mid.includes('An open-source controller.') && mid.includes('Writing a plain-language summary'), 'the excerpt is shown while the model writes');
  box.__calls[1].answer(body({ mode: 'ai' }));
  await flush();
  const done = run(box, 'RadarUI.nutshell.html(__item)', { item });
  assert.match(done, /data-mode="ai"/);
  assert.ok(!done.includes('An open-source controller.'));
  assert.deepEqual(updates, ['opp-0123456789ab', 'opp-0123456789ab'], 'the page is told to redraw the block twice, nothing more');
});

test('when the first answer is final there is no second request', async () => {
  const box = load();
  await open(box, radarRow(), [body({ mode: 'excerpt', text: 'Words.', from: 'x', modelReason: 'disabled', model: null, next: 'done' })]);
  assert.equal(box.__calls.length, 1);
});

test('leaving the item stops the request, and a late answer for it is ignored', async () => {
  const box = load();
  const a = run(box, 'RadarUI.fromRadar(__row)', { row: radarRow({ id: 'opp-aaaaaaaaaaaa' }) });
  const b = run(box, 'RadarUI.fromRadar(__row)', { row: radarRow({ id: 'opp-bbbbbbbbbbbb' }) });
  run(box, 'RadarUI.nutshell.ensure(__a, function () {})', { a });
  box.__fire();
  await flush();
  const first = box.__calls[0];
  run(box, 'RadarUI.nutshell.ensure(__b, function () {})', { b });
  assert.equal(first.aborted, true, 'the browser cancelled it, so the server can stop the model');
  box.__fire();
  await flush();
  first.answer && first.answer(body({ id: 'opp-aaaaaaaaaaaa', mode: 'ai' }));   // too late
  await flush();
  assert.equal(run(box, 'RadarUI.nutshell.stateOf(__a)', { a }), null, 'nothing was kept for the item that was left');
});

test('switching language cancels the old request and asks again in the new language', async () => {
  const box = load();
  const item = run(box, 'RadarUI.fromRadar(__row)', { row: radarRow() });
  run(box, 'RadarUI.nutshell.ensure(__item, function () {})', { item });
  box.__fire();
  await flush();
  const arCall = box.__calls[0];
  box.I18N.setLang('en');
  run(box, 'RadarUI.nutshell.ensure(__item, function () {})', { item });
  assert.equal(arCall.aborted, true);
  box.__fire();
  assert.match(box.__calls[1].url, /lang=en&quick=1$/);
  box.__calls[1].answer(body({ mode: 'ai', lang: 'en' }));
  await flush();
  assert.match(run(box, 'RadarUI.nutshell.html(__item)', { item }), /data-mode="ai"/);
  box.I18N.setLang('ar');
  assert.match(run(box, 'RadarUI.nutshell.html(__item)', { item }), /data-mode="loading"/, 'the Arabic page does not borrow the English summary');
  box.I18N.setLang('en');
  run(box, 'RadarUI.nutshell.ensure(__item, function () {})', { item });
  assert.equal(box.__pendingTimers(), 0, 'and coming back to English needs no new request');
});

test('a failed request can be retried, and a failed second step keeps the excerpt', async () => {
  const box = load();
  const o = await open(box, radarRow(), ['fail']);
  assert.match(o.html(), /data-mode="failed"/);
  run(box, 'RadarUI.nutshell.retry(__item, function () {})', { item: o.item });
  assert.equal(box.__calls.length, 2, 'retry asks at once, without the pause');
  box.__calls[1].answer(body({ mode: 'ai' }));
  await flush();
  assert.match(o.html(), /data-mode="ai"/);

  const box2 = load();
  const o2 = await open(box2, radarRow(), [body({ mode: 'excerpt', text: 'Source words about it.', from: 'GitHub new repositories', model: null, next: 'wait-for-ai' }), 'fail']);
  const h = o2.html();
  assert.match(h, /data-mode="excerpt"/);
  assert.ok(h.includes('Source words about it.') && /data-act="nut-retry"/.test(h) && h.includes('تعذّر تحميل الملخص'));
});

test('an answer the server marks as an error is a failure, not a summary', async () => {
  const box = load();
  const item = run(box, 'RadarUI.fromRadar(__row)', { row: radarRow() });
  run(box, 'RadarUI.nutshell.ensure(__item, function () {})', { item });
  box.__fire();
  await flush();
  box.__calls[0].answer({ ok: false, error: 'Summary unavailable' }, 500);
  await flush();
  assert.match(run(box, 'RadarUI.nutshell.html(__item)', { item }), /data-mode="failed"/);
});

test('the controller only reads: no write endpoint is ever called, and the item is never changed', async () => {
  const box = load();
  const row = radarRow();
  const item = run(box, 'RadarUI.fromRadar(__row)', { row });
  const before = JSON.stringify(item);
  run(box, 'Object.freeze(__item.a); Object.freeze(__item.flags); Object.freeze(__item.user)', { item });
  run(box, 'RadarUI.nutshell.ensure(__item, function () {})', { item });
  box.__fire();
  await flush();
  box.__calls[0].answer(body({ mode: 'excerpt', text: 'Words from the source.', from: 'x', model: null, next: 'wait-for-ai' }));
  await flush();
  box.__calls[1].answer(body({ mode: 'ai', text: 'Verified, guaranteed, score 99/100.' }));   // even a bad text is only text
  await flush();
  run(box, 'RadarUI.nutshell.html(__item)', { item });
  box.__calls.forEach((c) => { assert.equal(c.init.method, 'GET'); assert.match(c.url, /^\/api\/v2\/opportunities\/[^/?#]+\/nutshell\?lang=(ar|en)(&quick=1)?$/); });
  assert.equal(JSON.stringify(item), before, 'score, confidence, status and flags are exactly as they were');
});

test('listing hundreds of rows never contacts the summary service', () => {
  const box = load();
  for (let i = 0; i < 300; i++) run(box, 'RadarUI.rowHtml(RadarUI.fromRadar(__row), null)', { row: radarRow({ id: 'opp-' + String(i).padStart(12, '0') }) });
  assert.equal(box.__calls.length, 0);
  assert.equal(box.__pendingTimers(), 0);
});

test('an item id is encoded into the address, whatever it contains', () => {
  const box = load();
  const item = run(box, 'RadarUI.fromRadar(__row)', { row: radarRow({ id: 'opp-a/b?c#d' }) });
  run(box, 'RadarUI.nutshell.ensure(__item, function () {})', { item });
  box.__fire();
  assert.equal(box.__calls[0].url, '/api/v2/opportunities/opp-a%2Fb%3Fc%23d/nutshell?lang=ar&quick=1');
});

test('the memory the controller keeps is bounded', async () => {
  const box = load();
  for (let i = 0; i < 230; i++) {
    const item = run(box, 'RadarUI.fromRadar(__row)', { row: radarRow({ id: 'opp-' + String(i).padStart(12, '0') }) });
    run(box, 'RadarUI.nutshell.ensure(__item, function () {})', { item });
    box.__fire();
    await flush();
    const call = box.__calls[box.__calls.length - 1];
    call.answer(body({ mode: 'insufficient', text: null, reason: 'title-only', model: null, basis: [] }));
    await flush();
  }
  const first = run(box, 'RadarUI.fromRadar(__row)', { row: radarRow({ id: 'opp-000000000000' }) });
  assert.equal(run(box, 'RadarUI.nutshell.stateOf(__first)', { first }), null, 'the oldest entries were dropped');
  const last = run(box, 'RadarUI.fromRadar(__row)', { row: radarRow({ id: 'opp-000000000229' }) });
  assert.ok(run(box, 'RadarUI.nutshell.stateOf(__last)', { last }));
});

test('reset forgets everything and cancels what is running', async () => {
  const box = load();
  const item = run(box, 'RadarUI.fromRadar(__row)', { row: radarRow() });
  run(box, 'RadarUI.nutshell.ensure(__item, function () {})', { item });
  box.__fire();
  await flush();
  run(box, 'RadarUI.nutshell.reset()');
  assert.equal(box.__calls[0].aborted, true);
  assert.equal(run(box, 'RadarUI.nutshell.stateOf(__item)', { item }), null);
});

/* ---------- how it is wired ---------- */

test('wiring: the view fetches for the open item only, patches only the block, handles retry, and resets on reload', () => {
  const view = read('radar-view.js');
  assert.ok(/R\.nutshell\.ensure\(item, patchNutshell\)/.test(view));
  assert.ok(/function patchNutshell\(id\)/.test(view) && /box\.outerHTML = R\.nutshell\.html\(item\)/.test(view));
  assert.ok(/R\.actions\["nut-retry"\]/.test(view));
  assert.ok(/R\.nutshell\.reset\(\)/.test(view));
  assert.ok(/R\.nutshell\.cancel\(\)/.test(view), 'an empty pane cancels the running request');
  const rows = read('radar-rows.js') + read('radar-core.js');
  assert.ok(!/nutshell/i.test(rows), 'the list code knows nothing about summaries, so it cannot fetch for every row');
});

test('wiring: the module is loaded before the pane that uses it, and is read-only by construction', () => {
  const html = read('index.html');
  assert.ok(html.indexOf('/radar-nutshell.js') > html.indexOf('/radar-rows.js') && html.indexOf('/radar-nutshell.js') < html.indexOf('/radar-detail.js'));
  const src = read('radar-nutshell.js');
  assert.ok(!/method\s*:/.test(src), 'no request other than the default GET');
  assert.ok(!/\/state|\/rate|\/refresh|\/settings|localStorage|sessionStorage|document\.cookie/.test(src), 'it reads one endpoint and stores nothing');
  assert.ok(!/\.innerHTML\s*=|insertAdjacentHTML|document\.write/.test(src), 'it only builds strings; the view decides where they go');
  assert.ok(!/https?:\/\//.test(src), 'no address of any other site');
});
