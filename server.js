const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const { calculateProfit } = require('./shared/profit-calc');
const {
  canonicalizeUrl,
  normalizeTitle,
  extractKeywords,
  computeCrossSourceMetrics,
  deduplicateAndResolveEntities
} = require('./src/engine/entity-resolution');
const { evaluateSixRules } = require('./src/engine/scoring');
const { isUrlStructurallyValidProductImage, selectBestCrossSourceImage } = require('./src/engine/image-validator');
const { runAllAdaptersIsolated, getAdapterLogs } = require('./src/adapters/index');
const enrichRouter = require('./src/engine/enrich');
const executionPackRouter = require('./src/engine/execution-pack');

const app = express();
const PORT = process.env.PORT || 5050;
const DB_FILE = path.join(__dirname, 'hunter-db.json');

app.use(cors());
app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(enrichRouter);
app.use(executionPackRouter);

const SEED_PRODUCTS = [
  {
    id: 'prod-dehumidifier-bath',
    title: 'Compact Quiet Bathroom & Room Dehumidifier (1000ml Auto-Off)',
    titleAr: '\u062c\u0647\u0627\u0632 \u0633\u062d\u0628 \u0631\u0637\u0648\u0628\u0629 \u0627\u0644\u062d\u0645\u0627\u0645 \u0648\u0627\u0644\u063a\u0631\u0641 \u0627\u0644\u0635\u0627\u0645\u062a (\u0645\u0627\u0646\u0639 \u0627\u0644\u0639\u0641\u0646 \u0648\u0627\u0644\u0628\u062e\u0627\u0631)',
    mode: 'local',
    season: 'winter',
    category: '\u062d\u0644\u0648\u0644 \u0645\u0646\u0632\u0644\u064a\u0629 \u0634\u062a\u0648\u064a\u0629',
    rating: 'winner',
    imageUrl: null,
    imageVerified: false,
    detectedPrice: 12.0,
    currency: 'ILS',
    priceStatus: 'Verified',
    priceSource: 'Alibaba Supplier Tier',
    costUsd: '$12 (~45 \u20aa)',
    supplierCostNum: 45,
    sellLocal: '169 \u20aa',
    sellPriceNum: 169,
    sellGlobal: '$49.99',
    originSource: 'Alibaba / AliExpress / Amazon Movers',
    sourceUrl: 'https://www.aliexpress.com/w/wholesale-mini-dehumidifier-1000ml.html',
    firstSeen: '2026-10-01',
    lastSeen: '2026-10-04',
    sources: [
      { source: 'Alibaba Hot Home Appliances', title: 'Compact 1000ml Dehumidifier Auto-Off', url: 'https://www.alibaba.com', timestamp: '2026-10-01T10:00:00Z' },
      { source: 'AliExpress Winter Movers', title: 'Quiet Bathroom Dehumidifier Mold Prevention', url: 'https://www.aliexpress.com', timestamp: '2026-10-02T14:00:00Z' },
      { source: 'Amazon Home Movers & Shakers', title: 'Small Room Dehumidifier 1000ml Tank', url: 'https://www.amazon.com', timestamp: '2026-10-03T18:00:00Z' }
    ],
    problem: '\u062a\u062c\u0645\u0639 \u0627\u0644\u0631\u0637\u0648\u0628\u0629 \u0648\u0628\u062e\u0627\u0631 \u0627\u0644\u0645\u0627\u0621 \u0641\u064a \u0627\u0644\u062d\u0645\u0627\u0645\u0627\u062a \u0648\u0627\u0644\u063a\u0631\u0641 \u0628\u0627\u0644\u0634\u062a\u0627\u0621 \u064a\u0633\u0628\u0628 \u0639\u0641\u0646 \u0627\u0644\u0623\u0633\u0642\u0641 \u0627\u0644\u0623\u0633\u0648\u062f \u0648\u062a\u0642\u0634\u0631 \u0627\u0644\u062f\u0647\u0627\u0646.',
    solution: '\u062c\u0647\u0627\u0632 \u0635\u0627\u0645\u062a \u064a\u0633\u062d\u0628 \u0627\u0644\u0631\u0637\u0648\u0628\u0629 \u0641\u064a \u062e\u0632\u0627\u0646 \u0634\u0641\u0627\u0641 (1000 \u0645\u0644) \u0645\u0639 \u0641\u0635\u0644 \u062a\u0644\u0642\u0627\u0626\u064a \u0648\u0625\u0636\u0627\u0621\u0629 \u0644\u064a\u0644\u064a\u0629.',
    evidence: [
      'Verified wholesale tier $11-$13 on Alibaba across 14 suppliers',
      'Cross-source velocity across Alibaba, AliExpress, and Amazon Home Movers in last 48h',
      'High visual proof: transparent water tank fills visibly from bathroom steam'
    ]
  },
  {
    id: 'prod-faucet-heater-digital',
    title: '3000W Instant Electric Heating Water Faucet with LED Temperature Display',
    titleAr: '\u062d\u0646\u0641\u064a\u0629 \u062a\u0633\u062e\u064a\u0646 \u0627\u0644\u0645\u064a\u0627\u0647 \u0627\u0644\u0641\u0648\u0631\u064a\u0629 \u0628\u0634\u0627\u0634\u0629 \u062d\u0631\u0627\u0631\u0629 \u0631\u0642\u0645\u064a\u0629 (\u0645\u0627\u0621 \u0633\u0627\u062e\u0646 \u0641\u064a 3 \u062b\u0648\u0627\u0646\u064d)',
    mode: 'local',
    season: 'winter',
    category: '\u0645\u0646\u0642\u0630 \u0634\u062a\u0648\u064a \u0644\u0644\u0645\u0637\u0627\u0628\u062e',
    rating: 'winner',
    imageUrl: null,
    imageVerified: false,
    detectedPrice: 9.5,
    currency: 'ILS',
    priceStatus: 'Verified',
    priceSource: '1688 / Alibaba Factory',
    costUsd: '$9.50 (~35 \u20aa)',
    supplierCostNum: 35,
    sellLocal: '159 \u20aa',
    sellPriceNum: 159,
    sellGlobal: '$44.99',
    originSource: '1688 / Made-in-China / AliExpress',
    sourceUrl: 'https://www.aliexpress.com/w/wholesale-instant-electric-heating-faucet-led.html',
    firstSeen: '2026-10-02',
    lastSeen: '2026-10-04',
    sources: [
      { source: 'Made-in-China Winter Appliances', title: '3000W Instant Heating Tap LED', url: 'https://www.made-in-china.com', timestamp: '2026-10-02T09:00:00Z' },
      { source: 'AliExpress Home Improvement', title: 'Electric Tankless Instant Hot Water Faucet', url: 'https://www.aliexpress.com', timestamp: '2026-10-03T16:00:00Z' }
    ],
    problem: '\u0645\u064a\u0627\u0647 \u0627\u0644\u0645\u0637\u0628\u062e \u0648\u0627\u0644\u0645\u063a\u0633\u0644\u0629 \u0628\u0627\u0631\u062f\u0629 \u062c\u062f\u0627\u064b \u0635\u0628\u0627\u062d\u0627\u064b\u060c \u0648\u062a\u0634\u063a\u064a\u0644 \u0627\u0644\u0628\u0648\u064a\u0644\u0631 \u0644\u063a\u0633\u0644 \u0627\u0644\u0635\u062d\u0648\u0646 \u064a\u0633\u062a\u0647\u0644\u0643 \u0643\u0647\u0631\u0628\u0627\u0621 \u0648\u0648\u0642\u062a\u0627\u064b.',
    solution: '\u062d\u0646\u0641\u064a\u0629 \u062a\u0633\u062e\u0646 \u0627\u0644\u0645\u0627\u0621 \u0641\u0648\u0631 \u0641\u062a\u062d\u0647\u0627 \u062e\u0644\u0627\u0644 3 \u062b\u0648\u0627\u0646\u064d \u0645\u0639 \u0634\u0627\u0634\u0629 LED \u0644\u062f\u0631\u062c\u0629 \u0627\u0644\u062d\u0631\u0627\u0631\u0629.',
    evidence: [
      'Verified factory price $8.80-$10.20 on Made-in-China & Alibaba',
      '3-second visual hook: steam + live digital temperature climbing to 45C'
    ]
  },
  {
    id: 'prod-draft-stopper',
    title: '3-Layer Thermal Door Draft Stopper & Soundproof Seal Strip',
    titleAr: '\u0639\u0627\u0632\u0644 \u0627\u0644\u0623\u0628\u0648\u0627\u0628 \u0627\u0644\u062b\u0644\u0627\u062b\u064a \u0644\u0645\u0646\u0639 \u062f\u062e\u0648\u0644 \u0627\u0644\u0647\u0648\u0627\u0621 \u0627\u0644\u0628\u0627\u0631\u062f \u0648\u0627\u0644\u063a\u0628\u0627\u0631 \u0648\u0627\u0644\u062d\u0634\u0631\u0627\u062a',
    mode: 'local',
    season: 'winter',
    category: '\u0645\u0646\u062a\u062c\u0627\u062a \u0634\u062a\u0648\u064a\u0629 \u0633\u0631\u064a\u0639\u0629 \u0627\u0644\u0628\u064a\u0639',
    rating: 'winner',
    imageUrl: null,
    imageVerified: false,
    detectedPrice: 4.8,
    currency: 'ILS',
    priceStatus: 'Verified',
    priceSource: 'Alibaba 3-Pack Quote',
    costUsd: '$4.80 (3 \u0642\u0637\u0639 ~18 \u20aa)',
    supplierCostNum: 18,
    sellLocal: '89 \u20aa (\u0628\u0643\u062c 3 \u0642\u0637\u0639)',
    sellPriceNum: 89,
    sellGlobal: '$24.99',
    originSource: 'Made-in-China / Amazon DIY',
    sourceUrl: 'https://www.alibaba.com/trade/search?SearchText=door+draft+stopper+silicone',
    firstSeen: '2026-09-29',
    lastSeen: '2026-10-04',
    sources: [
      { source: 'Made-in-China Weatherseal', title: '3-Layer Silicone Door Draft Stopper', url: 'https://www.made-in-china.com', timestamp: '2026-09-29T12:00:00Z' },
      { source: 'Amazon Home Improvement', title: 'Thermal Door Bottom Seal Strip', url: 'https://www.amazon.com', timestamp: '2026-10-02T11:00:00Z' },
      { source: 'TikTok Winter Hacks', title: 'Door Draft Blocker Saves Heating Bill', url: 'https://www.tiktok.com', timestamp: '2026-10-03T20:00:00Z' }
    ],
    problem: '\u062a\u0633\u0631\u0628 \u0627\u0644\u0647\u0648\u0627\u0621 \u0627\u0644\u0628\u0627\u0631\u062f \u0645\u0646 \u062a\u062d\u062a \u0627\u0644\u0623\u0628\u0648\u0627\u0628 \u064a\u0636\u064a\u0639 \u062f\u0641\u0621 \u0627\u0644\u0635\u0648\u0628\u0627\u062a \u0648\u064a\u0631\u0641\u0639 \u0641\u0627\u062a\u0648\u0631\u0629 \u0627\u0644\u0643\u0647\u0631\u0628\u0627\u0621.',
    solution: '\u0639\u0627\u0632\u0644 \u0645\u0631\u0646 \u062b\u0644\u0627\u062b\u064a \u0627\u0644\u0637\u0628\u0642\u0627\u062a \u064a\u0631\u0643\u0628 \u0641\u064a 10 \u062b\u0648\u0627\u0646\u064d \u0628\u062f\u0648\u0646 \u0645\u0633\u0627\u0645\u064a\u0631 \u0648\u064a\u062d\u0628\u0633 \u0627\u0644\u062d\u0631\u0627\u0631\u0629.',
    evidence: [
      'Zero return risk: flexible silicone, no sizes, unbreakable in courier bags',
      'Natural 3-pack / 5-pack bundle product (every apartment has 4-6 doors)'
    ]
  },
  {
    id: 'prod-xmas-smart-tree',
    title: 'Smart App-Controlled RGBIC LED Christmas Cone Tree (1.8m)',
    titleAr: '\u0634\u062c\u0631\u0629 \u0643\u0631\u064a\u0633\u0645\u0627\u0633 \u0636\u0648\u0626\u064a\u0629 \u0630\u0643\u064a\u0629 \u062a\u062a\u062d\u0643\u0645 \u0628\u0631\u0633\u0648\u0645\u0627\u062a\u0647\u0627 \u0645\u0646 \u0627\u0644\u0647\u0627\u062a\u0641 (RGBIC)',
    mode: 'dropship',
    season: 'christmas',
    category: '\u0645\u0648\u0633\u0645 \u0627\u0644\u0643\u0631\u064a\u0633\u0645\u0627\u0633 2026',
    rating: 'winner',
    imageUrl: null,
    imageVerified: false,
    detectedPrice: 14.0,
    currency: 'USD',
    priceStatus: 'Verified',
    priceSource: 'AliExpress Dropship Center',
    costUsd: '$14 (~52 \u20aa)',
    supplierCostNum: 14,
    sellLocal: '219 \u20aa',
    sellPriceNum: 59.99,
    sellGlobal: '$59.99',
    originSource: 'TikTok Creative Center / Amazon',
    sourceUrl: 'https://www.aliexpress.com/w/wholesale-smart-rgbic-christmas-tree.html',
    firstSeen: '2026-10-02',
    lastSeen: '2026-10-04',
    sources: [
      { source: 'TikTok Creative Center', title: 'Smart RGBIC Cone Christmas Tree', url: 'https://www.tiktok.com', timestamp: '2026-10-02T15:00:00Z' },
      { source: 'AliExpress Holiday Best Sellers', title: '1.8m App Controlled LED Cone Tree', url: 'https://www.aliexpress.com', timestamp: '2026-10-03T11:00:00Z' },
      { source: 'Amazon Patio & Holiday Movers', title: 'Smart Avatar RGBIC Christmas Tree Lights', url: 'https://www.amazon.com', timestamp: '2026-10-04T01:00:00Z' }
    ],
    problem: '\u0627\u0644\u0628\u062d\u062b \u0639\u0646 \u062f\u064a\u0643\u0648\u0631 \u0643\u0631\u064a\u0633\u0645\u0627\u0633 \u062d\u062f\u064a\u062b \u0648\u0645\u0628\u0647\u0631 \u064a\u0637\u0648\u0649 \u0641\u064a \u062f\u0642\u064a\u0642\u0629 \u0628\u062f\u0644 \u0627\u0644\u0623\u0634\u062c\u0627\u0631 \u0627\u0644\u062a\u0642\u0644\u064a\u062f\u064a\u0629.',
    solution: '\u0634\u062c\u0631\u0629 \u0645\u062e\u0631\u0648\u0637\u064a\u0629 \u0630\u0643\u064a\u0629 \u062a\u062a\u0641\u0627\u0639\u0644 \u0645\u0639 \u0627\u0644\u0645\u0648\u0633\u064a\u0642\u0649 \u0648\u062a\u0637\u0628\u064a\u0642 \u0627\u0644\u0647\u0627\u062a\u0641.',
    evidence: [
      '9.9/10 3-Second Mute Test: instant RGBIC animation in dark room',
      'Appeared in 3 independent holiday trend sources within 48h'
    ]
  },
  {
    id: 'prod-lint-remover-digital',
    title: 'Rechargeable 6-Blade Fabric Shaver & Sweater Defuzzer with LED Screen',
    titleAr: '\u0645\u0627\u0643\u064a\u0646\u0629 \u0625\u0632\u0627\u0644\u0629 \u0627\u0644\u0648\u0628\u0631 \u0627\u0644\u0631\u0642\u0645\u064a\u0629 \u0644\u062a\u062c\u062f\u064a\u062f \u0627\u0644\u0645\u0644\u0627\u0628\u0633 \u0627\u0644\u0634\u062a\u0648\u064a\u0629 \u0643\u0627\u0644\u062c\u062f\u064a\u062f\u0629',
    mode: 'local',
    season: 'winter',
    category: '\u0645\u0646\u062a\u062c\u0627\u062a \u0634\u062a\u0648\u064a\u0629 \u0644\u0643\u0644 \u0628\u064a\u062a',
    rating: 'winner',
    imageUrl: null,
    imageVerified: false,
    detectedPrice: null,
    currency: 'ILS',
    priceStatus: 'Unverified',
    priceSource: 'Price not verified',
    costUsd: '$3.80 (~14 \u20aa)',
    supplierCostNum: 14,
    sellLocal: '89 \u20aa',
    sellPriceNum: 89,
    sellGlobal: '$27.99',
    originSource: 'Reddit r/DidntKnowIWantedThat',
    sourceUrl: 'https://www.aliexpress.com/w/wholesale-led-fabric-shaver-lint-remover.html',
    firstSeen: '2026-10-03',
    lastSeen: '2026-10-04',
    sources: [
      { source: 'Reddit r/DidntKnowIWantedThat', title: '6-Blade Digital Sweater Defuzzer', url: 'https://www.reddit.com', timestamp: '2026-10-03T19:00:00Z' }
    ],
    problem: '\u0627\u0644\u0645\u0644\u0627\u0628\u0633 \u0627\u0644\u0635\u0648\u0641\u064a\u0629 \u0648\u0627\u0644\u0645\u0639\u0627\u0637\u0641 \u064a\u062a\u0643\u0648\u0646 \u0639\u0644\u064a\u0647\u0627 \u0648\u0628\u0631 \u0641\u062a\u0628\u062f\u0648 \u0642\u062f\u064a\u0645\u0629.',
    solution: '\u0645\u0627\u0643\u064a\u0646\u0629 \u0628\u0640 6 \u0634\u0641\u0631\u0627\u062a \u0648\u0634\u0627\u0634\u0629 \u0631\u0642\u0645\u064a\u0629 \u062a\u0639\u064a\u062f \u0627\u0644\u0645\u0644\u0627\u0628\u0633 \u0627\u0644\u0634\u062a\u0648\u064a\u0629 \u0643\u0627\u0644\u062c\u062f\u064a\u062f\u0629 \u0641\u0648\u0631\u0627\u064b.',
    evidence: [
      'Early single-source viral signal on Reddit — supplier price pending verification'
    ]
  }
];

function hydrateProductEntity(p) {
  const urlInfo = canonicalizeUrl(p.sourceUrl || '');
  const sources = Array.isArray(p.sources) && p.sources.length > 0 ? p.sources : [{
    source: p.originSource || 'Seed',
    title: p.title,
    url: urlInfo.canonicalUrl,
    domain: urlInfo.domain,
    timestamp: (p.firstSeen || '2026-10-03') + 'T12:00:00Z'
  }];
  const cs = computeCrossSourceMetrics(sources, p.firstSeen, p.lastSeen);
  const isLocal = (p.mode || 'local') === 'local';
  const suppCost = p.supplierCostNum || (isLocal ? 38 : 12);
  const sellP = p.sellPriceNum || (isLocal ? 149 : 49.99);
  const shipC = isLocal ? 25 : 6;
  const cpaC = isLocal ? 20 : 14;

  const profitSummary = calculateProfit({
    supplierCost: suppCost,
    sellingPrice: sellP,
    shippingCost: shipC,
    adCpa: cpaC,
    paymentFee: 0,
    returnRate: isLocal ? 10 : 4,
    returnLoss: isLocal ? 35 : 8,
    otherCost: 0,
    bundleQuantity: 1
  });

  const enriched = Object.assign({}, p, {
    normalizedTitle: p.normalizedTitle || normalizeTitle(p.title),
    productKeywords: p.productKeywords || extractKeywords(p.title),
    canonicalUrl: p.canonicalUrl || urlInfo.canonicalUrl,
    domain: p.domain || urlInfo.domain,
    sources: sources,
    sourceCount: cs.sourceCount,
    signalVelocity: cs.signalVelocity,
    crossSourceConfidence: cs.crossSourceConfidence,
    crossSourceExplanation: cs.crossSourceExplanation,
    imageUrl: (p.imageUrl && isUrlStructurallyValidProductImage(p.imageUrl).valid) ? p.imageUrl : null,
    imageVerified: Boolean(p.imageUrl && isUrlStructurallyValidProductImage(p.imageUrl).valid && p.imageConfidence === 'Verified Product Image'),
    imageConfidence: (p.imageUrl && isUrlStructurallyValidProductImage(p.imageUrl).valid) ? (p.imageConfidence || 'Source Image') : 'No Verified Image',
    imageStatus: (p.imageUrl && isUrlStructurallyValidProductImage(p.imageUrl).valid) ? (p.imageConfidence || 'Source Image') : 'No verified image',
    priceStatus: p.priceStatus || (p.detectedPrice ? 'Verified' : (p.costUsd ? 'Estimated' : 'Unverified')),
    supplierCostNum: suppCost,
    sellPriceNum: sellP,
    netProfitNum: profitSummary.netProfitPerOrder,
    profitSummary: profitSummary
  });

  const sixScore = evaluateSixRules(enriched);
  enriched.sixRules = sixScore;
  enriched.trendScore = enriched.crossSourceConfidence;
  enriched.profitEst = isLocal
    ? ('\u0635\u0627\u0641\u064a ' + profitSummary.netProfitPerOrder + ' \u20aa')
    : ('Net $' + profitSummary.netProfitPerOrder);

  return enriched;
}

function loadDb() {
  let rawProducts = [];
  if (fs.existsSync(DB_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      rawProducts = parsed.products || [];
    } catch (e) {}
  }
  const seedMap = new Map();
  SEED_PRODUCTS.forEach(function(sp) { seedMap.set(sp.id, sp); });

  const merged = rawProducts.map(function(existing) {
    if (seedMap.has(existing.id)) {
      const s = seedMap.get(existing.id);
      seedMap.delete(existing.id);
      return hydrateProductEntity(Object.assign({}, existing, s, { rating: existing.rating || s.rating }));
    }
    return hydrateProductEntity(existing);
  });

  seedMap.forEach(function(sp) {
    merged.unshift(hydrateProductEntity(sp));
  });

  return {
    lastUpdated: new Date().toISOString(),
    products: merged
  };
}

function saveDb(data) {
  data.lastUpdated = new Date().toISOString();
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf8');
}

// API: Get all products
app.get('/api/products', function(req, res) {
  const db = loadDb();
  saveDb(db);
  res.json(db);
});

// API: Shared Profit Calculation
app.post('/api/profit-calc', function(req, res) {
  const result = calculateProfit(req.body || {});
  res.json({ ok: true, result: result });
});

// API: Rate Product
app.post('/api/rate', function(req, res) {
  const { id, rating } = req.body || {};
  const db = loadDb();
  const item = db.products.find(function(p) { return p.id === id; });
  if (item) {
    item.rating = rating;
    saveDb(db);
    return res.json({ ok: true, product: item });
  }
  res.status(404).json({ ok: false, error: 'Product not found' });
});

// API: Live Multi-Adapter Discovery + Entity Resolution
app.post('/api/refresh', async function(req, res) {
  const db = loadDb();
  const { signals, adapterReport } = await runAllAdaptersIsolated();
  const resolved = deduplicateAndResolveEntities(db.products, signals);
  db.products = resolved.products.map(hydrateProductEntity);
  saveDb(db);
  res.json({
    ok: true,
    added: resolved.addedCount,
    merged: resolved.mergedCount,
    total: db.products.length,
    adapterReport: adapterReport,
    products: db.products
  });
});

// API: OpenAPI 3.1 Specification
app.get('/api/openapi.json', function(req, res) {
  res.json({
    openapi: '3.1.0',
    info: { title: 'AI Product Hunter Radar (Super 4X) API', version: '4.0.0' },
    paths: {
      '/api/products': { get: { summary: 'List deduplicated product entities with 6-factor scores and evidence' } },
      '/api/refresh': { post: { summary: 'Run isolated discovery adapters and resolve product entities' } },
      '/api/profit-calc': { post: { summary: 'Calculate unit/bundle profitability using shared utility' } },
      '/api/execution-pack': { post: { summary: 'Generate 3-tab Execution Pack (Ad, 15s Video, Landing Page) via Ollama or Fallback' } },
      '/api/enrich': { get: { summary: 'Extract OpenGraph, Twitter, and JSON-LD Product/Offer metadata safely' } }
    }
  });
});

if (require.main === module) {
  app.listen(PORT, '0.0.0.0', function() {
    console.log('====================================================');
    console.log('AI Product Hunter SUPER 4X is LIVE on Port ' + PORT);
    console.log('====================================================');
  });
}

module.exports = app;
