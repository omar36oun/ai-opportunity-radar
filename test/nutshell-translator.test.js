'use strict';
/**
 * The optional English -> Arabic translator.
 *
 * Three layers, none of which needs the real model:
 *   1. validateTranslation / tidyArabic: what makes a translation safe to show;
 *   2. createTranslator: starting, using and stopping the local server (a tiny Node script plays the server);
 *   3. the service: English first, then the translator, with an honest fallback to the English summary.
 * tools/translator/server.py is exercised in its --fake mode when a Python interpreter is on the PATH.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { createService } = require('../src/nutshell/service');
const { createCache } = require('../src/nutshell/cache');
const { createTranslator } = require('../src/local-model/translator');
const { tidyArabic, validateTranslation } = require('../src/nutshell/prompt');

const EN = 'A dehumidifier for damp rooms, now 115 euros instead of 150 with a coupon. The source does not say what shipping costs.';
const AR = 'جهاز لإزالة الرطوبة من الغرف، سعره الآن 115 يورو بدلاً من 150 مع كوبون. لا يذكر المصدر تكلفة الشحن.';

/* ---------- 1. what makes a translation safe ---------- */

test('tidyArabic fixes spacing and punctuation only, never numbers or words', function () {
  assert.equal(tidyArabic('مرحبا ، هذا اختبار . ثم ؟'), 'مرحبا، هذا اختبار. ثم؟');
  assert.equal(tidyArabic('سعره 115 يورو ، بدلا من 150'), 'سعره 115 يورو، بدلا من 150');
  assert.equal(tidyArabic('جهاز ; وآخر ?'), 'جهاز؛ وآخر؟');
  assert.equal(tidyArabic('  نص   مع   مسافات  '), 'نص مع مسافات');
});

test('a faithful translation passes, and is tidied', function () {
  const v = validateTranslation(AR.replace('الغرف،', 'الغرف ،'), EN);
  assert.equal(v.ok, true);
  assert.equal(v.text, AR);
});

test('a translation that changes, adds or drops a number is refused', function () {
  assert.equal(validateTranslation(AR.replace('115', '125'), EN).reason, 'number-mismatch');
  assert.equal(validateTranslation(AR + ' وهو متوفر بخصم 20 بالمئة.', EN).reason, 'number-mismatch');
  assert.equal(validateTranslation('جهاز لإزالة الرطوبة من الغرف مع كوبون خصم. لا يذكر المصدر تكلفة الشحن.', EN).reason, 'number-mismatch');
});

test('numbers written with separators or Arabic-Indic digits still match', function () {
  const en = 'A phone with a 5,000 mAh battery and a 6.7-inch screen, due in March 2027.';
  assert.equal(validateTranslation('هاتف ببطارية ٥٠٠٠ مللي أمبير وشاشة 6.7 بوصة، ومن المتوقع صدوره في مارس 2027.', en).ok, true);
});

test('an invented Latin word, a link, markup, English text or a loop is refused', function () {
  assert.equal(validateTranslation(AR + ' Amazon', EN).reason, 'foreign-word');
  assert.equal(validateTranslation(AR + ' https://example.com/x', EN).reason, 'link');
  assert.equal(validateTranslation('<b>' + AR + '</b>', EN).reason, 'markup');
  assert.equal(validateTranslation(EN, EN).reason, 'wrong-language');
  assert.equal(validateTranslation('الرطوبة مع الغرف '.repeat(6) + '115 150', EN).reason, 'repetition');
  assert.equal(validateTranslation('', EN).reason, 'empty');
});

test('names kept as written are allowed, a name written in Arabic letters is allowed too', function () {
  const en = 'OpenAI released a model that Ollama can run locally on a laptop.';
  assert.equal(validateTranslation('أطلقت OpenAI نموذجاً يمكن لبرنامج Ollama تشغيله محلياً على الحاسوب المحمول.', en).ok, true);
  assert.equal(validateTranslation('أطلقت أوبن إيه آي نموذجاً يمكن لأولاما تشغيله محلياً على الحاسوب المحمول.', en).ok, true);
});

test('a translation that is far longer or shorter than the English is refused', function () {
  assert.equal(validateTranslation('جهاز للغرف والرطوبة مع 115 و 150 فقط', 'A dehumidifier for damp rooms, now 115 euros instead of 150 with a coupon and free shipping to many countries, said the source in a long note.').reason, 'length');
});

/* ---------- 2. the translator process (a Node script plays the server) ---------- */

const FAKE_SERVER = [
  "const http = require('http');",
  "const s = http.createServer((req, res) => {",
  "  let b = ''; req.on('data', d => b += d); req.on('end', () => {",
  "    res.setHeader('content-type', 'application/json');",
  "    if (process.env.FAKE_MODE === 'bad') { res.statusCode = 500; return res.end('{}'); }",
  "    const t = JSON.parse(b || '{}').text || '';",
  "    res.end(JSON.stringify({ text: process.env.FAKE_ANSWER || ('ترجمة: ' + t), seconds: 0.01 }));",
  "  });",
  "});",
  "s.listen(0, '127.0.0.1', () => console.log('READY ' + s.address().port));"
].join('\n');

function fakeTranslator(env) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'translator-'));
  const file = path.join(dir, 'fake-server.js');
  fs.writeFileSync(file, FAKE_SERVER);
  const t = createTranslator({ env: Object.assign({}, env), command: { exe: process.execPath, args: [file] } });
  return t;
}

test('the translator starts on first use, answers, and is stopped by stop()', async function () {
  const t = fakeTranslator({});
  assert.equal(t.status().running, false);
  const r = await t.translate('Hello world');
  assert.equal(r.ok, true);
  assert.equal(r.text, 'ترجمة: Hello world');
  assert.equal(t.status().running, true);
  t.stop();
  assert.equal(t.status().running, false);
});

test('requests are answered one at a time, in order', async function () {
  const t = fakeTranslator({});
  const out = await Promise.all(['one', 'two', 'three'].map(function (x) { return t.translate(x); }));
  assert.deepEqual(out.map(function (o) { return o.text; }), ['ترجمة: one', 'ترجمة: two', 'ترجمة: three']);
  t.stop();
});

test('a server error is reported as translator-error and the process is not left half-working', async function () {
  const t = fakeTranslator({ FAKE_MODE: 'bad' });
  const r = await t.translate('x');
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'translator-error');
  t.stop();
});

test('RADAR_TRANSLATOR=off disables it, and a missing install means unavailable (nothing is started)', async function () {
  const off = createTranslator({ env: { RADAR_TRANSLATOR: 'off' }, command: { exe: process.execPath, args: ['-e', ''] } });
  assert.equal(off.available(), false);
  assert.deepEqual(await off.translate('x'), { ok: false, reason: 'translator-unavailable' });
  let spawned = 0;
  const missing = createTranslator({ env: { RADAR_TRANSLATOR_DIR: path.join(os.tmpdir(), 'no-such-translator-dir') }, spawn: function () { spawned++; throw new Error('must not start'); } });
  assert.equal(missing.available(), false);
  assert.equal((await missing.translate('x')).reason, 'translator-unavailable');
  assert.equal(spawned, 0);
});

test('an aborted request returns "aborted" without starting anything', async function () {
  const t = fakeTranslator({});
  const ctl = new AbortController();
  ctl.abort();
  assert.deepEqual(await t.translate('x', ctl.signal), { ok: false, reason: 'aborted' });
  assert.equal(t.status().running, false);
});

test('tools/translator/server.py --fake answers on loopback and refuses a foreign Host header', { skip: !(function () { const r = spawnSync('python', ['--version']); return r.status === 0; })() && 'no python on PATH' }, async function () {
  const { spawn } = require('child_process');
  const child = spawn('python', ['-I', path.join(__dirname, '..', 'tools', 'translator', 'server.py'), '--fake', '--port', '0'], { stdio: ['ignore', 'pipe', 'ignore'] });
  try {
    const port = await new Promise(function (resolve, reject) {
      let buf = '';
      const timer = setTimeout(function () { reject(new Error('no READY line')); }, 15000);
      child.stdout.on('data', function (d) { buf += d; const m = /READY (\d+)/.exec(buf); if (m) { clearTimeout(timer); resolve(Number(m[1])); } });
    });
    const ok = await fetch('http://127.0.0.1:' + port + '/translate', { method: 'POST', body: JSON.stringify({ text: 'hello' }), headers: { 'content-type': 'application/json' } });
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).text, '[ar] hello');
    const health = await (await fetch('http://127.0.0.1:' + port + '/health')).json();
    assert.equal(health.ok, true);
    const tooBig = await fetch('http://127.0.0.1:' + port + '/translate', { method: 'POST', body: JSON.stringify({ text: 'x'.repeat(1600) }) });
    assert.equal(tooBig.status, 400);
    const bad = await fetch('http://127.0.0.1:' + port + '/translate', { method: 'POST', body: 'not json' });
    assert.equal(bad.status, 400);
    // Node's fetch lets the Host header be set through a raw http request.
    const http = require('http');
    const status = await new Promise(function (resolve, reject) {
      const req = http.request({ host: '127.0.0.1', port: port, path: '/health', headers: { Host: 'evil.example' } }, function (res) { res.resume(); resolve(res.statusCode); });
      req.on('error', reject); req.end();
    });
    assert.equal(status, 403);
  } finally { child.kill(); }
});

/* ---------- 3. the service with a translator ---------- */

const repo = function () {
  return {
    id: 'opp-aaaaaaaaaaaa', category: 'ai-tech', kind: 'repo', title: 'acme/damp-tracker',
    signals: [{ family: 'github', kind: 'repo', source: 'GitHub new repositories', title: 'acme/damp-tracker', text: 'A dehumidifier for damp rooms, now 115 euros instead of 150 with a coupon. The source does not say what shipping costs.', facts: {}, tags: [] }]
  };
};

function setup(translatorOpts, modelOpts) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nutshell-mt-'));
  const cache = createCache({ file: path.join(dir, 'c.json') });
  const calls = [];
  const m = modelOpts || {};
  const ollama = {
    calls: calls,
    settings: function () { return { model: '' }; },
    probe: async function () { return m.probe || { ok: true, model: 'llama3.2:latest', arabicModel: null }; },
    chat: async function (messages, o) { calls.push(o.model); return m.answer === undefined ? EN : m.answer; }
  };
  const tcalls = [];
  const o = translatorOpts || {};
  const translator = {
    name: 'quickmt-en-ar', calls: tcalls,
    available: function () { return o.available !== false; },
    translate: async function (text) { tcalls.push(text); return o.result ? o.result(text) : { ok: true, text: AR, seconds: 0.2 }; }
  };
  const table = { 'opp-aaaaaaaaaaaa': repo() };
  const service = createService({
    find: function (id) { const it = table[id]; return it ? { kind: 'entity', item: it } : null; },
    cache: cache, ollama: ollama, intro: { lookup: async function () { return { ok: false, reason: 'not-found' }; } },
    translator: translator, now: function () { return Date.UTC(2026, 11, 30, 10, 0, 0); }
  });
  return { service: service, ollama: ollama, translator: translator };
}
const ask = function (s, lang, extra) { return s.service.get(Object.assign({ id: 'opp-aaaaaaaaaaaa', lang: lang }, extra)); };

test('Arabic: the language model writes English, the translator makes it Arabic, and both are remembered', async function () {
  const s = setup();
  const ar = await ask(s, 'ar');
  assert.equal(ar.mode, 'ai');
  assert.equal(ar.text, AR);
  assert.equal(ar.textScript, 'ar');
  assert.equal(ar.model, 'llama3.2:latest + quickmt-en-ar');
  assert.equal(ar.modelReason, null);
  assert.deepEqual(s.translator.calls, [EN]);
  assert.equal(s.ollama.calls.length, 1, 'one model run: only the English summary');
  const again = await ask(s, 'ar');
  assert.equal(again.cached, true);
  assert.equal(s.translator.calls.length, 1);
  assert.equal(s.ollama.calls.length, 1);
  const en = await ask(s, 'en');
  assert.equal(en.text, EN);
  assert.equal(en.cached, true, 'the English screen reuses the English summary');
});

test('a translation that fails the checks is never shown: the English summary is, and the failure is remembered', async function () {
  const s = setup({ result: async function () { return { ok: true, text: AR.replace('115', '125') }; } });
  const first = await ask(s, 'ar');
  assert.equal(first.mode, 'ai');
  assert.equal(first.textScript, 'latin');
  assert.equal(first.text, EN);
  assert.equal(first.modelReason, 'model-no-arabic');
  const second = await ask(s, 'ar');
  assert.equal(second.text, EN);
  assert.equal(s.translator.calls.length, 1, 'the refused translation is not asked for again');
});

test('a translator that is down gives the English summary and is tried again next time', async function () {
  let up = false;
  const s = setup({ result: async function () { return up ? { ok: true, text: AR } : { ok: false, reason: 'translator-unavailable' }; } });
  const first = await ask(s, 'ar');
  assert.equal(first.text, EN);
  assert.equal(first.modelReason, 'model-no-arabic');
  up = true;
  const second = await ask(s, 'ar');
  assert.equal(second.text, AR, 'nothing was remembered about the outage');
  assert.equal(s.ollama.calls.length, 1, 'the English summary was not written twice');
});

test('with the language model down, an English summary written earlier is still translated', async function () {
  const s = setup();
  await ask(s, 'en');
  s.ollama.probe = async function () { return { ok: false, reason: 'unreachable' }; };
  const ar = await ask(s, 'ar');
  assert.equal(ar.text, AR);
  const quick = await ask(s, 'ar', { quick: true });
  assert.equal(quick.mode, 'ai', 'and then it is remembered');
});

test('without the translator the old route is unchanged (English with a reason, for a model that cannot write Arabic)', async function () {
  const s = setup({ available: false });
  const ar = await ask(s, 'ar');
  assert.equal(ar.text, EN);
  assert.equal(ar.modelReason, 'model-no-arabic');
  assert.equal(s.translator.calls.length, 0);
});

test('a quick Arabic request never waits for the translator', async function () {
  const s = setup();
  const q = await ask(s, 'ar', { quick: true });
  assert.equal(q.mode === 'excerpt' || q.mode === 'pending', true);
  assert.equal(q.next, 'wait-for-ai');
  assert.equal(s.translator.calls.length, 0);
});

test('the translator never receives anything but the checked English summary', async function () {
  const s = setup();
  await ask(s, 'ar');
  assert.equal(s.translator.calls.length, 1);
  assert.equal(s.translator.calls[0], EN);
});

test('"a code project" is said plainly to the translator, and the answer is still checked against the original English', async function () {
  const en = 'A code project that tracks a dehumidifier for damp rooms, now 115 euros instead of 150.';
  const sent = [];
  const s = setup({ result: async function (text) { sent.push(text); return { ok: true, text: 'مشروع برمجي يتابع جهازاً لإزالة الرطوبة من الغرف الرطبة، سعره الآن 115 يورو بدلاً من 150.' }; } }, { answer: en });
  const ar = await ask(s, 'ar');
  assert.equal(ar.textScript, 'ar');
  assert.equal(sent[0], 'A software project that tracks a dehumidifier for damp rooms, now 115 euros instead of 150.');
});

test('a prefix attached to a Latin name with a tatweel is not a foreign letter, and a dot after a name is not part of it', function () {
  const en = 'An open alternative to Skydive for macOS that lets people control the desktop by voice. The Sevens II is a speaker.';
  assert.equal(validateTranslation('بديل مفتوح لـ Skydive لنظام macOS يتيح للناس التحكم في سطح المكتب بالصوت. إن Sevens II مكبر صوت.', en).ok, true);
});
