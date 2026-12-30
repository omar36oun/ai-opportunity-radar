'use strict';
/**
 * HTTP API for the radar pipeline (AI & tech, business, market trends).
 *
 *   GET  /api/v2/radar/overview            counts per category and status, "what changed" counters, last refresh report, budgets
 *   GET  /api/v2/settings                  tracked topics, switched-off collectors, refresh-on-start
 *   PUT  /api/v2/settings                  validated update of the same
 *   POST /api/v2/opportunities/:id/state   the user's own state (watch / emerging / validated / dismissed + note)
 *   GET  /api/v2/export?format=json|csv|md  export, optionally one category or only saved items
 *
 * It also owns the two functions the app's refresh uses: `applyRadar` (merge signals into the
 * stored entities) and `rows` (list/filter/rank assessed radar entities). Everything that touches
 * the database is synchronous read-modify-write, so a slow network call can never overwrite
 * something the user saved while it was running.
 */
const express = require('express');
const registry = require('../collectors/registry');
const scoring = require('../scoring/registry');
const { measuresOf } = require('../scoring/radar-measures');
const { LABELS } = require('../scoring/derive-radar');
const { readFull, writeAtomic } = require('../db/store');
const { resolveEntities, cleanUserState } = require('./entities');
const quality = require('../quality');
const { DEFAULT_TOPICS, LANGS, MAX_TOPICS, cleanTopics } = require('./topics');

const RADAR_CATEGORIES = Object.freeze(['ai-tech', 'business', 'market-trend']);
const SETTING_KEYS = Object.freeze(['trendTopics', 'disabledCollectors', 'refreshOnStart']);

// Display thresholds only. They decide when the screen shows its "high score, thin evidence" warning;
// they never change a score, a status or a ranking.
const HIGH_SCORE = 75;
const LOW_COVERAGE = 0.5;
// "What changed" compares against a baseline: the radar as it stood before the latest refresh session.
// A new session starts when the previous refresh is older than this, so pressing "Update all" twice in a
// row does not erase the changes the first press revealed.
const BASELINE_MIN_AGE_MS = 30 * 60 * 1000;
const SCORE_MOVE = 5;   // a score that moved by at least this many points counts as a change
// Lower is stronger. Used only to tell an upgrade from a downgrade.
const STATUS_RANK = Object.freeze({ corroborated: 0, early_signal: 1, no_signal: 2, insufficient_evidence: 3, irrelevant: 4 });
const SAVED_STATES = Object.freeze(['watch', 'emerging', 'validated']);

// The one number whose history is worth drawing for each kind of entity, in order of preference.
// Keys are "<source family>.<metric>", exactly as the entity trail stores them.
const PRIMARY_METRICS = Object.freeze({
  repo: ['github.stars'], model: ['huggingface.likes'], space: ['huggingface.likes'], package: ['npm.weeklyDownloads'],
  'pain-point': ['github.reactions', 'stackexchange.votes', 'hacker-news.points'], story: ['hacker-news.points', 'lobsters.score']
});
const METRIC_LABELS = Object.freeze({
  'github.stars': 'GitHub stars', 'huggingface.likes': 'Hugging Face likes', 'npm.weeklyDownloads': 'npm weekly downloads',
  'github.reactions': 'GitHub issue reactions', 'stackexchange.votes': 'Stack Exchange votes', 'hacker-news.points': 'Hacker News points',
  'lobsters.score': 'Lobsters score', 'wikipedia.weeklyViews': 'Wikipedia weekly pageviews'
});
const DAY_MS = 86400000;

function radarCollectorIds() {
  return registry.COLLECTORS.filter(function (c) { return c.pipeline === 'radar'; }).map(function (c) { return c.id; });
}

/** Spreadsheet programs run cells that start with these characters as formulas. */
function csvCell(value) {
  let s = String(value == null ? '' : value);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

/**
 * Honesty flags for the screen. A high number on thin evidence is the exact mistake this radar exists
 * to prevent, so it is flagged. A partial score counts: it is what the card shows when there is no score.
 */
function flagsOf(a) {
  const shown = typeof a.score === 'number' ? a.score : a.partialScore;
  const high = typeof shown === 'number' && shown >= HIGH_SCORE;
  return { highScoreLowCoverage: high && typeof a.coverage === 'number' && a.coverage < LOW_COVERAGE };
}

/**
 * The history worth drawing for an entity: the daily trail of its primary metric, or the four weekly
 * pageview sums of a tracked topic. Needs at least two dated points; with fewer there is nothing honest
 * to draw, so the answer is null and the screen says so instead of inventing a line.
 * @returns {{metric:string,label:string,points:{date:string|null,value:number}[],baseline?:number}|null}
 */
function seriesOf(e) {
  if (e.category === 'market-trend') {
    const s = e.signals.find(function (x) { return x.facts && Array.isArray(x.facts.weekly) && x.facts.weekly.length === 4 && x.facts.weekly.every(Number.isFinite); });
    if (!s) return null;
    // The four sums are consecutive weeks ending on the last day of data (observedAt).
    const end = Date.parse(s.observedAt);
    const points = s.facts.weekly.map(function (v, i) {
      return { date: Number.isFinite(end) ? new Date(end - (3 - i) * 7 * DAY_MS).toISOString().slice(0, 10) : null, value: v };
    });
    const out = { metric: 'wikipedia.weeklyViews', label: METRIC_LABELS['wikipedia.weeklyViews'], points: points };
    // A reference line is only drawn when it is a known positive number.
    if (s.metrics && Number.isFinite(s.metrics.baselineWeek) && s.metrics.baselineWeek > 0) out.baseline = Math.round(s.metrics.baselineWeek);
    return out;
  }
  const keys = PRIMARY_METRICS[e.kind] || [];
  for (let i = 0; i < keys.length; i++) {
    const points = (e.trail || []).filter(function (t) { return t && t.m && Number.isFinite(t.m[keys[i]]); }).map(function (t) { return { date: t.day, value: t.m[keys[i]] }; });
    if (points.length >= 2) return { metric: keys[i], label: METRIC_LABELS[keys[i]], points: points };
  }
  return null;
}

/**
 * What changed for one entity since the baseline. Null when there is nothing to compare with (the very
 * first run): then nothing is called new, because everything would be.
 */
function diffOf(e, a, baseline) {
  if (!baseline || !baseline.entries) return null;
  const prev = baseline.entries[e.id];
  if (!prev) return { isNew: true, previousStatus: null, evidenceChanged: false, changed: false, direction: null, scoreDelta: null, since: baseline.at };
  const cur = typeof a.score === 'number' ? a.score : a.partialScore;
  const pr = STATUS_RANK[prev.s];
  const cr = STATUS_RANK[a.status];
  const scoreDelta = typeof cur === 'number' && typeof prev.v === 'number' ? Math.round((cur - prev.v) * 10) / 10 : null;
  const evidenceChanged = prev.s !== a.status;
  return {
    isNew: false,
    previousStatus: prev.s,
    evidenceChanged: evidenceChanged,
    // "changed" = the evidence level moved, or the score moved noticeably. It is what the strip counts for watched items.
    changed: evidenceChanged || (scoreDelta !== null && Math.abs(scoreDelta) >= SCORE_MOVE),
    direction: pr === undefined || cr === undefined || pr === cr ? null : (cr < pr ? 'up' : 'down'),
    scoreDelta: scoreDelta,
    since: baseline.at
  };
}

/** Status and shown score of every entity, keyed by id: the reference the next refresh is compared with. */
function snapshotOf(entities, nowMs) {
  const ctx = scoring.buildContext(entities, nowMs);
  const entries = {};
  entities.forEach(function (e) {
    const a = scoring.assess(e, nowMs, ctx);
    entries[e.id] = { s: a.status, v: typeof a.score === 'number' ? a.score : a.partialScore };
  });
  return entries;
}

function emptyDelta() {
  return { new: 0, upgraded: 0, downgraded: 0, suspicious: 0, watchedChanged: 0 };
}

function createRadarApi(deps) {
  const dbFile = deps.dbFile;
  const now = deps.now;
  const runner = deps.runner || null;   // null = radar collection is switched off (tests, offline)
  // (entity) -> { level, excerpt }: what the source wrote about it (supplied by app.js; this file does not import the nutshell feature)
  const describe = deps.describe || function () { return { level: 'described', excerpt: null }; };

  /** Settings with defaults filled in. Stored values are re-validated on every read. */
  function settingsOf(raw) {
    const s = raw || {};
    const stored = cleanTopics(s.trendTopics);
    const known = new Set(radarCollectorIds());
    return {
      trendTopics: stored.length ? stored : DEFAULT_TOPICS.slice(),
      usingDefaultTopics: stored.length === 0,
      disabledCollectors: (Array.isArray(s.disabledCollectors) ? s.disabledCollectors : []).filter(function (id) { return known.has(id); }),
      refreshOnStart: s.refreshOnStart === true
    };
  }

  /** Highlights: the numbers a person scans first, with human labels. */
  function highlights(entity) {
    const m = measuresOf(entity, now());
    return Object.keys(m).filter(function (k) { return LABELS[k]; }).slice(0, 5).map(function (k) {
      return { key: k, label: LABELS[k], value: Math.round(m[k].value * 100) / 100 };
    });
  }

  /** The four weekly view sums of a tracked topic and its growth, for drawing a small chart. */
  function trendOf(entity) {
    const s = entity.category === 'market-trend' ? entity.signals.find(function (x) { return x.facts && Array.isArray(x.facts.weekly); }) : null;
    return s ? { weekly: s.facts.weekly, lang: s.facts.lang || 'en', growth: Number.isFinite(s.metrics.weeklyGrowth) ? s.metrics.weeklyGrowth : null } : null;
  }

  /** One plain sentence on why the radar surfaced this: what was measured and how many independent families agree. */
  function reasonFound(e, a) {
    const fams = (a.families || []).length || new Set(e.signals.map(function (s) { return s.family; })).size;
    const hl = highlights(e).slice(0, 2).map(function (h) { return h.label + ' ' + h.value; });
    return { families: fams, kind: e.kind, measured: hl };
  }

  /** The most direct link to the original page: the first signal whose link is not a search or aggregator page. */
  function sourceLinkOf(e) {
    const direct = e.signals.find(function (s) { return s.url && !/^https?:\/\/news\.google\.com\//i.test(s.url); });
    const s = direct || e.signals[0];
    const url = (s && s.url) || e.url || null;
    return url ? { url: url, source: (s && s.source) || null, direct: Boolean(direct) } : null;
  }

  function presentRow(e, ctx, withEvidence, baseline, duplicateOf) {
    const a = scoring.assess(e, now(), ctx);
    const desc = describe(e);
    const excerpt = desc.excerpt;
    const q = quality.assess(e, { category: e.category, signals: e.signals, level: desc.level, assessment: a, nowMs: now(), duplicateOf: duplicateOf || null });
    if (!withEvidence) {
      // List rows stay small: the explanations and evidence ids are fetched with the detail view.
      delete a.evidence;
      delete a.skippedEvidence;
      delete a.verifyNext;
      Object.keys(a.dimensions).forEach(function (k) {
        const d = a.dimensions[k];
        a.dimensions[k] = { label: d.label, weight: d.weight, score: d.score, missingReason: d.missingReason };
      });
    }
    return {
      id: e.id, title: e.title, category: e.category, kind: e.kind, summary: e.summary, url: e.url, tags: e.tags,
      firstSeen: e.firstSeen, lastSeen: e.lastSeen, signalCount: e.signals.length,
      quality: q, blurb: excerpt ? { text: excerpt.text, from: excerpt.from } : null, reasonFound: reasonFound(e, a),
      sourceLink: sourceLinkOf(e),
      sources: e.signals.map(function (s) { return { source: s.source, family: s.family, url: s.url, observedAt: s.observedAt, retrievedAt: s.retrievedAt, kind: s.kind }; }),
      highlights: highlights(e), trend: trendOf(e), series: seriesOf(e), flags: flagsOf(a), diff: diffOf(e, a, baseline),
      user: e.user, assessment: a
    };
  }

  /**
   * Assessed radar entities, filtered and ranked.
   * Query: category, status, state (user state, or "saved" for watch/emerging/validated), q (text).
   */
  function rows(query) {
    const q = query || {};
    const full = readFull(dbFile);
    const entities = full.opportunities;
    const baseline = full.settings && full.settings.baseline;
    const ctx = scoring.buildContext(entities, now());
    const text = typeof q.q === 'string' ? q.q.toLowerCase().slice(0, 80) : '';
    let out = entities.filter(function (e) {
      if (q.category && e.category !== q.category) return false;
      if (q.state === 'saved') { if (!['watch', 'emerging', 'validated'].includes(e.user && e.user.state)) return false; }
      else if (q.state && (e.user && e.user.state) !== q.state) return false;
      if (!q.state && e.user && e.user.state === 'dismissed' && !q.includeDismissed) return false;
      if (text && !(e.title + ' ' + e.summary + ' ' + e.tags.join(' ')).toLowerCase().includes(text)) return false;
      return true;
    });
    const dups = quality.findDuplicates(out.map(function (e) { return { id: e.id, title: e.title, url: e.url, firstSeen: e.firstSeen }; }));
    out = out.map(function (e) { return presentRow(e, ctx, false, baseline, dups.get(e.id)); });
    if (q.tier === 'main' || q.tier === 'review') out = out.filter(function (r) { return r.quality.tier === q.tier; });
    if (q.status) out = out.filter(function (r) { return r.assessment.status === q.status; });
    out.sort(function (a, b) {
      const x = a.assessment.rankScore === null ? -1 : a.assessment.rankScore;
      const y = b.assessment.rankScore === null ? -1 : b.assessment.rankScore;
      return y - x || (a.lastSeen < b.lastSeen ? 1 : -1) || (a.id < b.id ? -1 : 1);
    });
    return out;
  }

  function detail(id) {
    const full = readFull(dbFile);
    const entities = full.opportunities;
    const e = entities.find(function (x) { return x.id === id; });
    if (!e) return null;
    const row = presentRow(e, scoring.buildContext(entities, now()), true, full.settings && full.settings.baseline);
    row.signals = e.signals;
    row.trail = e.trail;
    return row;
  }

  /**
   * Merge a runner result into a database object (mutates `full`). Synchronous on purpose.
   * @returns {object} summary for the refresh response
   */
  function applyRadar(full, result) {
    const nowMs = now();
    // Remember how things stood before this refresh, so the screen can say what changed. Done before the
    // merge, and only when the previous refresh was a while ago (or there is no baseline yet).
    const previous = full.settings && full.settings.lastRefresh;
    let baseline = (full.settings && full.settings.baseline) || null;
    if (previous && full.opportunities.length && (!baseline || !(nowMs - Date.parse(previous.at) < BASELINE_MIN_AGE_MS))) {
      baseline = { at: previous.at, entries: snapshotOf(full.opportunities, nowMs) };
    }
    const merged = resolveEntities(full.opportunities, result.signals, nowMs);
    full.opportunities = merged.entities;
    const byCategory = {};
    RADAR_CATEGORIES.forEach(function (c) { byCategory[c] = merged.entities.filter(function (e) { return e.category === c; }).length; });
    const summary = { ran: true, added: merged.added, updated: merged.updated, dropped: merged.dropped, total: merged.entities.length, byCategory: byCategory, report: result.report };
    full.settings = Object.assign({}, full.settings, { lastRefresh: { at: new Date(nowMs).toISOString(), added: merged.added, updated: merged.updated, dropped: merged.dropped, total: merged.entities.length, byCategory: byCategory, report: result.report } });
    if (baseline) full.settings.baseline = baseline;
    return summary;
  }

  async function collect(force) {
    if (!runner) return null;
    const settings = settingsOf(readFull(dbFile).settings);
    try {
      return await runner.run({ force: Boolean(force), settings: { trendTopics: settings.trendTopics, disabledCollectors: settings.disabledCollectors } });
    } catch (err) {
      // Collection must never take the whole refresh down: report it and carry on with the products.
      console.error('[radar] collection failed: ' + (err && err.stack || err)); // detail stays in the server log, never in the response
      return { signals: [], report: [{ collectorId: 'radar', status: 'isolated_failure', error: 'Radar collection failed unexpectedly; see the server log.', count: 0, warnings: [] }] };
    }
  }

  // ------------------------------------------------------------- routes --
  const router = express.Router();

  router.get('/api/v2/radar/overview', function (req, res) {
    const full = readFull(dbFile);
    const ctx = scoring.buildContext(full.opportunities, now());
    const baseline = (full.settings && full.settings.baseline) || null;
    const counts = {};
    const delta = { hasBaseline: Boolean(baseline), since: baseline ? baseline.at : null, failedSources: 0, categories: {}, total: emptyDelta() };
    RADAR_CATEGORIES.forEach(function (c) { counts[c] = { total: 0 }; delta.categories[c] = emptyDelta(); });
    full.opportunities.forEach(function (e) {
      const a = scoring.assess(e, now(), ctx);
      const bucket = counts[e.category];
      if (!bucket) return;
      bucket.total++;
      bucket[a.status] = (bucket[a.status] || 0) + 1;
      if (e.user && e.user.state === 'dismissed') return;   // what you hid is not news
      const d = diffOf(e, a, baseline);
      const saved = SAVED_STATES.includes(e.user && e.user.state);
      [delta.categories[e.category], delta.total].forEach(function (c) {
        if (flagsOf(a).highScoreLowCoverage) c.suspicious++;
        if (!d) return;
        if (d.isNew) c.new++;
        if (d.direction === 'up') c.upgraded++;
        if (d.direction === 'down') c.downgraded++;
        if (saved && d.changed) c.watchedChanged++;
      });
    });
    const report = (full.settings && full.settings.lastRefresh && full.settings.lastRefresh.report) || [];
    delta.failedSources = report.filter(function (r) { return r.status === 'isolated_failure' || r.status === 'budget_exhausted'; }).length;
    res.json({
      ok: true,
      enabled: Boolean(runner),
      refreshing: Boolean(deps.isRefreshing && deps.isRefreshing()),
      counts: counts,
      delta: delta,
      saved: full.opportunities.filter(function (e) { return ['watch', 'emerging', 'validated'].includes(e.user && e.user.state); }).length,
      lastRefresh: (full.settings && full.settings.lastRefresh) || null,
      budgets: runner ? ['github-search', 'hn', 'huggingface', 'npm', 'lobsters', 'producthunt', 'stackexchange', 'wikipedia'].map(function (k) { return runner.budgets.status(k); }) : [],
      note: 'Statuses are evidence levels, not verdicts. Nothing here is a validated commercial opportunity unless you mark it so yourself.'
    });
  });

  router.get('/api/v2/settings', function (req, res) {
    const s = settingsOf(readFull(dbFile).settings);
    res.json({ ok: true, settings: s, languages: LANGS, maxTopics: MAX_TOPICS, collectors: radarCollectorIds() });
  });

  router.put('/api/v2/settings', function (req, res) {
    const b = req.body;
    if (!b || typeof b !== 'object' || Array.isArray(b)) return res.status(400).json({ ok: false, error: 'body must be a JSON object' });
    const unknown = Object.keys(b).filter(function (k) { return !SETTING_KEYS.includes(k); });
    if (unknown.length) return res.status(400).json({ ok: false, error: 'unknown setting: ' + unknown.join(', ') });
    const patch = {};
    let rejectedTopics = 0;
    if (b.trendTopics !== undefined) {
      if (!Array.isArray(b.trendTopics) || b.trendTopics.length > 200) return res.status(400).json({ ok: false, error: 'trendTopics must be an array' });
      patch.trendTopics = cleanTopics(b.trendTopics);
      rejectedTopics = b.trendTopics.length - patch.trendTopics.length;
    }
    if (b.disabledCollectors !== undefined) {
      const known = new Set(radarCollectorIds());
      if (!Array.isArray(b.disabledCollectors) || b.disabledCollectors.some(function (id) { return !known.has(id); })) {
        return res.status(400).json({ ok: false, error: 'disabledCollectors must list known radar collector ids' });
      }
      patch.disabledCollectors = Array.from(new Set(b.disabledCollectors));
    }
    if (b.refreshOnStart !== undefined) {
      if (typeof b.refreshOnStart !== 'boolean') return res.status(400).json({ ok: false, error: 'refreshOnStart must be true or false' });
      patch.refreshOnStart = b.refreshOnStart;
    }
    const full = readFull(dbFile);
    full.settings = Object.assign({}, full.settings, patch);
    writeAtomic(dbFile, full);
    res.json({ ok: true, settings: settingsOf(full.settings), rejectedTopics: rejectedTopics });
  });

  router.post('/api/v2/opportunities/:id/state', function (req, res) {
    const id = String(req.params.id || '');
    if (!/^opp-[a-f0-9]{12}$/.test(id)) return res.status(400).json({ ok: false, error: 'invalid id' });
    let state;
    try { state = cleanUserState(req.body, new Date(now()).toISOString()); }
    catch (err) { return res.status(400).json({ ok: false, error: err.message }); }
    const full = readFull(dbFile);
    const e = full.opportunities.find(function (x) { return x.id === id; });
    if (!e) return res.status(404).json({ ok: false, error: 'Opportunity not found' });
    e.user = state;
    writeAtomic(dbFile, full);
    res.json({ ok: true, id: id, user: state });
  });

  router.get('/api/v2/export', function (req, res) {
    const format = ['json', 'csv', 'md'].includes(req.query.format) ? req.query.format : 'json';
    const category = RADAR_CATEGORIES.includes(req.query.category) ? req.query.category : null;
    const list = rows({ category: category, state: req.query.saved === '1' ? 'saved' : null });
    if (format === 'json') return res.json({ ok: true, exportedAt: new Date(now()).toISOString(), count: list.length, opportunities: list });
    if (format === 'csv') {
      const head = ['id', 'category', 'kind', 'title', 'status', 'score', 'rankScore', 'confidence', 'coverage', 'methodology', 'sourceFamilies', 'userState', 'note', 'url', 'firstSeen', 'lastSeen'];
      const lines = [head.join(',')].concat(list.map(function (r) {
        const a = r.assessment;
        return [r.id, r.category, r.kind, r.title, a.status, a.score, a.rankScore, a.confidence, a.coverage, a.methodology, (a.families || []).join(' '), r.user.state, r.user.note, r.url, r.firstSeen, r.lastSeen].map(csvCell).join(',');
      }));
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="radar-export.csv"');
      return res.send('\ufeff' + lines.join('\r\n') + '\r\n');
    }
    const md = ['# AI Opportunity Radar export', '', 'Exported ' + new Date(now()).toISOString() + '. Statuses are evidence levels, not verdicts: nothing below is a validated commercial opportunity unless its user state says so.', ''];
    list.forEach(function (r) {
      const a = r.assessment;
      md.push('## ' + r.title.replace(/[\r\n]+/g, ' '), '', '- Category: ' + r.category + ' (' + r.kind + ')', '- Status: ' + a.status + (a.score === null ? '' : ', score ' + a.score + ', confidence ' + a.confidence + '%') + ', coverage ' + Math.round(a.coverage * 100) + '%',
        '- Source families: ' + ((a.families || []).join(', ') || 'none'), '- Your state: ' + r.user.state + (r.user.note ? ' (' + r.user.note.replace(/[\r\n]+/g, ' ') + ')' : ''), r.url ? '- Link: ' + r.url : '', '');
    });
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="radar-export.md"');
    return res.send(md.join('\n'));
  });

  return { router: router, rows: rows, detail: detail, applyRadar: applyRadar, collect: collect, settingsOf: settingsOf, RADAR_CATEGORIES: RADAR_CATEGORIES };
}

module.exports = { createRadarApi, csvCell, RADAR_CATEGORIES, HIGH_SCORE, LOW_COVERAGE, STATUS_RANK, METRIC_LABELS, flagsOf, seriesOf, diffOf, snapshotOf };
