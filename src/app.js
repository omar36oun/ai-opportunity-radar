'use strict';
const express = require('express');
const path = require('path');

const { ROOT, DB_FILE } = require('./config');
const { calculateProfit } = require('../shared/profit-calc');
const {
  canonicalizeUrl,
  normalizeTitle,
  extractKeywords,
  computeCrossSourceMetrics,
  deduplicateAndResolveEntities
} = require('./engine/entity-resolution');
const { evaluateSixRules } = require('./engine/scoring');
const { familyOfSource } = require('./engine/source-families');
const registry = require('./collectors/registry');
const scoring = require('./scoring/registry');
const { validateImageUrl } = require('./engine/image-validator');
const adapters = require('./adapters/index');
const enrichRouter = require('./engine/enrich');
const executionPackRouter = require('./engine/execution-pack');
const SEED_PRODUCTS = require('./data/seed-products');
const quality = require('./quality');
const { checkLinks } = require('./quality/linkcheck');
const { safeFetch } = require('./util/safe-fetch');
const { createLauncher } = require('./local-model/launcher');
const { createTranslator } = require('./local-model/translator');
const { packetOfEntity, packetOfProduct, excerptOf } = require('./nutshell/content');
const { readRaw, readFull, writeAtomic } = require('./db/store');
const { createRadarRunner } = require('./radar/runner');
const { createRadarApi, RADAR_CATEGORIES, flagsOf } = require('./radar/api');
const { createNutshell } = require('./nutshell');

const RATINGS = new Set(['winner', 'maybe', 'skip', 'none']);

/** Add derived fields (profit, cross-source metrics, six-factor score) to a stored entity. */
function hydrateProductEntity(p) {
  const urlInfo = canonicalizeUrl(p.sourceUrl || '');
  // Stored sources written before schema v1 have no family; derive it so old data keeps working.
  const rawSources = Array.isArray(p.sources) && p.sources.length > 0 ? p.sources : [{
    source: p.originSource || 'Seed',
    title: p.title,
    url: urlInfo.canonicalUrl,
    domain: urlInfo.domain,
    timestamp: (p.firstSeen || '2026-10-03') + 'T12:00:00Z'
  }];
  const sources = rawSources.map(function (s) {
    return s.family ? s : Object.assign({}, s, { family: familyOfSource(s.source || s.name) });
  });
  const cs = computeCrossSourceMetrics(sources, p.firstSeen, p.lastSeen);
  const isLocal = (p.mode || 'local') === 'local';
  const suppCost = p.supplierCostNum || (isLocal ? 38 : 12);
  const sellP = p.sellPriceNum || (isLocal ? 149 : 49.99);

  const profitSummary = calculateProfit({
    supplierCost: suppCost,
    sellingPrice: sellP,
    shippingCost: isLocal ? 25 : 6,
    adCpa: isLocal ? 20 : 14,
    paymentFee: 0,
    returnRate: isLocal ? 10 : 4,
    returnLoss: isLocal ? 35 : 8,
    otherCost: 0,
    bundleQuantity: 1
  });

  const imageOk = Boolean(p.imageUrl && validateImageUrl(p.imageUrl).valid);
  const enriched = Object.assign({}, p, {
    normalizedTitle: p.normalizedTitle || normalizeTitle(p.title),
    productKeywords: p.productKeywords || extractKeywords(p.title),
    canonicalUrl: p.canonicalUrl || urlInfo.canonicalUrl,
    domain: p.domain || urlInfo.domain,
    sources: sources,
    sourceCount: cs.sourceCount,
    familyCount: cs.familyCount,
    families: cs.families,
    signalVelocity: cs.signalVelocity,
    crossSourceConfidence: cs.crossSourceConfidence,
    crossSourceExplanation: cs.crossSourceExplanation,
    crossSourceExplanationEn: cs.crossSourceExplanationEn,
    imageUrl: imageOk ? p.imageUrl : null,
    imageVerified: Boolean(imageOk && p.imageConfidence === 'Verified Product Image'),
    imageConfidence: imageOk ? (p.imageConfidence || 'Source Image') : 'No Verified Image',
    imageStatus: imageOk ? (p.imageConfidence || 'Source Image') : 'No verified image',
    priceStatus: p.priceStatus || (p.detectedPrice ? 'Verified' : (p.costUsd ? 'Estimated' : 'Unverified')),
    supplierCostNum: suppCost,
    sellPriceNum: sellP,
    netProfitNum: profitSummary.netProfitPerOrder,
    profitSummary: profitSummary
  });

  enriched.sixRules = evaluateSixRules(enriched);
  enriched.trendScore = enriched.crossSourceConfidence;
  enriched.profitEst = isLocal
    ? ('صافي ' + profitSummary.netProfitPerOrder + ' ₪')
    : ('Net $' + profitSummary.netProfitPerOrder);
  return enriched;
}

/**
 * @param {{dbFile?:string, runAdapters?:Function, radarRunner?:object, now?:Function, nutshell?:{ollama?:object, intro?:object}}} [options]
 *   dbFile      – path of the JSON database (default: data/hunter-db.json)
 *   runAdapters – override the product discovery runner (used by tests). Supplying it also
 *                 switches the radar collectors off, so a test app never reaches the network
 *                 unless it passes its own radarRunner as well.
 *   radarRunner – { run({settings, force}) -> {signals, report}, budgets } replacing the real runner
 *   now         – clock in epoch ms
 *   nutshell    – replacements for the "In a nutshell" feature's model and Wikipedia lookup (used by tests).
 *                 Supplying runAdapters also keeps that feature offline: no model, no Wikipedia.
 */
function createApp(options) {
  const opts = options || {};
  const dbFile = opts.dbFile || DB_FILE;
  const runAdapters = opts.runAdapters || adapters.runAllAdaptersIsolated;
  const nowFn = opts.now || Date.now;
  const radarRunner = opts.radarRunner || (opts.runAdapters ? null : createRadarRunner({ now: nowFn }));
  const radarApi = createRadarApi({ dbFile: dbFile, now: nowFn, runner: radarRunner,
    describe: function (e) { const packet = packetOfEntity(e); return { level: packet.level, excerpt: excerptOf(packet) }; }, isRefreshing: function () { return refreshInFlight !== null; } });

  /**
   * Attach the evidence-based assessment to a copy of a stored entity. The assessment is
   * derived on every read (freshness depends on "now") and is never written to the database.
   * @param {boolean} [withEvidence] include the full evidence records
   */
  function present(p, withEvidence, duplicateOf) {
    const assessment = scoring.assess(p, nowFn());
    if (!withEvidence) delete assessment.evidence;
    return Object.assign({}, p, { assessment: assessment, flags: flagsOf(assessment) }, productView(p, assessment, duplicateOf));
  }

  /** Quality tier, dates, the source's own description and the most direct link, for one product. */
  function productView(p, assessment, duplicateOf) {
    const packet = packetOfProduct(p);
    const excerpt = excerptOf(packet);
    const q = quality.assess(p, { category: 'product', signals: p.sources || [], level: packet.level, assessment: assessment, nowMs: nowFn(), duplicateOf: duplicateOf || null });
    const url = p.canonicalUrl || (p.sources && p.sources[0] && p.sources[0].url) || null;
    const aggregator = /^https?:\/\/news\.google\.com\//i.test(url || '');
    return {
      quality: q,
      blurb: excerpt ? { text: excerpt.text, from: excerpt.from } : null,
      sourceLink: url ? { url: url, source: p.originSource || null, direct: !aggregator, aggregator: aggregator ? 'Google News' : null } : null
    };
  }

  function productDuplicates(products) {
    return quality.findDuplicates(products.map(function (p) { return { id: p.id, title: p.title, url: p.canonicalUrl || null, firstSeen: p.firstSeen }; }));
  }

  function loadDb() {
    const rawProducts = readRaw(dbFile);
    const seedMap = new Map(SEED_PRODUCTS.map(function (sp) { return [sp.id, sp]; }));
    const merged = rawProducts.map(function (existing) {
      if (seedMap.has(existing.id)) {
        const s = seedMap.get(existing.id);
        seedMap.delete(existing.id);
        return hydrateProductEntity(Object.assign({}, existing, s, { rating: existing.rating || s.rating }));
      }
      return hydrateProductEntity(existing);
    });
    seedMap.forEach(function (sp) { merged.unshift(hydrateProductEntity(sp)); });
    return { products: merged };
  }

  const app = express();
  app.disable('x-powered-by');
  app.use(function (req, res, next) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });
  app.use(express.json({ limit: '100kb' }));
  app.use(radarApi.router);
  app.use('/shared', express.static(path.join(ROOT, 'shared')));
  app.use(express.static(path.join(ROOT, 'public')));
  app.use(enrichRouter);
  app.use(executionPackRouter);

  // "In a nutshell": a plain-language sentence or two under an opportunity's title. Display-only and read-only:
  // it is handed a lookup function and nothing else, so it cannot reach the database writer or any scorer.
  const nutshell = createNutshell({
    dbFile: dbFile,
    now: nowFn,
    offline: Boolean(opts.runAdapters),
    launcher: opts.launcher || createLauncher(),
    // Optional dedicated English -> Arabic translator (never active in tests unless one is injected).
    translator: opts.translator || (opts.runAdapters ? null : createTranslator()),
    ollama: opts.nutshell && opts.nutshell.ollama,
    intro: opts.nutshell && opts.nutshell.intro,
    find: function (id) {
      if (id.startsWith('opp-')) {
        const e = readFull(dbFile).opportunities.find(function (x) { return x.id === id; });
        return e ? { kind: 'entity', item: e } : null;
      }
      const p = loadDb().products.find(function (x) { return x.id === id; });
      return p ? { kind: 'product', item: p } : null;
    }
  });
  app.use(nutshell.router);
  app.locals.stopLocalModel = function () {
    if (nutshell.ollama && nutshell.ollama.stop) nutshell.ollama.stop();
    if (nutshell.translator && nutshell.translator.stop) nutshell.translator.stop();
  };

  app.get('/api/health', function (req, res) {
    res.json({ ok: true, uptimeSeconds: Math.round(process.uptime()) });
  });

  app.get('/api/sources', function (req, res) {
    res.json({
      adapters: adapters.listAdapterNames(),
      recentRuns: adapters.getAdapterLogs(),
      collectors: registry.COLLECTORS.map(function (c) { return registry.describe(c); })
    });
  });

  // Static, secret-free description of every collector: family, licence status, enabled state.
  app.get('/api/v2/collectors', function (req, res) {
    res.json({
      ok: true,
      commercialMode: process.env.RADAR_COMMERCIAL_MODE === '1',
      note: 'commercialUse is "allowed" only after the source terms were reviewed; none are cleared yet.',
      collectors: registry.COLLECTORS.map(function (c) { return registry.describe(c); })
    });
  });

  app.get('/api/products', function (req, res) {
    const db = loadDb();
    const dups = productDuplicates(db.products);
    res.json({ lastUpdated: new Date().toISOString(), products: db.products.map(function (p) { return present(p, false, dups.get(p.id)); }) });
  });

  // Evidence-based view of every category. Rankable statuses first (by rankScore), then the rest;
  // nothing is hidden. Query: category (product | ai-tech | business | market-trend), status,
  // state (your own: watch | emerging | validated | dismissed | saved), q (text search).
  app.get('/api/v2/opportunities', function (req, res) {
    const str = function (v) { return typeof v === 'string' ? v : null; };
    const status = str(req.query.status);
    const category = str(req.query.category);
    const wantProducts = !req.query.state && (!category || category === 'product');
    const wantRadar = !category || RADAR_CATEGORIES.includes(category);
    let rows = [];
    if (wantProducts) {
      const all = loadDb().products;
      const dups = productDuplicates(all);
      rows = all.map(function (p) {
        const a = scoring.assess(p, nowFn());
        delete a.evidence;
        return Object.assign({ id: p.id, title: p.title, category: a.category, assessment: a, legacy: { id: 'product.v1', score: p.sixRules && p.sixRules.overallScore, validated: false } }, productView(p, a, dups.get(p.id)));
      });
      if (status) rows = rows.filter(function (r) { return r.assessment.status === status; });
      if (category) rows = rows.filter(function (r) { return r.category === category; });
    }
    if (wantRadar) {
      rows = rows.concat(radarApi.rows({ category: category, status: status, state: str(req.query.state), q: str(req.query.q), includeDismissed: req.query.includeDismissed === '1' }));
    }
    // tier=main hides what the quality gate keeps for review; tier=review shows only that; the default shows all.
    const tier = req.query.tier === 'main' || req.query.tier === 'review' ? req.query.tier : null;
    const tierCounts = { main: 0, review: 0 };
    rows.forEach(function (r) { tierCounts[r.quality.tier]++; });
    if (tier) rows = rows.filter(function (r) { return r.quality.tier === tier; });
    rows.sort(function (a, b) {
      const x = a.assessment.rankScore === null ? -1 : a.assessment.rankScore;
      const y = b.assessment.rankScore === null ? -1 : b.assessment.rankScore;
      return y - x || (a.id < b.id ? -1 : 1);
    });
    // Paging keeps one request from returning the whole store (limit 1..500, default 200).
    const limit = Math.min(500, Math.max(1, Number.parseInt(req.query.limit, 10) || 200));
    const offset = Math.max(0, Number.parseInt(req.query.offset, 10) || 0);
    res.json({
      ok: true,
      note: 'Statuses are evidence levels, not verdicts. "corroborated" means independent sources agree; none of them is a validated commercial opportunity.',
      count: rows.length,
      tiers: tierCounts,
      returned: Math.min(limit, Math.max(0, rows.length - offset)),
      opportunities: rows.slice(offset, offset + limit)
    });
  });

  app.get('/api/v2/opportunities/:id', function (req, res) {
    const id = String(req.params.id || '');
    if (id.length === 0 || id.length > 120) return res.status(400).json({ ok: false, error: 'invalid id' });
    if (id.startsWith('opp-')) {
      const row = radarApi.detail(id);
      return row ? res.json({ ok: true, id: id, title: row.title, category: row.category, opportunity: row, assessment: row.assessment }) : res.status(404).json({ ok: false, error: 'Opportunity not found' });
    }
    const item = loadDb().products.find(function (p) { return p.id === id; });
    if (!item) return res.status(404).json({ ok: false, error: 'Opportunity not found' });
    res.json({
      ok: true,
      id: item.id,
      title: item.title,
      assessment: scoring.assess(item, nowFn()),
      legacy: { scorer: item.sixRules && item.sixRules.scorer, overallScore: item.sixRules && item.sixRules.overallScore, note: 'Legacy keyword heuristic, kept for comparison. Not validated.' }
    });
  });

  app.get('/api/v2/scorers', function (req, res) {
    res.json({ ok: true, categories: scoring.CATEGORIES, scorers: scoring.list() });
  });

  app.post('/api/profit-calc', function (req, res) {
    res.json({ ok: true, result: calculateProfit(req.body || {}) });
  });

  app.post('/api/rate', function (req, res) {
    const body = req.body || {};
    if (typeof body.id !== 'string' || body.id.length === 0 || body.id.length > 120) {
      return res.status(400).json({ ok: false, error: 'id must be a non-empty string' });
    }
    if (!RATINGS.has(body.rating)) {
      return res.status(400).json({ ok: false, error: 'rating must be one of: ' + Array.from(RATINGS).join(', ') });
    }
    const db = loadDb();
    const item = db.products.find(function (p) { return p.id === body.id; });
    if (!item) return res.status(404).json({ ok: false, error: 'Product not found' });
    item.rating = body.rating;
    writeAtomic(dbFile, db);
    res.json({ ok: true, product: present(item, false) });
  });

  /**
   * Test the original links of the items the radar shows (a bounded number per refresh), then store the result in one
   * synchronous read-modify-write that touches nothing but each item's linkCheck. Tests with injected adapters skip it.
   */
  async function verifyLinks(scope) {
    if (opts.runAdapters && !opts.checkFetch) return { checked: 0, dead: 0, skipped: 'offline' };
    const fetcher = opts.checkFetch || safeFetch;
    const before = readFull(dbFile);
    const cands = [];
    if (scope !== 'radar') before.products.forEach(function (p) { cands.push({ id: p.id, url: p.canonicalUrl || null, lastSeen: p.lastSeen, linkCheck: p.linkCheck }); });
    if (scope !== 'products') before.opportunities.forEach(function (e) {
      const s = e.signals.find(function (x) { return x.url; });
      cands.push({ id: e.id, url: (s && s.url) || e.url || null, lastSeen: e.lastSeen, linkCheck: e.linkCheck });
    });
    const results = await checkLinks(cands, { fetch: fetcher, now: nowFn });
    if (!results.size) return { checked: 0, dead: 0 };
    const db = readFull(dbFile);
    db.products.forEach(function (p) { if (results.has(p.id)) p.linkCheck = results.get(p.id); });
    db.opportunities.forEach(function (e) { if (results.has(e.id)) e.linkCheck = results.get(e.id); });
    writeAtomic(dbFile, db);
    return { checked: results.size, dead: Array.from(results.values()).filter(function (r) { return r.permanent; }).length };
  }

  let refreshInFlight = null;
  /**
   * One refresh = product adapters + radar collectors, run together. Network first, then ONE
   * synchronous read-modify-write, so a slow refresh can never overwrite what the user saved
   * (ratings, watchlist, notes) while it was running.
   * @param {{scope?:'all'|'products'|'radar', force?:boolean}} [o]
   */
  async function refresh(o) {
    const scope = o && ['products', 'radar'].includes(o.scope) ? o.scope : 'all';
    const [adapterResult, radarResult] = await Promise.all([
      scope === 'radar' ? { signals: [], adapterReport: [] } : runAdapters(undefined, { force: Boolean(o && o.force) }),
      scope === 'products' ? null : radarApi.collect(Boolean(o && o.force))
    ]);
    const db = loadDb();
    const full = readFull(dbFile);
    db.opportunities = full.opportunities;
    db.settings = full.settings;
    let resolved = { addedCount: 0, mergedCount: 0 };
    if (scope !== 'radar') {
      resolved = deduplicateAndResolveEntities(db.products, adapterResult.signals);
      db.products = resolved.products.map(hydrateProductEntity);
    } else {
      db.products = full.products; // radar-only refresh leaves the stored products exactly as they were
    }
    const radar = radarResult ? radarApi.applyRadar(db, radarResult) : { ran: false, report: [] };
    writeAtomic(dbFile, db);
    const linkReport = await verifyLinks(scope);
    return {
      ok: true,
      scope: scope,
      linkCheck: linkReport,
      added: resolved.addedCount,
      merged: resolved.mergedCount,
      total: db.products.length,
      adapterReport: adapterResult.adapterReport,
      radar: radar,
      products: (function () { const all = loadDb().products; const d = productDuplicates(all); return all.map(function (p) { return present(p, false, d.get(p.id)); }); })()
    };
  }
  app.locals.refresh = refresh;

  app.post('/api/refresh', async function (req, res, next) {
    try {
      if (!refreshInFlight) {
        const b = req.body && typeof req.body === 'object' ? req.body : {};
        refreshInFlight = refresh({ scope: b.scope, force: b.force === true }).finally(function () { refreshInFlight = null; });
      }
      res.json(await refreshInFlight);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/openapi.json', function (req, res) {
    res.json({
      openapi: '3.1.0',
      info: { title: 'AI Opportunity Radar API', version: '2.3.0' },
      paths: {
        '/api/products': { get: { summary: 'List deduplicated product entities with six-factor scores and evidence' } },
        '/api/refresh': { post: { summary: 'Run the product adapters and the radar collectors and resolve entities. Body (optional): scope (all | products | radar), force (bypass the 10-minute collector cache)' } },
        '/api/rate': { post: { summary: 'Set a rating (winner | maybe | skip | none) on a product' } },
        '/api/profit-calc': { post: { summary: 'Calculate unit/bundle profitability' } },
        '/api/execution-pack': { post: { summary: 'Generate ad, 15s video and landing-page copy (Ollama or rule-based fallback)' } },
        '/api/enrich': { get: { summary: 'Extract Open Graph / JSON-LD product metadata from a public URL (SSRF-guarded)' } },
        '/api/sources': { get: { summary: 'List discovery adapters, recent run results and collector metadata' } },
        '/api/v2/opportunities': { get: { summary: 'Evidence-based assessments for every category (status, coverage, confidence, rankScore). Query: category, status, state, q' } },
        '/api/v2/opportunities/{id}': { get: { summary: 'One assessment with every evidence record (and the legacy score for products)' } },
        '/api/v2/opportunities/{id}/state': { post: { summary: 'Set your own state on a radar opportunity: none | watch | emerging | validated | dismissed, plus a note' } },
        '/api/v2/radar/overview': { get: { summary: 'Counts per category and status, last refresh report per collector, request budgets' } },
        '/api/v2/settings': { get: { summary: 'Tracked Wikipedia topics, switched-off collectors, refresh-on-start' }, put: { summary: 'Validated update of the same' } },
        '/api/v2/export': { get: { summary: 'Export radar opportunities. Query: format (json | csv | md), category, saved=1' } },
        '/api/v2/scorers': { get: { summary: 'Registered scoring methodologies (legacy product.v1 and product.v2) and their weights' } },
        '/api/v2/collectors': { get: { summary: 'Collector registry: source family, licence and commercial-use status, enabled state' } },
        '/api/health': { get: { summary: 'Liveness check' } }
      }
    });
  });

  app.use('/api', function (req, res) {
    res.status(404).json({ ok: false, error: 'Not found' });
  });

  // eslint-disable-next-line no-unused-vars
  app.use(function (err, req, res, next) {
    if (err && err.type === 'entity.parse.failed') return res.status(400).json({ ok: false, error: 'Invalid JSON body' });
    if (err && err.type === 'entity.too.large') return res.status(413).json({ ok: false, error: 'Body too large' });
    console.error('[server] ' + (err && err.stack || err));
    res.status(500).json({ ok: false, error: 'Internal error' });
  });

  return app;
}

module.exports = { createApp, hydrateProductEntity };
