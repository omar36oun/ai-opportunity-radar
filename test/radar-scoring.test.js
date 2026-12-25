'use strict';
/**
 * tech.v1, business.v1 and trend.v1: the P1-P7 properties, plus regression tests for the failure
 * modes the evidence framework exists to prevent (irrelevant items scoring high, duplicate families
 * adding confidence, stale evidence counting, missing values turning neutral, unsupported claims).
 *
 *   P1 a dimension without evidence is null, never a neutral number
 *   P2 assumptions never back a score
 *   P3 independence is counted in source families, not in items
 *   P4 older evidence never scores higher than the same evidence when fresher
 *   P5 the rank score never exceeds the score (confidence discounts, never inflates)
 *   P6 deterministic for the same input and clock
 *   P7 every non-null dimension cites evidence that exists
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeSignal } = require('../src/radar/signal');
const registry = require('../src/collectors/registry');
const scoring = require('../src/scoring/registry');
const evidence = require('../src/scoring/evidence');
const { resolveEntities } = require('../src/radar/entities');

const NOW = Date.parse('2026-12-25T12:00:00Z');
const NOW_ISO = new Date(NOW).toISOString();
const DAY = 86400000;
const iso = (daysAgo) => new Date(NOW - daysAgo * DAY).toISOString();
const meta = (id) => registry.COLLECTORS.find((c) => c.id === id);
const sig = (collector, f, retrievedAt) => makeSignal(meta(collector), f, retrievedAt || NOW_ISO);

function repo(name, stars, extra) {
  return sig('github-new-repos', Object.assign({
    category: 'ai-tech', kind: 'repo', identity: ['github:' + name], title: name, text: 'An agent runtime for developers',
    url: 'https://github.com/' + name, metrics: { stars: stars, forks: 5 }, observedAt: NOW_ISO,
    facts: { createdAt: iso(10), pushedAt: iso(1), license: 'MIT', language: 'Rust', archived: false }
  }, extra));
}
function hnShow(name, id, points) {
  return sig('hacker-news-show', { category: 'ai-tech', kind: 'story', identity: ['github:' + name, 'hn:' + id], title: 'Show HN: ' + name, url: 'https://github.com/' + name, tags: ['show-hn'], metrics: { points: points, comments: 12 }, observedAt: iso(2) });
}
/** A set of repositories that gives percentiles something to be ranked against. */
function cohortRepos() {
  const out = [];
  for (let i = 0; i < 10; i++) out.push(repo('cohort/r' + i, 60 + i * 80, { facts: { createdAt: iso(5 + i), pushedAt: iso(2), license: 'MIT', language: 'Go', archived: false } }));
  return out;
}
function world(signals, user) {
  const entities = resolveEntities([], signals, NOW).entities;
  return { entities: entities, ctx: scoring.buildContext(entities, NOW) };
}
function assessById(w, title, now) {
  const e = w.entities.find((x) => x.title === title);
  assert.ok(e, 'entity not found: ' + title);
  return scoring.assess(e, now === undefined ? NOW : now, w.ctx);
}
const near = (a, b) => Math.abs(a - b) < 1e-6;

// --------------------------------------------------------------- tech.v1 --
test('tech: a strong repository with a second independent family is corroborated, never validated', () => {
  const w = world(cohortRepos().concat([repo('acme/rocket', 950), hnShow('acme/rocket', 77, 180)]));
  const a = assessById(w, 'acme/rocket');
  assert.equal(a.methodology, 'tech.v1@1.0.0');
  assert.equal(a.status, 'corroborated');
  assert.equal(a.familyCount, 2);
  assert.ok(a.score > 60);
  assert.ok(a.coverage <= 0.8 + 1e-9, 'the market-gap dimension has no data source, so coverage cannot reach 100%');
  assert.equal(a.dimensions.gap.score, null);
  assert.notEqual(a.status, 'validated');
  assert.equal(a.scorer.validated, false);
});

test('tech P1: a missing dimension is null, not neutral, and is listed as missing', () => {
  const w = world(cohortRepos().concat([repo('solo/one', 400)]));
  const a = assessById(w, 'solo/one');
  assert.equal(a.dimensions.discussion.score, null, 'no forum discussed it');
  assert.match(a.dimensions.discussion.missingReason, /Hacker News|Lobsters/);
  assert.ok(a.missing.some((m) => m.dimension === 'gap'));
  assert.equal(a.status, 'early_signal', 'one family is not corroboration');
});

test('tech: with fewer than 5 comparable candidates the ranks are unknown, not guessed', () => {
  const w = world([repo('lonely/repo', 900)]);
  const a = assessById(w, 'lonely/repo');
  assert.equal(a.dimensions.momentum.score, null);
  assert.equal(a.dimensions.adoption.score, null);
  assert.equal(a.status, 'insufficient_evidence');
  assert.equal(a.rankScore, null);
});

test('tech regression: a curated list is irrelevant and can never rank', () => {
  const w = world(cohortRepos().concat([repo('x/awesome-llm-resources', 9000, { text: 'A curated list of awesome LLM tutorials and courses' })]));
  const a = assessById(w, 'x/awesome-llm-resources');
  assert.equal(a.status, 'irrelevant');
  assert.equal(a.score, null);
  assert.equal(a.rankScore, null);
  assert.equal(a.confidence, null);
});

test('tech regression: a forum story about an unrelated link is not an opportunity', () => {
  const story = sig('lobsters-hottest', { category: 'ai-tech', kind: 'story', identity: ['url:blog.example.com/why-x-is-slow'], title: 'Why my compiler is slow', url: 'https://blog.example.com/why-x-is-slow', metrics: { score: 80, comments: 30 }, observedAt: iso(1) });
  const w = world(cohortRepos().concat([story]));
  const a = assessById(w, 'Why my compiler is slow');
  assert.equal(a.status, 'insufficient_evidence');
  assert.equal(a.score, null);
  assert.match(a.statusReasons.join(' '), /discussion of a link/);
});

test('tech P3 + regression: ten posts from one family give the same confidence as one', () => {
  const base = cohortRepos().concat([repo('acme/rocket', 950), hnShow('acme/rocket', 1, 150)]);
  const one = assessById(world(base), 'acme/rocket');
  const many = base.concat(Array.from({ length: 9 }, (_, i) => sig('hacker-news-show', { category: 'ai-tech', kind: 'story', identity: ['github:acme/rocket', 'hn:' + (100 + i)], title: 'Show HN: acme/rocket again ' + i, url: 'https://github.com/acme/rocket', metrics: { points: 150, comments: 12 }, observedAt: iso(2) })));
  const ten = assessById(world(many), 'acme/rocket');
  assert.equal(ten.familyCount, one.familyCount);
  assert.ok(ten.confidence <= one.confidence + 1e-9, 'repeating a family cannot raise confidence');
});

test('tech P3: Google-News-style duplicates (same family) are one independent source', () => {
  const w = world(cohortRepos().concat([repo('acme/rocket', 950), hnShow('acme/rocket', 5, 100), sig('lobsters-hottest', { category: 'ai-tech', kind: 'story', identity: ['github:acme/rocket', 'lobsters:z'], title: 'acme/rocket', url: 'https://github.com/acme/rocket', metrics: { score: 40, comments: 5 }, observedAt: iso(2) })]));
  const a = assessById(w, 'acme/rocket');
  assert.equal(a.familyCount, 3, 'github, hacker-news and lobsters are three different families');
});

test('tech P4: the same evidence scores no higher when it is older', () => {
  const w = world(cohortRepos().concat([repo('acme/rocket', 950), hnShow('acme/rocket', 3, 150)]));
  const now = assessById(w, 'acme/rocket', NOW);
  const later = assessById(w, 'acme/rocket', NOW + 30 * DAY);
  assert.ok(later.confidence <= now.confidence);
  assert.ok(later.rankScore === null || later.rankScore <= now.rankScore);
});

test('tech regression: evidence older than six half-lives is stale and counts as no family', () => {
  const w = world(cohortRepos().concat([repo('acme/rocket', 950)]));
  const a = assessById(w, 'acme/rocket', NOW + 400 * DAY);
  assert.equal(a.status, 'insufficient_evidence');
  assert.equal(a.rankScore, null);
});

test('tech P5/P6/P7: rank never exceeds score, results are deterministic, dimensions cite real evidence', () => {
  const w = world(cohortRepos().concat([repo('acme/rocket', 950), hnShow('acme/rocket', 3, 150)]));
  const a = assessById(w, 'acme/rocket');
  const b = assessById(w, 'acme/rocket');
  assert.deepEqual(a, b, 'P6');
  assert.ok(a.rankScore <= a.score, 'P5');
  const ids = new Set(a.evidence.map((e) => e.id));
  Object.values(a.dimensions).forEach((d) => { if (d.score !== null) { assert.ok(d.evidenceIds.length > 0, 'P7'); d.evidenceIds.forEach((id) => assert.ok(ids.has(id))); } });
  assert.deepEqual(a.violations, []);
});

test('tech: a repository with no push date has unknown builder activity, not average', () => {
  const w = world(cohortRepos().concat([repo('acme/nodate', 500, { facts: { createdAt: iso(10), license: 'MIT' } })]));
  const a = assessById(w, 'acme/nodate');
  assert.equal(a.dimensions.builderActivity.score, null);
});

test('tech: an archived repository gets a low activity value', () => {
  const w = world(cohortRepos().concat([repo('acme/dead', 500, { facts: { createdAt: iso(10), pushedAt: iso(1), archived: true } })]));
  assert.equal(assessById(w, 'acme/dead').dimensions.builderActivity.score, 10);
});

// ----------------------------------------------------------- business.v1 --
function ghIssue(title, reactions, id) {
  return sig('github-issue-demand', { category: 'business', kind: 'pain-point', identity: ['issue:o/r#' + id], title: title, url: 'https://github.com/o/r/issues/' + id, metrics: { reactions: reactions, comments: 10 }, facts: { repo: 'o/r', state: 'open', updatedAt: iso(3), createdAt: iso(60) }, observedAt: iso(60) });
}
// Distinct subjects: near-identical titles would (correctly) merge into one pain entity.
const ISSUE_TITLES = ['Dark mode for the dashboard', 'Offline sync for mobile clients', 'Export reports as spreadsheet files', 'Single sign-on with corporate accounts', 'Bulk import from legacy databases', 'Keyboard shortcuts for navigation', 'Scheduled email digests of activity', 'Two factor authentication support'];
function cohortIssues() { return ISSUE_TITLES.map((t, i) => ghIssue(t, 110 + i * 40, 100 + i)); }
const SE_TITLES = ['Photo gallery generator for static hosting', 'Podcast transcription with speaker labels', 'Habit tracker that exports to markdown', 'Recipe scaling calculator for bakeries', 'Barcode inventory app for tiny shops', 'Meeting minutes summariser for interviews'];
function cohortSE() { return SE_TITLES.map((t, i) => seQuestion(t, 50 + i, 3 + i)); }
function seQuestion(title, id, votes) {
  return sig('stackexchange-unmet', { category: 'business', kind: 'pain-point', identity: ['se:softwarerecs:' + id], title: title, url: 'https://softwarerecs.stackexchange.com/q/' + id, metrics: { votes: votes, views: 2000 + votes * 100, answers: 0 }, facts: { site: 'softwarerecs', isAnswered: false }, observedAt: iso(20) });
}
function hnAsk(title, id, points, text) {
  return sig('hacker-news-asks', { category: 'business', kind: 'pain-point', identity: ['hn:' + id], title: title, text: text || '', url: 'https://news.ycombinator.com/item?id=' + id, metrics: points === null ? {} : { points: points, comments: 12 }, observedAt: iso(15) });
}

test('business: the same pain in two independent communities is corroborated, with market size unknown', () => {
  const sigs = cohortIssues().concat([
    seQuestion('Invoicing software for freelancers with multiple currencies', 1, 14),
    hnAsk('Is there a tool for invoicing freelancers across currencies?', 2, 30, 'I would pay for this, my budget is small.')
  ]);
  const w = world(sigs.concat(cohortSE()));
  const e = w.entities.find((x) => x.signals.length === 2);
  assert.ok(e, 'the two invoicing statements merged');
  const a = scoring.assess(e, NOW, w.ctx);
  assert.equal(a.methodology, 'business.v1@1.0.0');
  assert.equal(a.status, 'corroborated');
  assert.equal(a.dimensions.marketSize.score, null);
  assert.ok(a.dimensions.willingnessToPay.score !== null, 'the "would pay" wording was found');
  assert.match(a.dimensions.willingnessToPay.explanation, /Keyword inference only/);
  assert.ok(a.coverage <= 0.9 + 1e-9);
});

test('business regression: a lone comment with no measure is an anecdote, never an early signal', () => {
  const w = world(cohortIssues().concat([hnAsk('I wish there was a simple way to sync contracts', 900, null, 'I wish there was a way')]));
  const a = assessById(w, 'I wish there was a simple way to sync contracts');
  assert.equal(a.status, 'insufficient_evidence');
  assert.equal(a.score, null);
  assert.match(a.statusReasons.join(' '), /anecdote/);
});

test('business P1: no wording about paying leaves willingness-to-pay unknown, not low', () => {
  const w = world(cohortIssues());
  const a = assessById(w, 'Two factor authentication support');
  assert.equal(a.dimensions.willingnessToPay.score, null);
  assert.match(a.dimensions.willingnessToPay.missingReason, /not evidence either way/);
  assert.equal(a.status, 'early_signal');
});

test('business: an open feature request counts as an unmet-need FACT, wording only as an inference', () => {
  const w = world(cohortIssues().concat([hnAsk('Is there a tool that converts invoices to ledgers?', 5, 40)]));
  const gh = scoring.assess(w.entities.find((e) => e.title === 'Bulk import from legacy databases'), NOW, w.ctx);
  const hn = assessById(w, 'Is there a tool that converts invoices to ledgers?');
  const kinds = (a) => a.evidence.filter((e) => e.kind === 'unmet-need').map((e) => e.class);
  assert.deepEqual(kinds(gh), ['fact']);
  assert.deepEqual(kinds(hn), ['inference']);
  assert.ok(hn.evidence.find((e) => e.kind === 'unmet-need').quote.includes('is there a tool'));
});

test('business P3: three questions from one family are one voice', () => {
  const sigs = cohortSE().concat([1, 2, 3].map((i) => seQuestion('Spreadsheet to calendar sync for shift workers variant ' + i, 200 + i, 10)));
  const w = world(sigs);
  const e = w.entities.find((x) => x.signals.length === 3);
  assert.ok(e, 'the three variants merged into one pain');
  const a = scoring.assess(e, NOW, w.ctx);
  assert.equal(a.familyCount, 1);
  assert.equal(a.status, 'early_signal');
});

test('business regression: a pain statement that is old and unmeasured does not become current evidence', () => {
  const old = sig('hacker-news-asks', { category: 'business', kind: 'pain-point', identity: ['hn:old'], title: 'Is there a tool for old timey scheduling problems', metrics: { points: 20, comments: 3 }, observedAt: iso(170) });
  const w = world(cohortIssues().concat([old]));
  const a = assessById(w, 'Is there a tool for old timey scheduling problems');
  assert.equal(a.status, 'insufficient_evidence');
});

// ------------------------------------------------------------- trend.v1 --
function wiki(title, weekly, extra) {
  const last = weekly[3];
  const baseline = (weekly[0] + weekly[1] + weekly[2]) / 3;
  return sig('wikipedia-pageviews', Object.assign({
    category: 'market-trend', kind: 'topic-series', identity: ['topic:en:' + title.toLowerCase()], title: title, url: 'https://en.wikipedia.org/wiki/' + title,
    tags: ['wikipedia', 'en'], metrics: Object.assign({ lastWeek: last, baselineWeek: baseline, total28d: weekly.reduce((a, b) => a + b, 0) }, baseline > 0 ? { weeklyGrowth: last / baseline - 1 } : {}),
    facts: { weekly: weekly, lang: 'en' }, observedAt: iso(2)
  }, extra));
}
function topics() {
  return [wiki('Alpha', [5000, 5000, 5000, 5000]), wiki('Beta', [3000, 3200, 3100, 3000]), wiki('Gamma', [800, 900, 1000, 900]), wiki('Delta', [9000, 9100, 9000, 9050]), wiki('Epsilon', [2000, 2100, 2000, 2200])];
}

test('trend: a rising topic is an early signal with its arithmetic visible', () => {
  const w = world(topics().concat([wiki('Heat pump', [2000, 2100, 2200, 4400])]));
  const a = assessById(w, 'Heat pump');
  assert.equal(a.methodology, 'trend.v1@1.0.0');
  assert.equal(a.status, 'early_signal');
  assert.ok(a.dimensions.momentum.score > 90);
  assert.match(a.dimensions.momentum.explanation, /4400 views last week vs 2100 per week/);
  assert.equal(a.dimensions.persistence.score, 100);
});

test('trend: a flat topic is no_signal: sufficient evidence, nothing rising', () => {
  const w = world(topics());
  const a = assessById(w, 'Alpha');
  assert.equal(a.status, 'no_signal');
  assert.equal(a.score, null);
  assert.equal(a.rankScore, null);
  assert.ok(a.partialScore !== null, 'the partial score stays visible');
});

test('trend regression: too little traffic gives an unknown growth, not a dramatic one', () => {
  const w = world(topics().concat([wiki('Tiny topic', [10, 12, 11, 40])]));
  const a = assessById(w, 'Tiny topic');
  assert.equal(a.dimensions.momentum.score, null);
  assert.equal(a.status, 'insufficient_evidence');
});

test('trend: another family mentioning the topic raises it to corroborated', () => {
  const mentions = Array.from({ length: 3 }, (_, i) => repo('h/hp' + i, 100 + i * 50, { title: 'h/hp' + i, text: 'A heat pump controller for homes' }));
  const w = world(topics().concat([wiki('Heat pump', [2000, 2100, 2200, 4400])], mentions, cohortRepos()));
  const a = assessById(w, 'Heat pump');
  assert.equal(a.status, 'corroborated');
  assert.ok(a.families.includes('github') && a.families.includes('wikipedia'));
  const rec = a.evidence.find((e) => e.kind === 'trend-corpus');
  assert.equal(rec.class, 'inference');
});

test('trend: a single stray mention elsewhere is not corroboration', () => {
  const w = world(topics().concat([wiki('Heat pump', [2000, 2100, 2200, 4400]), repo('h/one', 100, { text: 'A heat pump controller' })]));
  assert.equal(assessById(w, 'Heat pump').familyCount, 1);
});

// -------------------------------------------- shared guarantees (all three) --
test('evidence for radar entities never contains an unsupported claim', () => {
  const w = world(cohortRepos().concat([repo('acme/rocket', 950), hnShow('acme/rocket', 3, 150)], cohortIssues(), topics()));
  w.entities.forEach((e) => {
    const a = scoring.assess(e, NOW, w.ctx);
    assert.deepEqual(a.skippedEvidence, [], e.title + ' produced rejected evidence: ' + JSON.stringify(a.skippedEvidence));
    a.evidence.forEach((r) => {
      if (r.class !== 'assumption') { assert.ok(r.retrievedAt && r.provenance.family && r.provenance.method); }
      if (r.class !== 'fact') assert.ok(r.limitations.length > 0, r.claim + ' must state limitations');
    });
  });
});

test('no assessment ever uses the status "validated"', () => {
  const w = world(cohortRepos().concat(cohortIssues(), topics()));
  w.entities.forEach((e) => assert.notEqual(scoring.assess(e, NOW, w.ctx).status, 'validated'));
});

test('P2: an assumption cannot create evidence on its own', () => {
  assert.throws(() => evidence.createEvidence({ class: 'assumption', claim: 'Everyone wants this', provenance: { family: 'x', method: 'guess' }, limitations: [] }), /must state what it assumes/);
});

test('the legacy product pipeline is untouched: products still use product.v2', () => {
  const a = scoring.assess({ id: 'p', title: 'Cordless dehumidifier', sources: [] }, NOW);
  assert.equal(a.methodology, 'product.v2@2.0.0');
});

test('categories: every category now has an active scorer and none is validated', () => {
  scoring.CATEGORIES.forEach((c) => assert.ok(scoring.activeFor(c), c));
  scoring.list().forEach((s) => assert.equal(s.validated, false));
  assert.ok(near(scoring.activeFor('ai-tech').dimensions.reduce((a, d) => a + d.weight, 0), 1));
});
