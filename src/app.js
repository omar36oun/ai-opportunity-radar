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
const { validateImageUrl } = require('./engine/image-validator');
const adapters = require('./adapters/index');
const enrichRouter = require('./engine/enrich');
const executionPackRouter = require('./engine/execution-pack');
const SEED_PRODUCTS = require('./data/seed-products');
const { readRaw, writeAtomic } = require('./db/store');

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
 * @param {{dbFile?:string, runAdapters?:Function}} [options]
 *   dbFile      – path of the JSON database (default: data/hunter-db.json)
 *   runAdapters – override the discovery runner (used by tests)
 */
function createApp(options) {
  const opts = options || {};
  const dbFile = opts.dbFile || DB_FILE;
  const runAdapters = opts.runAdapters || adapters.runAllAdaptersIsolated;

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
  app.use('/shared', express.static(path.join(ROOT, 'shared')));
  app.use(express.static(path.join(ROOT, 'public')));
  app.use(enrichRouter);
  app.use(executionPackRouter);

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
    res.json({ lastUpdated: new Date().toISOString(), products: db.products });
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
    res.json({ ok: true, product: item });
  });

  let refreshInFlight = null;
  async function refresh() {
    // Network first, then read-modify-write synchronously, so a slow refresh
    // can never overwrite ratings saved while it was running.
    const { signals, adapterReport } = await runAdapters();
    const db = loadDb();
    const resolved = deduplicateAndResolveEntities(db.products, signals);
    db.products = resolved.products.map(hydrateProductEntity);
    writeAtomic(dbFile, db);
    return {
      ok: true,
      added: resolved.addedCount,
      merged: resolved.mergedCount,
      total: db.products.length,
      adapterReport: adapterReport,
      products: db.products
    };
  }

  app.post('/api/refresh', async function (req, res, next) {
    try {
      if (!refreshInFlight) {
        refreshInFlight = refresh().finally(function () { refreshInFlight = null; });
      }
      res.json(await refreshInFlight);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/openapi.json', function (req, res) {
    res.json({
      openapi: '3.1.0',
      info: { title: 'AI Opportunity Radar API', version: '1.0.0' },
      paths: {
        '/api/products': { get: { summary: 'List deduplicated product entities with six-factor scores and evidence' } },
        '/api/refresh': { post: { summary: 'Run the discovery adapters and resolve entities' } },
        '/api/rate': { post: { summary: 'Set a rating (winner | maybe | skip | none) on a product' } },
        '/api/profit-calc': { post: { summary: 'Calculate unit/bundle profitability' } },
        '/api/execution-pack': { post: { summary: 'Generate ad, 15s video and landing-page copy (Ollama or rule-based fallback)' } },
        '/api/enrich': { get: { summary: 'Extract Open Graph / JSON-LD product metadata from a public URL (SSRF-guarded)' } },
        '/api/sources': { get: { summary: 'List discovery adapters, recent run results and collector metadata' } },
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
