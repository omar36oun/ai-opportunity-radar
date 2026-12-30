'use strict';
/**
 * Contract tests for the ten radar collectors and the runner.
 *
 * No test touches the network: a fake `fetch` answers each URL with a small
 * synthetic response that has the same shape as the live API (shapes verified
 * on 2026-12-25 and recorded in docs/DATA_SOURCES.md). What is checked:
 *   - every collector turns its response into valid, sanitised signals;
 *   - budgets stop requests before a source's own limit would;
 *   - optional API keys go only to their own host and never appear in output;
 *   - one failing source never affects the others;
 *   - policy (commercial mode, user opt-out) is applied before any request.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRadarRunner } = require('../src/radar/runner');
const { createBudgets } = require('../src/radar/budget');

const NOW = Date.parse('2026-12-25T12:00:00Z');
const DAY = 86400000;

// ---------------------------------------------------------------- fixtures --
const REPO = {
  full_name: 'acme/agent-kit', fork: false, private: false, html_url: 'https://github.com/acme/agent-kit',
  description: 'Build agents <script>alert(1)</script> fast', stargazers_count: 900, forks_count: 40, open_issues_count: 7,
  created_at: '2026-12-20T10:00:00Z', pushed_at: '2026-12-24T10:00:00Z', language: 'TypeScript', topics: [],
  license: { spdx_id: 'MIT' }, archived: false
};
const ISSUE = {
  title: 'Support offline mode', number: 12, html_url: 'https://github.com/acme/app/issues/12',
  repository_url: 'https://api.github.com/repos/acme/app', reactions: { total_count: 250 }, comments: 31,
  labels: [{ name: 'enhancement' }], created_at: '2026-10-01T00:00:00Z', updated_at: '2026-12-20T00:00:00Z', state: 'open'
};
const HF_MODEL = { id: 'lab/tiny-llm', likes: 120, downloads: 5000, trendingScore: 77, tags: ['text-generation', 'region:us', 'en'], pipeline_tag: 'text-generation', createdAt: '2026-12-10T00:00:00Z', lastModified: '2026-12-24T00:00:00Z' };
const HF_SPACE = { id: 'lab/demo-space', likes: 30, trendingScore: 12, sdk: 'gradio', tags: ['gradio'], createdAt: '2026-12-11T00:00:00Z' };
const NPM_OBJ = { package: { name: 'agent-sdk', description: 'SDK for agents', version: '1.2.3', date: '2026-12-22T00:00:00Z', keywords: ['agent'], license: 'MIT', links: { npm: 'https://www.npmjs.com/package/agent-sdk', repository: 'git+https://github.com/acme/agent-kit.git' } }, downloads: { weekly: 14000, monthly: 40000 }, dependents: '12' };
const HN_SHOW = { objectID: '9001', title: 'Show HN: Agent Kit', url: 'https://github.com/acme/agent-kit', points: 120, num_comments: 40, created_at: '2026-12-21T09:00:00Z', story_text: null };
const HN_ASK = { objectID: '9002', title: 'Ask HN: Is there a tool for invoicing freelancers?', points: 25, num_comments: 18, created_at: '2026-11-01T09:00:00Z', story_text: '<p>I keep doing this by hand.</p>' };
const HN_COMMENT = { objectID: '9003', comment_text: 'I wish there was a simple way to <i>sync</i> contracts', story_title: 'Some thread', created_at: '2026-12-01T09:00:00Z' };
const LOBSTER = { short_id: 'abc123', short_id_url: 'https://lobste.rs/s/abc123', comments_url: 'https://lobste.rs/s/abc123/x', title: 'A new agent runtime', url: 'https://github.com/acme/agent-kit', score: 31, comment_count: 9, tags: ['ai'], created_at: '2026-12-22T00:00:00.000-06:00', description_plain: '' };
const PH_FEED = '<feed><entry><title>Agently &amp; Co</title><link rel="alternate" type="text/html" href="https://www.producthunt.com/products/agently"/><published>2026-12-24T08:00:00-08:00</published><content type="html">&lt;p&gt;Automate boring work&lt;/p&gt;&lt;p&gt;&lt;a href="x"&gt;Discussion&lt;/a&gt;&lt;/p&gt;</content></entry></feed>';
const SE_QUESTION = { question_id: 77, title: 'Is there an app that does X &amp; Y?', link: 'https://softwarerecs.stackexchange.com/questions/77', score: 14, view_count: 3000, answer_count: 0, is_answered: false, tags: ['recommendation'], creation_date: 1790000000, content_license: 'CC BY-SA 4.0' };
// 35 daily points: the last week is clearly higher than the three weeks before it.
const WIKI_ITEMS = Array.from({ length: 35 }, function (_, i) {
  const d = new Date(NOW - (37 - i) * DAY).toISOString().slice(0, 10).replace(/-/g, '');
  return { timestamp: d + '00', views: i >= 28 ? 300 : 100 };
});

/** Router: maps a URL to a response, records every request. */
function makeFetch(overrides) {
  const calls = [];
  const routes = [
    [/api\.github\.com\/search\/repositories/, { items: [REPO, { full_name: 'x/fork', fork: true }] }],
    [/api\.github\.com\/search\/issues/, { items: [ISSUE, { title: 'a PR', pull_request: {}, reactions: { total_count: 1 } }] }],
    [/huggingface\.co\/api\/models/, [HF_MODEL, { id: 'p/private', private: true }]],
    [/huggingface\.co\/api\/spaces/, [HF_SPACE]],
    [/registry\.npmjs\.org/, { objects: [NPM_OBJ] }],
    [/hn\.algolia\.com.*tags=show_hn/, { hits: [HN_SHOW] }],
    [/hn\.algolia\.com.*tags=ask_hn/, { hits: [HN_ASK] }],
    [/hn\.algolia\.com.*tags=comment/, { hits: [HN_COMMENT] }],
    [/lobste\.rs/, [LOBSTER, Object.assign({}, LOBSTER, { short_id: 'low', score: 2 })]],
    [/producthunt\.com\/feed/, PH_FEED],
    [/api\.stackexchange\.com/, { items: [SE_QUESTION], quota_remaining: 250 }],
    [/wikimedia\.org/, { items: WIKI_ITEMS }],
    // The feed sources (see test/feed-collectors.test.js for what they return): empty here, so these tests stay about the older ones.
    [/huggingface\.co\/api\/daily_papers/, []],
    [/dev\.to\/api/, []],
    [/techcrunch\.com\/feed|theverge\.com\/rss|arstechnica\.com\/feed|huggingface\.co\/blog\/feed|geektime\.co\.il\/feed|techtime\.news\/feed|globes\.co\.il/, '<rss version="2.0"><channel></channel></rss>']
  ];
  async function fetch(url, opts) {
    calls.push({ url: String(url), headers: (opts && opts.headers) || {} });
    const hit = (overrides || []).concat(routes).find(function (r) { return r[0].test(url); });
    if (!hit) return { status: 404, headers: {}, body: '{}' };
    if (typeof hit[1] === 'function') return hit[1](url);
    return { status: 200, headers: {}, body: typeof hit[1] === 'string' ? hit[1] : JSON.stringify(hit[1]) };
  }
  return { fetch: fetch, calls: calls };
}

function newRunner(extra) {
  const f = makeFetch(extra && extra.routes);
  const clock = { t: NOW };
  const runner = createRadarRunner({ fetch: f.fetch, env: (extra && extra.env) || {}, now: function () { return clock.t; }, cacheMs: 0 });
  return { runner: runner, calls: f.calls, clock: clock };
}
const byCollector = function (signals, id) { return signals.filter(function (s) { return s.collectorId === id; }); };
const reportOf = function (report, id) { return report.find(function (r) { return r.collectorId === id; }); };

// ------------------------------------------------------------------- tests --
test('every collector turns a live-shaped response into valid signals', async function () {
  const { runner } = newRunner();
  const { signals, report } = await runner.run({ force: true });
  const expected = { 'github-new-repos': 2, 'github-issue-demand': 1, 'huggingface-trending': 2, 'npm-ai-packages': 1, 'hacker-news-show': 1, 'hacker-news-asks': 2, 'lobsters-hottest': 1, 'producthunt-feed': 1, 'stackexchange-unmet': 2, 'wikipedia-pageviews': 16 };
  Object.keys(expected).forEach(function (id) {
    assert.equal(reportOf(report, id).status, 'ok', id + ' should succeed: ' + JSON.stringify(reportOf(report, id)));
  });
  // github-new-repos fetches two windows, so the same repository can appear twice; the entity step merges them.
  assert.equal(byCollector(signals, 'github-new-repos').length, expected['github-new-repos']);
  assert.equal(byCollector(signals, 'huggingface-trending').length, 2);
  assert.equal(byCollector(signals, 'wikipedia-pageviews').length, 16);
  signals.forEach(function (s) {
    assert.ok(s.title && s.family && s.collectorId, 'signal needs title, family and collector');
    assert.ok(['ai-tech', 'business', 'market-trend', 'product'].includes(s.category));
    assert.ok(s.url === null || /^https?:\/\//.test(s.url));
    assert.ok(!/[<>]/.test(s.title + s.text), 'markup must be stripped: ' + s.title);
    Object.values(s.metrics).forEach(function (v) { assert.ok(Number.isFinite(v)); });
    assert.ok(s.identity.length <= 6);
    assert.equal(typeof s.retrievedAt, 'string');
  });
});

test('signals carry typed identity keys that let different sources merge', async function () {
  const { runner } = newRunner();
  const { signals } = await runner.run({ force: true });
  const gh = byCollector(signals, 'github-new-repos')[0];
  const hn = byCollector(signals, 'hacker-news-show')[0];
  const lob = byCollector(signals, 'lobsters-hottest')[0];
  const npm = byCollector(signals, 'npm-ai-packages')[0];
  [hn, lob, npm].forEach(function (s) { assert.ok(s.identity.includes('github:acme/agent-kit'), s.collectorId + ' must point at the repository'); });
  assert.ok(gh.identity.includes('github:acme/agent-kit'));
  assert.equal(new Set([gh.family, hn.family, lob.family, npm.family]).size, 4, 'four independent source families');
});

test('unknown stays unknown: a source without a date produces observedAt null, not today', async function () {
  const noDate = Object.assign({}, HN_SHOW, { created_at: undefined });
  const { runner } = newRunner({ routes: [[/hn\.algolia\.com.*tags=show_hn/, { hits: [noDate] }]] });
  const { signals } = await runner.run({ force: true });
  assert.equal(byCollector(signals, 'hacker-news-show')[0].observedAt, null);
});

test('forks, private repositories and pull requests are not reported as signals', async function () {
  const { runner } = newRunner();
  const { signals } = await runner.run({ force: true });
  assert.ok(!signals.some(function (s) { return /x\/fork|p\/private|a PR/.test(s.title); }));
});

test('Wikipedia growth is computed from the weekly sums and kept as a recomputable fact', async function () {
  const { runner } = newRunner();
  const { signals } = await runner.run({ force: true });
  const s = byCollector(signals, 'wikipedia-pageviews')[0];
  assert.deepEqual(s.facts.weekly, [700, 700, 700, 2100]);
  assert.ok(Math.abs(s.metrics.weeklyGrowth - 2) < 1e-9);
});

test('npm growth compares the latest week with the 30-day average week', async function () {
  const { runner } = newRunner();
  const { signals } = await runner.run({ force: true });
  const s = byCollector(signals, 'npm-ai-packages')[0];
  assert.ok(Math.abs(s.metrics.weeklyGrowth - (14000 * 30 / (7 * 40000) - 1)) < 1e-9);
});

test('a failing source is isolated and reported; the others still deliver', async function () {
  const { runner } = newRunner({ routes: [[/lobste\.rs/, function () { return { status: 500, headers: {}, body: 'boom' }; }]] });
  const { signals, report } = await runner.run({ force: true });
  assert.equal(reportOf(report, 'lobsters-hottest').status, 'isolated_failure');
  assert.match(reportOf(report, 'lobsters-hottest').error, /HTTP 500/);
  assert.equal(reportOf(report, 'hacker-news-show').status, 'ok');
  assert.ok(signals.length > 0);
});

test('a source that answers with invalid JSON is reported, never half-parsed', async function () {
  const { runner } = newRunner({ routes: [[/registry\.npmjs\.org/, function () { return { status: 200, headers: {}, body: '<html>' }; }]] });
  const { report } = await runner.run({ force: true });
  assert.equal(reportOf(report, 'npm-ai-packages').status, 'isolated_failure');
  assert.match(reportOf(report, 'npm-ai-packages').error, /Invalid JSON/);
});

test('a failing Hugging Face Spaces call keeps the models and records a warning', async function () {
  const { runner } = newRunner({ routes: [[/huggingface\.co\/api\/spaces/, function () { return { status: 503, headers: {}, body: '' }; }]] });
  const { report } = await runner.run({ force: true });
  const r = reportOf(report, 'huggingface-trending');
  assert.equal(r.status, 'ok');
  assert.equal(r.count, 1);
  assert.match(r.warnings.join(' '), /spaces/);
});

test('GitHub anonymous search never exceeds 10 requests per minute (fake clock)', async function () {
  const { runner, calls, clock } = newRunner();
  const githubCalls = function () { return calls.filter(function (c) { return /api\.github\.com/.test(c.url); }).length; };
  let blockedSeen = false;
  for (let i = 0; i < 6; i++) {            // 3 requests per refresh -> 18 attempts within one minute
    const { report } = await runner.run({ force: true });
    if (reportOf(report, 'github-new-repos').status === 'budget_exhausted' || reportOf(report, 'github-issue-demand').status === 'budget_exhausted') blockedSeen = true;
    clock.t += 1000;
  }
  assert.ok(githubCalls() <= 10, 'made ' + githubCalls() + ' GitHub calls in one minute');
  assert.ok(blockedSeen, 'the budget must have reported exhaustion');
  clock.t += 61000;
  const after = await runner.run({ force: true });
  assert.equal(reportOf(after.report, 'github-issue-demand').status, 'ok', 'budget recovers after the window');
});

test('a rate-limit header of zero stops further requests until the reset time', async function () {
  const reset = Math.floor((NOW + 30000) / 1000);
  const limited = function () { return { status: 200, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) }, body: JSON.stringify({ items: [] }) }; };
  const { runner, calls, clock } = newRunner({ routes: [[/api\.github\.com\/search\/issues/, limited]] });
  await runner.run({ force: true });
  const before = calls.filter(function (c) { return /search\/issues/.test(c.url); }).length;
  await runner.run({ force: true });
  assert.equal(calls.filter(function (c) { return /search\/issues/.test(c.url); }).length, before, 'no new request while blocked');
  clock.t += 31000;
  await runner.run({ force: true });
  assert.equal(calls.filter(function (c) { return /search\/issues/.test(c.url); }).length, before + 1);
});

test('optional keys are sent only to their own host and never appear in any output', async function () {
  const env = { GITHUB_TOKEN: 'ghp_SECRET_TOKEN_VALUE', STACKEXCHANGE_KEY: 'SE_SECRET_KEY_VALUE' };
  const { runner, calls } = newRunner({ env: env });
  const result = await runner.run({ force: true });
  const text = JSON.stringify(result);
  assert.ok(!text.includes('SECRET'), 'no key may appear in signals or report');
  calls.forEach(function (c) {
    const sentAuth = /SECRET/.test(JSON.stringify(c.headers));
    assert.equal(sentAuth, /api\.github\.com/.test(c.url), 'token header only for api.github.com: ' + c.url);
    const inUrl = /SECRET/.test(c.url);
    assert.equal(inUrl, /api\.stackexchange\.com/.test(c.url), 'key in URL only for api.stackexchange.com: ' + c.url);
  });
});

test('an error message never contains the request URL (a key could be inside it)', async function () {
  const env = { STACKEXCHANGE_KEY: 'SE_SECRET_KEY_VALUE' };
  const { runner } = newRunner({ env: env, routes: [[/api\.stackexchange\.com/, function () { return { status: 502, headers: {}, body: '' }; }]] });
  const { report } = await runner.run({ force: true });
  const r = reportOf(report, 'stackexchange-unmet');
  assert.equal(r.status, 'isolated_failure');
  assert.ok(!JSON.stringify(r).includes('SECRET'));
  assert.ok(!/https?:\/\//.test(r.error));
});

test('Stack Exchange backoff is honoured: the second site is not queried while blocked', async function () {
  const { runner, calls } = newRunner({ routes: [[/api\.stackexchange\.com/, { items: [SE_QUESTION], backoff: 30 }]] });
  await runner.run({ force: true });
  const n = calls.filter(function (c) { return /stackexchange/.test(c.url); }).length;
  assert.ok(n >= 1);
  await runner.run({ force: true });
  assert.equal(calls.filter(function (c) { return /stackexchange/.test(c.url); }).length, n, 'blocked until backoff ends');
});

test('commercial mode excludes every unverified source and makes no request for it', async function () {
  const { runner, calls } = newRunner({ env: { RADAR_COMMERCIAL_MODE: '1' } });
  const { report, signals } = await runner.run({ force: true });
  assert.equal(signals.length, 0);
  assert.equal(calls.length, 0, 'excluded sources must not be contacted');
  report.forEach(function (r) { assert.equal(r.status, 'excluded_commercial_mode', r.collectorId); });
});

test('a collector the user switched off is skipped without any request', async function () {
  const { runner, calls } = newRunner();
  const { report } = await runner.run({ force: true, settings: { disabledCollectors: ['wikipedia-pageviews', 'lobsters-hottest'] } });
  assert.equal(reportOf(report, 'wikipedia-pageviews').status, 'disabled_by_user');
  assert.ok(!calls.some(function (c) { return /wikimedia|lobste/.test(c.url); }));
});

test('results are cached between refreshes unless a refresh is forced', async function () {
  const f = makeFetch();
  const clock = { t: NOW };
  const runner = createRadarRunner({ fetch: f.fetch, env: {}, now: function () { return clock.t; }, cacheMs: 600000 });
  await runner.run({});
  const first = f.calls.length;
  const second = await runner.run({});
  assert.equal(f.calls.length, first, 'second call served from cache');
  assert.ok(second.report.every(function (r) { return r.status === 'cached'; }));
  await runner.run({ force: true });
  assert.ok(f.calls.length > first, 'force bypasses the cache');
});

test('when a refresh fails, the last good data is kept and reported as stale', async function () {
  const f = makeFetch();
  const clock = { t: NOW };
  let offline = false;
  const runner = createRadarRunner({
    fetch: function (url, o) { if (offline) throw new Error('offline'); return f.fetch(url, o); },
    env: {}, now: function () { return clock.t; }, cacheMs: 1
  });
  const good = await runner.run({ force: true });
  clock.t += 60000;
  offline = true;
  const res = await runner.run({ force: true });
  assert.ok(res.report.every(function (r) { return r.status === 'isolated_failure' && r.usedStaleCache === true; }));
  assert.equal(res.signals.length, good.signals.length, 'the last good signals are still returned');
});

test('custom Wikipedia topics from settings replace the defaults; invalid titles are dropped, markup is stripped', async function () {
  const { runner, calls } = newRunner();
  await runner.run({ force: true, settings: { trendTopics: [{ title: 'Quantum computing', lang: 'en' }, { title: 'x', lang: 'en' }, { title: '', lang: 'en' }, { title: '<b>Bold</b>', lang: 'en' }] } });
  const wiki = calls.filter(function (c) { return /wikimedia/.test(c.url); });
  assert.equal(wiki.length, 2, 'only the two valid titles are requested');
  assert.match(wiki[0].url, /Quantum_computing/);
  assert.ok(!wiki.some(function (c) { return /%3C|<|%3E/.test(c.url); }), 'no markup may reach a request URL');
});

test('budget windows are independent per source and recover with the clock', function () {
  const clock = { t: 0 };
  const b = createBudgets({ now: function () { return clock.t; } });
  for (let i = 0; i < 6; i++) assert.equal(b.take('lobsters', false), true);
  assert.equal(b.take('lobsters', false), false, 'seventh request in a minute is refused');
  assert.equal(b.take('npm', false), true, 'another source is unaffected');
  clock.t += 60001;
  assert.equal(b.take('lobsters', false), true);
});

test('radar code reaches the network only through the SSRF-safe client', function () {
  const dir = path.join(__dirname, '..', 'src', 'radar');
  const files = fs.readdirSync(dir).filter(function (f) { return f.endsWith('.js'); })
    .concat(fs.readdirSync(path.join(dir, 'collectors')).map(function (f) { return 'collectors/' + f; }));
  files.forEach(function (f) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.ok(!/require\(['"](node:)?https?['"]\)/.test(src), f + ' must not use http/https directly');
    assert.ok(!/\bglobalThis\.fetch\b|[^.\w]fetch\(/.test(src.replace(/opts\.fetch|doFetch\(/g, '')), f + ' must not call fetch directly');
    // Code that handles credentials or raw responses must not log. api.js never sees a key and logs
    // only unexpected server-side failures (the response to the client stays generic).
    if (f !== 'api.js') assert.ok(!/console\.(log|info|warn|error)\(/.test(src), f + ' must not log (keys could leak)');
  });
});

test('every radar collector in the registry has an implementation', function () {
  const { IMPLEMENTATIONS } = require('../src/radar/runner');
  const registry = require('../src/collectors/registry');
  registry.COLLECTORS.filter(function (c) { return c.pipeline === 'radar'; }).forEach(function (c) {
    assert.ok(IMPLEMENTATIONS.some(function (i) { return i.id === c.id; }), c.id + ' is registered but not implemented');
    assert.ok(c.license && c.license.commercialUse, c.id + ' must document its commercial-use status');
    assert.ok(c.verifiedOn, c.id + ' must record when it was verified');
  });
  assert.equal(IMPLEMENTATIONS.length, registry.COLLECTORS.filter(function (c) { return c.pipeline === 'radar'; }).length, 'one implementation per registered radar source, no more');
});
