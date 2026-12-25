'use strict';
// Properties P1-P7 of the evidence framework (docs/strategy/EXPANSION_PLAN.md section 5)
// plus regression tests for irrelevant headlines, duplicate source families, stale evidence,
// missing values and unsupported claims.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { hydrateProductEntity } = require('../src/app');
const ev = require('../src/scoring/evidence');
const framework = require('../src/scoring/framework');
const scoring = require('../src/scoring/registry');
const { deriveProductEvidence } = require('../src/scoring/derive');
const productV2 = require('../src/scoring/scorers/product-v2');
const { evaluateSixRules } = require('../src/engine/scoring');

const NOW = Date.parse('2026-12-15T12:00:00Z');
const DAY = 86400000;
const headlines = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'headlines.json'), 'utf8'));
const iso = (daysAgo) => new Date(NOW - daysAgo * DAY).toISOString();

function mention(title, label, daysOld, n) {
  return {
    source: label, title: title, url: 'https://example.com/' + encodeURIComponent(title) + '/' + (n || 0), domain: 'example.com',
    timestamp: iso(0), retrievedAt: iso(0), observedAt: daysOld === null ? null : iso(daysOld)
  };
}
function entity(title, sources) {
  return hydrateProductEntity({ id: 'e-' + title.length, title: title, mode: 'global', firstSeen: '2026-12-01', lastSeen: '2026-12-14', sources: sources });
}
const HEATED = 'Heated vest powered by a power bank for cold winter days';
const single = (days) => entity(HEATED, [mention(HEATED, 'Hacker News', days === undefined ? 1 : days)]);
const assess = (e) => scoring.assess(e, NOW);

// Minimal two-dimension scorer for exercising the framework in isolation.
function miniSpec(a, b) {
  return {
    id: 'mini.v1', version: '1.0.0', category: 'product',
    dimensions: [{ id: 'a', label: 'A', weight: 0.5, compute: a }, { id: 'b', label: 'B', weight: 0.5, compute: b }],
    classify: () => ({ status: 'early_signal', reasons: [] })
  };
}
function record(over) {
  return ev.createEvidence(Object.assign({
    class: 'measurement', kind: 'k', claim: 'claim ' + Math.random(), provenance: { family: 'hacker-news', method: 'm' },
    observedAt: iso(1), retrievedAt: iso(0), reliability: 'B', limitations: ['limit']
  }, over));
}

// ---------- P1: missing information stays null ----------
test('P1: a dimension without evidence is null and is NOT replaced by a neutral number', () => {
  const e1 = record();
  const r = framework.evaluate(miniSpec(() => ({ value: 80, evidenceIds: [e1.id] }), () => ({ value: null, missing: 'unknown' })), [e1], {}, NOW);
  assert.strictEqual(r.dimensions.b.score, null);
  assert.strictEqual(r.dimensions.b.missingReason, 'unknown');
  assert.strictEqual(r.coverage, 0.5);
  assert.strictEqual(r.partialScore, 80, 'mean over KNOWN dimensions only, not blended with a neutral 50');
  assert.deepStrictEqual(r.missing.map((m) => m.dimension), ['b']);
});

test('P1: product.v2 keeps demand and margin null until something measures them', () => {
  const a = assess(single());
  assert.strictEqual(a.dimensions.demand.score, null);
  assert.strictEqual(a.dimensions.margin.score, null);
  assert.ok(a.dimensions.demand.missingReason.length > 0);
  const known = Object.values(a.dimensions).filter((d) => d.score !== null);
  const expected = known.reduce((s, d) => s + d.weight * d.score, 0) / known.reduce((s, d) => s + d.weight, 0);
  assert.ok(Math.abs(a.score - expected) < 0.1, 'score is the weighted mean of known dimensions only');
  assert.ok(a.coverage < 1);
});

test('P1: no keyword hit means unknown, not "safe" (returnRisk) and not "average" (visualDemo)', () => {
  const plain = assess(entity('Compact quiet bathroom dehumidifier with auto shut-off', [mention('Compact quiet bathroom dehumidifier with auto shut-off', 'Hacker News', 1)]));
  assert.strictEqual(plain.dimensions.returnRisk.score, null);
  assert.ok(/does not mean/.test(plain.dimensions.returnRisk.missingReason));
});

test('P1: an unknown publication date leaves recency unknown and is penalised in confidence', () => {
  const undated = assess(single(null));
  assert.strictEqual(undated.dimensions.freshness.score, null);
  assert.strictEqual(undated.confidenceParts.freshness, ev.UNKNOWN_AGE_FRESHNESS);
  assert.ok(undated.confidence < assess(single(1)).confidence);
});

// ---------- P2: assumptions never help ----------
test('P2: adding an assumption never raises coverage, score, confidence or rank', () => {
  const d = deriveProductEvidence(single());
  const base = framework.evaluate(productV2, d.evidence, { relevance: d.relevance }, NOW);
  const more = d.evidence.concat([1, 2, 3].map((i) => ev.createEvidence({
    class: 'assumption', kind: 'price', claim: 'Optimistic placeholder ' + i, provenance: { family: 'user-input', method: 'guess' },
    limitations: ['A guess.']
  })));
  const after = framework.evaluate(productV2, more, { relevance: d.relevance }, NOW);
  ['coverage', 'score', 'confidence', 'rankScore', 'familyCount'].forEach((k) => assert.ok(after[k] <= base[k] + 1e-9, k));
  assert.deepStrictEqual(after.families, base.families);
});

test('P2: a dimension backed only by an assumption is dropped to unknown', () => {
  const assumed = ev.createEvidence({ class: 'assumption', claim: 'guess', provenance: { family: 'user-input', method: 'm' }, limitations: ['guess'] });
  const r = framework.evaluate(miniSpec(() => ({ value: 90, evidenceIds: [assumed.id] }), () => ({ value: null })), [assumed], {}, NOW);
  assert.strictEqual(r.dimensions.a.score, null);
  assert.strictEqual(r.confidence, 0);
  assert.ok(/assumption/i.test(r.dimensions.a.missingReason));
});

// ---------- P3: families, not records, give independence ----------
test('P3: many items from one family never raise corroboration or confidence', () => {
  const one = assess(single());
  const many = assess(entity(HEATED, [1, 2, 3, 4, 5, 6].map((i) => mention(HEATED + ' ' + i, 'Hacker News', 1, i))));
  assert.strictEqual(many.familyCount, 1);
  assert.strictEqual(many.confidenceParts.corroboration, 0.6);
  assert.ok(many.confidence <= one.confidence + 1e-9);
  assert.notStrictEqual(many.status, 'corroborated');
});

test('P3: the four Google News adapters are ONE family, so they cannot corroborate each other', () => {
  const labels = ['Google News: Amazon', 'Google News: TikTok gifts', 'Google News: AliExpress', 'Google News: Kickstarter'];
  const a = assess(entity(HEATED, labels.map((l, i) => mention(HEATED, l, 1, i))));
  assert.strictEqual(a.familyCount, 1);
  assert.deepStrictEqual(a.families, ['google-news']);
  assert.notStrictEqual(a.status, 'corroborated');
  assert.strictEqual(a.dimensions.breadth.score, 35);
});

test('P3: two genuinely different families do raise corroboration (control)', () => {
  const two = assess(entity(HEATED, [mention(HEATED, 'Hacker News', 1), mention(HEATED, 'Google News: Amazon', 1)]));
  const one = assess(single());
  assert.strictEqual(two.familyCount, 2);
  assert.ok(two.confidence > one.confidence);
  assert.ok(two.rankScore > one.rankScore);
  assert.strictEqual(two.status, 'corroborated');
});

test('P3: unclassifiable sources share one family and cannot fake independence', () => {
  const a = assess(entity(HEATED, [mention(HEATED, 'Blog A', 1), mention(HEATED, 'Blog B', 1), mention(HEATED, 'Forum C', 1)]));
  assert.deepStrictEqual(a.families, ['unclassified']);
  assert.strictEqual(a.familyCount, 1);
});

// ---------- P4: older never scores higher ----------
test('P4: the same evidence observed longer ago never scores or ranks higher', () => {
  let prev = null;
  [0, 1, 3, 7, 14, 30, 60, 120, 240].forEach((age) => {
    const a = assess(single(age));
    if (prev) {
      assert.ok(a.confidence <= prev.confidence + 1e-9, 'confidence rose at ' + age + ' days');
      assert.ok((a.rankScore || 0) <= (prev.rankScore || 0) + 1e-9, 'rank rose at ' + age + ' days');
    }
    prev = a;
  });
});

test('STALE: a very old mention is not current evidence and is not rankable', () => {
  const a = assess(single(900));
  assert.strictEqual(a.status, 'insufficient_evidence');
  assert.strictEqual(a.rankScore, null);
  assert.strictEqual(a.score, null);
  assert.ok(/stale/i.test(a.statusReasons.join(' ')));
  assert.strictEqual(a.familyCount, 0, 'a stale mention does not count as an independent family');
});

// ---------- P5: irrelevant headlines cannot score ----------
test('P5: 20 irrelevant headlines get no score, no rank and no confidence (legacy gave them 77.5 on average)', () => {
  headlines.irrelevant.forEach((t) => {
    const a = assess(entity(t, [mention(t, 'Google News: Amazon', 1)]));
    assert.strictEqual(a.status, 'irrelevant', t);
    assert.strictEqual(a.score, null, t);
    assert.strictEqual(a.rankScore, null, t);
    assert.strictEqual(a.confidence, null, t);
    assert.strictEqual(a.partialScore, null, t);
  });
  const legacy = headlines.irrelevant.map((t) => evaluateSixRules({ title: t, sourceCount: 1 }).overallScore);
  assert.ok(Math.min.apply(null, legacy) >= 70, 'baseline of the defect being fixed');
});

test('P5: even many sources cannot lift an irrelevant headline', () => {
  const t = 'Central bank holds interest rates steady';
  const a = assess(entity(t, [mention(t, 'Hacker News', 0), mention(t, 'Google News: Amazon', 0), mention(t, 'Reddit r/x', 0)]));
  assert.strictEqual(a.status, 'irrelevant');
  assert.strictEqual(a.rankScore, null);
});

test('P5: listicles are not ranked as products; software/business topics are not scored by a product scorer', () => {
  headlines.listicles.forEach((t) => {
    const a = assess(entity(t, [mention(t, 'Hacker News', 1)]));
    assert.strictEqual(a.status, 'insufficient_evidence', t);
    assert.strictEqual(a.rankScore, null, t);
  });
  headlines.offCategory.forEach((t) => {
    const a = assess(entity(t, [mention(t, 'Hacker News', 1)]));
    assert.strictEqual(a.status, 'irrelevant', t);
    assert.strictEqual(a.rankScore, null, t);
  });
});

test('P5: every relevant product outranks every irrelevant headline', () => {
  const rel = headlines.relevant.map((t) => assess(entity(t, [mention(t, 'Hacker News', 1)])).rankScore);
  assert.ok(rel.every((r) => typeof r === 'number' && r > 0));
});

// ---------- P6: deterministic ----------
test('P6: same input and clock give an identical assessment, regardless of source order', () => {
  const srcs = [mention(HEATED, 'Hacker News', 2), mention(HEATED, 'Google News: Amazon', 5), mention(HEATED, 'Google Buyer-intent', 0)];
  const a = JSON.stringify(assess(entity(HEATED, srcs)));
  const b = JSON.stringify(assess(entity(HEATED, srcs)));
  const c = JSON.stringify(assess(entity(HEATED, srcs.slice().reverse())));
  assert.strictEqual(a, b);
  assert.strictEqual(a, c);
});

// ---------- P7: every number cites evidence ----------
test('P7: every non-null dimension cites at least one evidence record that exists', () => {
  const samples = headlines.relevant.map((t) => entity(t, [mention(t, 'Hacker News', 1), mention(t, 'Google News: Amazon', 3)]));
  samples.push(single());
  samples.forEach((e) => {
    const a = assess(e);
    const ids = new Set(a.evidence.map((x) => x.id));
    Object.entries(a.dimensions).forEach(([k, d]) => {
      if (d.score !== null) {
        assert.ok(d.evidenceIds.length >= 1, k + ' has a score but cites nothing');
        d.evidenceIds.forEach((id) => assert.ok(ids.has(id), k + ' cites unknown evidence ' + id));
      } else {
        assert.deepStrictEqual(d.evidenceIds, []);
        assert.ok(d.missingReason);
      }
    });
    assert.deepStrictEqual(a.violations, []);
  });
});

test('P7: a scorer that returns a number with no evidence is overruled', () => {
  const e1 = record();
  const r = framework.evaluate(miniSpec(() => ({ value: 99 }), () => ({ value: 70, evidenceIds: [e1.id] })), [e1], {}, NOW);
  assert.strictEqual(r.dimensions.a.score, null);
  assert.strictEqual(r.violations.length, 1);
  assert.strictEqual(r.partialScore, 70);
  const ghost = framework.evaluate(miniSpec(() => ({ value: 99, evidenceIds: ['ev-doesnotexist'] }), () => ({ value: null })), [e1], {}, NOW);
  assert.strictEqual(ghost.dimensions.a.score, null, 'citing an id that is not in the evidence set does not count');
});

// ---------- duplicates / unsupported claims ----------
test('DUPLICATE EVIDENCE cannot raise confidence, coverage or rank', () => {
  const d = deriveProductEvidence(single(3));
  const base = framework.evaluate(productV2, d.evidence, { relevance: d.relevance }, NOW);
  const exact = framework.evaluate(productV2, d.evidence.concat(d.evidence, d.evidence), { relevance: d.relevance }, NOW);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(exact)), JSON.parse(JSON.stringify(base)));
  // The same claim seen again, but OLDER, is also a no-op.
  const olderCopies = d.evidence.map((e) => ev.createEvidence({
    class: e.class, kind: e.kind, claim: e.claim, value: e.value, quote: e.quote,
    provenance: { family: e.provenance.family, url: e.provenance.url, method: e.provenance.method },
    observedAt: e.observedAt ? new Date(Date.parse(e.observedAt) - 40 * DAY).toISOString() : null,
    retrievedAt: e.retrievedAt, reliability: e.reliability, limitations: e.limitations.slice(), enteredBy: e.enteredBy
  }));
  const older = framework.evaluate(productV2, d.evidence.concat(olderCopies), { relevance: d.relevance }, NOW);
  assert.strictEqual(older.confidence, base.confidence);
  assert.strictEqual(older.rankScore, base.rankScore);
});

test('UNSUPPORTED CLAIMS: a relevance claim without provenance cannot be created, so it cannot score', () => {
  assert.throws(() => ev.createEvidence({ class: 'inference', kind: 'relevance', claim: 'Obviously a winner', limitations: ['x'] }), /source family/);
  assert.throws(() => ev.createEvidence({ class: 'fact', kind: 'demand', claim: 'Huge demand', provenance: { family: 'x', method: 'm' } }), /retrievedAt|limitations/);
});

test('UNSUPPORTED CLAIMS: stored entity fields cannot smuggle a score in', () => {
  const e = hydrateProductEntity({
    id: 'smuggle', title: 'Central bank holds interest rates steady', mode: 'global', firstSeen: '2026-12-01', lastSeen: '2026-12-14',
    rating: 'winner', trendScore: 99, score: 99, overallScore: 99, demand: 100, confidence: 100, assessment: { status: 'corroborated', rankScore: 99 },
    sources: [mention('Central bank holds interest rates steady', 'Hacker News', 1)]
  });
  const a = assess(e);
  assert.strictEqual(a.status, 'irrelevant');
  assert.strictEqual(a.rankScore, null);
});

test('a source without any retrieval time is skipped and reported, not invented', () => {
  const bad = { source: 'Hacker News', title: HEATED, url: 'https://example.com/x', domain: 'example.com', family: 'hacker-news' };
  const a = scoring.assess({ id: 'x', title: HEATED, sources: [bad] }, NOW);
  assert.strictEqual(a.familyCount, 0);
  assert.strictEqual(a.skippedEvidence.length, 1);
  assert.strictEqual(a.rankScore, null);
});

// ---------- statuses and honesty ----------
test('statuses: one family is an early signal, two are corroborated, and nothing is ever "validated"', () => {
  const one = assess(single());
  const two = assess(entity(HEATED, [mention(HEATED, 'Hacker News', 1), mention(HEATED, 'Google News: Amazon', 1)]));
  assert.strictEqual(one.status, 'early_signal');
  assert.strictEqual(two.status, 'corroborated');
  assert.ok(/unverified/i.test(two.statusReasons.join(' ')), 'corroborated still says demand and margin are unverified');
  [one, two].forEach((a) => {
    assert.ok(['irrelevant', 'insufficient_evidence', 'early_signal', 'corroborated'].includes(a.status));
    assert.strictEqual(a.scorer.validated, false);
    assert.ok(a.confidence < 70, 'with demand and margin unmeasured, confidence stays below 70');
    assert.ok(!/validated/i.test(a.status));
  });
});

test('shipped sample data is never ranked and never counts as observed', () => {
  const seed = require('../src/data/seed-products')[0];
  const a = assess(hydrateProductEntity(seed));
  assert.strictEqual(a.status, 'insufficient_evidence');
  assert.strictEqual(a.rankScore, null);
  assert.strictEqual(a.score, null);
  assert.strictEqual(a.familyCount, 0);
  assert.strictEqual(a.confidence, 0);
  assert.strictEqual(a.sample, true);
});

test('insufficient evidence exposes only a labelled partial score and what to verify next', () => {
  const t = 'Best portable heaters of 2026, tested and ranked';
  const a = assess(entity(t, [mention(t, 'Hacker News', 1)]));
  assert.strictEqual(a.status, 'insufficient_evidence');
  assert.strictEqual(a.score, null);
  assert.ok(a.coverage < 1);
  assert.ok(a.verifyNext.length >= 2);
});

// Phase 1 asserted that "business" had no scorer. It has one now (business.v1), so the same
// principle is tested on what remains true: an entity with no evidence is never scored.
test('categories: a business entity with no signals is insufficient evidence, never scored', () => {
  const a = scoring.assess({ id: 'b1', title: 'Underserved niche for independent clinics', opportunityCategory: 'business', sources: [] }, NOW);
  assert.strictEqual(a.status, 'insufficient_evidence');
  assert.strictEqual(a.rankScore, null);
  assert.strictEqual(a.score, null);
  assert.strictEqual(a.methodology, 'business.v1@1.0.0');
});

test('methodology is versioned and the registry labels the legacy scorer as unvalidated', () => {
  const a = assess(single());
  assert.strictEqual(a.methodology, 'product.v2@2.0.0');
  const list = scoring.list();
  const v1 = list.find((s) => s.id === 'product.v1');
  const v2 = list.find((s) => s.id === 'product.v2');
  assert.strictEqual(v1.status, 'legacy-baseline');
  assert.strictEqual(v1.validated, false);
  assert.strictEqual(v1.active, false);
  assert.strictEqual(v2.active, true);
  assert.strictEqual(v2.validated, false);
  assert.ok(Math.abs(v2.dimensions.reduce((s, d) => s + d.weight, 0) - 1) < 1e-9);
});

test('framework rejects a scorer whose weights do not sum to 1', () => {
  assert.throws(() => framework.evaluate({ id: 'bad', version: '1', category: 'product', dimensions: [{ id: 'a', label: 'A', weight: 0.4, compute: () => ({}) }] }, [], {}, NOW), /sum to 1/);
  assert.throws(() => framework.evaluate(null, [], {}, NOW), /Invalid scorer spec/);
});

test('rank score only discounts the score by confidence, it never exceeds it', () => {
  const a = assess(entity(HEATED, [mention(HEATED, 'Hacker News', 0), mention(HEATED, 'Google News: Amazon', 0), mention(HEATED, 'Google Buyer-intent: x', 0)]));
  assert.ok(a.rankScore <= a.score);
  assert.ok(a.rankScore >= a.score * 0.5 - 1e-9);
});
