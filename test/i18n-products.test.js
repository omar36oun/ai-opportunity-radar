'use strict';
// The central localisation system: every piece of interface text lives in a dictionary, both languages
// are complete, the language switch is instant and remembered, and nothing is written in a language
// inside the code or the markup.
//
// What is checked, in order:
//   1. the dictionaries: same keys in Arabic and English, same {placeholders}, nothing empty, the brand names;
//   2. the switch: direction, tab title, texts, hover texts, placeholders and accessible names change at
//      once, the choice is stored, and a fresh page starts in the stored language;
//   3. the code: no Arabic letters in any script outside the dictionaries, and in index.html every Arabic
//      text or attribute is tied to a data-i18n* key (so English can replace it);
//   4. the legacy engine's fixed sentences: every one it can write is recognised and shown in each language.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const pub = (f) => path.join(__dirname, '..', 'public', f);
const read = (f) => fs.readFileSync(pub(f), 'utf8');
const DICTIONARIES = ['i18n.js', 'i18n-radar.js', 'i18n-reasons.js', 'i18n-products.js'];
const ARABIC = /[\u0600-\u06FF]/;

/** A tiny DOM: elements are plain objects found by their data-i18n* attributes. */
function fakeDom() {
  const nodes = [];
  const make = (attrs, text) => {
    const n = { attrs: Object.assign({}, attrs), textContent: text || '', getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }, setAttribute(k, v) { this.attrs[k] = String(v); } };
    nodes.push(n);
    return n;
  };
  const doc = {
    readyState: 'complete', title: '', documentElement: { lang: '', dir: '' }, addEventListener() {},
    querySelectorAll(sel) { const m = /^\[([a-z0-9-]+)\]$/.exec(sel); return nodes.filter((n) => m && m[1] in n.attrs); }
  };
  return { doc, make };
}

/** Load the dictionaries into a fresh page that shares the given storage (so a "reload" can be simulated). */
function loadPage(store, doc) {
  const box = { document: doc, localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } } };
  box.window = box;
  vm.createContext(box);
  DICTIONARIES.forEach((f) => vm.runInContext(read(f), box, { filename: f }));
  return box;
}

const placeholders = (s) => (String(s).match(/\{[a-zA-Z]+\}/g) || []).sort().join(',');

// ---------------------------------------------------------------- 1. the dictionaries --

test('both languages have exactly the same keys, the same placeholders, and no empty text', () => {
  const D = loadPage({}, fakeDom().doc).I18N.dictionary;
  const ar = Object.keys(D.ar).sort();
  const en = Object.keys(D.en).sort();
  assert.deepEqual(ar.filter((k) => !(k in D.en)), [], 'keys only in Arabic');
  assert.deepEqual(en.filter((k) => !(k in D.ar)), [], 'keys only in English');
  assert.ok(ar.length > 450, 'the dictionary is large enough to be the real one: ' + ar.length);
  ar.forEach((k) => {
    assert.ok(String(D.ar[k]).trim() && String(D.en[k]).trim(), k + ' is empty in one language');
    assert.equal(placeholders(D.ar[k]), placeholders(D.en[k]), k + ': the {placeholders} differ between the languages');
  });
});

test('the Arabic wording is Arabic and the English wording is not (so a swapped or untranslated entry is caught)', () => {
  const D = loadPage({}, fakeDom().doc).I18N.dictionary;
  const ownKeys = (re) => Object.keys(D.ar).filter((k) => re.test(k));
  // The names of the other language on the toggle button are the one deliberate exception.
  ownKeys(/^(lg|tr|app|theme|cat\.aria|nav)\./).forEach((k) => {
    assert.ok(ARABIC.test(D.ar[k]), k + ' (ar) must contain Arabic: ' + D.ar[k]);
    assert.ok(!ARABIC.test(D.en[k]), k + ' (en) must not contain Arabic: ' + D.en[k]);
  });
  ['ev.link', 'theme.label', 'cat.aria'].forEach((k) => assert.ok(ARABIC.test(D.ar[k]) && !ARABIC.test(D.en[k]), k));
});

test('the product is called «رادار فرص الذكاء الاصطناعي» in Arabic and "AI Opportunity Radar" in English, in the tab title too', () => {
  const D = loadPage({}, fakeDom().doc).I18N.dictionary;
  assert.equal(D.ar['app.name'], 'رادار فرص الذكاء الاصطناعي');
  assert.equal(D.ar['app.title'], 'رادار فرص الذكاء الاصطناعي');
  assert.equal(D.en['app.name'], 'AI Opportunity Radar');
  assert.equal(D.en['app.title'], 'AI Opportunity Radar');
  const html = read('index.html');
  assert.ok(html.includes('<title>' + D.ar['app.title'] + '</title>'), 'the static <title> is the Arabic default');
  assert.ok(new RegExp('<h1 class="brand-title" data-i18n="app.name">' + D.ar['app.name'] + '</h1>').test(html), 'the visible name is translated too');
});

// ---------------------------------------------------------------- 2. the switch --

test('switching language applies at once to direction, tab title, texts, hovers, placeholders and accessible names', () => {
  const { doc, make } = fakeDom();
  const brand = make({ 'data-i18n': 'app.name' }, 'x');
  const pill = make({ 'data-i18n': 'lg.pill.profit', 'data-i18n-title': 'lg.pill.top.hint' }, 'x');
  const search = make({ 'data-i18n-placeholder': 'lg.search.placeholder' });
  const tabs = make({ 'data-i18n-aria': 'cat.aria' });
  const store = {};
  const box = loadPage(store, doc);
  const D = box.I18N.dictionary;

  assert.equal(doc.documentElement.dir, 'rtl');
  assert.equal(doc.documentElement.lang, 'ar');
  assert.equal(doc.title, D.ar['app.title']);
  assert.equal(brand.textContent, D.ar['app.name']);
  assert.equal(pill.getAttribute('title'), D.ar['lg.pill.top.hint']);
  assert.equal(search.getAttribute('placeholder'), D.ar['lg.search.placeholder']);
  assert.equal(tabs.getAttribute('aria-label'), D.ar['cat.aria']);

  box.I18N.setLang('en');   // no reload anywhere
  assert.equal(doc.documentElement.dir, 'ltr');
  assert.equal(doc.documentElement.lang, 'en');
  assert.equal(doc.title, 'AI Opportunity Radar');
  assert.equal(brand.textContent, 'AI Opportunity Radar');
  assert.equal(pill.textContent, D.en['lg.pill.profit']);
  assert.equal(pill.getAttribute('title'), D.en['lg.pill.top.hint']);
  assert.equal(search.getAttribute('placeholder'), D.en['lg.search.placeholder']);
  assert.equal(tabs.getAttribute('aria-label'), 'Opportunity categories');

  box.I18N.setLang('ar');
  assert.equal(doc.documentElement.dir, 'rtl');
  assert.equal(doc.title, D.ar['app.title']);
});

test('the chosen language is remembered: a new page starts in it, and Arabic is the default', () => {
  const store = {};
  const first = fakeDom();
  first.make({ 'data-i18n': 'app.name' });
  const a = loadPage(store, first.doc);
  assert.equal(a.I18N.getLang(), 'ar', 'Arabic by default');
  a.I18N.setLang('en');
  assert.equal(store.ph_lang, 'en');

  const second = fakeDom();
  const brand = second.make({ 'data-i18n': 'app.name' }, 'x');
  const b = loadPage(store, second.doc);   // "reopen the site"
  assert.equal(b.I18N.getLang(), 'en');
  assert.equal(second.doc.documentElement.dir, 'ltr');
  assert.equal(second.doc.title, 'AI Opportunity Radar');
  assert.equal(brand.textContent, 'AI Opportunity Radar');
});

test('an unknown language code is ignored and a missing key shows the key, never a wrong-language guess', () => {
  const box = loadPage({}, fakeDom().doc);
  box.I18N.setLang('fr');
  assert.equal(box.I18N.getLang(), 'ar');
  assert.equal(box.t('no.such.key'), 'no.such.key');
  assert.equal(box.t('lg.sec.sources', { families: 2, hits: 5 }).includes('2'), true);
});

// ---------------------------------------------------------------- 3. the code and the markup --

/** Source code without comments (the comments are in English and may quote Arabic, which is fine). */
function codeOf(src) {
  return src.replace(/\/\*[^]*?\*\//g, '').replace(/(^|[^:"'\\])\/\/.*$/gm, '$1');
}

test('no script outside the dictionaries writes Arabic interface text: it all goes through t(key)', () => {
  const scripts = fs.readdirSync(path.join(__dirname, '..', 'public')).filter((f) => f.endsWith('.js') && !DICTIONARIES.includes(f));
  assert.ok(scripts.length >= 8, 'found the scripts: ' + scripts.join(', '));
  scripts.forEach((f) => {
    const lines = codeOf(read(f)).split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => ARABIC.test(l));
    assert.deepEqual(lines.map(([n, l]) => f + ':' + n + ': ' + l.trim().slice(0, 80)), [], f + ' must not contain Arabic text; add it to a dictionary');
  });
});

test('index.html: every Arabic text and attribute is tied to a data-i18n key, and no English text is left', () => {
  const html = read('index.html')
    .replace(/<!--[^]*?-->/g, '')
    .replace(/<style[^]*?<\/style>/g, '')
    .replace(/<script[^]*?<\/script>/g, '')
    .replace(/<title>[^]*?<\/title>/g, '');   // the title is checked against the dictionary in its own test
  const tags = html.match(/<[a-zA-Z][^>]*>/g) || [];
  // Attributes that show text to the user need the matching data-i18n-* attribute on the same tag.
  const pairs = [['title', 'data-i18n-title'], ['placeholder', 'data-i18n-placeholder'], ['aria-label', 'data-i18n-aria'], ['alt', 'data-i18n-alt']];
  tags.forEach((tag) => {
    pairs.forEach(([attr, marker]) => {
      const m = new RegExp('\\s' + attr + '="([^"]*)"').exec(tag);
      if (m && /[\u0600-\u06FFA-Za-z]{3,}/.test(m[1])) assert.ok(tag.includes(marker), tag.slice(0, 120) + ' shows text in ' + attr + ' without ' + marker);
    });
  });
  // Text between tags: Arabic needs data-i18n on its element; Latin words are not allowed at all.
  const re = /<([a-zA-Z][a-zA-Z0-9]*)([^>]*)>([^<>]+)</g;
  let m;
  let checked = 0;
  while ((m = re.exec(html)) !== null) {
    const text = m[3].trim();
    if (!text) continue;
    checked++;
    if (ARABIC.test(text)) assert.ok(m[2].includes('data-i18n='), '<' + m[1] + m[2].slice(0, 80) + '> shows Arabic text without data-i18n: ' + text.slice(0, 60));
    assert.ok(!/[A-Za-z]{3,}/.test(text), 'English text in the markup: ' + text.slice(0, 60));
  }
  assert.ok(checked > 15, 'the check looked at the page text: ' + checked);
});

test('every translated element in index.html names a key that exists in both languages', () => {
  const D = loadPage({}, fakeDom().doc).I18N.dictionary;
  const html = read('index.html');
  const keys = new Set();
  (html.match(/data-i18n(?:-[a-z]+)?="([^"]+)"/g) || []).forEach((a) => keys.add(/="([^"]+)"/.exec(a)[1]));
  assert.ok(keys.size >= 20, 'found the keys: ' + keys.size);
  keys.forEach((k) => assert.ok(k in D.ar && k in D.en, k + ' is missing from a dictionary'));
});

test('every key the scripts ask for exists in both languages', () => {
  const D = loadPage({}, fakeDom().doc).I18N.dictionary;
  const missing = [];
  fs.readdirSync(path.join(__dirname, '..', 'public')).filter((f) => f.endsWith('.js') && !DICTIONARIES.includes(f)).forEach((f) => {
    const src = codeOf(read(f));
    const keys = [];
    // Only static keys: t("a.b") or t("a.b", {...}). A key built with + (t("status." + x)) is checked by the tests of what it builds.
    (src.match(/\bt\(\s*"([a-zA-Z][a-zA-Z0-9.]*)"\s*[,)]/g) || []).forEach((m) => keys.push(/"([^"]+)"/.exec(m)[1]));
    keys.forEach((k) => { if (!(k in D.ar) || !(k in D.en)) missing.push(f + ': ' + k); });
  });
  assert.deepEqual(missing, []);
});

// ---------------------------------------------------------------- 4. the legacy engine's sentences --

test('every sentence the legacy engine can write is shown in the interface language, and unknown text is untouched', () => {
  const box = loadPage({}, fakeDom().doc);
  const { evaluateSixRules } = require('../src/engine/scoring');
  const bases = [
    { title: 'plain thing' },
    { title: 'LED projector light for the room', priceStatus: 'Verified', costUsd: '$9', sellGlobal: '$49' },
    { title: 'ceramic mug glass cream', priceStatus: 'Estimated', sourceCount: 3, firstSeen: '2026-12-25' },
    { title: 'winter door draft heater', priceStatus: 'Estimated', costUsd: '~$8', sellLocal: '149₪', sourceCount: 2 }
  ];
  const seen = new Set();
  bases.forEach((p) => {
    const r = evaluateSixRules(p);
    Object.keys(r.factors).forEach((k) => seen.add(r.factors[k].explanation));
  });
  assert.ok(seen.size >= 10, 'the cases exercise the engine\'s branches: ' + seen.size);
  seen.forEach((s) => {
    const en = box.RadarLegacy.explain(s, 'en');
    const ar = box.RadarLegacy.explain(s, 'ar');
    assert.ok(!ARABIC.test(en), 'English UI still shows Arabic: ' + s + ' -> ' + en);
    assert.ok(!/[A-Za-z]{3,}/.test(ar.replace(/product\.v1/g, '')), 'Arabic UI still shows English: ' + s + ' -> ' + ar);
    assert.ok(ARABIC.test(ar) && /[A-Za-z]{4,}/.test(en));
  });
  // The one English evidence line the engine writes when a signal carries none.
  const captured = 'Captured from Google News on 2026-12-25';
  assert.equal(box.RadarLegacy.explain(captured, 'en'), captured);
  assert.ok(ARABIC.test(box.RadarLegacy.explain(captured, 'ar')) && box.RadarLegacy.explain(captured, 'ar').includes('Google News'), 'the source name is kept');
  // Text the engine did not write (a product's own words, seed criteria) is never rewritten.
  ['Humidity is ruining the walls every winter', 'يعالج مشكلة الرطوبة في الجدران', '', null, undefined].forEach((s) => {
    assert.equal(box.RadarLegacy.explain(s, 'en'), s == null ? '' : s);
    assert.equal(box.RadarLegacy.explain(s, 'ar'), s == null ? '' : s);
  });
});

test('the legacy factor labels are translated by key, numbered by position, and fall back to the server label for an unknown key', () => {
  const box = loadPage({}, fakeDom().doc);
  const D = box.I18N.dictionary;
  ['valueGap', 'muteTest', 'painDriver', 'returnRisk', 'bundlePotential', 'timingSignal'].forEach((k, i) => {
    assert.equal(box.RadarLegacy.factorLabel(k, i, 'server label'), (i + 1) + '. ' + D.ar['lg.factor.' + k]);
  });
  box.I18N.setLang('en');
  assert.equal(box.RadarLegacy.factorLabel('muteTest', 1, 'x'), '2. 3-second mute test');
  assert.equal(box.RadarLegacy.factorLabel('somethingNew', 6, '7. Server label'), '7. Server label');
});

test('Arabic source counts use correct Arabic number agreement', () => {
  const box = loadPage({}, fakeDom().doc);
  const say = (n) => box.RadarLegacy.explain('رُصد في ' + n + ' مصدر بتاريخ 2026-12-25', 'ar');
  assert.match(say(1), /مصدر واحد/);
  assert.match(say(2), /مصدرين/);
  assert.match(say(5), /5 مصادر/);
  assert.match(say(12), /12 مصدراً/);
  assert.equal(box.RadarLegacy.explain('رُصد في 1 مصدر بتاريخ غير معروف', 'en'), 'Seen in 1 source, date: unknown');
  assert.equal(box.RadarLegacy.explain('رُصد في 3 مصدر بتاريخ 2026-12-25', 'en'), 'Seen in 3 sources, date: 2026-12-25');
});

// ---------------------------------------------------------------- 5. identifiers the server sends in English --

const registry = require('../src/collectors/registry');

test('every source the registry can name has a display name in both languages, and English shows the label itself', () => {
  const page = loadPage({}, fakeDom().doc);
  const D = page.I18N.dictionary;
  const labels = registry.COLLECTORS.map((c) => c.sourceLabel).concat(['Sample data (illustrative)']);
  assert.ok(labels.length >= 18, 'the registry lists every source: ' + labels.length);
  labels.forEach((label) => {
    const key = page.RadarLabels.SOURCE_KEYS[label];
    assert.ok(key, label + ' has no entry in SOURCE_KEYS, so it would stay English in the Arabic interface');
    assert.ok(D.ar[key] && D.en[key], label + ' is missing from a dictionary');
    assert.equal(D.en[key], label, 'English must show the registry label unchanged: ' + label);
  });
  // Arabic names keep official brand names in Latin letters but must add Arabic wording around them.
  labels.forEach((label) => assert.ok(ARABIC.test(page.RadarLabels.source(label, 'ar')) || /^Reddit/.test(label), label + ' has no Arabic wording'));
});

test('source names, statuses, licence values and regions follow the interface language', () => {
  const page = loadPage({}, fakeDom().doc);
  const L = page.RadarLabels;
  page.I18N.setLang('ar');
  assert.equal(L.source('GitHub new repositories'), 'مستودعات GitHub الجديدة');
  assert.equal(L.status('enabled'), 'مفعّل');
  assert.equal(L.commercial('unverified'), 'لم تُراجَع الشروط بعد');
  assert.equal(L.region('global'), 'عالمي');
  page.I18N.setLang('en');
  assert.equal(L.source('GitHub new repositories'), 'GitHub new repositories');
  assert.equal(L.status('enabled'), 'enabled');
  assert.equal(L.commercial('unverified'), 'terms not reviewed yet');
  assert.equal(L.region('global'), 'global');
  // A caller can name the language explicitly (the legacy sentences render a fixed language).
  assert.equal(L.source('Lobsters hottest', 'ar'), 'الأكثر رواجاً في Lobsters');
});

test('a value the tables do not know is shown as received, never guessed, and object property names are not mistaken for entries', () => {
  const page = loadPage({}, fakeDom().doc);
  const L = page.RadarLabels;
  ['ar', 'en'].forEach((lang) => {
    page.I18N.setLang(lang);
    ['A source added in 2027', 'constructor', '__proto__', 'toString', 'hasOwnProperty', ' GitHub new repositories'].forEach((v) => {
      assert.equal(L.source(v), v, 'source ' + v);
      assert.equal(L.status(v), v, 'status ' + v);
      assert.equal(L.commercial(v), v, 'commercial ' + v);
      assert.equal(L.region(v), v, 'region ' + v);
    });
    assert.equal(L.source(null), '');
    assert.equal(L.source(undefined), '');
    assert.equal(L.status(undefined), '');
  });
});

test('every status, licence value and region the registry produces is translated in both languages', () => {
  const page = loadPage({}, fakeDom().doc);
  const D = page.I18N.dictionary;
  const statuses = new Set();
  const regions = new Set();
  registry.COLLECTORS.forEach((c) => {
    statuses.add(registry.describe(c, {}).status);
    statuses.add(registry.describe(c, { RADAR_COMMERCIAL_MODE: '1' }).status);
    c.regions.forEach((r) => regions.add(r));
  });
  assert.ok(statuses.has('enabled') && statuses.has('excluded_commercial_mode'), 'sanity: ' + [...statuses]);
  [...statuses].forEach((s) => assert.ok(ARABIC.test(D.ar['val.status.' + s] || '') && D.en['val.status.' + s] && !ARABIC.test(D.en['val.status.' + s]), 'status ' + s));
  Object.values(registry.COMMERCIAL).forEach((v) => assert.ok(ARABIC.test(D.ar['val.commercial.' + v] || '') && D.en['val.commercial.' + v] && !ARABIC.test(D.en['val.commercial.' + v]), 'commercial ' + v));
  [...regions].forEach((r) => assert.ok(ARABIC.test(D.ar['val.region.' + r] || '') && D.en['val.region.' + r], 'region ' + r));
});

test('the default evidence sentence names its source in the language of the sentence', () => {
  const page = loadPage({}, fakeDom().doc);
  const line = 'Captured from Google News: Amazon trend headlines on 2026-12-25';
  assert.equal(page.RadarLegacy.explain(line, 'ar'), 'التُقطت الإشارة من أخبار Google: عناوين اتجاهات Amazon بتاريخ 2026-12-25');
  assert.equal(page.RadarLegacy.explain(line, 'en'), line);
  // A source the table does not know keeps its own name inside the Arabic sentence.
  assert.equal(page.RadarLegacy.explain('Captured from Some New Feed on 2027-01-02', 'ar'), 'التُقطت الإشارة من Some New Feed بتاريخ 2027-01-02');
});

test('the topic example is a real Arabic Wikipedia title in Arabic and an English one in English', () => {
  const D = loadPage({}, fakeDom().doc).I18N.dictionary;
  assert.ok(ARABIC.test(D.ar['rs.topics.placeholder']));
  assert.ok(!/[A-Za-z]{3,}/.test(D.ar['rs.topics.placeholder']), 'no English word in the Arabic placeholder: ' + D.ar['rs.topics.placeholder']);
  assert.ok(/Heat pump/.test(D.en['rs.topics.placeholder']));
});

// ---------------------------------------------------------------- 6. evidence claims in the interface language --

const { LABELS } = require('../src/scoring/derive-radar');

test('claims: the exact Arabic of each claim shape, with sources and metrics named in Arabic and titles, keywords and dates untouched', () => {
  const page = loadPage({}, fakeDom().doc);
  page.I18N.setLang('ar');
  const c = (s) => page.RadarReasons.claim(s);
  assert.equal(c('GitHub stars: 42869 (99.2th percentile of 61 candidates)'), 'نجوم GitHub: 42869 (المئين 99.2؛ عدد المرشحين: 61)');
  assert.equal(c('GitHub new repositories: last push 2026-12-24, licence MIT'), 'مستودعات GitHub الجديدة: آخر رفع للشيفرة 2026-12-24، الترخيص: MIT');
  assert.equal(c('GitHub new repositories: last push 2026-12-24 (repository is archived), licence MIT'), 'مستودعات GitHub الجديدة: آخر رفع للشيفرة 2026-12-24 (المستودع مؤرشف)، الترخيص: MIT');
  assert.equal(c('npm AI and agent packages: latest release 2026-12-01'), 'حِزم npm للذكاء الاصطناعي والوكلاء: آخر إصدار 2026-12-01');
  assert.equal(c('Hacker News Show HN: 197 points, 7 comments'), 'مشاريع Show HN في Hacker News: النقاط 197، التعليقات 7');
  assert.equal(c('Stack Exchange unanswered needs: last activity on 2026-10-06'), 'أسئلة Stack Exchange بلا إجابة: آخر نشاط بتاريخ 2026-10-06');
  assert.equal(c('Stack Exchange (softwarerecs): question has no answers'), 'Stack Exchange (softwarerecs): سؤال بلا إجابات');
  assert.equal(c('Wikipedia (en) "Heat pump": 4400 views last week vs 2100 per week before (+110%)'), 'ويكيبيديا (en) «Heat pump»: 4400 مشاهدة الأسبوع الماضي مقابل 2100 أسبوعياً قبل ذلك (+110%)');
  assert.equal(c('Wikipedia (en) "Tiny": 4 views last week vs 9 per week before (-55%)'), 'ويكيبيديا (en) «Tiny»: 4 مشاهدة الأسبوع الماضي مقابل 9 أسبوعياً قبل ذلك (-55%)');
  assert.equal(c('Weekly views 3324 → 3167 → 2786 → 3155 (1 of 3 weeks higher than the week before)'), 'المشاهدات الأسبوعية 3324 ← 3167 ← 2786 ← 3155 (أعلى من الأسبوع الذي قبله في 1 من 3 أسابيع)');
  assert.equal(c('Relevance rule result: artifact'), 'نتيجة قاعدة الصلة: منتج أو مشروع محدد');
  assert.equal(c('Relevance to the product category: relevant (dehumidifier, heater)'), 'الصلة بفئة المنتجات: ذو صلة (dehumidifier, heater)');
  assert.equal(c('Cost and selling price are placeholders (Unverified).'), 'التكلفة وسعر البيع قيم مبدئية (غير مؤكد).');
  assert.equal(c('Text mentions something that shows clearly on video: led, lamp'), 'يذكر النص شيء يظهر بوضوح في الفيديو: led, lamp');
  assert.equal(c('GitHub new repositories lists "owner/repo"'), 'ورد في مستودعات GitHub الجديدة: «owner/repo»');
});

test('claims: a source label that contains a colon is found before the headline starts', () => {
  const page = loadPage({}, fakeDom().doc);
  page.I18N.setLang('ar');
  assert.equal(page.RadarReasons.claim("Mentioned in Google News: Amazon trend headlines: Dehumidifier that dries clothes 'overnight'"),
    "ذُكر في أخبار Google: عناوين اتجاهات Amazon: «Dehumidifier that dries clothes 'overnight'»");
  assert.equal(page.RadarReasons.claim('Mentioned in Hacker News Hardware Signal: A heater: with a colon'), 'ذُكر في إشارة الأجهزة من Hacker News: «A heater: with a colon»');
  // an unknown source: split at the first colon, name kept as received
  assert.equal(page.RadarReasons.claim('Mentioned in Some New Feed: A headline'), 'ذُكر في Some New Feed: «A headline»');
});

test('claims: several claims joined by "; " are translated one by one, an unknown one stays as received, and English screens are untouched', () => {
  const page = loadPage({}, fakeDom().doc);
  const joined = 'Stack Exchange views: 37 (13.8th percentile of 40 candidates); Something we do not know; Stack Exchange votes: 1 (30th percentile of 40 candidates).';
  page.I18N.setLang('ar');
  assert.equal(page.RadarReasons.claim(joined), 'مشاهدات Stack Exchange: 37 (المئين 13.8؛ عدد المرشحين: 40)؛ Something we do not know؛ أصوات Stack Exchange: 1 (المئين 30؛ عدد المرشحين: 40).');
  assert.equal(page.RadarReasons.claim('A sentence nobody wrote a template for.'), 'A sentence nobody wrote a template for.');
  assert.equal(page.RadarReasons.claim(null), null);
  page.I18N.setLang('en');
  assert.equal(page.RadarReasons.claim(joined), joined);
});

test('claims: the metric names the scorers write all have an Arabic name in the dictionary, and dimension notes that wrap a claim are translated inside', () => {
  const page = loadPage({}, fakeDom().doc);
  const D = page.I18N.dictionary;
  const english = new Set(Object.keys(D.en).filter((k) => k.indexOf('metric.') === 0).map((k) => D.en[k]));
  Object.values(LABELS).forEach((label) => assert.ok(english.has(label), 'no metric.* entry has the English label "' + label + '"'));
  page.I18N.setLang('ar');
  const out = page.RadarReasons.explain('Wikipedia (en) "Solar panel": 3155 views last week vs 3092 per week before (+2%). Mapping: 0% growth = 50, +50% = 100, -50% = 0.');
  assert.ok(!/views last week/.test(out), out);
  assert.match(out, /ويكيبيديا \(en\) «Solar panel»: 3155 مشاهدة/);
  assert.match(out, /التحويل: نمو 0%/);
  const dim = page.RadarReasons.explain('Newest dated activity is 80 day(s) old (Stack Exchange unanswered needs: last activity on 2026-10-06).');
  assert.ok(dim.includes('أسئلة Stack Exchange بلا إجابة: آخر نشاط بتاريخ 2026-10-06'), dim);
});
