'use strict';
// Opt-in machine translation of source text (public/radar-translate.js).
//
// The promises being tested:
//   - off by default: with no consent nothing is sent anywhere and nothing on screen changes;
//   - only what is worth translating is sent (multi-word text in the other script; never links, single-token
//     names such as "owner/repo", or text already in the interface language);
//   - the result is only DISPLAYED, as text (never as markup), labelled, with the original one click away;
//     the source object is never touched;
//   - the service is treated as unreliable: failures show the original, repeated failures pause it, the
//     number of simultaneous and total requests is capped, and a translation is asked for once;
//   - no cookies and no referrer are sent.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
const { RadarTranslate } = require('../public/radar-translate.js');

const tick = () => new Promise((resolve) => setImmediate(resolve));
async function settle(times) { for (let i = 0; i < (times || 6); i++) await tick(); }

/** A localStorage-like object that remembers what was written. */
function memory(initial) {
  const data = Object.assign({}, initial);
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); } };
}

/** A fetch that answers like the translation endpoint: [[[translated, original]]]. */
function service(translate, calls) {
  return (url, options) => {
    const text = decodeURIComponent(/[?&]q=([^&]*)/.exec(url)[1]);
    calls.push({ url, options, text });
    return Promise.resolve({ ok: true, json: () => Promise.resolve([[[translate(text), text]], null, 'en']) });
  };
}

function engine(over) {
  const calls = [];
  const storage = (over && over.storage) || memory({ ph_autotranslate: '1' });
  const e = RadarTranslate.create(Object.assign({
    storage: storage, session: memory(), lang: () => 'ar', limits: { gapMs: 0 },
    fetch: service((t) => 'ترجمة: ' + t, calls)
  }, over || {}));
  return { e, calls, storage };
}

// ------------------------------------------------------------------------------ what is worth translating --

test('needs(): multi-word text in the other script only; links, single names and same-language text are left alone', () => {
  const n = RadarTranslate.needs;
  assert.equal(n('Open source toolkit for AI agents', 'ar'), true);
  assert.equal(n('Is there a tool for client bookings?', 'ar'), true);
  assert.equal(n('أداة مفتوحة المصدر لبناء الوكلاء الأذكياء', 'en'), true);
  assert.equal(n('owner/repository-name', 'ar'), false, 'a repository name is an official name');
  assert.equal(n('GPT-4o', 'ar'), false, 'a single token is a name');
  assert.equal(n('https://github.com/owner/repo and more words here', 'ar'), false, 'a link');
  assert.equal(n('أداة مفتوحة المصدر لبناء الوكلاء', 'ar'), false, 'already Arabic');
  assert.equal(n('Open source toolkit for AI agents', 'en'), false, 'already English');
  assert.equal(n('Rust 1.0', 'ar'), false, 'a name and a version are not prose');
  assert.equal(n('', 'ar'), false);
  assert.equal(n(null, 'ar'), false);
  assert.equal(n('word '.repeat(200), 'ar'), false, 'very long text stays in the original');
  assert.equal(n('Open source toolkit', 'fr'), false, 'only Arabic and English interfaces exist');
});

test('parse(): joins every segment of a long answer and rejects anything that is not the expected shape', () => {
  assert.equal(RadarTranslate.parse([[['مرحبا ', 'Hello '], ['بالعالم', 'world']], null, 'en']), 'مرحبا بالعالم');
  assert.equal(RadarTranslate.parse([[['x', 'y']]]), 'x');
  ['', null, {}, [], [null], [[]], [[[null]]], 'text', 42].forEach((bad) => assert.equal(RadarTranslate.parse(bad), null, JSON.stringify(bad)));
});

// ------------------------------------------------------------------------------ consent and privacy --

test('off by default: nothing is sent and the answer is "no translation"', async () => {
  const { e, calls } = engine({ storage: memory() });
  assert.equal(e.enabled(), false);
  assert.equal(await e.translate('Open source toolkit for AI agents', 'ar'), null);
  assert.equal(e.peek('Open source toolkit for AI agents', 'ar'), null);
  assert.equal(calls.length, 0, 'no request without consent');
});

test('with consent: one request per distinct text, with no cookies and no referrer, asking for the interface language', async () => {
  const { e, calls } = engine();
  const text = 'Open source toolkit for AI agents';
  assert.equal(await e.translate(text, 'ar'), 'ترجمة: ' + text);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /^https:\/\/translate\.googleapis\.com\/translate_a\/single\?client=gtx&sl=auto&tl=ar&dt=t&q=/);
  assert.equal(calls[0].options.credentials, 'omit');
  assert.equal(calls[0].options.referrerPolicy, 'no-referrer');
  assert.equal(calls[0].options.method, 'GET');
  // Asked again, with different spacing: answered from memory.
  assert.equal(await e.translate('  Open   source toolkit  for AI agents ', 'ar'), 'ترجمة: ' + text);
  assert.equal(e.peek(text, 'ar'), 'ترجمة: ' + text);
  assert.equal(calls.length, 1, 'a translation is requested once');
  assert.equal(e.stats().cacheHits >= 1, true);
});

test('only text worth translating is ever sent', async () => {
  const { e, calls } = engine();
  for (const s of ['owner/repo', 'GPT-4o', 'https://example.com/a/b is a page', 'نص عربي كامل هنا', '']) assert.equal(await e.translate(s, 'ar'), null);
  assert.equal(calls.length, 0);
});

test('two callers asking for the same text at the same time cause one request', async () => {
  const { e, calls } = engine();
  const text = 'Show HN: a small tool for booking appointments';
  const [a, b] = await Promise.all([e.translate(text, 'ar'), e.translate(text, 'ar')]);
  assert.equal(a, b);
  assert.equal(calls.length, 1);
});

test('the same text for the two interface languages is two different cache entries', async () => {
  const { e, calls } = engine({ lang: () => 'en' });
  await e.translate('أداة مفتوحة المصدر لبناء الوكلاء', 'en');
  await e.translate('Open source toolkit for AI agents', 'ar');
  assert.equal(calls.length, 2);
  assert.match(calls[0].url, /tl=en/);
  assert.match(calls[1].url, /tl=ar/);
});

// ------------------------------------------------------------------------------ an unreliable service --

test('a failing service shows the original (null) and never throws; three failures in a row pause it, then it recovers', async () => {
  let t = 1000;
  const calls = [];
  let fail = true;
  const e = RadarTranslate.create({
    storage: memory({ ph_autotranslate: '1' }), session: memory(), lang: () => 'ar', now: () => t, limits: { gapMs: 0, pauseMs: 60000 },
    fetch: (url) => { calls.push(url); return fail ? Promise.reject(new Error('network')) : Promise.resolve({ ok: true, json: () => Promise.resolve([[['تمت', 'x']]]) }); }
  });
  for (let i = 0; i < 3; i++) assert.equal(await e.translate('First failing text number ' + i, 'ar'), null);
  assert.equal(calls.length, 3);
  assert.equal(e.paused(), true);
  assert.equal(await e.translate('A fourth text while paused', 'ar'), null);
  assert.equal(calls.length, 3, 'paused: no request is made');
  t += 61000;
  fail = false;
  assert.equal(e.paused(), false);
  assert.equal(await e.translate('A fifth text after the pause', 'ar'), 'تمت');
  assert.equal(calls.length, 4);
  assert.equal(e.stats().failures, 0, 'a success resets the failure count');
});

test('an HTTP error, a malformed body and a rejected json() are all treated as failures', async () => {
  const bodies = [
    () => Promise.resolve({ ok: false, json: () => Promise.resolve([]) }),
    () => Promise.resolve({ ok: true, json: () => Promise.resolve({ not: 'an array' }) }),
    () => Promise.resolve({ ok: true, json: () => Promise.reject(new Error('bad json')) }),
    () => { throw new Error('fetch itself threw'); }
  ];
  for (const body of bodies) {
    const e = RadarTranslate.create({ storage: memory({ ph_autotranslate: '1' }), session: memory(), lang: () => 'ar', limits: { gapMs: 0 }, fetch: body });
    assert.equal(await e.translate('Some perfectly normal title here', 'ar'), null);
    assert.equal(e.stats().failures, 1);
  }
});

test('at most 3 requests run at the same time, and the total per page load is capped', async () => {
  let running = 0;
  let peak = 0;
  const release = [];
  const e = RadarTranslate.create({
    storage: memory({ ph_autotranslate: '1' }), session: memory(), lang: () => 'ar', limits: { gapMs: 0, sessionRequests: 7 },
    fetch: () => { running++; peak = Math.max(peak, running); return new Promise((resolve) => release.push(() => { running--; resolve({ ok: true, json: () => Promise.resolve([[['ت', 'x']]]) }); })); }
  });
  const jobs = [];
  for (let i = 0; i < 10; i++) jobs.push(e.translate('Distinct title number ' + i + ' for the queue', 'ar'));
  await settle();
  assert.equal(peak, 3, 'three at a time');
  while (release.length) { release.shift()(); await settle(); }
  const results = await Promise.all(jobs);
  assert.equal(results.filter((r) => r === 'ت').length, 7, 'the 7-request ceiling is respected');
  assert.equal(results.filter((r) => r === null).length, 3, 'the rest stay in the original language');
  assert.equal(peak, 3);
});

test('switching it off while requests are waiting drops them (no request after the user said no)', async () => {
  const storage = memory({ ph_autotranslate: '1' });
  const calls = [];
  const release = [];
  const e = RadarTranslate.create({
    storage, session: memory(), lang: () => 'ar', limits: { gapMs: 0, concurrent: 1 },
    fetch: (url) => { calls.push(url); return new Promise((resolve) => release.push(() => resolve({ ok: true, json: () => Promise.resolve([[['ت', 'x']]]) }))); }
  });
  const first = e.translate('The first title waits for an answer', 'ar');
  const second = e.translate('The second title is still queued', 'ar');
  await settle();
  assert.equal(calls.length, 1);
  e.setEnabled(false);
  release.shift()();
  await settle();
  assert.equal(await first, 'ت');
  assert.equal(await second, null, 'the queued request was dropped');
  assert.equal(calls.length, 1);
});

// ------------------------------------------------------------------------------ the cache --

test('translations are remembered across page loads, bounded, and a damaged cache is ignored', async () => {
  const storage = memory({ ph_autotranslate: '1' });
  const calls = [];
  const make = () => RadarTranslate.create({ storage, session: memory(), lang: () => 'ar', limits: { gapMs: 0, cacheEntries: 3 }, fetch: service((t) => 'ت ' + t.length, calls) });
  const first = make();
  for (const i of [1, 2, 3, 4]) await first.translate('Title number ' + i + ' of the list', 'ar');
  assert.equal(calls.length, 4);
  const second = make();   // a new page load reads the stored cache
  assert.equal(second.peek('Title number 4 of the list', 'ar'), 'ت 26');
  assert.equal(second.peek('Title number 1 of the list', 'ar'), null, 'the oldest entry was dropped at the bound');
  assert.equal(calls.length, 4, 'peek never makes a request');

  storage.setItem('ph_tr_cache_v1', '{not json');
  const third = make();
  assert.equal(third.peek('Title number 4 of the list', 'ar'), null);
  assert.equal(await third.translate('Title number 4 of the list', 'ar'), 'ت 26', 'it still works after a damaged cache');
});

test('a full or blocked storage does not break translation', async () => {
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('full'); } };
  const calls = [];
  const e = RadarTranslate.create({ storage: broken, session: broken, lang: () => 'ar', limits: { gapMs: 0 }, fetch: service((t) => 'ت', calls) });
  assert.equal(e.enabled(), false, 'unreadable consent counts as no consent');
  const ok = RadarTranslate.create({ storage: Object.assign(memory({ ph_autotranslate: '1' }), { setItem() { throw new Error('full'); } }), session: broken, lang: () => 'ar', limits: { gapMs: 0 }, fetch: service((t) => 'ت', calls) });
  assert.equal(await ok.translate('A normal title that fits', 'ar'), 'ت');
  assert.equal(ok.dismissed(), false);
  ok.dismiss();   // must not throw
});

// ------------------------------------------------------------------------------ on the page --

/** Just enough DOM for the page glue: elements with children, attributes, text, and a click listener. */
function fakePage() {
  class Node {
    constructor(text) { this.parentNode = null; this._text = text; this.children = []; }
    get textContent() { return this.children.length ? this.children.map((c) => c.textContent).join('') : this._text; }
    set textContent(v) { this.children = []; this._text = String(v); }
    get isConnected() { return true; }
  }
  class El extends Node {
    constructor(tag) { super(''); this.tagName = String(tag).toUpperCase(); this.attrs = {}; this.hidden = false; this.className = ''; this.type = ''; }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    removeAttribute(k) { delete this.attrs[k]; }
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
    insertBefore(c, ref) { c.parentNode = this; const i = ref ? this.children.indexOf(ref) : -1; if (i < 0) this.children.push(c); else this.children.splice(i, 0, c); return c; }
    removeChild(c) { this.children = this.children.filter((x) => x !== c); c.parentNode = null; return c; }
    get nextSibling() { const s = this.parentNode.children; return s[s.indexOf(this) + 1] || null; }
    get firstChild() { return this.children[0] || null; }
    get innerHTML() { throw new Error('innerHTML read'); }
    set innerHTML(v) { throw new Error('translated text must never be inserted as markup: ' + v); }
    closest(sel) { const m = /^\[([a-z-]+)\]$/.exec(sel); for (let n = this; n; n = n.parentNode) if (n.attrs && m && m[1] in n.attrs) return n; return null; }
    querySelectorAll(sel) {
      const m = /^\[([a-z-]+)\]$/.exec(sel);
      const out = [];
      const walk = (n) => n.children.forEach((c) => { if (c.attrs && m && m[1] in c.attrs) out.push(c); walk(c); });
      walk(this);
      return out;
    }
  }
  const body = new El('body');
  const banner = new El('div'); banner.attrs.id = 'trBanner'; banner.hidden = true;
  body.appendChild(banner);
  const listeners = [];
  const doc = {
    body, createElement: (t) => new El(t), createTextNode: (t) => new Node(t),
    getElementById: (id) => (id === 'trBanner' ? banner : null), addEventListener: (type, fn) => listeners.push([type, fn])
  };
  const click = (target) => listeners.filter(([t]) => t === 'click').forEach(([, fn]) => fn({ target }));
  const add = (tag, mode, text) => { const n = new El(tag); n.attrs['data-tr'] = mode; n.textContent = text; body.appendChild(n); return n; };
  return { doc, body, banner, click, add, El };
}

/** The real files, wired to a fake page, a fake service and a shared storage. */
function pageWith(options) {
  const f = fakePage();
  const store = memory((options && options.stored) || {});
  const calls = [];
  const box = {
    document: f.doc, localStorage: store, sessionStorage: memory(), setTimeout: setTimeout,
    fetch: (options && options.fetch) || service((t) => 'ترجمة: ' + t, calls), console
  };
  box.window = box;
  vm.createContext(box);
  // Load the files without letting the default wiring listen for clicks, then wire an engine with no spacing between requests.
  const listen = f.doc.addEventListener;
  f.doc.addEventListener = () => {};
  ['i18n.js', 'i18n-products.js', 'radar-translate.js'].forEach((n) => vm.runInContext(read(n), box, { filename: n }));
  f.doc.addEventListener = listen;
  const engine = box.RadarTranslate.create({ storage: store, session: box.sessionStorage, lang: () => box.I18N.getLang(), limits: { gapMs: 0 }, fetch: box.fetch });
  return Object.assign(f, { box, store, calls, T: box.RadarTranslate.wire(engine) });
}

test('page: with consent off the text is unchanged, nothing is requested, and one banner offers the translation', async () => {
  const p = pageWith();
  const title = p.add('div', 'row', 'Open source toolkit for AI agents');
  p.T.apply(p.body);
  await settle();
  assert.equal(title.textContent, 'Open source toolkit for AI agents');
  assert.equal(p.calls.length, 0);
  assert.equal(p.banner.hidden, false, 'the offer is shown');
  assert.match(p.banner.textContent, /Google Translate/);
  assert.ok(p.banner.querySelectorAll('[data-tr-act]').length === 2, 'two buttons: turn on, not now');
});

test('page: "not now" hides the banner for the session; "turn on" stores the consent and translates what is on screen', async () => {
  const p = pageWith();
  const title = p.add('div', 'row', 'Open source toolkit for AI agents');
  p.T.apply(p.body);
  const [enable, dismiss] = p.banner.querySelectorAll('[data-tr-act]');
  p.click(dismiss);
  assert.equal(p.banner.hidden, true);
  p.T.apply(p.body);
  assert.equal(p.banner.hidden, true, 'it does not come back during this session');

  const q = pageWith();
  const t2 = q.add('div', 'row', 'Open source toolkit for AI agents');
  q.T.apply(q.body);
  q.click(q.banner.querySelectorAll('[data-tr-act]')[0]);
  assert.equal(q.store.data.ph_autotranslate, '1');
  await settle();
  assert.equal(t2.textContent, 'ترجمة: Open source toolkit for AI agents');
  assert.equal(q.banner.hidden, true);
  assert.equal(title.textContent, 'Open source toolkit for AI agents', 'the other page was not affected');
  assert.ok(enable);
});

test('page: a "row" is replaced and keeps the original in its hover text; a "block" gets the label and a toggle; a "below" keeps the original', async () => {
  const p = pageWith({ stored: { ph_autotranslate: '1' } });
  const row = p.add('div', 'row', 'Open source toolkit for AI agents');
  const block = p.add('p', 'block', 'A small tool that books client appointments automatically');
  const quote = p.add('p', 'below', 'Is there a tool for client bookings?');
  p.T.apply(p.body);
  await settle();

  assert.equal(row.textContent, 'ترجمة: Open source toolkit for AI agents');
  assert.match(row.getAttribute('title'), /Open source toolkit for AI agents/, 'the original is in the hover text');
  assert.equal(row.getAttribute('data-tr-state'), 'on');

  assert.equal(block.textContent, 'ترجمة: A small tool that books client appointments automatically');
  const note = block.nextSibling;
  assert.equal(note.className, 'tr-note');
  assert.ok(note.textContent.includes('ترجمة آلية'), 'labelled as machine translation');
  const toggle = note.querySelectorAll('[data-tr-act]')[0];
  assert.equal(toggle.textContent, 'عرض النص الأصلي');
  p.click(toggle);
  assert.equal(block.textContent, 'A small tool that books client appointments automatically', 'one click shows the original');
  assert.equal(toggle.textContent, 'عرض الترجمة');
  p.click(toggle);
  assert.equal(block.textContent, 'ترجمة: A small tool that books client appointments automatically');

  assert.equal(quote.textContent, 'Is there a tool for client bookings?', 'a quote is never replaced');
  assert.equal(quote.nextSibling.className, 'tr-below');
  assert.ok(quote.nextSibling.textContent.includes('ترجمة: Is there a tool for client bookings?') && quote.nextSibling.textContent.includes('ترجمة آلية'));
});

test('page: a hostile translation is shown as plain text, never as markup', async () => {
  const evil = '<img src=x onerror=alert(1)><script>alert(2)</script>';
  const p = pageWith({ stored: { ph_autotranslate: '1' }, fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve([[[evil, 'x']]]) }) });
  const row = p.add('div', 'row', 'Open source toolkit for AI agents');
  const block = p.add('p', 'block', 'A small tool that books client appointments automatically');
  p.T.apply(p.body);
  await settle();   // the fake element throws if innerHTML is ever written
  assert.equal(row.textContent, evil);
  assert.equal(block.textContent, evil);
});

test('page: switching it off puts every original back and removes every note', async () => {
  const p = pageWith({ stored: { ph_autotranslate: '1' } });
  const row = p.add('div', 'row', 'Open source toolkit for AI agents');
  const block = p.add('p', 'block', 'A small tool that books client appointments automatically');
  const quote = p.add('p', 'below', 'Is there a tool for client bookings?');
  p.T.apply(p.body);
  await settle();
  assert.ok(block.nextSibling && quote.nextSibling);
  p.T.setEnabled(false);
  assert.equal(p.store.data.ph_autotranslate, '0');
  assert.equal(row.textContent, 'Open source toolkit for AI agents');
  assert.equal(row.getAttribute('title'), null);
  assert.equal(row.getAttribute('data-tr-state'), null);
  assert.equal(block.textContent, 'A small tool that books client appointments automatically');
  assert.equal(block.nextSibling, quote, 'the note is gone: the next element is the quote again');
  assert.equal(quote.nextSibling, null, 'the translation line is gone');
});

test('page: repository names and text already in the interface language are left alone, with no request', async () => {
  const p = pageWith({ stored: { ph_autotranslate: '1' } });
  const repo = p.add('div', 'row', 'owner/repository-name');
  const arabic = p.add('div', 'row', 'أداة مفتوحة المصدر لبناء الوكلاء');
  p.T.apply(p.body);
  await settle();
  assert.equal(repo.textContent, 'owner/repository-name');
  assert.equal(arabic.textContent, 'أداة مفتوحة المصدر لبناء الوكلاء');
  assert.equal(p.calls.length, 0);
  assert.equal(p.banner.hidden, true, 'nothing to offer when nothing needs translating');
});

test('page: the module is the only script that mentions a third-party host, and it names exactly one', () => {
  const files = fs.readdirSync(path.join(__dirname, '..', 'public')).filter((f) => f.endsWith('.js'));
  const hosts = {};
  files.forEach((f) => {
    const code = read(f).replace(/\/\*[^]*?\*\//g, '').replace(/(^|[^:"'\\])\/\/.*$/gm, '$1');
    (code.match(/https?:\/\/[a-z0-9.-]+\.[a-z]{2,}/gi) || []).forEach((h) => {
      if (/^https?:\/\/www\.w3\.org/i.test(h)) return;   // the SVG namespace, not a request
      if (/^https?:\/\/(www\.)?(aliexpress|alibaba|amazon|facebook)\.com$/i.test(h)) return;   // search links the user opens, not requests
      (hosts[h] = hosts[h] || []).push(f);
    });
  });
  assert.deepEqual(hosts, { 'https://translate.googleapis.com': ['radar-translate.js'] });
});

test('page: the source object behind a translated element is never modified', async () => {
  const p = pageWith({ stored: { ph_autotranslate: '1' } });
  const item = Object.freeze({ title: 'Open source toolkit for AI agents', summary: 'A small tool that books client appointments' });
  const row = p.add('div', 'row', item.title);
  p.T.apply(p.body);
  await settle();
  assert.equal(row.textContent.startsWith('ترجمة'), true);
  assert.equal(item.title, 'Open source toolkit for AI agents');
});
