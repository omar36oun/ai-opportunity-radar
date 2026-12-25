'use strict';
/**
 * The Arabic wording of the scorers' explanations (public/i18n-reasons.js).
 *
 * The scorers write their explanations in English and that stays the record. The Arabic screen shows an
 * Arabic sentence for each one it knows. These tests check:
 *   1. every entry works (the English sample is recognised, the placeholders are filled in, no stray braces);
 *   2. nothing unknown is hidden or invented (unknown sentences, English screens and non-text pass through);
 *   3. text that came from a source is passed through verbatim (escaping is the caller's job and is tested in ui.test.js);
 *   4. every explanation the real scorers write for realistic items of all four categories HAS an Arabic wording,
 *      so a new English sentence added to a scorer cannot silently reach the Arabic screen untranslated.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

require('../public/i18n-reasons.js');          // defines globalThis.RadarReasons outside a browser
const RR = globalThis.RadarReasons;

const { makeSignal } = require('../src/radar/signal');
const registry = require('../src/collectors/registry');
const scoring = require('../src/scoring/registry');
const { resolveEntities } = require('../src/radar/entities');
const { hydrateProductEntity } = require('../src/app');

const ARABIC_LETTER = /[\u0600-\u06FF]/;
const sample = (english) => english.replace(/#/g, '7').replace(/@/g, 'owner/repo').replace(/\*/g, 'sample text');

// ------------------------------------------------------------------ 1. every entry --

test('every entry translates its own English sentence, fills its placeholders and contains Arabic', () => {
  assert.ok(RR.PAIRS.length > 60, 'the table is not empty');
  RR.PAIRS.forEach(([english, arabic]) => {
    const input = sample(english);
    const out = RR.explain(input, true);
    assert.notEqual(out, input, 'not translated: ' + english);
    assert.match(out, ARABIC_LETTER, english);
    assert.doesNotMatch(out, /\{\d\}/, 'a placeholder was left unfilled: ' + english);
    const wildcards = (english.match(/[#@*]/g) || []).length;
    const used = (arabic.match(/\{(\d)\}/g) || []).map((m) => Number(m.slice(1, 2)));
    assert.ok(used.every((n) => n >= 1 && n <= wildcards), 'the Arabic side refers to a placeholder that does not exist: ' + english);
  });
});

test('no English sentence appears twice in the table', () => {
  const seen = new Set();
  RR.PAIRS.forEach(([english]) => {
    assert.ok(!seen.has(english), 'duplicate: ' + english);
    seen.add(english);
  });
});

test('numbers and names from the sentence are carried into the Arabic one', () => {
  assert.match(RR.explain('Compares the last 7 days with the average week of the last 30, which overlap.', true), /7.*30/);
  assert.match(RR.explain('Evidence from 3 source family. Not independently corroborated; the missing dimensions are unverified.', true), /: 3\./);
  assert.match(RR.explain('Names a concrete product type: stopper, strip.', true), /stopper, strip/);
  assert.match(RR.explain('Too few pageviews (under 1000 in 28 days) or no series: a growth ratio on so little traffic is noise.', true), /1000.*28/);
  assert.match(RR.explain('Only 45% of the methodology is supported by evidence (relevance: artifact).', true), /45%.*artifact/);
  assert.match(RR.explain('2 independent source families agree and 83% of the methodology is evidenced. The missing dimensions are still unverified. This is not a validated opportunity.', true), /2.*83%/);
});

test('the Arabic wording never says that anything was validated, verified or proven by the radar', () => {
  RR.PAIRS.forEach(([english, arabic]) => {
    // The words that mean "the user checked it" are reserved for the user's own mark. "لم يُتحقَّق منها" (was not verified) is fine.
    const claims = arabic.replace(/لم يُتحقَّق منه[اما]*/g, '').replace(/ليست فرصة مُتحقَّقاً منها/g, '').replace(/غير مؤكَّدة/g, '').replace(/لا يوجد سعر موثَّق/g, '').replace(/سعر موثَّق/g, '');
    assert.doesNotMatch(claims, /(تم التحقق|متحقَّق منه|مُتحقَّق منه|ثبتت|مثبت)/, english);
  });
});

// --------------------------------------------------------- 2. nothing is hidden or invented --

test('unknown sentences, English screens and non-text values pass through unchanged', () => {
  assert.equal(RR.explain('A sentence the scorers may write one day.', true), 'A sentence the scorers may write one day.');
  assert.equal(RR.explain('No forum discussion (Hacker News, Lobsters) was found for this item.'), 'No forum discussion (Hacker News, Lobsters) was found for this item.',
    'with no Arabic screen the sentence stays as written');
  assert.equal(RR.explain(null, true), null);
  assert.equal(RR.explain(undefined, true), undefined);
  assert.equal(RR.explain(42, true), 42);
  assert.equal(RR.explain('', true), '');
  assert.equal(RR.explainAll(null, true), '');
});

test('a sentence is matched whole: a different sentence that merely contains it is not rewritten', () => {
  const s = 'Not enough evidence. And something else entirely.';
  assert.equal(RR.explain(s, true), s);
});

test('several sentences are translated one by one and joined', () => {
  const out = RR.explainAll(['Not enough evidence.', 'A sentence nobody translated.', 'No weekly series was available.'], true);
  assert.match(out, /لا توجد أدلة كافية\. A sentence nobody translated\. لا تتوفر سلسلة أسبوعية\./);
});

// ---------------------------------------------------- 3. source text goes through verbatim --

test('text that came from a source is carried through as it is, with nothing added', () => {
  const hostile = '<img src=x onerror=alert(1)>';
  const out = RR.explain('Names a concrete product type: ' + hostile + '.', true);
  assert.ok(out.includes(hostile));
  assert.equal(out.split('<').length, 2, 'no markup of its own');
});

// -------------------------------------------------- 4. the real scorers are fully covered --

const NOW = Date.parse('2026-12-25T12:00:00Z');
const NOW_ISO = new Date(NOW).toISOString();
const DAY = 86400000;
const iso = (daysAgo) => new Date(NOW - daysAgo * DAY).toISOString();
const sig = (collector, f) => makeSignal(registry.COLLECTORS.find((c) => c.id === collector), f, NOW_ISO);
const repo = (name, stars, extra) => sig('github-new-repos', Object.assign({
  category: 'ai-tech', kind: 'repo', identity: ['github:' + name], title: name, text: 'An agent runtime for developers',
  url: 'https://github.com/' + name, metrics: { stars: stars, forks: 5 }, observedAt: NOW_ISO,
  facts: { createdAt: iso(10), pushedAt: iso(1), license: 'MIT', language: 'Rust', archived: false }
}, extra));
const hnShow = (name, id, points) => sig('hacker-news-show', { category: 'ai-tech', kind: 'story', identity: ['github:' + name, 'hn:' + id], title: 'Show HN: ' + name, url: 'https://github.com/' + name, tags: ['show-hn'], metrics: { points: points, comments: 12 }, observedAt: iso(2) });
const ghIssue = (title, reactions, id) => sig('github-issue-demand', { category: 'business', kind: 'pain-point', identity: ['issue:o/r#' + id], title: title, url: 'https://github.com/o/r/issues/' + id, metrics: { reactions: reactions, comments: 10 }, facts: { repo: 'o/r', state: 'open', updatedAt: iso(3), createdAt: iso(60) }, observedAt: iso(60) });
const hnAsk = (title, id, points, text) => sig('hacker-news-asks', { category: 'business', kind: 'pain-point', identity: ['hn:' + id], title: title, text: text || '', url: 'https://news.ycombinator.com/item?id=' + id, metrics: points === null ? {} : { points: points, comments: 12 }, observedAt: iso(15) });
const seQuestion = (title, id, votes) => sig('stackexchange-unmet', { category: 'business', kind: 'pain-point', identity: ['se:softwarerecs:' + id], title: title, url: 'https://softwarerecs.stackexchange.com/q/' + id, metrics: { votes: votes, views: 2000 + votes * 100, answers: 0 }, facts: { site: 'softwarerecs', isAnswered: false }, observedAt: iso(20) });
const wiki = (title, weekly) => sig('wikipedia-pageviews', {
  category: 'market-trend', kind: 'topic-series', identity: ['topic:en:' + title.toLowerCase()], title: title, url: 'https://en.wikipedia.org/wiki/' + title, tags: ['wikipedia', 'en'],
  metrics: { lastWeek: weekly[3], baselineWeek: (weekly[0] + weekly[1] + weekly[2]) / 3, total28d: weekly.reduce((a, b) => a + b, 0), weeklyGrowth: weekly[3] / ((weekly[0] + weekly[1] + weekly[2]) / 3) - 1 },
  facts: { weekly: weekly, lang: 'en' }, observedAt: iso(2)
});

/** A varied set of items: strong, lone, stale, irrelevant, listicle, discussion-only, anecdote, flat and rising topics, products. */
function realisticAssessments() {
  const cohort = Array.from({ length: 10 }, (_, i) => repo('cohort/r' + i, 60 + i * 80));
  const issues = ['Dark mode for the dashboard', 'Offline sync for mobile clients', 'Export reports as spreadsheet files', 'Single sign-on with corporate accounts', 'Bulk import from legacy databases', 'Keyboard shortcuts for navigation']
    .map((t, i) => ghIssue(t, 110 + i * 40, 100 + i));
  const questions = ['Photo gallery generator for static hosting', 'Podcast transcription with speaker labels', 'Habit tracker that exports to markdown', 'Recipe scaling calculator for bakeries', 'Barcode inventory app for tiny shops', 'Meeting minutes summariser for interviews']
    .map((t, i) => seQuestion(t, 50 + i, 3 + i));
  const topics = [wiki('Alpha', [5000, 5000, 5000, 5000]), wiki('Beta', [3000, 3200, 3100, 3000]), wiki('Gamma', [800, 900, 1000, 900]), wiki('Delta', [9000, 9100, 9000, 9050]), wiki('Epsilon', [2000, 2100, 2000, 2200]),
    wiki('Heat pump', [2000, 2100, 2200, 4400]), wiki('Tiny topic', [10, 12, 11, 40])];
  const signals = cohort.concat(issues, questions, topics, [
    repo('acme/rocket', 950), hnShow('acme/rocket', 77, 180),
    repo('acme/awesome-agents', 100, { title: 'acme/awesome-agents', text: 'A curated list of awesome agent resources, tutorials and courses' }),
    repo('acme/dead', 100, { facts: { createdAt: iso(400), pushedAt: iso(300), license: 'MIT', language: 'Go', archived: true } }),
    sig('hacker-news-show', { category: 'ai-tech', kind: 'story', identity: ['hn:900'], title: 'Show HN: my notes on agents', url: 'https://example.com/post', metrics: { points: 20, comments: 3 }, observedAt: iso(2) }),
    seQuestion('Invoicing software for freelancers with multiple currencies', 1, 14),
    hnAsk('Is there a tool for invoicing freelancers across currencies?', 2, 30, 'I would pay for this, my budget is small.'),
    hnAsk('I wish there was a simple way to sync contracts', 900, null, 'I wish there was a way'),
    sig('hacker-news-asks', { category: 'business', kind: 'pain-point', identity: ['hn:old'], title: 'Is there a tool for old timey scheduling problems', metrics: { points: 20, comments: 3 }, observedAt: iso(170) })
  ]);
  const entities = resolveEntities([], signals, NOW).entities;
  const ctx = scoring.buildContext(entities, NOW);
  const out = entities.map((e) => scoring.assess(e, NOW, ctx));

  // Legacy product items: headlines from the test fixtures, each seen once on Google News.
  const headlines = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'headlines.json'), 'utf8'));
  ['relevant', 'irrelevant', 'listicles', 'offCategory'].forEach((group) => {
    (headlines[group] || []).forEach((entry, i) => {
      const title = typeof entry === 'string' ? entry : entry.title;
      const e = hydrateProductEntity({ id: 'p-' + group + i, title: title, mode: 'global', firstSeen: '2026-12-01', lastSeen: '2026-12-14',
        sources: [{ source: 'Google News', title: title, url: 'https://example.com/' + group + i, domain: 'example.com', timestamp: iso(0), retrievedAt: iso(0), observedAt: iso(1 + (i % 5)) }] });
      out.push(scoring.assess(e, NOW));
    });
  });
  // A product with no signals at all (a shipped sample).
  out.push(scoring.assess(hydrateProductEntity({ id: 'p-none', title: 'Compact quiet bathroom dehumidifier with auto shut-off', mode: 'global', firstSeen: '2026-12-01', lastSeen: '2026-12-14', sources: [] }), NOW));
  return out;
}

test('every explanation the scorers write for realistic items of all categories has an Arabic wording', () => {
  const all = realisticAssessments();
  assert.ok(all.length > 40, 'the fixture is varied enough: ' + all.length);
  const seen = new Set();
  const untranslated = new Map();
  const check = (where, sentence) => {
    if (!sentence || typeof sentence !== 'string') return;
    seen.add(sentence);
    if (RR.explain(sentence, true) === sentence) untranslated.set(sentence, where);
  };
  all.forEach((a) => {
    (a.statusReasons || []).forEach((s) => check('statusReasons', s));
    (a.missing || []).forEach((m) => check('missing.reason', m.reason));
    Object.keys(a.dimensions || {}).forEach((k) => check('dimension.missingReason', a.dimensions[k].missingReason));
    Object.keys(a.dimensions || {}).forEach((k) => check('dimension.explanation', a.dimensions[k].explanation));
    ((a.relevance && a.relevance.reasons) || []).forEach((s) => check('relevance.reasons', s));
    (a.evidence || []).forEach((e) => (e.limitations || []).forEach((s) => check('evidence.limitations', s)));
    (a.evidence || []).forEach((e) => check('evidence.claim', e.claim));
  });
  assert.ok(seen.size > 25, 'the fixture exercised many different sentences: ' + seen.size);
  assert.deepEqual([...untranslated.entries()].map(([s, where]) => where + ': ' + s), [],
    'add these sentences to public/i18n-reasons.js (or change the scorer wording together with its entry)');
});

// ------------------------------------------------------------------ 5. what a source says when it cannot deliver --

test('source diagnostics: every message the server code writes has an Arabic wording that keeps its numbers and names', () => {
  const real = [
    'Timed out after 12 s', 'HTTP 429 from api.github.com', 'Invalid JSON from registry.npmjs.org',
    'Request budget for "github" is used up for now', 'blocked: example.com resolves to a non-public address',
    'blocked: unsupported protocol', 'blocked: credentials in URL', 'blocked: non-public address', 'timeout', 'too many redirects',
    'No pageview data could be fetched for any of 3 topic(s)', '2 topic(s) had no usable data (unknown article or too little history)',
    'Radar collection failed unexpectedly; see the server log.',
    'getaddrinfo ENOTFOUND api.github.com', 'getaddrinfo EAI_AGAIN api.github.com', 'connect ECONNREFUSED 127.0.0.1:443',
    'connect ETIMEDOUT 1.2.3.4:443', 'read ECONNRESET', 'socket hang up', 'fetch failed'
  ];
  real.forEach((m) => {
    const out = RR.diagnostic(m, true);
    assert.notEqual(out, m, 'not translated: ' + m);
    assert.match(out, ARABIC_LETTER, m);
    assert.doesNotMatch(out, /\{\d\}/, 'a placeholder was left unfilled: ' + m);
    (m.match(/\d[\d.:]*|[a-z0-9.-]+\.(?:com|org|io)/g) || []).forEach((part) => assert.ok(out.includes(part), m + ' lost "' + part + '" -> ' + out));
  });
});

test('source diagnostics: a "<where>: <reason>" message keeps its prefix, and unknown or non-text input is left alone', () => {
  assert.equal(RR.diagnostic('spaces: timeout', true), 'spaces: انتهت مهلة الاتصال');
  assert.ok(RR.diagnostic('ai agent: HTTP 503 from registry.npmjs.org', true).startsWith('ai agent: '));
  assert.equal(RR.diagnostic('Something new went wrong', true), 'Something new went wrong');
  assert.equal(RR.diagnostic('x: Something new', true), 'x: Something new');
  // Outside an Arabic screen the English message is what is shown.
  assert.equal(RR.diagnostic('timeout'), 'timeout');
  assert.equal(RR.diagnostic(null), null);
  assert.equal(RR.diagnostic(''), '');
});

test('source diagnostics: the table follows the message wording in the server files (a changed sentence cannot go unnoticed)', () => {
  const expected = {
    'src/radar/runner.js': ['Timed out after '],
    'src/radar/http.js': ["HTTP ' + res.status + ' from ", 'Invalid JSON from ', 'Request budget for "', '" is used up for now'],
    'src/util/safe-fetch.js': ["blocked: ' + hostname + ' resolves to a non-public address", 'blocked: unsupported protocol', 'blocked: credentials in URL', 'blocked: non-public address', "Error('timeout')", 'too many redirects'],
    'src/radar/collectors/wikipedia.js': ['No pageview data could be fetched for any of ', ' topic(s)', ' topic(s) had no usable data (unknown article or too little history)'],
    'src/radar/api.js': ['Radar collection failed unexpectedly; see the server log.']
  };
  Object.keys(expected).forEach((file) => {
    const src = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    expected[file].forEach((fragment) => assert.ok(src.includes(fragment), file + ' no longer contains: ' + fragment + ' - update public/i18n-reasons.js'));
  });
});

// ------------------------------------------------------------------ 6. descriptions the collectors write themselves --

test('collector descriptions: the five sentences the collectors compose have an Arabic wording, with every number and name kept', () => {
  const samples = {
    'Feature requested in owner/repo (12 reactions, 3 comments).': ['owner/repo', '12', '3'],
    'Hugging Face model for text-generation': ['text-generation'],
    'Hugging Face model': [],
    'Hugging Face Space (gradio)': ['gradio'],
    'Unanswered question on softwarerecs (1 votes, 37 views, 0 answers).': ['softwarerecs', '1', '37', '0'],
    'Wikipedia (en) daily pageviews, four weekly sums.': ['en']
  };
  Object.keys(samples).forEach((english) => {
    const out = RR.explain(english, true);
    assert.notEqual(out, english, 'not translated: ' + english);
    assert.match(out, ARABIC_LETTER, english);
    samples[english].forEach((part) => assert.ok(out.includes(part), english + ' lost "' + part + '" -> ' + out));
  });
  // A description that is the source's own text is never rewritten, even when it starts the same way:
  // the collectors' sentences take an identifier where they name something, not free text.
  assert.equal(RR.explain('Hugging Face model for everyone who loves cats, with a longer story', true), 'Hugging Face model for everyone who loves cats, with a longer story');
  assert.equal(RR.explain('Hugging Face Space (a demo of something)', true), 'Hugging Face Space (a demo of something)');
  assert.equal(RR.explain('A link is all you need to connect your LLM to anything.', true), 'A link is all you need to connect your LLM to anything.');
});

test('collector descriptions: the table follows the sentences written in the collectors (a reworded sentence cannot go unnoticed)', () => {
  const expected = {
    'src/radar/collectors/github.js': ["'Feature requested in '", "' reactions, '", "' comments).'"],
    'src/radar/collectors/huggingface.js': ["'Hugging Face model for '", "'Hugging Face model'", "'Hugging Face Space ('"],
    'src/radar/collectors/stackexchange.js': ["'Unanswered question on '", "' votes, '", "' views, '", "' answers).'"],
    'src/radar/collectors/wikipedia.js': ["') daily pageviews, four weekly sums.'"]
  };
  Object.keys(expected).forEach((file) => {
    const src = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    expected[file].forEach((fragment) => assert.ok(src.includes(fragment), file + ' no longer contains ' + fragment + ' - update public/i18n-reasons.js'));
  });
});
