'use strict';
/**
 * Radar collector runner: runs every enabled radar collector in parallel and
 * returns their signals plus an honest per-collector report.
 *
 * - Policy first: disabled-by-default, commercial mode and user opt-outs are
 *   applied before any request is made (a skipped source makes no request).
 * - Isolation: one collector failing, timing out or running out of budget never
 *   affects the others; the report says exactly what happened to each.
 * - Cache: results are reused for CACHE_MS so repeated clicks do not hammer
 *   sources whose limits are small (GitHub search allows 10 requests a minute).
 */
const registry = require('../collectors/registry');
const { createHttp } = require('./http');

const CACHE_MS = 10 * 60 * 1000;
const COLLECTOR_TIMEOUT_MS = 30000;

/** Collector implementations, matched to the registry by id. */
const IMPLEMENTATIONS = [
  require('./collectors/github'),
  require('./collectors/huggingface'),
  require('./collectors/npm'),
  require('./collectors/hackernews'),
  require('./collectors/lobsters'),
  require('./collectors/producthunt'),
  require('./collectors/stackexchange'),
  require('./collectors/feeds'),
  require('./collectors/wikipedia')
].reduce(function (all, mod) { return all.concat(mod.collectors); }, []);

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise(function (resolve, reject) {
    timer = setTimeout(function () { reject(new Error('Timed out after ' + ms / 1000 + ' s')); }, ms);
  });
  return Promise.race([promise, timeout]).finally(function () { clearTimeout(timer); });
}

/**
 * @param {{fetch?:Function, env?:object, now?:Function, cacheMs?:number}} [options]
 *   fetch  replacement for the SSRF-safe client (tests)
 *   env    environment holding policy switches and optional keys
 *   now    clock (ms), injectable for tests
 */
function createRadarRunner(options) {
  const opts = options || {};
  const env = opts.env || process.env;
  const now = opts.now || Date.now;
  const cacheMs = opts.cacheMs === undefined ? CACHE_MS : opts.cacheMs;
  const http = createHttp({ fetch: opts.fetch, env: env, now: now });
  const cache = new Map();   // collector id -> { at, signals }
  let lastReport = [];

  async function runOne(impl, meta, settings, force) {
    const started = Date.now();
    const cached = cache.get(meta.id);
    if (!force && cached && now() - cached.at < cacheMs) {
      return { signals: cached.signals, report: { collectorId: meta.id, adapter: meta.sourceLabel, status: 'cached', count: cached.signals.length, ageSeconds: Math.round((now() - cached.at) / 1000), warnings: [] } };
    }
    const warnings = [];
    try {
      const ctx = { http: http, meta: meta, now: now, env: env, settings: settings, warn: function (m) { warnings.push(String(m).slice(0, 200)); } };
      const signals = await withTimeout(impl.collect(ctx), COLLECTOR_TIMEOUT_MS);
      const clean = (signals || []).filter(Boolean);
      cache.set(meta.id, { at: now(), signals: clean });
      return { signals: clean, report: { collectorId: meta.id, adapter: meta.sourceLabel, status: 'ok', count: clean.length, latencyMs: Date.now() - started, warnings: warnings } };
    } catch (err) {
      const budget = err && err.code === 'budget_exhausted';
      return {
        signals: cached ? cached.signals : [], // keep the last good data rather than showing nothing
        report: {
          collectorId: meta.id, adapter: meta.sourceLabel,
          status: budget ? 'budget_exhausted' : 'isolated_failure',
          error: String(err && err.message || err).slice(0, 200),
          count: cached ? cached.signals.length : 0, usedStaleCache: Boolean(cached), latencyMs: Date.now() - started, warnings: warnings
        }
      };
    }
  }

  /**
   * @param {{settings?:object, force?:boolean}} [run]
   * @returns {Promise<{signals:object[], report:object[]}>}
   */
  async function run(runOptions) {
    const r = runOptions || {};
    const settings = r.settings || {};
    const disabledByUser = new Set(settings.disabledCollectors || []);
    const jobs = [];
    const report = [];
    registry.COLLECTORS.filter(function (c) { return c.pipeline === 'radar'; }).forEach(function (meta) {
      const impl = IMPLEMENTATIONS.find(function (i) { return i.id === meta.id; });
      const policy = registry.collectorPolicy(meta, env);
      if (!impl) report.push({ collectorId: meta.id, adapter: meta.sourceLabel, status: 'not_implemented', count: 0, warnings: [] });
      else if (!policy.enabled) report.push({ collectorId: meta.id, adapter: meta.sourceLabel, status: policy.status, reason: policy.reason, count: 0, warnings: [] });
      else if (disabledByUser.has(meta.id)) report.push({ collectorId: meta.id, adapter: meta.sourceLabel, status: 'disabled_by_user', count: 0, warnings: [] });
      else jobs.push(runOne(impl, meta, settings, Boolean(r.force)));
    });
    const done = await Promise.all(jobs);
    const signals = [];
    done.forEach(function (d) { signals.push.apply(signals, d.signals); report.push(d.report); });
    lastReport = report;
    return { signals: signals, report: report };
  }

  return { run: run, lastReport: function () { return lastReport; }, budgets: http.budgets };
}

module.exports = { createRadarRunner, IMPLEMENTATIONS, CACHE_MS };
