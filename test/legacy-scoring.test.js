'use strict';
// product.v1 is a frozen legacy baseline. These tests do two things:
//  1. GOLDEN: its numbers must not change by accident (recorded from 543f889).
//  2. CHARACTERISATION: its documented defects are pinned, so fixing them is a
//     deliberate act (a new scorer version), not a silent edit.
// See docs/strategy/LEGACY_SCORING_DEFECTS.md.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { evaluateSixRules, SCORER_META } = require('../src/engine/scoring');

const fx = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', n), 'utf8'));
const golden = fx('product-v1-golden.json');
const headlines = fx('headlines.json');
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const scoreOf = (title) => evaluateSixRules({ title, sourceCount: 1 }).overallScore;

test('product.v1 numbers are unchanged (golden)', () => {
  assert.ok(golden.cases.length >= 50);
  golden.cases.forEach((c) => {
    const r = evaluateSixRules(c.input);
    assert.strictEqual(r.overallScore, c.overallScore, 'overall changed for ' + JSON.stringify(c.input));
    Object.keys(c.factors).forEach((k) => assert.strictEqual(r.factors[k].score, c.factors[k], k + ' changed for ' + c.input.title));
  });
});

test('product.v1 is labelled as a legacy, unvalidated baseline', () => {
  assert.strictEqual(SCORER_META.id, 'product.v1');
  assert.strictEqual(SCORER_META.status, 'legacy-baseline');
  assert.strictEqual(SCORER_META.validated, false);
  const r = evaluateSixRules({ title: 'x', sourceCount: 1 });
  assert.strictEqual(r.scorer.validated, false);
  assert.ok(Object.isFrozen(SCORER_META));
});

test('no hard-coded date is invented when firstSeen is missing', () => {
  const r = evaluateSixRules({ title: 'x', sourceCount: 1 });
  assert.ok(!/2026-10-04/.test(r.factors.timingSignal.explanation));
  const known = evaluateSixRules({ title: 'x', sourceCount: 1, firstSeen: '2026-12-01' });
  assert.ok(known.factors.timingSignal.explanation.includes('2026-12-01'));
});

test('DEFECT (pinned): irrelevant headlines get 70+ and are nearly indistinguishable from products', () => {
  const irrelevant = headlines.irrelevant.map(scoreOf);
  const relevant = headlines.relevant.map(scoreOf);
  assert.ok(Math.min(...irrelevant) >= 70, 'floor of 70 for any single-source headline');
  assert.ok(avg(irrelevant) > 75, 'irrelevant headlines average above 75');
  assert.ok(avg(relevant) - avg(irrelevant) < 5, 'the legacy score separates relevant from irrelevant by under 5 points');
  assert.strictEqual(scoreOf('Stock market closes higher on Tuesday'), 77);
});

test('DEFECT (pinned): substring matching treats "scheduled" as an LED product signal', () => {
  const r = evaluateSixRules({ title: 'Council confirms bus timetable was scheduled for review', sourceCount: 1 });
  assert.strictEqual(r.factors.muteTest.score, 95);
});

test('DEFECT (pinned): missing information is replaced by favourable numbers', () => {
  const r = evaluateSixRules({ title: 'Some article', sourceCount: 1 });
  assert.strictEqual(r.factors.returnRisk.score, 95, '"no risk words found" is scored as safe');
  assert.strictEqual(r.factors.timingSignal.score, 85, 'one source already scores 85 for timing');
});
