'use strict';
/**
 * "What changed" support in the radar API: honesty flags, the baseline and per-item diff, history
 * series for the charts, and the counters the overview feeds to the screen's summary strip.
 *
 * The clock is mutable so refreshes can happen minutes, hours or days apart, and the fake runner
 * builds its signals at the current clock time, like the real collectors do.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/app');
const { makeSignal } = require('../src/radar/signal');
const registry = require('../src/collectors/registry');
const { flagsOf, seriesOf, diffOf, HIGH_SCORE, LOW_COVERAGE } = require('../src/radar/api');

const T0 = Date.parse('2026-12-25T12:00:00Z');
const MIN = 60000;
const HOUR = 3600000;
const DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString();
const meta = (id) => registry.COLLECTORS.find((c) => c.id === id);

function repo(name, stars, at) {
  return makeSignal(meta('github-new-repos'), {
    category: 'ai-tech', kind: 'repo', identity: ['github:o/' + name], title: 'o/' + name, text: 'An agent toolkit',
    url: 'https://github.com/o/' + name, metrics: { stars: stars },
    facts: { createdAt: iso(at - 6 * DAY), pushedAt: iso(at - DAY), license: 'MIT' }, observedAt: iso(at)
  }, iso(at));
}

function topic(at) {
  return makeSignal(meta('wikipedia-pageviews'), {
    category: 'market-trend', kind: 'topic-series', identity: ['topic:en:heat pump'], title: 'Heat pump',
    metrics: { lastWeek: 4400, baselineWeek: 2100, total28d: 10700, weeklyGrowth: 1.095 },
    facts: { weekly: [2000, 2100, 2200, 4400], lang: 'en' }, observedAt: iso(at - 2 * DAY)
  }, iso(at));
}

/** Eight repositories (enough for percentile scoring) with stars 100, 220, ... */
const baseRepos = () => Array.from({ length: 8 }, (_, i) => ['r' + i, 100 + i * 120]);

async function withClockApp(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'radar-changes-'));
  const dbFile = path.join(dir, 'db.json');
  const state = { t: T0, repos: baseRepos(), withTopic: true };
  const runner = {
    budgets: { status: (k) => ({ key: k, windows: [] }) },
    run: async () => ({
      signals: state.repos.map(([n, s]) => repo(n, s, state.t)).concat(state.withTopic ? [topic(state.t)] : []),
      report: [{ collectorId: 'github-new-repos', status: 'ok', count: state.repos.length, warnings: [] }]
    })
  };
  const app = createApp({ dbFile, now: () => state.t, radarRunner: runner, runAdapters: async () => ({ signals: [], adapterReport: [] }) });
  const srv = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + srv.address().port;
  const api = {
    base, dbFile, state,
    refresh: (body) => fetch(base + '/api/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) }).then((r) => r.json()),
    overview: () => fetch(base + '/api/v2/radar/overview').then((r) => r.json()),
    rows: (cat) => fetch(base + '/api/v2/opportunities?category=' + cat + '&limit=500').then((r) => r.json()).then((d) => d.opportunities),
    mark: (id, st) => fetch(base + '/api/v2/opportunities/' + id + '/state', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state: st, note: '' }) }).then((r) => r.json())
  };
  try { await fn(api); } finally { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
}

const byTitle = (rows, title) => rows.find((r) => r.title === title);

// ------------------------------------------------------------------ flags --

test('flag: a high score on thin evidence is flagged, a high score on solid evidence is not', () => {
  assert.equal(flagsOf({ score: 80, partialScore: null, coverage: 0.4 }).highScoreLowCoverage, true);
  assert.equal(flagsOf({ score: 80, partialScore: null, coverage: 0.8 }).highScoreLowCoverage, false);
  assert.equal(flagsOf({ score: HIGH_SCORE - 0.1, partialScore: null, coverage: 0.1 }).highScoreLowCoverage, false, 'below the threshold');
  assert.equal(flagsOf({ score: HIGH_SCORE, partialScore: null, coverage: LOW_COVERAGE }).highScoreLowCoverage, false, 'coverage exactly at the limit is not low');
});

test('flag: a high partial score counts, because it is what the card shows when there is no score', () => {
  assert.equal(flagsOf({ score: null, partialScore: 92, coverage: 0.3 }).highScoreLowCoverage, true);
});

test('flag: nothing is flagged when there is no number or no coverage figure to judge by', () => {
  assert.equal(flagsOf({ score: null, partialScore: null, coverage: 0.1 }).highScoreLowCoverage, false, 'irrelevant items have no score at all');
  assert.equal(flagsOf({ score: 90, partialScore: null, coverage: null }).highScoreLowCoverage, false, 'unknown coverage is not guessed');
});

// ----------------------------------------------------------------- series --

test('series: fewer than two dated points is null, so the screen says so instead of drawing a line', () => {
  assert.equal(seriesOf({ category: 'ai-tech', kind: 'repo', trail: [], signals: [] }), null);
  assert.equal(seriesOf({ category: 'ai-tech', kind: 'repo', trail: [{ day: '2026-12-25', m: { 'github.stars': 10 } }], signals: [] }), null);
  assert.equal(seriesOf({ category: 'ai-tech', kind: 'launch', trail: [{ day: '2026-12-24', m: {} }, { day: '2026-12-25', m: {} }], signals: [] }), null, 'a launch has no metric to chart');
});

test('series: the primary metric of the entity kind, oldest first, skipping days it was not reported', () => {
  const e = { category: 'ai-tech', kind: 'repo', signals: [], trail: [
    { day: '2026-12-23', m: { 'github.stars': 100 } },
    { day: '2026-12-24', m: { 'npm.weeklyDownloads': 5 } },   // another metric: ignored, never filled in
    { day: '2026-12-25', m: { 'github.stars': 160 } }
  ] };
  const s = seriesOf(e);
  assert.equal(s.metric, 'github.stars');
  assert.deepEqual(s.points, [{ date: '2026-12-23', value: 100 }, { date: '2026-12-25', value: 160 }]);
});

test('series: a pain point uses the first metric that has at least two readings', () => {
  const e = { category: 'business', kind: 'pain-point', signals: [], trail: [
    { day: '2026-12-24', m: { 'github.reactions': 3, 'hacker-news.points': 10 } },
    { day: '2026-12-25', m: { 'hacker-news.points': 14 } }
  ] };
  assert.equal(seriesOf(e).metric, 'hacker-news.points');
});

test('series: a tracked topic gets four weekly points ending on the last day of data, with a baseline only when it is positive', () => {
  const sig = (baselineWeek) => ({ observedAt: '2026-12-23T00:00:00Z', facts: { weekly: [2000, 2100, 2200, 4400] }, metrics: { baselineWeek: baselineWeek } });
  const s = seriesOf({ category: 'market-trend', kind: 'topic-series', trail: [], signals: [sig(2100)] });
  assert.deepEqual(s.points.map((p) => p.date), ['2026-12-02', '2026-12-09', '2026-12-16', '2026-12-23']);
  assert.deepEqual(s.points.map((p) => p.value), [2000, 2100, 2200, 4400]);
  assert.equal(s.baseline, 2100);
  assert.equal('baseline' in seriesOf({ category: 'market-trend', kind: 'topic-series', trail: [], signals: [sig(0)] }), false, 'a zero baseline is unknown, not a line at zero');
  assert.equal('baseline' in seriesOf({ category: 'market-trend', kind: 'topic-series', trail: [], signals: [sig(undefined)] }), false);
});

test('series: a malformed weekly array is not drawn', () => {
  const bad = { observedAt: '2026-12-23T00:00:00Z', facts: { weekly: [1, 2, null, 4] }, metrics: { baselineWeek: 5 } };
  assert.equal(seriesOf({ category: 'market-trend', kind: 'topic-series', trail: [], signals: [bad] }), null);
});

// ------------------------------------------------------------------- diff --

test('diff: nothing to compare with means no diff at all, never "everything is new"', () => {
  assert.equal(diffOf({ id: 'a' }, { status: 'early_signal', score: 70 }, null), null);
});

test('diff: an item missing from the baseline is new; a changed status says which way it went', () => {
  const baseline = { at: '2026-12-24T00:00:00Z', entries: { a: { s: 'insufficient_evidence', v: 30 }, b: { s: 'corroborated', v: 80 }, c: { s: 'early_signal', v: 60 } } };
  assert.equal(diffOf({ id: 'zzz' }, { status: 'early_signal', score: 70 }, baseline).isNew, true);
  const up = diffOf({ id: 'a' }, { status: 'early_signal', score: 70, partialScore: null }, baseline);
  assert.deepEqual([up.isNew, up.evidenceChanged, up.direction, up.scoreDelta, up.previousStatus], [false, true, 'up', 40, 'insufficient_evidence']);
  const down = diffOf({ id: 'b' }, { status: 'early_signal', score: 70, partialScore: null }, baseline);
  assert.deepEqual([down.evidenceChanged, down.direction, down.scoreDelta], [true, 'down', -10]);
  const same = diffOf({ id: 'c' }, { status: 'early_signal', score: 60 }, baseline);
  assert.deepEqual([same.evidenceChanged, same.direction, same.scoreDelta], [false, null, 0]);
  assert.deepEqual([up.changed, down.changed, same.changed], [true, true, false], 'changed = the evidence level moved or the score moved by 5 or more');
  const drift = diffOf({ id: 'c' }, { status: 'early_signal', score: 66 }, baseline);
  assert.deepEqual([drift.evidenceChanged, drift.changed], [false, true], 'a 6-point score move counts as a change even when the status is the same');
  assert.equal(diffOf({ id: 'c' }, { status: 'early_signal', score: 63 }, baseline).changed, false, 'a 3-point move is noise');
  assert.equal(diffOf({ id: 'new' }, { status: 'early_signal', score: 70 }, baseline).changed, false, 'a new item is "new", not "changed"');
});

test('diff: a score move needs numbers on both sides, otherwise it stays unknown', () => {
  const baseline = { at: 'x', entries: { a: { s: 'insufficient_evidence', v: null } } };
  assert.equal(diffOf({ id: 'a' }, { status: 'insufficient_evidence', score: null, partialScore: 40 }, baseline).scoreDelta, null);
});

// ------------------------------------------------- baseline over refreshes --

test('the first refresh has no baseline: nothing is new, nothing changed, the strip has nothing to compare', async () => {
  await withClockApp(async (a) => {
    await a.refresh();
    const o = await a.overview();
    assert.equal(o.delta.hasBaseline, false);
    assert.equal(o.delta.since, null);
    assert.deepEqual(o.delta.total.new + o.delta.total.upgraded + o.delta.total.downgraded + o.delta.total.watchedChanged, 0);
    (await a.rows('ai-tech')).forEach((r) => assert.equal(r.diff, null));
  });
});

test('the second refresh compares with the first: only items that appeared since are new', async () => {
  await withClockApp(async (a) => {
    await a.refresh();
    a.state.t = T0 + 2 * HOUR;
    a.state.repos.push(['r8', 1500], ['r9', 1600]);
    await a.refresh();
    const o = await a.overview();
    assert.equal(o.delta.hasBaseline, true);
    assert.equal(o.delta.since, iso(T0));
    assert.equal(o.delta.categories['ai-tech'].new, 2);
    assert.equal(o.delta.categories.business.new, 0);
    const rows = await a.rows('ai-tech');
    assert.equal(byTitle(rows, 'o/r8').diff.isNew, true);
    assert.equal(byTitle(rows, 'o/r9').diff.isNew, true);
    assert.equal(byTitle(rows, 'o/r0').diff.isNew, false);
    assert.equal(byTitle(rows, 'o/r0').diff.since, iso(T0));
  });
});

test('pressing update again soon after does not erase what the previous update revealed', async () => {
  await withClockApp(async (a) => {
    await a.refresh();
    a.state.t = T0 + 2 * HOUR;
    a.state.repos.push(['r8', 1500]);
    await a.refresh();
    a.state.t = T0 + 2 * HOUR + 10 * MIN;
    a.state.repos.push(['r9', 1600]);
    await a.refresh();
    const o = await a.overview();
    assert.equal(o.delta.since, iso(T0), 'the baseline is still the state before the first of the two updates');
    assert.equal(o.delta.categories['ai-tech'].new, 2, 'both new items are still listed as new');
  });
});

test('an update after a long gap starts a new comparison from the state it found', async () => {
  await withClockApp(async (a) => {
    await a.refresh();
    a.state.t = T0 + 2 * HOUR;
    a.state.repos.push(['r8', 1500]);
    await a.refresh();
    a.state.t = T0 + 2 * HOUR + 45 * MIN;   // more than 30 minutes after the previous update
    await a.refresh();
    const o = await a.overview();
    assert.equal(o.delta.since, iso(T0 + 2 * HOUR));
    assert.equal(o.delta.categories['ai-tech'].new, 0, 'r8 was already known when this session began');
    assert.equal(byTitle(await a.rows('ai-tech'), 'o/r8').diff.isNew, false);
  });
});

test('a products-only refresh does not touch the baseline, and the user cannot set it through settings', async () => {
  await withClockApp(async (a) => {
    await a.refresh();
    a.state.t = T0 + 2 * HOUR;
    await a.refresh();
    const before = JSON.parse(fs.readFileSync(a.dbFile, 'utf8')).settings.baseline;
    assert.equal(before.at, iso(T0));
    a.state.t = T0 + 5 * HOUR;
    await a.refresh({ scope: 'products' });
    assert.deepEqual(JSON.parse(fs.readFileSync(a.dbFile, 'utf8')).settings.baseline, before);
    const put = await fetch(a.base + '/api/v2/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ baseline: { at: 'x', entries: {} } }) });
    assert.equal(put.status, 400);
    const s = await (await fetch(a.base + '/api/v2/settings')).json();
    assert.equal(JSON.stringify(s).includes('entries'), false, 'the baseline is internal state, never returned as a setting');
  });
});

test('upgrades, downgrades and watched changes are counted; what you dismissed is not news', async () => {
  await withClockApp(async (a) => {
    await a.refresh();
    a.state.t = T0 + 2 * HOUR;
    await a.refresh();
    const rows = (await a.rows('ai-tech')).filter((r) => r.assessment.status !== 'irrelevant' && r.assessment.status !== 'corroborated');
    assert.ok(rows.length >= 2, 'the fixture yields at least two assessable repositories');
    const [up, down] = rows;
    // Rewrite the baseline so that one item looks weaker before and another stronger before.
    const db = JSON.parse(fs.readFileSync(a.dbFile, 'utf8'));
    db.settings.baseline.entries[up.id] = { s: 'irrelevant', v: null };
    db.settings.baseline.entries[down.id] = { s: 'corroborated', v: 90 };
    fs.writeFileSync(a.dbFile, JSON.stringify(db));
    await a.mark(up.id, 'watch');
    let o = await a.overview();
    assert.equal(o.delta.categories['ai-tech'].upgraded, 1);
    assert.equal(o.delta.categories['ai-tech'].downgraded, 1);
    assert.equal(o.delta.categories['ai-tech'].watchedChanged, 1, 'the watched item changed status');
    assert.equal(o.delta.total.upgraded, 1);
    const upRow = (await a.rows('ai-tech')).find((r) => r.id === up.id);
    assert.deepEqual([upRow.diff.direction, upRow.diff.evidenceChanged], ['up', true]);
    await a.mark(down.id, 'dismissed');
    o = await a.overview();
    assert.equal(o.delta.categories['ai-tech'].downgraded, 0, 'a dismissed item is excluded from the counters');
  });
});

test('failed sources in the last refresh are reported, so a quiet strip is not mistaken for a quiet world', async () => {
  await withClockApp(async (a) => {
    await a.refresh();
    const db = JSON.parse(fs.readFileSync(a.dbFile, 'utf8'));
    db.settings.lastRefresh.report = [{ collectorId: 'x', status: 'isolated_failure' }, { collectorId: 'y', status: 'budget_exhausted' }, { collectorId: 'z', status: 'ok' }, { collectorId: 'w', status: 'disabled_by_user' }];
    fs.writeFileSync(a.dbFile, JSON.stringify(db));
    assert.equal((await a.overview()).delta.failedSources, 2, 'switched-off sources are your choice, not failures');
  });
});

test('history appears only once there are two days of readings, and never invents the missing one', async () => {
  await withClockApp(async (a) => {
    await a.refresh();
    assert.ok((await a.rows('ai-tech')).every((r) => r.series === null), 'one reading is not a line');
    a.state.t = T0 + DAY;
    a.state.repos = a.state.repos.map(([n, s]) => [n, s + 50]);
    await a.refresh();
    const r0 = byTitle(await a.rows('ai-tech'), 'o/r0');
    assert.equal(r0.series.metric, 'github.stars');
    assert.deepEqual(r0.series.points, [{ date: '2026-12-25', value: 100 }, { date: '2026-12-26', value: 150 }]);
    const t = (await a.rows('market-trend'))[0];
    assert.equal(t.series.points.length, 4);
    assert.equal(t.series.baseline, 2100);
  });
});
