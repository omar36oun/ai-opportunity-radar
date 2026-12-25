'use strict';
/**
 * HTTP API for the radar pipeline (AI & tech, business, market trends).
 *
 *   GET  /api/v2/radar/overview            counts per category and status, last refresh report, budgets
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
const { DEFAULT_TOPICS, LANGS, MAX_TOPICS, cleanTopics } = require('./topics');

const RADAR_CATEGORIES = Object.freeze(['ai-tech', 'business', 'market-trend']);
const SETTING_KEYS = Object.freeze(['trendTopics', 'disabledCollectors', 'refreshOnStart']);

function radarCollectorIds() {
  return registry.COLLECTORS.filter(function (c) { return c.pipeline === 'radar'; }).map(function (c) { return c.id; });
}

/** Spreadsheet programs run cells that start with these characters as formulas. */
function csvCell(value) {
  let s = String(value == null ? '' : value);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function createRadarApi(deps) {
  const dbFile = deps.dbFile;
  const now = deps.now;
  const runner = deps.runner || null;   // null = radar collection is switched off (tests, offline)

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

  function presentRow(e, ctx, withEvidence) {
    const a = scoring.assess(e, now(), ctx);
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
      sources: e.signals.map(function (s) { return { source: s.source, family: s.family, url: s.url, observedAt: s.observedAt, retrievedAt: s.retrievedAt, kind: s.kind }; }),
      highlights: highlights(e), trend: trendOf(e), user: e.user, assessment: a
    };
  }

  /**
   * Assessed radar entities, filtered and ranked.
   * Query: category, status, state (user state, or "saved" for watch/emerging/validated), q (text).
   */
  function rows(query) {
    const q = query || {};
    const entities = readFull(dbFile).opportunities;
    const ctx = scoring.buildContext(entities, now());
    const text = typeof q.q === 'string' ? q.q.toLowerCase().slice(0, 80) : '';
    let out = entities.filter(function (e) {
      if (q.category && e.category !== q.category) return false;
      if (q.state === 'saved') { if (!['watch', 'emerging', 'validated'].includes(e.user && e.user.state)) return false; }
      else if (q.state && (e.user && e.user.state) !== q.state) return false;
      if (!q.state && e.user && e.user.state === 'dismissed' && !q.includeDismissed) return false;
      if (text && !(e.title + ' ' + e.summary + ' ' + e.tags.join(' ')).toLowerCase().includes(text)) return false;
      return true;
    }).map(function (e) { return presentRow(e, ctx, false); });
    if (q.status) out = out.filter(function (r) { return r.assessment.status === q.status; });
    out.sort(function (a, b) {
      const x = a.assessment.rankScore === null ? -1 : a.assessment.rankScore;
      const y = b.assessment.rankScore === null ? -1 : b.assessment.rankScore;
      return y - x || (a.lastSeen < b.lastSeen ? 1 : -1) || (a.id < b.id ? -1 : 1);
    });
    return out;
  }

  function detail(id) {
    const entities = readFull(dbFile).opportunities;
    const e = entities.find(function (x) { return x.id === id; });
    if (!e) return null;
    const row = presentRow(e, scoring.buildContext(entities, now()), true);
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
    const merged = resolveEntities(full.opportunities, result.signals, nowMs);
    full.opportunities = merged.entities;
    const byCategory = {};
    RADAR_CATEGORIES.forEach(function (c) { byCategory[c] = merged.entities.filter(function (e) { return e.category === c; }).length; });
    const summary = { ran: true, added: merged.added, updated: merged.updated, dropped: merged.dropped, total: merged.entities.length, byCategory: byCategory, report: result.report };
    full.settings = Object.assign({}, full.settings, { lastRefresh: { at: new Date(nowMs).toISOString(), added: merged.added, updated: merged.updated, dropped: merged.dropped, total: merged.entities.length, byCategory: byCategory, report: result.report } });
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
    const counts = {};
    RADAR_CATEGORIES.forEach(function (c) { counts[c] = { total: 0 }; });
    full.opportunities.forEach(function (e) {
      const a = scoring.assess(e, now(), ctx);
      const bucket = counts[e.category];
      if (!bucket) return;
      bucket.total++;
      bucket[a.status] = (bucket[a.status] || 0) + 1;
    });
    res.json({
      ok: true,
      enabled: Boolean(runner),
      refreshing: Boolean(deps.isRefreshing && deps.isRefreshing()),
      counts: counts,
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

module.exports = { createRadarApi, csvCell, RADAR_CATEGORIES };
