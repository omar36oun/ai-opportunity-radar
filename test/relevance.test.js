'use strict';
// Relevance gate: an irrelevant headline must be recognised BEFORE any score exists.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { assessRelevance, matchTerms, stem } = require('../src/scoring/relevance');

const fx = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', n), 'utf8'));
const tuned = fx('headlines.json');
const heldout = fx('headlines-heldout.json');
const label = (t) => assessRelevance(t, 'product').label;

test('every irrelevant headline is irrelevant, none is mistaken for a product', () => {
  tuned.irrelevant.forEach((t) => assert.strictEqual(label(t), 'irrelevant', t));
});

test('listicles and guides are articles, not products', () => {
  tuned.listicles.forEach((t) => assert.strictEqual(label(t), 'article', t));
  assert.ok(assessRelevance('Best portable heaters of 2026, tested and ranked').score <= 35);
});

test('REGRESSION (shapes seen in live data, rewritten): comparison pieces, "The best ..." and numbered lists are articles', () => {
  [
    'The best dehumidifiers for managing damp and drying laundry indoors',
    'Dehumidifier, humidifier or air purifier: which gadget is best for your home?',
    'Kettle, toaster or blender: which gadget does your kitchen actually need this winter?',
    "50 Hottest Gifts on Everyone's Wishlist Right Now",
    'How to find trending products to sell online [2025 guide]',
    'Dropshipping products: 150+ ideas to sell next year'
  ].forEach((t) => assert.strictEqual(label(t), 'article', t));
  // A numeral at the start of a real product title must not make it an article.
  assert.strictEqual(label('2 Pack heated vest powered by a power bank'), 'relevant');
  assert.strictEqual(label('3-Layer thermal door draft stopper strip'), 'relevant');
});

test('software and business topics are reported as off-category, not scored as products', () => {
  tuned.offCategory.forEach((t) => assert.strictEqual(label(t), 'off_category', t));
});

test('concrete product descriptions are relevant', () => {
  tuned.relevant.forEach((t) => assert.strictEqual(label(t), 'relevant', t));
});

test('whole-word matching: "scheduled" is not an LED signal, "organisers" is not a product', () => {
  assert.deepStrictEqual(matchTerms('Council confirms bus timetable was scheduled for review', ['led']), []);
  assert.deepStrictEqual(matchTerms('Rechargeable LED desk lamp', ['led']), ['led']);
  assert.strictEqual(label('Festival organisers confirm headline acts for next summer'), 'irrelevant');
  assert.strictEqual(stem('lamps'), 'lamp');
  assert.strictEqual(stem('glasses'), 'glass');
  assert.strictEqual(stem('bus'), 'bus');
});

test('an ambiguous noun alone is not enough (fan, stand, mount, wallet...)', () => {
  assert.notStrictEqual(label('Fans celebrate as the stadium floodlights switch on'), 'relevant');
  assert.notStrictEqual(label('Crypto wallet maker raises new funding round'), 'relevant');
  assert.strictEqual(label('Magnetic phone mount for car dashboards'), 'relevant', 'with a product attribute it counts');
});

test('text that cannot be judged is UNKNOWN, never relevant and never a number', () => {
  [assessRelevance('جهاز سحب رطوبة الحمام الصامت'), assessRelevance('Hi'), assessRelevance(''), assessRelevance(null)].forEach((r) => {
    assert.strictEqual(r.label, 'unknown');
    assert.strictEqual(r.score, null);
  });
  const other = assessRelevance('Heated vest powered by a power bank', 'business');
  assert.strictEqual(other.label, 'unknown', 'no lexicon exists for other categories yet');
  assert.strictEqual(other.score, null);
});

test('HELD-OUT: no unseen irrelevant headline is classified as a relevant product, and accuracy is at least 80%', () => {
  const want = { irrelevant: 'irrelevant', relevant: 'relevant', articles: 'article', offCategory: 'off_category' };
  let ok = 0;
  let n = 0;
  Object.keys(want).forEach((k) => heldout[k].forEach((t) => {
    n += 1;
    if (label(t) === want[k]) ok += 1;
  }));
  heldout.irrelevant.forEach((t) => assert.notStrictEqual(label(t), 'relevant', 'false positive: ' + t));
  assert.ok(ok / n >= 0.8, 'held-out accuracy ' + ok + '/' + n);
});
