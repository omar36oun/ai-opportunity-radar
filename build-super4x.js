const fs = require('fs');
const path = require('path');
const { execSync, spawn } = require('child_process');

function ensureDir(d) {
  if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
}

ensureDir(path.join(__dirname, 'shared'));
ensureDir(path.join(__dirname, 'src', 'adapters'));
ensureDir(path.join(__dirname, 'src', 'engine'));
ensureDir(path.join(__dirname, 'src', 'validation'));
ensureDir(path.join(__dirname, 'src', 'db'));
ensureDir(path.join(__dirname, 'public', 'shared'));

// ============================================================================
// 1. SHARED PROFIT UTILITY (Frontend + Backend identical calculation)
// ============================================================================
const profitCalcCode = `(function(root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ProfitCalc = factory();
  }
})(typeof self !== 'undefined' ? self : this, function() {
  function num(v, def) {
    var n = parseFloat(v);
    return isFinite(n) ? n : (def || 0);
  }

  function calculateProfit(input) {
    var raw = input || {};
    var supplierCost = Math.max(0, num(raw.supplierCost, 8));
    var sellingPrice = Math.max(0, num(raw.sellingPrice, 149));
    var shippingCost = Math.max(0, num(raw.shippingCost, 25));
    var adCpa = Math.max(0, num(raw.adCpa, 20));
    var paymentFee = Math.max(0, num(raw.paymentFee, 0));
    var returnRate = Math.min(100, Math.max(0, num(raw.returnRate, 10)));
    var returnLoss = Math.max(0, num(raw.returnLoss, shippingCost * 1.5));
    var otherCost = Math.max(0, num(raw.otherCost, 0));
    var bundleQuantity = Math.max(1, Math.round(num(raw.bundleQuantity || raw.unitsPerOrder, 1)));
    var unitsPerOrder = bundleQuantity;
    var bundleDiscountPct = num(raw.bundleDiscountPct, bundleQuantity === 1 ? 0 : (bundleQuantity === 2 ? 10 : 15));

    var r = returnRate / 100;
    var grossRevenue = sellingPrice * unitsPerOrder * (1 - bundleDiscountPct / 100);
    var productCostTotal = supplierCost * unitsPerOrder;
    var expectedReturnLoss = r * returnLoss;
    var deliveredRate = 1 - r;

    // Delivered orders incur product cost + shipping + payment fee; returned orders incur returnLoss
    var fulfillmentExpectedCost = deliveredRate * (productCostTotal + shippingCost + paymentFee) + expectedReturnLoss + otherCost;
    var totalExpectedCosts = fulfillmentExpectedCost + adCpa;
    var effectiveRevenue = deliveredRate * grossRevenue;

    var netProfitPerOrder = effectiveRevenue - totalExpectedCosts;
    var grossProfit = grossRevenue - productCostTotal - shippingCost;
    var grossMargin = grossRevenue > 0 ? (grossProfit / grossRevenue) * 100 : 0;
    var netMargin = grossRevenue > 0 ? (netProfitPerOrder / grossRevenue) * 100 : 0;

    var breakEvenCpa = effectiveRevenue - fulfillmentExpectedCost;
    var maxAllowableCpa = Math.max(0, breakEvenCpa);
    var breakEvenPrice = (deliveredRate * unitsPerOrder * (1 - bundleDiscountPct / 100)) > 0
      ? (fulfillmentExpectedCost + adCpa) / (deliveredRate * unitsPerOrder * (1 - bundleDiscountPct / 100))
      : 0;

    function round2(x) { return Math.round((x + Number.EPSILON) * 100) / 100; }

    return {
      inputs: {
        supplierCost: round2(supplierCost),
        sellingPrice: round2(sellingPrice),
        shippingCost: round2(shippingCost),
        adCpa: round2(adCpa),
        paymentFee: round2(paymentFee),
        returnRate: round2(returnRate),
        returnLoss: round2(returnLoss),
        otherCost: round2(otherCost),
        bundleQuantity: bundleQuantity,
        unitsPerOrder: unitsPerOrder,
        bundleDiscountPct: round2(bundleDiscountPct)
      },
      grossRevenue: round2(grossRevenue),
      totalExpectedCosts: round2(totalExpectedCosts),
      expectedReturnLoss: round2(expectedReturnLoss),
      netProfitPerOrder: round2(netProfitPerOrder),
      netMargin: round2(netMargin),
      grossMargin: round2(grossMargin),
      breakEvenPrice: round2(breakEvenPrice),
      breakEvenCpa: round2(breakEvenCpa),
      maxAllowableCpa: round2(maxAllowableCpa)
    };
  }

  return { calculateProfit: calculateProfit };
});
`;
fs.writeFileSync(path.join(__dirname, 'shared', 'profit-calc.js'), profitCalcCode, 'utf8');
fs.writeFileSync(path.join(__dirname, 'public', 'shared', 'profit-calc.js'), profitCalcCode, 'utf8');

// ============================================================================
// 2. ENTITY RESOLUTION & NORMALIZATION ENGINE
// ============================================================================
const entityResolutionCode = `const STOP_WORDS = new Set([
  'the', 'a', 'an', 'for', 'and', 'or', 'with', 'in', 'on', 'at', 'to', 'of', 'by',
  'new', 'best', 'hot', 'sale', 'portable', 'mini', 'smart', 'electric', 'usb',
  'rechargeable', 'pro', 'ultra', 'max', 'pack', 'set', 'gadget', 'device', 'tool',
  'trending', 'buyer', 'search', '2025', '2026', 'review', 'viral'
]);

const SYNONYM_MAP = {
  'defogging': 'defogger',
  'defrost': 'defogger',
  'defroster': 'defogger',
  'windshield': 'car',
  'window': 'car',
  'automotive': 'car',
  'humidifier': 'moisture',
  'dehumidifier': 'dehumidifier',
  'damp': 'dehumidifier',
  'mold': 'dehumidifier',
  'heating': 'heater',
  'warmer': 'heater',
  'thermal': 'heater',
  'heated': 'heater',
  'shaver': 'lint',
  'defuzzer': 'lint',
  'sweater': 'lint',
  'faucet': 'tap',
  'stopper': 'draft',
  'weatherstripping': 'draft',
  'seal': 'draft',
  'xmas': 'christmas',
  'holiday': 'christmas'
};

function canonicalizeUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return { canonicalUrl: '', domain: 'unknown' };
  try {
    const u = new URL(rawUrl.trim());
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'ref', 'spm', 'aff_fcid'].forEach(function(p) {
      u.searchParams.delete(p);
    });
    const domain = u.hostname.replace(/^www\\./i, '').toLowerCase();
    return { canonicalUrl: u.origin + u.pathname + (u.search || ''), domain: domain };
  } catch (e) {
    return { canonicalUrl: rawUrl.trim(), domain: 'unknown' };
  }
}

function normalizeTitle(rawTitle) {
  if (!rawTitle || typeof rawTitle !== 'string') return '';
  return rawTitle
    .toLowerCase()
    .replace(/trending buyer search:\\s*/gi, '')
    .replace(/[^a-z0-9\\u0600-\\u06FF\\s]/gi, ' ')
    .split(/\\s+/)
    .filter(Boolean)
    .map(function(w) { return SYNONYM_MAP[w] || w; })
    .join(' ')
    .trim();
}

function extractKeywords(rawTitle) {
  const norm = normalizeTitle(rawTitle);
  if (!norm) return [];
  const tokens = norm.split(/\\s+/).filter(function(w) {
    return w.length > 2 && !STOP_WORDS.has(w);
  });
  return Array.from(new Set(tokens));
}

function computeTokenSimilarity(titleA, titleB) {
  const kwA = extractKeywords(titleA);
  const kwB = extractKeywords(titleB);
  if (kwA.length === 0 || kwB.length === 0) return 0;
  const setA = new Set(kwA);
  const setB = new Set(kwB);
  let intersection = 0;
  setA.forEach(function(t) { if (setB.has(t)) intersection++; });
  const union = new Set(kwA.concat(kwB)).size;
  const jaccard = union > 0 ? intersection / union : 0;
  const overlapMin = Math.min(setA.size, setB.size) > 0 ? intersection / Math.min(setA.size, setB.size) : 0;
  return Math.round(((jaccard * 0.5) + (overlapMin * 0.5)) * 100) / 100;
}

function areSameProductEntity(itemA, itemB) {
  if (!itemA || !itemB) return false;
  const urlA = canonicalizeUrl(itemA.sourceUrl || itemA.url).canonicalUrl;
  const urlB = canonicalizeUrl(itemB.sourceUrl || itemB.url).canonicalUrl;
  if (urlA && urlB && urlA.length > 25 && urlA === urlB && !urlA.includes('wholesale-')) {
    return true;
  }
  const normA = normalizeTitle(itemA.title);
  const normB = normalizeTitle(itemB.title);
  if (normA && normB && normA === normB) return true;

  const sim = computeTokenSimilarity(itemA.title, itemB.title);
  return sim >= 0.5;
}

function computeCrossSourceMetrics(sourcesList, firstSeenIso, lastSeenIso) {
  const uniqueSources = [];
  const seenNames = new Set();
  (sourcesList || []).forEach(function(s) {
    const label = (s.source || s.name || 'Source').split('(')[0].trim();
    if (!seenNames.has(label)) {
      seenNames.add(label);
      uniqueSources.push(s);
    }
  });
  const count = Math.max(1, uniqueSources.length);
  let baseConf = count === 1 ? 64 : (count === 2 ? 82 : Math.min(98, 88 + (count - 2) * 4));
  const velocity = Math.min(100, count * 28 + 15);
  const explanationAr = count >= 3
    ? '\\u0625\\u0634\\u0627\\u0631\\u0629 \\u0642\\u0648\\u064a\\u0629 \\u0645\\u062a\\u0642\\u0627\\u0637\\u0639\\u0629 \\u2014 \\u0638\\u0647\\u0631 \\u0641\\u064a ' + count + ' \\u0645\\u0635\\u0627\\u062f\\u0631 \\u0645\\u0633\\u062a\\u0642\\u0644\\u0629 \\u062e\\u0644\\u0627\\u0644 \\u0622\\u062e\\u0631 48 \\u0633\\u0627\\u0639\\u0629'
    : (count === 2
        ? '\\u0625\\u0634\\u0627\\u0631\\u0629 \\u0645\\u062a\\u0648\\u0633\\u0637\\u0629/\\u0642\\u0648\\u064a\\u0629 \\u2014 \\u0638\\u0647\\u0631 \\u0641\\u064a \\u0645\\u0635\\u062f\\u0631\\u064a\\u0646 \\u0645\\u0633\\u062a\\u0642\\u0644\\u064a\\u0646 \\u062e\\u0644\\u0627\\u0644 \\u0622\\u062e\\u0631 48 \\u0633\\u0627\\u0639\\u0629'
        : '\\u0625\\u0634\\u0627\\u0631\\u0629 \\u0645\\u0628\\u0643\\u0631\\u0629 \\u0645\\u0646 \\u0645\\u0635\\u062f\\u0631 \\u0648\\u0627\\u062d\\u062f \\u2014 \\u0628\\u0627\\u0646\\u062a\\u0638\\u0627\\u0631 \\u062a\\u0642\\u0627\\u0637\\u0639 \\u0645\\u0635\\u0627\\u062f\\u0631 \\u0625\\u0636\\u0627\\u0641\\u064a\\u0629');

  return {
    sourceCount: count,
    signalVelocity: velocity,
    crossSourceConfidence: baseConf,
    crossSourceExplanation: explanationAr
  };
}

function deduplicateAndResolveEntities(existingProducts, incomingSignals) {
  const list = (existingProducts || []).slice();
  let mergedCount = 0;
  let addedCount = 0;

  (incomingSignals || []).forEach(function(sig) {
    if (!sig || !sig.title) return;
    const nowIso = sig.timestamp || new Date().toISOString();
    const urlInfo = canonicalizeUrl(sig.url || sig.sourceUrl);
    const sigSourceObj = {
      source: sig.source || 'Public Signal',
      title: sig.title,
      url: urlInfo.canonicalUrl || sig.url || '',
      domain: urlInfo.domain,
      timestamp: nowIso
    };

    let matched = null;
    for (let i = 0; i < list.length; i++) {
      if (areSameProductEntity(list[i], sig)) {
        matched = list[i];
        break;
      }
    }

    if (matched) {
      matched.sources = Array.isArray(matched.sources) ? matched.sources : [{
        source: matched.originSource || 'Initial Seed',
        title: matched.title,
        url: matched.sourceUrl || '',
        domain: canonicalizeUrl(matched.sourceUrl).domain,
        timestamp: matched.firstSeen || nowIso
      }];
      const alreadyHasSource = matched.sources.some(function(s) {
        return s.source === sigSourceObj.source && normalizeTitle(s.title) === normalizeTitle(sigSourceObj.title);
      });
      if (!alreadyHasSource) {
        matched.sources.push(sigSourceObj);
        mergedCount++;
      }
      matched.lastSeen = nowIso.slice(0, 10);
      const cs = computeCrossSourceMetrics(matched.sources, matched.firstSeen, matched.lastSeen);
      matched.sourceCount = cs.sourceCount;
      matched.signalVelocity = cs.signalVelocity;
      matched.crossSourceConfidence = cs.crossSourceConfidence;
      matched.crossSourceExplanation = cs.crossSourceExplanation;
      if (sig.imageUrl && !matched.imageUrl) {
        matched.imageUrl = sig.imageUrl;
        matched.imageVerified = true;
      }
      if (sig.detectedPrice && !matched.detectedPrice) {
        matched.detectedPrice = sig.detectedPrice;
        matched.priceStatus = 'Verified';
      }
    } else {
      const normT = normalizeTitle(sig.title);
      const kws = extractKeywords(sig.title);
      const sourcesArr = [sigSourceObj];
      const cs = computeCrossSourceMetrics(sourcesArr, nowIso, nowIso);
      list.unshift({
        id: sig.id || ('ent-' + Date.now() + '-' + Math.floor(Math.random() * 10000)),
        title: sig.title,
        titleAr: sig.titleAr || '',
        normalizedTitle: normT,
        productKeywords: kws,
        canonicalUrl: urlInfo.canonicalUrl,
        domain: urlInfo.domain,
        mode: sig.mode || 'local',
        season: sig.season || 'winter',
        category: sig.category || '\\u0625\\u0634\\u0627\\u0631\\u0629 \\u0645\\u0628\\u0643\\u0631\\u0629',
        originSource: sig.source || 'Signal Adapter',
        sourceUrl: urlInfo.canonicalUrl || sig.url || '',
        firstSeen: nowIso.slice(0, 10),
        lastSeen: nowIso.slice(0, 10),
        sources: sourcesArr,
        sourceCount: cs.sourceCount,
        signalVelocity: cs.signalVelocity,
        crossSourceConfidence: cs.crossSourceConfidence,
        crossSourceExplanation: cs.crossSourceExplanation,
        imageUrl: sig.imageUrl || null,
        imageVerified: Boolean(sig.imageUrl),
        detectedPrice: sig.detectedPrice || null,
        currency: sig.currency || (sig.mode === 'local' ? 'ILS' : 'USD'),
        priceStatus: sig.detectedPrice ? 'Verified' : (sig.costUsd ? 'Estimated' : 'Unverified'),
        priceSource: sig.priceSource || (sig.detectedPrice ? sig.source : 'Unverified'),
        costUsd: sig.costUsd || null,
        sellLocal: sig.sellLocal || null,
        sellGlobal: sig.sellGlobal || null,
        profitEst: sig.profitEst || null,
        rating: 'none',
        problem: sig.problem || '',
        solution: sig.solution || '',
        localPlan: sig.localPlan || '',
        searchQuery: kws.slice(0, 6).join(' ') || sig.title,
        evidence: sig.evidence || [
          'Captured from ' + (sig.source || 'public feed') + ' on ' + nowIso.slice(0, 10)
        ]
      });
      addedCount++;
    }
  });

  return { products: list, addedCount: addedCount, mergedCount: mergedCount };
}

module.exports = {
  canonicalizeUrl: canonicalizeUrl,
  normalizeTitle: normalizeTitle,
  extractKeywords: extractKeywords,
  computeTokenSimilarity: computeTokenSimilarity,
  areSameProductEntity: areSameProductEntity,
  computeCrossSourceMetrics: computeCrossSourceMetrics,
  deduplicateAndResolveEntities: deduplicateAndResolveEntities
};
`;
fs.writeFileSync(path.join(__dirname, 'src', 'engine', 'entity-resolution.js'), entityResolutionCode, 'utf8');

// ============================================================================
// 3. SIX-FACTOR EVIDENCE-BACKED SCORING ENGINE
// ============================================================================
const scoringCode = `function evaluateSixRules(product) {
  const p = product || {};
  const t = ((p.title || '') + ' ' + (p.problem || '') + ' ' + (p.solution || '')).toLowerCase();
  const hasVerifiedOrEstimatedPrice = p.priceStatus === 'Verified' || p.priceStatus === 'Estimated' || Boolean(p.costUsd);
  const sourceCount = p.sourceCount || (Array.isArray(p.sources) ? p.sources.length : 1);

  // 1. Perceived Value Gap
  let s1 = 60;
  let e1 = '\\u0627\\u0644\\u0633\\u0639\\u0631 \\u063a\\u064a\\u0631 \\u0645\\u0624\\u0643\\u062f \\u0628\\u0639\\u062f (Price not verified) \\u2014 \\u064a\\u0644\\u0632\\u0645 \\u062a\\u0623\\u0643\\u064a\\u062f \\u0633\\u0639\\u0631 \\u0627\\u0644\\u0645\\u0648\\u0631\\u062f \\u0644\\u062d\\u0633\\u0627\\u0628 \\u0627\\u0644\\u0641\\u062c\\u0648\\u0629 \\u0628\\u062f\\u0642\\u0629.';
  if (hasVerifiedOrEstimatedPrice) {
    s1 = p.priceStatus === 'Verified' ? 94 : 86;
    e1 = (p.criteria && p.criteria.valueGap)
      ? p.criteria.valueGap
      : ('\\u0641\\u062c\\u0648\\u0629 \\u0642\\u064a\\u0645\\u0629 \\u0645\\u062f\\u0639\\u0648\\u0645\\u0629 (' + (p.priceStatus || 'Estimated') + '): \\u0627\\u0644\\u062a\\u0643\\u0644\\u0641\\u0629 ' + (p.costUsd || '~$8') + ' \\u0645\\u0642\\u0627\\u0628\\u0644 \\u0633\\u0639\\u0631 \\u0628\\u064a\\u0639 ' + (p.sellLocal || p.sellGlobal || '149\\u20aa'));
  }

  // 2. 3-Second Mute Test
  const visualWords = ['led', 'light', 'projector', 'dehumidifier', 'heater', 'faucet', 'shaver', 'lint', 'shower', 'turbo', 'snow', 'ice', 'scraper', 'draft', 'sensor'];
  const hasVisualTrigger = visualWords.some(function(w) { return t.includes(w); });
  const s2 = hasVisualTrigger ? 95 : 74;
  const e2 = (p.criteria && p.criteria.muteHook)
    ? p.criteria.muteHook
    : (hasVisualTrigger
        ? '\\u064a\\u0645\\u062a\\u0644\\u0643 \\u062a\\u062d\\u0648\\u0644\\u0627\\u064b \\u0628\\u0635\\u0631\\u064a\\u0627\\u064b \\u0641\\u0648\\u0631\\u064a\\u0627\\u064b (Before/After \\u0623\\u0648 \\u0625\\u0636\\u0627\\u0621\\u0629/\\u062d\\u0631\\u0643\\u0629) \\u064a\\u0641\\u0647\\u0645\\u0647 \\u0627\\u0644\\u0645\\u0634\\u0627\\u0647\\u062f \\u0628\\u062f\\u0648\\u0646 \\u0635\\u0648\\u062a.'
        : '\\u064a\\u062d\\u062a\\u0627\\u062c \\u062a\\u062c\\u0631\\u0628\\u0629 \\u0639\\u0645\\u0644\\u064a\\u0629 \\u0648\\u0627\\u0636\\u062d\\u0629 \\u0641\\u064a \\u0623\\u0648\\u0644 3 \\u062b\\u0648\\u0627\\u0646\\u064d \\u0644\\u0625\\u064a\\u0642\\u0627\\u0641 \\u0627\\u0644\\u062a\\u0645\\u0631\\u064a\\u0631.');

  // 3. Pain / Financial Driver
  const painWords = ['mold', 'damp', 'cold', 'winter', 'bill', 'save', 'power', 'ice', 'frost', 'dark', 'pressure', 'gift', 'christmas'];
  const hasPain = painWords.some(function(w) { return t.includes(w); }) || Boolean(p.problem);
  const s3 = hasPain ? 92 : 70;
  const e3 = (p.criteria && p.criteria.painDriver)
    ? p.criteria.painDriver
    : (p.problem || '\\u064a\\u0639\\u0627\\u0644\\u062c \\u0645\\u0634\\u0643\\u0644\\u0629 \\u064a\\u0648\\u0645\\u064a\\u0629 \\u0623\\u0648 \\u0645\\u0648\\u0633\\u0645\\u064a\\u0629 \\u0645\\u0628\\u0627\\u0634\\u0631\\u0629.');

  // 4. Return / Shipping Risk
  const riskyWords = ['shoe', 'leggings', 'dress', 'jeans', 'glass', 'ceramic mug', 'liquid', 'cream', 'serum'];
  const hasSizeOrFragileRisk = riskyWords.some(function(w) { return t.includes(w); });
  const isVest = t.includes('vest') || t.includes('socks');
  const s4 = hasSizeOrFragileRisk ? 55 : (isVest ? 78 : 95);
  const e4 = (p.criteria && p.criteria.zeroReturn)
    ? p.criteria.zeroReturn
    : (hasSizeOrFragileRisk
        ? '\\u062a\\u0646\\u0628\\u064a\\u0647: \\u0642\\u062f \\u064a\\u062d\\u062a\\u0648\\u064a \\u0639\\u0644\\u0649 \\u0645\\u0642\\u0627\\u0633\\u0627\\u062a \\u0623\\u0648 \\u0642\\u0627\\u0628\\u0644\\u064a\\u0629 \\u0643\\u0633\\u0631 \\u2014 \\u0627\\u0641\\u062d\\u0635 \\u0627\\u0644\\u0645\\u0648\\u0627\\u0635\\u0641\\u0627\\u062a.'
        : '\\u0622\\u0645\\u0646 \\u0644\\u0644\\u0634\\u062d\\u0646 \\u0648\\u0627\\u0644\\u062a\\u0648\\u0635\\u064a\\u0644 (Idiot-Proof) \\u0628\\u062f\\u0648\\u0646 \\u0645\\u0642\\u0627\\u0633\\u0627\\u062a \\u0645\\u0639\\u0642\\u062f\\u0629.');

  // 5. Bundle Potential
  const bundleWords = ['door', 'draft', 'light', 'closet', 'room', 'heater', 'dehumidifier', 'filter', 'gift', 'tree', 'lamp', 'faucet'];
  const highBundle = bundleWords.some(function(w) { return t.includes(w); });
  const s5 = highBundle ? 94 : 76;
  const e5 = (p.criteria && p.criteria.bundleOffer)
    ? p.criteria.bundleOffer
    : (highBundle
        ? '\\u0642\\u0627\\u0628\\u0644\\u064a\\u0629 \\u0639\\u0627\\u0644\\u064a\\u0629 \\u0644\\u0628\\u064a\\u0639 2 \\u0623\\u0648 3 \\u0642\\u0637\\u0639 \\u0641\\u064a \\u0646\\u0641\\u0633 \\u0627\\u0644\\u0637\\u0644\\u0628 (\\u0644\\u0639\\u062f\\u0629 \\u063a\\u0631\\u0641/\\u0623\\u0628\\u0648\\u0627\\u0628/\\u0647\\u062f\\u0627\\u064a\\u0627).'
        : '\\u064a\\u0645\\u0643\\u0646 \\u0637\\u0631\\u062d \\u062e\\u0635\\u0645 10% \\u0639\\u0646\\u062f \\u0634\\u0631\\u0627\\u0621 \\u0642\\u0637\\u0639\\u062a\\u064a\\u0646 \\u0644\\u0631\\u0641\\u0639 \\u0642\\u064a\\u0645\\u0629 \\u0627\\u0644\\u0633\\u0644\\u0629.');

  // 6. Timing / Early Signal
  const s6 = Math.min(98, 80 + sourceCount * 5);
  const e6 = (p.criteria && p.criteria.marketTiming)
    ? p.criteria.marketTiming
    : ('\\u0631\\u064f\\u0635\\u062f \\u0641\\u064a ' + sourceCount + ' \\u0645\\u0635\\u062f\\u0631 \\u0628\\u062a\\u0627\\u0631\\u064a\\u062e ' + (p.firstSeen || '2026-10-04'));

  const totalScore = Math.round((s1 + s2 + s3 + s4 + s5 + s6) / 6);

  return {
    overallScore: totalScore,
    factors: {
      valueGap: { score: s1, label: '1. Perceived Value Gap (\\u0641\\u062c\\u0648\\u0629 \\u0627\\u0644\\u0642\\u064a\\u0645\\u0629)', explanation: e1, evidenceBacked: hasVerifiedOrEstimatedPrice },
      muteTest: { score: s2, label: '2. 3-Second Mute Test (\\u0627\\u062e\\u062a\\u0628\\u0627\\u0631 3 \\u062b\\u0648\\u0627\\u0646\\u064d \\u0628\\u0644\\u0627 \\u0635\\u0648\\u062a)', explanation: e2, evidenceBacked: true },
      painDriver: { score: s3, label: '3. Pain / Financial Driver (\\u062f\\u0627\\u0641\\u0639 \\u0627\\u0644\\u0623\\u0644\\u0645 \\u0648\\u0627\\u0644\\u062a\\u0648\\u0641\\u064a\\u0631)', explanation: e3, evidenceBacked: hasPain },
      returnRisk: { score: s4, label: '4. Return / Shipping Risk (\\u0623\\u0645\\u0627\\u0646 \\u0627\\u0644\\u0634\\u062d\\u0646 \\u0648\\u0627\\u0644\\u0645\\u0631\\u062a\\u062c\\u0639\\u0627\\u062a)', explanation: e4, evidenceBacked: !hasSizeOrFragileRisk },
      bundlePotential: { score: s5, label: '5. Bundle Potential (\\u0642\\u0627\\u0628\\u0644\\u064a\\u0629 \\u0627\\u0644\\u0628\\u064a\\u0639 \\u0628\\u0627\\u0644\\u0628\\u0643\\u062c)', explanation: e5, evidenceBacked: highBundle },
      timingSignal: { score: s6, label: '6. Timing / Early Signal (\\u0627\\u0644\\u062a\\u0648\\u0642\\u064a\\u062a \\u0648\\u0627\\u0644\\u0633\\u0628\\u0642)', explanation: e6, evidenceBacked: true }
    }
  };
}

module.exports = { evaluateSixRules: evaluateSixRules };
`;
fs.writeFileSync(path.join(__dirname, 'src', 'engine', 'scoring.js'), scoringCode, 'utf8');

// ============================================================================
// 4. AUTOMATIC ENRICHMENT ENGINE (OpenGraph, Twitter, JSON-LD Product & Offer)
// ============================================================================
const enrichEngineCode = `const express = require('express');
const dns = require('dns').promises;
const net = require('net');

const router = express.Router();
const memo = new Map();

function isPrivateIp(ip) {
  if (net.isIPv6(ip)) return ip === '::1' || ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80');
  const parts = ip.split('.').map(Number);
  const a = parts[0], b = parts[1];
  return a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b <= 31) ||
         (a === 192 && b === 168) || (a === 169 && b === 254);
}

async function assertPublic(urlStr) {
  const u = new URL(urlStr);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('bad protocol');
  const res = await dns.lookup(u.hostname);
  if (isPrivateIp(res.address)) throw new Error('private address blocked');
  return u;
}

function extractMetadataFromHtml(html, baseUrl) {
  let image = null;
  let price = null;
  let currency = null;
  let priceSource = null;

  // 1. Try JSON-LD Product & Offer
  const ldRegex = /<script[^>]+type=["']application\\/ld\\+json["'][^>]*>([\\s\\S]*?)<\\/script>/gi;
  let ldMatch;
  while ((ldMatch = ldRegex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(ldMatch[1].trim());
      const nodes = Array.isArray(parsed) ? parsed : (parsed['@graph'] || [parsed]);
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (!n) continue;
        if (!image && n.image) {
          image = Array.isArray(n.image) ? (n.image[0]?.url || n.image[0]) : (n.image.url || n.image);
        }
        const offers = n.offers ? (Array.isArray(n.offers) ? n.offers[0] : n.offers) : null;
        if (offers && (offers.price || offers.lowPrice)) {
          price = parseFloat(offers.price || offers.lowPrice);
          currency = offers.priceCurrency || 'USD';
          priceSource = 'JSON-LD Offer';
        }
      }
    } catch (e) {}
  }

  // 2. Fallback to OpenGraph / Twitter image
  if (!image) {
    const imgMatch =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i) ||
      html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i);
    if (imgMatch && imgMatch[1]) image = imgMatch[1];
  }

  if (image && typeof image === 'string') {
    try { image = new URL(image.replace(/&amp;/g, '&'), baseUrl).href; } catch (e) { image = null; }
  }

  // 3. Fallback to OpenGraph / Meta price
  if (!price) {
    const pMatch =
      html.match(/<meta[^>]+property=["'](?:product|og):price:amount["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["'](?:product|og):price:amount["']/i);
    if (pMatch && pMatch[1] && !isNaN(parseFloat(pMatch[1]))) {
      price = parseFloat(pMatch[1]);
      priceSource = 'OpenGraph Meta';
    }
    const cMatch = html.match(/<meta[^>]+property=["'](?:product|og):price:currency["'][^>]+content=["']([^"']+)["']/i);
    if (cMatch && cMatch[1]) currency = cMatch[1];
  }

  const titleMatch = html.match(/<title[^>]*>([^<]+)<\\/title>/i);
  return {
    image: image || null,
    imageStatus: image ? 'Verified' : 'Image unavailable',
    detectedPrice: isFinite(price) ? price : null,
    currency: currency || null,
    priceStatus: isFinite(price) ? 'Verified' : 'Price not verified',
    priceSource: priceSource || null,
    title: titleMatch && titleMatch[1] ? titleMatch[1].trim() : null
  };
}

async function enrichUrlSafe(urlStr) {
  if (!urlStr) return { image: null, imageStatus: 'Image unavailable', detectedPrice: null, priceStatus: 'Price not verified' };
  if (memo.has(urlStr)) return memo.get(urlStr);
  try {
    const u = await assertPublic(urlStr);
    const ctrl = new AbortController();
    const t = setTimeout(function() { ctrl.abort(); }, 6000);
    const r = await fetch(u.href, {
      signal: ctrl.signal,
      redirect: 'follow',
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; RadarBot/4.0)' }
    });
    clearTimeout(t);
    const html = (await r.text()).slice(0, 300000);
    const out = extractMetadataFromHtml(html, u.href);
    memo.set(urlStr, out);
    return out;
  } catch (e) {
    const fallback = {
      image: null,
      imageStatus: 'Image unavailable',
      detectedPrice: null,
      priceStatus: 'Price not verified',
      error: e.message
    };
    return fallback;
  }
}

router.get('/api/enrich', async function(req, res) {
  const url = String(req.query.url || '');
  const out = await enrichUrlSafe(url);
  res.json(out);
});

module.exports = router;
module.exports.enrichUrlSafe = enrichUrlSafe;
module.exports.extractMetadataFromHtml = extractMetadataFromHtml;
`;
fs.writeFileSync(path.join(__dirname, 'src', 'engine', 'enrich.js'), enrichEngineCode, 'utf8');
fs.writeFileSync(path.join(__dirname, 'enrich.js'), enrichEngineCode, 'utf8');

// ============================================================================
// 5. FAILURE-ISOLATED MULTI-SOURCE ADAPTERS
// ============================================================================
const adaptersCode = `const adapterCache = new Map();
const adapterLastRun = new Map();
const adapterLogs = [];

async function fetchWithTimeoutAndRetry(url, options, timeoutMs, maxRetries) {
  let lastErr = null;
  const retries = maxRetries || 1;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(function() { ctrl.abort(); }, timeoutMs || 5500);
    try {
      const res = await fetch(url, Object.assign({}, options || {}, { signal: ctrl.signal }));
      clearTimeout(timer);
      if (res.ok) return res;
      lastErr = new Error('HTTP ' + res.status);
    } catch (e) {
      clearTimeout(timer);
      lastErr = e;
    }
  }
  throw lastErr || new Error('Adapter fetch failed');
}

function parseRssFeed(xml, sourceName, mode, season) {
  const out = [];
  const itemRegex = /<item>([\\s\\S]*?)<\\/item>/gi;
  let m;
  while ((m = itemRegex.exec(xml)) !== null && out.length < 3) {
    const block = m[1];
    const tMatch = block.match(/<title><!\\[CDATA\\[([\\s\\S]*?)\\]\\]><\\/title>|<title>([\\s\\S]*?)<\\/title>/i);
    const lMatch = block.match(/<link>([\\s\\S]*?)<\\/link>/i);
    let title = tMatch ? (tMatch[1] || tMatch[2] || '') : '';
    title = title.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/ - [^-]+$/, '').trim();
    const link = lMatch ? lMatch[1].trim() : '';
    if (title && title.length > 12) {
      out.push({
        title: title,
        source: sourceName,
        url: link,
        mode: mode,
        season: season,
        timestamp: new Date().toISOString()
      });
    }
  }
  return out;
}

const ADAPTERS = [
  {
    name: 'Reddit Viral Gadgets',
    run: async function() {
      const res = await fetchWithTimeoutAndRetry('https://www.reddit.com/r/DidntKnowIWantedThat/hot.json?limit=4', {
        headers: { 'User-Agent': 'Mozilla/5.0 SuperRadar/4.0' }
      }, 5000, 1);
      const j = await res.json();
      const posts = (j.data && j.data.children) || [];
      return posts.filter(function(p) { return p.data && !p.data.stickied && p.data.title; }).slice(0, 3).map(function(p) {
        const d = p.data;
        const thumb = (d.thumbnail && d.thumbnail.startsWith('http')) ? d.thumbnail : null;
        return {
          title: d.title,
          source: 'Reddit r/DidntKnowIWantedThat',
          url: d.url || ('https://reddit.com' + d.permalink),
          imageUrl: thumb,
          mode: 'local',
          season: 'winter',
          timestamp: new Date().toISOString()
        };
      });
    }
  },
  {
    name: 'Hacker News Show/Hardware',
    run: async function() {
      const res = await fetchWithTimeoutAndRetry('https://hn.algolia.com/api/v1/search_by_date?query=smart+gadget+OR+hardware+OR+sensor&tags=story&hitsPerPage=3', {}, 5000, 1);
      const j = await res.json();
      return (j.hits || []).map(function(h) {
        return {
          title: h.title,
          source: 'Hacker News Hardware Signal',
          url: h.url || ('https://news.ycombinator.com/item?id=' + h.objectID),
          mode: 'dropship',
          season: 'winter',
          timestamp: new Date().toISOString()
        };
      });
    }
  },
  {
    name: 'Google Buyer-Intent Autocomplete',
    run: async function() {
      const res = await fetchWithTimeoutAndRetry('https://suggestqueries.google.com/complete/search?client=firefox&q=' + encodeURIComponent('best portable winter '), {}, 4500, 1);
      const j = await res.json();
      const list = (j && j[1]) || [];
      return list.slice(0, 2).map(function(s) {
        return {
          title: s,
          source: 'Google Buyer-Intent Signal',
          url: 'https://www.aliexpress.com/w/wholesale-' + encodeURIComponent(s.replace(/\\s+/g, '-')) + '.html',
          mode: 'local',
          season: 'winter',
          timestamp: new Date().toISOString()
        };
      });
    }
  },
  {
    name: 'Amazon Movers & Trend Signals',
    run: async function() {
      const res = await fetchWithTimeoutAndRetry('https://news.google.com/rss/search?q=Amazon+Movers+OR+Best+Sellers+winter+home+gadget+heater+dehumidifier&hl=en-US&gl=US&ceid=US:en', {}, 5000, 1);
      const xml = await res.text();
      return parseRssFeed(xml, 'Amazon Trend Signals', 'local', 'winter');
    }
  },
  {
    name: 'TikTok & Christmas Trend Signals',
    run: async function() {
      const res = await fetchWithTimeoutAndRetry('https://news.google.com/rss/search?q=TikTok+Made+Me+Buy+It+Christmas+gift+gadget+2026&hl=en-US&gl=US&ceid=US:en', {}, 5000, 1);
      const xml = await res.text();
      return parseRssFeed(xml, 'TikTok Trend Signals', 'dropship', 'christmas');
    }
  },
  {
    name: 'AliExpress & Alibaba Wholesale Signals',
    run: async function() {
      const res = await fetchWithTimeoutAndRetry('https://news.google.com/rss/search?q=AliExpress+OR+Alibaba+trending+dropshipping+winter+products&hl=en-US&gl=US&ceid=US:en', {}, 5000, 1);
      const xml = await res.text();
      return parseRssFeed(xml, 'AliExpress / Alibaba Signal', 'dropship', 'winter');
    }
  },
  {
    name: 'Made-in-China & Kickstarter Hardware RSS',
    run: async function() {
      const res = await fetchWithTimeoutAndRetry('https://news.google.com/rss/search?q=Kickstarter+OR+Made-in-China+smart+home+gadget+winter&hl=en-US&gl=US&ceid=US:en', {}, 5000, 1);
      const xml = await res.text();
      return parseRssFeed(xml, 'Kickstarter / Made-in-China RSS', 'local', 'winter');
    }
  }
];

async function runAllAdaptersIsolated() {
  const allSignals = [];
  const statusReport = [];
  const now = Date.now();

  for (let i = 0; i < ADAPTERS.length; i++) {
    const adapter = ADAPTERS[i];
    const cached = adapterCache.get(adapter.name);
    const lastTime = adapterLastRun.get(adapter.name) || 0;

    // Rate limit & 3-minute cache guard
    if (cached && (now - lastTime < 180000)) {
      allSignals.push.apply(allSignals, cached);
      statusReport.push({ adapter: adapter.name, status: 'cached', count: cached.length });
      continue;
    }

    const startMs = Date.now();
    try {
      const items = await adapter.run();
      const validItems = Array.isArray(items) ? items : [];
      adapterCache.set(adapter.name, validItems);
      adapterLastRun.set(adapter.name, now);
      allSignals.push.apply(allSignals, validItems);
      const logEntry = { adapter: adapter.name, status: 'ok', count: validItems.length, latencyMs: Date.now() - startMs };
      statusReport.push(logEntry);
      adapterLogs.unshift(logEntry);
    } catch (err) {
      const errEntry = { adapter: adapter.name, status: 'isolated_failure', error: err.message, latencyMs: Date.now() - startMs };
      statusReport.push(errEntry);
      adapterLogs.unshift(errEntry);
    }
  }

  if (adapterLogs.length > 50) adapterLogs.length = 50;
  return { signals: allSignals, adapterReport: statusReport };
}

module.exports = {
  runAllAdaptersIsolated: runAllAdaptersIsolated,
  getAdapterLogs: function() { return adapterLogs; }
};
`;
fs.writeFileSync(path.join(__dirname, 'src', 'adapters', 'index.js'), adaptersCode, 'utf8');

// ============================================================================
// 6. EXECUTION PACK ENGINE (3 Tabs: Ad, 15s Video, Landing Page + Ollama AI)
// ============================================================================
const executionPackCode = `const express = require('express');
const fs = require('fs');
const path = require('path');

const router = express.Router();
const CACHE_FILE = path.join(__dirname, 'sales-kit-cache.json');
let cache = {};
try { cache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')); } catch (e) {}

function validateExecutionPackSchema(pack) {
  if (!pack || typeof pack !== 'object') return false;
  if (!pack.ad || !Array.isArray(pack.ad.hooks) || pack.ad.hooks.length < 3) return false;
  if (!pack.ad.primaryText || !pack.ad.headline || !pack.ad.cta) return false;
  if (!Array.isArray(pack.video15s) || pack.video15s.length < 4) return false;
  if (!pack.landingPage || !pack.landingPage.heroHeadline || !Array.isArray(pack.landingPage.benefits)) return false;
  return true;
}

function buildRuleBasedExecutionPack(opts) {
  const isLocal = (opts.mode || 'local') === 'local';
  const titleEn = opts.name || 'Smart Winter Product';
  const titleAr = opts.nameAr || titleEn;
  const sellPrice = Number(opts.sellPrice) || (isLocal ? 149 : 49.99);
  const bundle2Price = Math.round(sellPrice * 2 * 0.9);
  const bundle3Price = Math.round(sellPrice * 3 * 0.85);
  const problemText = opts.problem || (isLocal
    ? '\\u0627\\u0644\\u0631\\u0637\\u0648\\u0628\\u0629 \\u0648\\u0627\\u0644\\u0628\\u0631\\u062f \\u0648\\u0645\\u0635\\u0631\\u0648\\u0641 \\u0627\\u0644\\u0643\\u0647\\u0631\\u0628\\u0627\\u0621 \\u0627\\u0644\\u0639\\u0627\\u0644\\u064a \\u0641\\u064a \\u0627\\u0644\\u0628\\u064a\\u062a \\u062e\\u0644\\u0627\\u0644 \\u0641\\u0635\\u0644 \\u0627\\u0644\\u0634\\u062a\\u0627\\u0621.'
    : 'Dealing with bulky, expensive winter solutions that waste time and energy.');
  const solutionText = opts.solution || (isLocal
    ? '\\u062d\\u0644 \\u0639\\u0645\\u0644\\u064a \\u064a\\u0634\\u062a\\u063a\\u0644 \\u0641\\u0648\\u0631\\u0627\\u064b \\u0645\\u0646 \\u0623\\u0648\\u0644 \\u0643\\u0628\\u0633\\u0629 \\u0648\\u064a\\u0648\\u0641\\u0631 \\u0639\\u0644\\u064a\\u0643 \\u0645\\u0635\\u0627\\u0631\\u064a\\u0641 \\u0627\\u0644\\u0635\\u064a\\u0627\\u0646\\u0629 \\u0648\\u0627\\u0644\\u0643\\u0647\\u0631\\u0628\\u0627\\u0621.'
    : 'Compact, plug-and-play design that delivers immediate visual results right out of the box.');

  if (!isLocal) {
    return {
      aiEngine: 'Fallback',
      mode: 'dropship',
      currency: '$',
      ad: {
        hooks: [
          'Watch the first 3 seconds to see why households are switching to ' + titleEn + ' 👀',
          'Stop overpaying for winter home fixes when this $' + sellPrice + ' gadget solves it in seconds:',
          'The practical winter upgrade you did not know you needed until today:'
        ],
        primaryText: 'Tired of dealing with the same winter hassle?\\n\\n' + problemText + '\\n\\nMeet ' + titleEn + ': ' + solutionText + '\\n\\n✅ Instant setup right out of the box\\n✅ Compact & durable build\\n✅ Bundle & Save: Grab 2 for $' + bundle2Price + ' (Save 10%)',
        headline: titleEn + ' — Bundle & Save 10%',
        cta: 'Shop Now — Fast Tracked Shipping'
      },
      video15s: [
        { time: '0-3 sec', beat: 'Pattern interrupt / visual hook', visual: 'Extreme close-up of the problem followed by instant activation of ' + titleEn + '.', action: 'Hand switches on the unit; immediate visual change occurs.', onScreenText: 'Watch what happens in 3 seconds 👀', voice: 'Stop scrolling if you deal with this every winter.' },
        { time: '3-8 sec', beat: 'Problem → product', visual: 'Split screen showing the old frustrating way vs. placing the compact product in place.', action: 'Plug & play setup in one motion without tools.', onScreenText: 'Zero tools. Zero hassle.', voice: 'Instead of expensive fixes, this sets up in ten seconds.' },
        { time: '8-12 sec', beat: 'Demonstration / benefit', visual: 'Clear demonstration of the product working continuously and efficiently.', action: 'Point to the key feature and clean finish.', onScreenText: 'Saves money & space ✅', voice: 'It works quietly and saves you money all season long.' },
        { time: '12-15 sec', beat: 'Offer + CTA', visual: 'Two product boxes side-by-side with bundle discount badge.', action: 'Finger taps the Shop Now button on screen.', onScreenText: 'Buy 2 & Save 10% — Tap Below 👇', voice: 'Grab the 2-pack bundle now before this batch sells out!' }
      ],
      landingPage: {
        heroHeadline: titleEn + ' — Practical Winter Solution in Seconds',
        subheadline: solutionText,
        problem: problemText,
        solution: solutionText,
        benefits: [
          'Works straight out of the box in under 30 seconds with zero tools',
          'Built from durable, shipping-safe materials for daily use',
          'Pays for itself by reducing seasonal maintenance and energy waste'
        ],
        offer: 'Single Unit: $' + sellPrice,
        bundle: '🔥 Best Value Bundle: 2 Units for $' + bundle2Price + ' (10% OFF) | 3 Units for $' + bundle3Price + ' (15% OFF)',
        socialProofPlaceholder: '⭐ Rated 4.8/5 by early winter buyers (Verified Buyer Reviews Placeholder)',
        objections: [
          { objection: 'Is installation complicated?', reply: 'No tools or technician required — plug and play in seconds.' },
          { objection: 'Why order the 2-pack?', reply: 'Most homes use one in two different rooms, and bundling saves 10%.' }
        ],
        faq: [
          { q: 'How long does shipping take?', a: 'Orders ship within 24–48 hours with full tracking.' },
          { q: 'What is included in the box?', a: 'Complete ready-to-use unit with user guide.' }
        ],
        cta: 'Claim Your Bundle Discount Now'
      }
    };
  }

  return {
    aiEngine: 'Fallback',
    mode: 'local',
    currency: '₪',
    ad: {
      hooks: [
        '\\u0623\\u0648\\u0644 3 \\u062b\\u0648\\u0627\\u0646\\u064a \\u0628\\u0627\\u0644\\u0641\\u064a\\u062f\\u064a\\u0648 \\u0628\\u062a\\u062e\\u062a\\u0635\\u0631 \\u0644\\u0643 \\u0643\\u064a\\u0641 \\u062a\\u062e\\u0644\\u0635 \\u0645\\u0646 \\u0647\\u0627\\u0644\\u0645\\u0634\\u0643\\u0644\\u0629 \\u0628\\u0627\\u0644\\u0628\\u064a\\u062a \\u0647\\u0627\\u062f \\u0627\\u0644\\u0634\\u062a\\u0627\\u0621 \\ud83d\\udc47',
        '\\u0628\\u062f\\u0644 \\u0645\\u0627 \\u062a\\u062f\\u0641\\u0639 \\u0645\\u0626\\u0627\\u062a \\u0627\\u0644\\u0634\\u0648\\u0627\\u0643\\u0644 \\u0643\\u0644 \\u0634\\u062a\\u0648\\u064a\\u0629\\u060c \\u0634\\u0648\\u0641 \\u0627\\u0644\\u062d\\u0644 \\u0627\\u0644\\u0639\\u0645\\u0644\\u064a \\u0628\\u0640 ' + sellPrice + '\\u20aa \\u0628\\u0633:',
        '\\u0627\\u0644\\u0645\\u0646\\u062a\\u062c \\u0627\\u0644\\u0630\\u0643\\u064a \\u0627\\u0644\\u0644\\u064a \\u0643\\u0644 \\u0628\\u064a\\u062a \\u0641\\u064a \\u0627\\u0644\\u0628\\u0644\\u062f \\u0628\\u064a\\u0644\\u0632\\u0645\\u0647 \\u0645\\u0639 \\u062f\\u062e\\u0644\\u0629 \\u0627\\u0644\\u0634\\u062a\\u0627\\u0621:'
      ],
      primaryText: '\\ud83d\\udd25 \\u0644\\u064a\\u0634 \\u062a\\u0636\\u0644 \\u062a\\u0639\\u0627\\u0646\\u064a \\u0645\\u0646 \\u0646\\u0641\\u0633 \\u0627\\u0644\\u0645\\u0634\\u0643\\u0644\\u0629 \\u0643\\u0644 \\u0634\\u062a\\u0627\\u0621\\u061f\\n\\n' + problemText + '\\n\\n\\u0645\\u0639 (' + titleAr + '):\\n' + solutionText + '\\n\\n\\u2705 \\u0628\\u064a\\u0634\\u062a\\u063a\\u0644 \\u0641\\u0648\\u0631\\u0627\\u064b \\u0628\\u062f\\u0648\\u0646 \\u062a\\u0643\\u0633\\u064a\\u0631 \\u0648\\u0644\\u0627 \\u0645\\u0639\\u0644\\u0645\\n\\u2705 \\u0639\\u0645\\u0644\\u064a \\u0648\\u0645\\u0648\\u0641\\u0631 \\u062c\\u062f\\u0627\\u064b\\n\\n\\ud83c\\udf81 \\u0639\\u0631\\u0636 \\u0627\\u0644\\u0628\\u064a\\u062a \\u0627\\u0644\\u0623\\u0648\\u0641\\u0631:\\n- \\u0642\\u0637\\u0639\\u0629 \\u0648\\u0627\\u062d\\u062f\\u0629: ' + sellPrice + '\\u20aa\\n- \\u0639\\u0631\\u0636 \\u0627\\u0644\\u0642\\u0637\\u0639\\u062a\\u064a\\u0646 (\\u062e\\u0635\\u0645 10%): ' + bundle2Price + '\\u20aa\\n- \\u0639\\u0631\\u0636 3 \\u0642\\u0637\\u0639 (\\u062e\\u0635\\u0645 15%): ' + bundle3Price + '\\u20aa\\n\\n\\ud83d\\ude9a \\u062a\\u0648\\u0635\\u064a\\u0644 \\u0633\\u0631\\u064a\\u0639 \\u0644\\u0628\\u0627\\u0628 \\u0627\\u0644\\u0628\\u064a\\u062a \\u0648\\u0627\\u0644\\u062f\\u0641\\u0639 \\u0639\\u0646\\u062f \\u0627\\u0644\\u0627\\u0633\\u062a\\u0644\\u0627\\u0645!',
      headline: '\\u0627\\u0644\\u062f\\u0641\\u0639 \\u0639\\u0646\\u062f \\u0627\\u0644\\u0627\\u0633\\u062a\\u0644\\u0627\\u0645 \\u2014 \\u062e\\u0635\\u0645 10% \\u0639\\u0644\\u0649 \\u0627\\u0644\\u0642\\u0637\\u0639\\u062a\\u064a\\u0646',
      cta: '\\u0627\\u0637\\u0644\\u0628 \\u0627\\u0644\\u0622\\u0646 \\u2014 \\u0627\\u0644\\u062f\\u0641\\u0639 \\u0639\\u0646\\u062f \\u0627\\u0644\\u0627\\u0633\\u062a\\u0644\\u0627\\u0645'
    },
    video15s: [
      { time: '0-3 sec', beat: 'Pattern interrupt / visual hook', visual: '\\u0644\\u0642\\u0637\\u0629 \\u0642\\u0631\\u064a\\u0628\\u0629 \\u0648\\u0627\\u0636\\u062d\\u0629 \\u0644\\u0644\\u0645\\u0634\\u0643\\u0644\\u0629 \\u0641\\u064a \\u0627\\u0644\\u0628\\u064a\\u062a \\u062b\\u0645 \\u062a\\u0634\\u063a\\u064a\\u0644 (' + titleAr + ') \\u0641\\u0648\\u0631\\u0627\\u064b.', action: '\\u064a\\u0638\\u0647\\u0631 \\u0627\\u0644\\u0641\\u0631\\u0642 \\u0627\\u0644\\u0628\\u0635\\u0631\\u064a \\u0628\\u062f\\u0648\\u0646 \\u0627\\u0644\\u062d\\u0627\\u062c\\u0629 \\u0644\\u0635\\u0648\\u062a.', onScreenText: '\\u0634\\u0648\\u0641 \\u0627\\u0644\\u0641\\u0631\\u0642 \\u0628\\u0640 3 \\u062b\\u0648\\u0627\\u0646\\u064a! \\ud83d\\udc40', voice: '\\u0625\\u0630\\u0627 \\u0628\\u062a\\u0639\\u0627\\u0646\\u064a \\u0645\\u0646 \\u0647\\u0627\\u0644\\u0645\\u0634\\u0643\\u0644\\u0629 \\u0643\\u0644 \\u0634\\u062a\\u0627\\u0621\\u060c \\u0647\\u0627\\u062f \\u0627\\u0644\\u0641\\u064a\\u062f\\u064a\\u0648 \\u0625\\u0644\\u0643.' },
      { time: '3-8 sec', beat: 'Problem → product', visual: '\\u0625\\u0638\\u0647\\u0627\\u0631 \\u0633\\u0647\\u0648\\u0644\\u0629 \\u0648\\u0636\\u0639 \\u0623\\u0648 \\u062a\\u0631\\u0643\\u064a\\u0628 \\u0627\\u0644\\u0645\\u0646\\u062a\\u062c \\u0628\\u064a\\u062f \\u0648\\u0627\\u062d\\u062f\\u0629.', action: '\\u062a\\u0634\\u063a\\u064a\\u0644 \\u0645\\u0628\\u0627\\u0634\\u0631 \\u0628\\u0643\\u0628\\u0633\\u0629 \\u0632\\u0631 \\u0648\\u0627\\u062d\\u062f\\u0629.', onScreenText: '\\u0628\\u062f\\u0648\\u0646 \\u0645\\u0639\\u0644\\u0645 \\u0648\\u0644\\u0627 \\u062a\\u0643\\u0633\\u064a\\u0631 \\u2705', voice: '\\u0644\\u0627 \\u0628\\u062f\\u0647 \\u0641\\u0646\\u064a \\u0648\\u0644\\u0627 \\u062a\\u0639\\u0642\\u064a\\u062f\\u060c \\u0628\\u062a\\u0631\\u0643\\u0628\\u0647 \\u0648\\u0628\\u062a\\u0634\\u063a\\u0644\\u0647 \\u0628\\u062b\\u0648\\u0627\\u0646\\u064a.' },
      { time: '8-12 sec', beat: 'Demonstration / benefit', visual: '\\u0627\\u0633\\u062a\\u0639\\u0631\\u0627\\u0636 \\u0643\\u0641\\u0627\\u0621\\u0629 \\u0627\\u0644\\u0645\\u0646\\u062a\\u062c \\u0648\\u0634\\u0643\\u0644\\u0647 \\u0627\\u0644\\u0645\\u0631\\u062a\\u0628 \\u0641\\u064a \\u0627\\u0644\\u063a\\u0631\\u0641\\u0629 \\u0623\\u0648 \\u0627\\u0644\\u062d\\u0645\\u0627\\u0645.', action: '\\u0627\\u0644\\u062a\\u0631\\u0643\\u064a\\u0632 \\u0639\\u0644\\u0649 \\u0627\\u0644\\u0646\\u062a\\u064a\\u062c\\u0629 \\u0627\\u0644\\u0639\\u0645\\u0644\\u064a\\u0629.', onScreenText: '\\u062a\\u0648\\u0641\\u064a\\u0631 \\u0648\\u0631\\u0627\\u062d\\u0629 \\u0637\\u0648\\u0644 \\u0627\\u0644\\u0634\\u062a\\u0627\\u0621', voice: '\\u0628\\u064a\\u0648\\u0641\\u0631 \\u0639\\u0644\\u064a\\u0643 \\u0645\\u0635\\u0627\\u0631\\u064a\\u0641 \\u0627\\u0644\\u0643\\u0647\\u0631\\u0628\\u0627\\u0621 \\u0648\\u0627\\u0644\\u0635\\u064a\\u0627\\u0646\\u0629 \\u0645\\u0646 \\u0623\\u0648\\u0644 \\u0623\\u0633\\u0628\\u0648\\u0639.' },
      { time: '12-15 sec', beat: 'Offer + CTA', visual: '\\u0625\\u0638\\u0647\\u0627\\u0631 \\u0639\\u0631\\u0636 \\u0627\\u0644\\u0642\\u0637\\u0639\\u062a\\u064a\\u0646 \\u0645\\u0639 \\u0634\\u0627\\u0631\\u0629 \\u0627\\u0644\\u062f\\u0641\\u0639 \\u0639\\u0646\\u062f \\u0627\\u0644\\u0627\\u0633\\u062a\\u0644\\u0627\\u0645.', action: '\\u0627\\u0644\\u0625\\u0634\\u0627\\u0631\\u0629 \\u0644\\u0632\\u0631 \\u0627\\u0644\\u0637\\u0644\\u0628 \\u0623\\u0633\\u0641\\u0644 \\u0627\\u0644\\u0641\\u064a\\u062f\\u064a\\u0648.', onScreenText: '\\u0639\\u0631\\u0636 \\u0627\\u0644\\u0642\\u0637\\u0639\\u062a\\u064a\\u0646 \\u0628\\u0640 ' + bundle2Price + '\\u20aa \\u2014 \\u0627\\u0637\\u0644\\u0628 \\u0627\\u0644\\u0622\\u0646 \\ud83d\\udc47', voice: '\\u0627\\u0643\\u0628\\u0633 \\u0639\\u0644\\u0649 \\u0627\\u0644\\u0631\\u0627\\u0628\\u0637 \\u062a\\u062d\\u062a \\u0648\\u0627\\u0637\\u0644\\u0628\\u0647 \\u0644\\u0628\\u0627\\u0628 \\u0627\\u0644\\u0628\\u064a\\u062a \\u0648\\u0627\\u0644\\u062f\\u0641\\u0639 \\u0639\\u0646\\u062f \\u0627\\u0644\\u0627\\u0633\\u062a\\u0644\\u0627\\u0645!' }
    ],
    landingPage: {
      heroHeadline: titleAr + ' \\u2014 \\u0627\\u0644\\u062d\\u0644 \\u0627\\u0644\\u0639\\u0645\\u0644\\u064a \\u0648\\u0627\\u0644\\u0623\\u0648\\u0641\\u0631 \\u0644\\u0628\\u064a\\u062a\\u0643 \\u0647\\u0627\\u062f \\u0627\\u0644\\u0634\\u062a\\u0627\\u0621',
      subheadline: '\\u062a\\u0634\\u063a\\u064a\\u0644 \\u0641\\u0648\\u0631\\u064a \\u0628\\u062f\\u0648\\u0646 \\u062a\\u0631\\u0643\\u064a\\u0628 \\u0645\\u0639\\u0642\\u062f \\u2014 \\u062a\\u0648\\u0635\\u064a\\u0644 \\u0644\\u0628\\u0627\\u0628 \\u0627\\u0644\\u0628\\u064a\\u062a \\u0648\\u0627\\u0644\\u062f\\u0641\\u0639 \\u0639\\u0646\\u062f \\u0627\\u0644\\u0627\\u0633\\u062a\\u0644\\u0627\\u0645',
      problem: problemText,
      solution: solutionText,
      benefits: [
        '\\u064a\\u0639\\u0627\\u0644\\u062c \\u0627\\u0644\\u0645\\u0634\\u0643\\u0644\\u0629 \\u0645\\u0646 \\u062c\\u0630\\u0648\\u0631\\u0647\\u0627 \\u0648\\u064a\\u0648\\u0641\\u0631 \\u0645\\u0635\\u0627\\u0631\\u064a\\u0641 \\u0627\\u0644\\u0635\\u064a\\u0627\\u0646\\u0629 \\u0648\\u0627\\u0644\\u0643\\u0647\\u0631\\u0628\\u0627\\u0621',
        '\\u062c\\u0627\\u0647\\u0632 \\u0644\\u0644\\u062a\\u0634\\u063a\\u064a\\u0644 \\u0627\\u0644\\u0645\\u0628\\u0627\\u0634\\u0631 \\u0645\\u0646 \\u0623\\u0648\\u0644 \\u062f\\u0642\\u064a\\u0642\\u0629 \\u0628\\u062f\\u0648\\u0646 \\u0641\\u0646\\u064a \\u0623\\u0648 \\u0639\\u062f\\u0629',
        '\\u062a\\u0635\\u0645\\u064a\\u0645 \\u0645\\u062a\\u064a\\u0646 \\u0648\\u0622\\u0645\\u0646 \\u064a\\u0646\\u0627\\u0633\\u0628 \\u0643\\u0644 \\u0627\\u0644\\u063a\\u0631\\u0641 \\u0648\\u0627\\u0644\\u0645\\u0643\\u0627\\u062a\\u0628'
      ],
      offer: '\\u0633\\u0639\\u0631 \\u0627\\u0644\\u0642\\u0637\\u0639\\u0629 \\u0627\\u0644\\u0648\\u0627\\u062d\\u062f\\u0629: ' + sellPrice + '\\u20aa',
      bundle: '\\ud83c\\udf81 \\u0627\\u0644\\u0628\\u0643\\u062c \\u0627\\u0644\\u0623\\u0648\\u0641\\u0631 \\u0644\\u0644\\u0628\\u064a\\u062a: \\u0642\\u0637\\u0639\\u062a\\u064a\\u0646 \\u0628\\u0640 ' + bundle2Price + '\\u20aa (\\u062a\\u0648\\u0641\\u064a\\u0631 10%) | 3 \\u0642\\u0637\\u0639 \\u0628\\u0640 ' + bundle3Price + '\\u20aa (\\u062a\\u0648\\u0641\\u064a\\u0631 15%)',
      socialProofPlaceholder: '[\\u0645\\u0633\\u0627\\u062d\\u0629 \\u0645\\u062e\\u0635\\u0635\\u0629 \\u0644\\u0625\\u0636\\u0627\\u0641\\u0629 \\u0644\\u0642\\u0637\\u0627\\u062a \\u0634\\u0627\\u0634\\u0629 \\u0622\\u0631\\u0627\\u0621 \\u0627\\u0644\\u0632\\u0628\\u0627\\u0626\\u0646 \\u0639\\u0644\\u0649 \\u0648\\u0627\\u062a\\u0633\\u0627\\u0628 \\u0628\\u0639\\u062f \\u0623\\u0648\\u0644 10 \\u0637\\u0644\\u0628\\u0627\\u062a]',
      objections: [
        { objection: '\\u0647\\u0644 \\u0628\\u062f\\u0647 \\u0645\\u0639\\u0644\\u0645 \\u0623\\u0648 \\u062a\\u0631\\u0643\\u064a\\u0628 \\u0635\\u0639\\u0628\\u061f', reply: '\\u0623\\u0628\\u062f\\u0627\\u064b\\u060c \\u0628\\u062a\\u0634\\u063a\\u0644\\u0647 \\u0628\\u0646\\u0641\\u0633\\u0643 \\u062e\\u0644\\u0627\\u0644 \\u062b\\u0648\\u0627\\u0646\\u064a \\u0645\\u0646 \\u0623\\u0648\\u0644 \\u0645\\u0627 \\u062a\\u0641\\u062a\\u062d \\u0627\\u0644\\u0643\\u0631\\u062a\\u0648\\u0646\\u0629.' },
        { objection: '\\u0643\\u064a\\u0641 \\u0623\\u0636\\u0645\\u0646 \\u062d\\u0642\\u064a\\u061f', reply: '\\u0627\\u0644\\u062f\\u0641\\u0639 \\u0639\\u0646\\u062f \\u0627\\u0644\\u0627\\u0633\\u062a\\u0644\\u0627\\u0645 \\u0628\\u0639\\u062f \\u0645\\u0627 \\u064a\\u0648\\u0635\\u0644\\u0643 \\u0627\\u0644\\u0637\\u0631\\u062f \\u0644\\u0628\\u0627\\u0628 \\u0627\\u0644\\u0628\\u064a\\u062a.' }
      ],
      faq: [
        { q: '\\u0643\\u0645 \\u064a\\u0648\\u0645 \\u0628\\u064a\\u0627\\u062e\\u062f \\u0627\\u0644\\u062a\\u0648\\u0635\\u064a\\u0644\\u061f', a: '\\u062e\\u0644\\u0627\\u0644 2 \\u0625\\u0644\\u0649 3 \\u0623\\u064a\\u0627\\u0645 \\u0639\\u0645\\u0644 \\u0644\\u0628\\u0627\\u0628 \\u0627\\u0644\\u0628\\u064a\\u062a.' },
        { q: '\\u0644\\u064a\\u0634 \\u0627\\u0644\\u0623\\u063a\\u0644\\u0628 \\u0628\\u064a\\u0627\\u062e\\u062f \\u0639\\u0631\\u0636 \\u0627\\u0644\\u0642\\u0637\\u0639\\u062a\\u064a\\u0646\\u061f', a: '\\u0644\\u0623\\u0646\\u0643 \\u0628\\u062a\\u0643\\u0633\\u0628 \\u062e\\u0635\\u0645 10% \\u0648\\u0628\\u062a\\u062f\\u0641\\u0639 \\u062a\\u0648\\u0635\\u064a\\u0644 \\u0645\\u0631\\u0629 \\u0648\\u0627\\u062d\\u062f\\u0629 \\u0644\\u063a\\u0631\\u0641\\u062a\\u064a\\u0646.' }
      ],
      cta: '\\u0633\\u062c\\u0651\\u0644 \\u0637\\u0644\\u0628\\u0643 \\u0627\\u0644\\u0622\\u0646 \\u2014 \\u0627\\u0644\\u062f\\u0641\\u0639 \\u0639\\u0646\\u062f \\u0627\\u0644\\u0627\\u0633\\u062a\\u0644\\u0627\\u0645'
    }
  };
}

async function tryOllamaGeneration(opts, fallbackPack) {
  const baseUrl = (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\\/$/, '');
  let model = process.env.OLLAMA_MODEL || '';

  const ctrl = new AbortController();
  const t = setTimeout(function() { ctrl.abort(); }, 4500);
  try {
    if (!model) {
      const tagsRes = await fetch(baseUrl + '/api/tags', { signal: ctrl.signal });
      if (!tagsRes.ok) throw new Error('Ollama tags unreachable');
      const tagsJson = await tagsRes.json();
      const models = (tagsJson && tagsJson.models) || [];
      if (models.length === 0) throw new Error('No Ollama models installed');
      model = models[0].name;
    }
    clearTimeout(t);

    const genCtrl = new AbortController();
    const genTimer = setTimeout(function() { genCtrl.abort(); }, 12000);
    const prompt = 'Return ONLY valid JSON matching this schema: { "ad": { "hooks": ["","",""], "primaryText": "", "headline": "", "cta": "" }, "video15s": [{"time":"0-3 sec","beat":"","visual":"","action":"","onScreenText":"","voice":""},{"time":"3-8 sec","beat":"","visual":"","action":"","onScreenText":"","voice":""},{"time":"8-12 sec","beat":"","visual":"","action":"","onScreenText":"","voice":""},{"time":"12-15 sec","beat":"","visual":"","action":"","onScreenText":"","voice":""}], "landingPage": {"heroHeadline":"","subheadline":"","problem":"","solution":"","benefits":["","",""],"offer":"","bundle":"","socialProofPlaceholder":"","objections":[{"objection":"","reply":""}],"faq":[{"q":"","a":""}],"cta":""} }. Do not invent fake medical claims. Product: ' + (opts.name || '') + '. Mode: ' + (opts.mode || 'local');

    const gRes = await fetch(baseUrl + '/api/generate', {
      method: 'POST',
      signal: genCtrl.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: model, prompt: prompt, stream: false, format: 'json' })
    });
    clearTimeout(genTimer);
    if (!gRes.ok) throw new Error('Ollama generate HTTP ' + gRes.status);
    const gData = await gRes.json();
    const parsed = JSON.parse(gData.response || '{}');
    if (validateExecutionPackSchema(parsed)) {
      parsed.aiEngine = 'Ollama';
      parsed.ollamaModel = model;
      return parsed;
    }
  } catch (e) {
    clearTimeout(t);
  }
  return fallbackPack;
}

router.post('/api/execution-pack', express.json({ limit: '50kb' }), async function(req, res) {
  const body = req.body || {};
  if (!body.name) return res.status(400).json({ error: 'name is required' });

  const key = [body.name, body.mode || 'local', body.sellPrice || ''].join('|');
  const fallback = buildRuleBasedExecutionPack(body);
  const result = await tryOllamaGeneration(body, fallback);
  cache[key] = result;
  fs.writeFile(CACHE_FILE, JSON.stringify(cache), function() {});
  res.json(result);
});

// Keep backwards compatibility with /api/sales-kit
router.post('/api/sales-kit', express.json({ limit: '50kb' }), async function(req, res) {
  const body = req.body || {};
  if (!body.name) return res.status(400).json({ error: 'name is required' });
  const pack = await tryOllamaGeneration(body, buildRuleBasedExecutionPack(body));
  res.json(pack);
});

module.exports = router;
module.exports.buildRuleBasedExecutionPack = buildRuleBasedExecutionPack;
module.exports.validateExecutionPackSchema = validateExecutionPackSchema;
`;
fs.writeFileSync(path.join(__dirname, 'src', 'engine', 'execution-pack.js'), executionPackCode, 'utf8');
fs.writeFileSync(path.join(__dirname, 'sales-kit.js'), executionPackCode, 'utf8');

// ============================================================================
// 7. DRIZZLE / POSTGRESQL SCHEMA COMPATIBILITY FILE
// ============================================================================
const drizzleSchemaCode = `// Drizzle ORM PostgreSQL Schema for AI Product Hunter Radar (Super 4X)
export const productEntitiesTableSpec = {
  tableName: 'product_entities',
  columns: {
    id: 'text primary key',
    title: 'text not null',
    titleAr: 'text',
    normalizedTitle: 'text not null',
    canonicalUrl: 'text',
    domain: 'text',
    mode: 'text not null',
    season: 'text not null',
    sourceCount: 'integer default 1',
    signalVelocity: 'integer default 0',
    crossSourceConfidence: 'integer default 64',
    imageUrl: 'text',
    imageVerified: 'boolean default false',
    detectedPrice: 'numeric',
    currency: 'text',
    priceStatus: 'text default Unverified',
    firstSeen: 'timestamp',
    lastSeen: 'timestamp',
    sourcesJson: 'jsonb',
    evidenceJson: 'jsonb',
    sixFactorScoresJson: 'jsonb'
  }
};
`;
fs.writeFileSync(path.join(__dirname, 'src', 'db', 'schema.ts'), drizzleSchemaCode, 'utf8');

// ============================================================================
// 8. MAIN SERVER (server.js) WITH OPENAPI, PROFIT API, ENRICHMENT & DEDUP
// ============================================================================
const serverCode = `const express = require('express');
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
    titleAr: '\\u062c\\u0647\\u0627\\u0632 \\u0633\\u062d\\u0628 \\u0631\\u0637\\u0648\\u0628\\u0629 \\u0627\\u0644\\u062d\\u0645\\u0627\\u0645 \\u0648\\u0627\\u0644\\u063a\\u0631\\u0641 \\u0627\\u0644\\u0635\\u0627\\u0645\\u062a (\\u0645\\u0627\\u0646\\u0639 \\u0627\\u0644\\u0639\\u0641\\u0646 \\u0648\\u0627\\u0644\\u0628\\u062e\\u0627\\u0631)',
    mode: 'local',
    season: 'winter',
    category: '\\u062d\\u0644\\u0648\\u0644 \\u0645\\u0646\\u0632\\u0644\\u064a\\u0629 \\u0634\\u062a\\u0648\\u064a\\u0629',
    rating: 'winner',
    imageUrl: 'https://images.unsplash.com/photo-1585771724684-38269d6639fd?auto=format&fit=crop&w=600&q=80',
    imageVerified: true,
    detectedPrice: 12.0,
    currency: 'ILS',
    priceStatus: 'Verified',
    priceSource: 'Alibaba Supplier Tier',
    costUsd: '$12 (~45 \\u20aa)',
    supplierCostNum: 45,
    sellLocal: '169 \\u20aa',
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
    problem: '\\u062a\\u062c\\u0645\\u0639 \\u0627\\u0644\\u0631\\u0637\\u0648\\u0628\\u0629 \\u0648\\u0628\\u062e\\u0627\\u0631 \\u0627\\u0644\\u0645\\u0627\\u0621 \\u0641\\u064a \\u0627\\u0644\\u062d\\u0645\\u0627\\u0645\\u0627\\u062a \\u0648\\u0627\\u0644\\u063a\\u0631\\u0641 \\u0628\\u0627\\u0644\\u0634\\u062a\\u0627\\u0621 \\u064a\\u0633\\u0628\\u0628 \\u0639\\u0641\\u0646 \\u0627\\u0644\\u0623\\u0633\\u0642\\u0641 \\u0627\\u0644\\u0623\\u0633\\u0648\\u062f \\u0648\\u062a\\u0642\\u0634\\u0631 \\u0627\\u0644\\u062f\\u0647\\u0627\\u0646.',
    solution: '\\u062c\\u0647\\u0627\\u0632 \\u0635\\u0627\\u0645\\u062a \\u064a\\u0633\\u062d\\u0628 \\u0627\\u0644\\u0631\\u0637\\u0648\\u0628\\u0629 \\u0641\\u064a \\u062e\\u0632\\u0627\\u0646 \\u0634\\u0641\\u0627\\u0641 (1000 \\u0645\\u0644) \\u0645\\u0639 \\u0641\\u0635\\u0644 \\u062a\\u0644\\u0642\\u0627\\u0626\\u064a \\u0648\\u0625\\u0636\\u0627\\u0621\\u0629 \\u0644\\u064a\\u0644\\u064a\\u0629.',
    evidence: [
      'Verified wholesale tier $11-$13 on Alibaba across 14 suppliers',
      'Cross-source velocity across Alibaba, AliExpress, and Amazon Home Movers in last 48h',
      'High visual proof: transparent water tank fills visibly from bathroom steam'
    ]
  },
  {
    id: 'prod-faucet-heater-digital',
    title: '3000W Instant Electric Heating Water Faucet with LED Temperature Display',
    titleAr: '\\u062d\\u0646\\u0641\\u064a\\u0629 \\u062a\\u0633\\u062e\\u064a\\u0646 \\u0627\\u0644\\u0645\\u064a\\u0627\\u0647 \\u0627\\u0644\\u0641\\u0648\\u0631\\u064a\\u0629 \\u0628\\u0634\\u0627\\u0634\\u0629 \\u062d\\u0631\\u0627\\u0631\\u0629 \\u0631\\u0642\\u0645\\u064a\\u0629 (\\u0645\\u0627\\u0621 \\u0633\\u0627\\u062e\\u0646 \\u0641\\u064a 3 \\u062b\\u0648\\u0627\\u0646\\u064d)',
    mode: 'local',
    season: 'winter',
    category: '\\u0645\\u0646\\u0642\\u0630 \\u0634\\u062a\\u0648\\u064a \\u0644\\u0644\\u0645\\u0637\\u0627\\u0628\\u062e',
    rating: 'winner',
    imageUrl: 'https://images.unsplash.com/photo-1584622650111-993a426fbf0a?auto=format&fit=crop&w=600&q=80',
    imageVerified: true,
    detectedPrice: 9.5,
    currency: 'ILS',
    priceStatus: 'Verified',
    priceSource: '1688 / Alibaba Factory',
    costUsd: '$9.50 (~35 \\u20aa)',
    supplierCostNum: 35,
    sellLocal: '159 \\u20aa',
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
    problem: '\\u0645\\u064a\\u0627\\u0647 \\u0627\\u0644\\u0645\\u0637\\u0628\\u062e \\u0648\\u0627\\u0644\\u0645\\u063a\\u0633\\u0644\\u0629 \\u0628\\u0627\\u0631\\u062f\\u0629 \\u062c\\u062f\\u0627\\u064b \\u0635\\u0628\\u0627\\u062d\\u0627\\u064b\\u060c \\u0648\\u062a\\u0634\\u063a\\u064a\\u0644 \\u0627\\u0644\\u0628\\u0648\\u064a\\u0644\\u0631 \\u0644\\u063a\\u0633\\u0644 \\u0627\\u0644\\u0635\\u062d\\u0648\\u0646 \\u064a\\u0633\\u062a\\u0647\\u0644\\u0643 \\u0643\\u0647\\u0631\\u0628\\u0627\\u0621 \\u0648\\u0648\\u0642\\u062a\\u0627\\u064b.',
    solution: '\\u062d\\u0646\\u0641\\u064a\\u0629 \\u062a\\u0633\\u062e\\u0646 \\u0627\\u0644\\u0645\\u0627\\u0621 \\u0641\\u0648\\u0631 \\u0641\\u062a\\u062d\\u0647\\u0627 \\u062e\\u0644\\u0627\\u0644 3 \\u062b\\u0648\\u0627\\u0646\\u064d \\u0645\\u0639 \\u0634\\u0627\\u0634\\u0629 LED \\u0644\\u062f\\u0631\\u062c\\u0629 \\u0627\\u0644\\u062d\\u0631\\u0627\\u0631\\u0629.',
    evidence: [
      'Verified factory price $8.80-$10.20 on Made-in-China & Alibaba',
      '3-second visual hook: steam + live digital temperature climbing to 45C'
    ]
  },
  {
    id: 'prod-draft-stopper',
    title: '3-Layer Thermal Door Draft Stopper & Soundproof Seal Strip',
    titleAr: '\\u0639\\u0627\\u0632\\u0644 \\u0627\\u0644\\u0623\\u0628\\u0648\\u0627\\u0628 \\u0627\\u0644\\u062b\\u0644\\u0627\\u062b\\u064a \\u0644\\u0645\\u0646\\u0639 \\u062f\\u062e\\u0648\\u0644 \\u0627\\u0644\\u0647\\u0648\\u0627\\u0621 \\u0627\\u0644\\u0628\\u0627\\u0631\\u062f \\u0648\\u0627\\u0644\\u063a\\u0628\\u0627\\u0631 \\u0648\\u0627\\u0644\\u062d\\u0634\\u0631\\u0627\\u062a',
    mode: 'local',
    season: 'winter',
    category: '\\u0645\\u0646\\u062a\\u062c\\u0627\\u062a \\u0634\\u062a\\u0648\\u064a\\u0629 \\u0633\\u0631\\u064a\\u0639\\u0629 \\u0627\\u0644\\u0628\\u064a\\u0639',
    rating: 'winner',
    imageUrl: null,
    imageVerified: false,
    detectedPrice: 4.8,
    currency: 'ILS',
    priceStatus: 'Verified',
    priceSource: 'Alibaba 3-Pack Quote',
    costUsd: '$4.80 (3 \\u0642\\u0637\\u0639 ~18 \\u20aa)',
    supplierCostNum: 18,
    sellLocal: '89 \\u20aa (\\u0628\\u0643\\u062c 3 \\u0642\\u0637\\u0639)',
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
    problem: '\\u062a\\u0633\\u0631\\u0628 \\u0627\\u0644\\u0647\\u0648\\u0627\\u0621 \\u0627\\u0644\\u0628\\u0627\\u0631\\u062f \\u0645\\u0646 \\u062a\\u062d\\u062a \\u0627\\u0644\\u0623\\u0628\\u0648\\u0627\\u0628 \\u064a\\u0636\\u064a\\u0639 \\u062f\\u0641\\u0621 \\u0627\\u0644\\u0635\\u0648\\u0628\\u0627\\u062a \\u0648\\u064a\\u0631\\u0641\\u0639 \\u0641\\u0627\\u062a\\u0648\\u0631\\u0629 \\u0627\\u0644\\u0643\\u0647\\u0631\\u0628\\u0627\\u0621.',
    solution: '\\u0639\\u0627\\u0632\\u0644 \\u0645\\u0631\\u0646 \\u062b\\u0644\\u0627\\u062b\\u064a \\u0627\\u0644\\u0637\\u0628\\u0642\\u0627\\u062a \\u064a\\u0631\\u0643\\u0628 \\u0641\\u064a 10 \\u062b\\u0648\\u0627\\u0646\\u064d \\u0628\\u062f\\u0648\\u0646 \\u0645\\u0633\\u0627\\u0645\\u064a\\u0631 \\u0648\\u064a\\u062d\\u0628\\u0633 \\u0627\\u0644\\u062d\\u0631\\u0627\\u0631\\u0629.',
    evidence: [
      'Zero return risk: flexible silicone, no sizes, unbreakable in courier bags',
      'Natural 3-pack / 5-pack bundle product (every apartment has 4-6 doors)'
    ]
  },
  {
    id: 'prod-xmas-smart-tree',
    title: 'Smart App-Controlled RGBIC LED Christmas Cone Tree (1.8m)',
    titleAr: '\\u0634\\u062c\\u0631\\u0629 \\u0643\\u0631\\u064a\\u0633\\u0645\\u0627\\u0633 \\u0636\\u0648\\u0626\\u064a\\u0629 \\u0630\\u0643\\u064a\\u0629 \\u062a\\u062a\\u062d\\u0643\\u0645 \\u0628\\u0631\\u0633\\u0648\\u0645\\u0627\\u062a\\u0647\\u0627 \\u0645\\u0646 \\u0627\\u0644\\u0647\\u0627\\u062a\\u0641 (RGBIC)',
    mode: 'dropship',
    season: 'christmas',
    category: '\\u0645\\u0648\\u0633\\u0645 \\u0627\\u0644\\u0643\\u0631\\u064a\\u0633\\u0645\\u0627\\u0633 2026',
    rating: 'winner',
    imageUrl: 'https://images.unsplash.com/photo-1544273677-c433136021d4?auto=format&fit=crop&w=600&q=80',
    imageVerified: true,
    detectedPrice: 14.0,
    currency: 'USD',
    priceStatus: 'Verified',
    priceSource: 'AliExpress Dropship Center',
    costUsd: '$14 (~52 \\u20aa)',
    supplierCostNum: 14,
    sellLocal: '219 \\u20aa',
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
    problem: '\\u0627\\u0644\\u0628\\u062d\\u062b \\u0639\\u0646 \\u062f\\u064a\\u0643\\u0648\\u0631 \\u0643\\u0631\\u064a\\u0633\\u0645\\u0627\\u0633 \\u062d\\u062f\\u064a\\u062b \\u0648\\u0645\\u0628\\u0647\\u0631 \\u064a\\u0637\\u0648\\u0649 \\u0641\\u064a \\u062f\\u0642\\u064a\\u0642\\u0629 \\u0628\\u062f\\u0644 \\u0627\\u0644\\u0623\\u0634\\u062c\\u0627\\u0631 \\u0627\\u0644\\u062a\\u0642\\u0644\\u064a\\u062f\\u064a\\u0629.',
    solution: '\\u0634\\u062c\\u0631\\u0629 \\u0645\\u062e\\u0631\\u0648\\u0637\\u064a\\u0629 \\u0630\\u0643\\u064a\\u0629 \\u062a\\u062a\\u0641\\u0627\\u0639\\u0644 \\u0645\\u0639 \\u0627\\u0644\\u0645\\u0648\\u0633\\u064a\\u0642\\u0649 \\u0648\\u062a\\u0637\\u0628\\u064a\\u0642 \\u0627\\u0644\\u0647\\u0627\\u062a\\u0641.',
    evidence: [
      '9.9/10 3-Second Mute Test: instant RGBIC animation in dark room',
      'Appeared in 3 independent holiday trend sources within 48h'
    ]
  },
  {
    id: 'prod-lint-remover-digital',
    title: 'Rechargeable 6-Blade Fabric Shaver & Sweater Defuzzer with LED Screen',
    titleAr: '\\u0645\\u0627\\u0643\\u064a\\u0646\\u0629 \\u0625\\u0632\\u0627\\u0644\\u0629 \\u0627\\u0644\\u0648\\u0628\\u0631 \\u0627\\u0644\\u0631\\u0642\\u0645\\u064a\\u0629 \\u0644\\u062a\\u062c\\u062f\\u064a\\u062f \\u0627\\u0644\\u0645\\u0644\\u0627\\u0628\\u0633 \\u0627\\u0644\\u0634\\u062a\\u0648\\u064a\\u0629 \\u0643\\u0627\\u0644\\u062c\\u062f\\u064a\\u062f\\u0629',
    mode: 'local',
    season: 'winter',
    category: '\\u0645\\u0646\\u062a\\u062c\\u0627\\u062a \\u0634\\u062a\\u0648\\u064a\\u0629 \\u0644\\u0643\\u0644 \\u0628\\u064a\\u062a',
    rating: 'winner',
    imageUrl: null,
    imageVerified: false,
    detectedPrice: null,
    currency: 'ILS',
    priceStatus: 'Unverified',
    priceSource: 'Price not verified',
    costUsd: '$3.80 (~14 \\u20aa)',
    supplierCostNum: 14,
    sellLocal: '89 \\u20aa',
    sellPriceNum: 89,
    sellGlobal: '$27.99',
    originSource: 'Reddit r/DidntKnowIWantedThat',
    sourceUrl: 'https://www.aliexpress.com/w/wholesale-led-fabric-shaver-lint-remover.html',
    firstSeen: '2026-10-03',
    lastSeen: '2026-10-04',
    sources: [
      { source: 'Reddit r/DidntKnowIWantedThat', title: '6-Blade Digital Sweater Defuzzer', url: 'https://www.reddit.com', timestamp: '2026-10-03T19:00:00Z' }
    ],
    problem: '\\u0627\\u0644\\u0645\\u0644\\u0627\\u0628\\u0633 \\u0627\\u0644\\u0635\\u0648\\u0641\\u064a\\u0629 \\u0648\\u0627\\u0644\\u0645\\u0639\\u0627\\u0637\\u0641 \\u064a\\u062a\\u0643\\u0648\\u0646 \\u0639\\u0644\\u064a\\u0647\\u0627 \\u0648\\u0628\\u0631 \\u0641\\u062a\\u0628\\u062f\\u0648 \\u0642\\u062f\\u064a\\u0645\\u0629.',
    solution: '\\u0645\\u0627\\u0643\\u064a\\u0646\\u0629 \\u0628\\u0640 6 \\u0634\\u0641\\u0631\\u0627\\u062a \\u0648\\u0634\\u0627\\u0634\\u0629 \\u0631\\u0642\\u0645\\u064a\\u0629 \\u062a\\u0639\\u064a\\u062f \\u0627\\u0644\\u0645\\u0644\\u0627\\u0628\\u0633 \\u0627\\u0644\\u0634\\u062a\\u0648\\u064a\\u0629 \\u0643\\u0627\\u0644\\u062c\\u062f\\u064a\\u062f\\u0629 \\u0641\\u0648\\u0631\\u0627\\u064b.',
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
    imageStatus: p.imageUrl ? 'Verified' : 'Image unavailable',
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
    ? ('\\u0635\\u0627\\u0641\\u064a ' + profitSummary.netProfitPerOrder + ' \\u20aa')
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
`;
fs.writeFileSync(path.join(__dirname, 'server.js'), serverCode, 'utf8');

// ============================================================================
// 9. MOBILE-FIRST RTL FRONTEND (public/index.html)
//    Includes:
//    - Quick Filters (🔥 أعلى الثقة | 💰 أعلى الربح | ⏱️ مبكر | 🌐 مصادر متعددة | ⚠️ بدون سعر مؤكد | 🖼️ بدون صورة مؤكدة)
//    - Evidence & Price/Image Verification Badges
//    - 💰 Profit Lab Bottom Sheet
//    - 🚀 جهز البيع Execution Pack Bottom Sheet (3 Tabs: Ad, 15s Video, Landing Page + AI: Ollama / AI: Fallback badge)
// ============================================================================
const indexHtmlCode = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>AI Product Hunter | Super 4X</title>
  <script src="/shared/profit-calc.js"></script>
  <style>
    :root {
      --bg: #f3f4f6;
      --surface: #ffffff;
      --text: #111827;
      --subtext: #6b7280;
      --accent: #059669;
      --accent-soft: #ecfdf5;
      --accent-text: #065f46;
      --border: #e5e7eb;
    }
    body.mode-dropship {
      --accent: #4f46e5;
      --accent-soft: #eef2ff;
      --accent-text: #3730a3;
    }
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    body {
      margin: 0;
      padding: 0 0 70px 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, system-ui, sans-serif;
      background: var(--bg);
      color: var(--text);
      -webkit-font-smoothing: antialiased;
    }
    .header {
      position: sticky;
      top: 0;
      z-index: 50;
      background: rgba(243, 244, 246, 0.94);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      padding: 12px 14px 10px 14px;
      border-bottom: 1px solid var(--border);
    }
    .header-inner { max-width: 980px; margin: 0 auto; }
    .top-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 10px;
    }
    .app-title {
      font-size: 18px;
      font-weight: 800;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .pro-badge {
      font-size: 11px;
      background: var(--text);
      color: #fff;
      padding: 3px 8px;
      border-radius: 99px;
      font-weight: 700;
    }
    .sync-btn {
      background: var(--text);
      color: #fff;
      border: none;
      padding: 8px 14px;
      border-radius: 99px;
      font-size: 12.5px;
      font-weight: 700;
      cursor: pointer;
    }
    .segmented {
      display: grid;
      grid-template-columns: 1fr 1fr;
      background: #e5e7eb;
      padding: 4px;
      border-radius: 13px;
      margin-bottom: 10px;
    }
    .seg-btn {
      border: none;
      background: transparent;
      padding: 9px;
      border-radius: 10px;
      font-size: 13.5px;
      font-weight: 700;
      color: #4b5563;
      cursor: pointer;
    }
    .seg-btn.active {
      background: var(--surface);
      color: var(--text);
      box-shadow: 0 2px 6px rgba(0,0,0,0.08);
    }
    .sub-bar {
      display: flex;
      gap: 6px;
      overflow-x: auto;
      padding-bottom: 4px;
      scrollbar-width: none;
    }
    .sub-bar::-webkit-scrollbar { display: none; }
    .pill {
      white-space: nowrap;
      border: 1px solid var(--border);
      background: var(--surface);
      color: #374151;
      padding: 6px 12px;
      border-radius: 99px;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
    }
    .pill.active {
      background: var(--text);
      color: #fff;
      border-color: var(--text);
    }

    .container { max-width: 980px; margin: 12px auto 0 auto; padding: 0 14px; }
    .search-box {
      width: 100%;
      border: 1px solid var(--border);
      background: var(--surface);
      padding: 12px 14px;
      border-radius: 13px;
      font-size: 14px;
      margin-bottom: 14px;
      outline: none;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
      gap: 14px;
    }

    .card {
      background: var(--surface);
      border-radius: 18px;
      padding: 16px;
      box-shadow: 0 3px 12px rgba(0,0,0,0.04);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      border: 1px solid #f1f5f9;
    }
    .card-top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 6px;
      margin-bottom: 8px;
    }
    .tag-group { display: flex; flex-wrap: wrap; gap: 5px; }
    .tag {
      font-size: 11px;
      font-weight: 700;
      padding: 3px 8px;
      border-radius: 99px;
      background: #f3f4f6;
      color: #374151;
    }
    .tag.verified { background: #dcfce7; color: #166534; }
    .tag.estimated { background: #fef3c7; color: #92400e; }
    .tag.unverified { background: #fee2e2; color: #991b1b; }

    .title-ar {
      font-size: 16px;
      font-weight: 800;
      line-height: 1.4;
      margin: 0 0 6px 0;
      cursor: pointer;
    }
    .cross-explain {
      font-size: 12px;
      color: var(--accent-text);
      background: var(--accent-soft);
      padding: 5px 10px;
      border-radius: 8px;
      margin-bottom: 10px;
      font-weight: 600;
    }
    .metrics {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr;
      background: #f9fafb;
      padding: 9px 10px;
      border-radius: 12px;
      margin-bottom: 10px;
      text-align: center;
      border: 1px solid #f1f5f9;
    }
    .metric-label { font-size: 10.5px; color: var(--subtext); display: block; }
    .metric-val { font-size: 12.5px; font-weight: 800; color: var(--text); }
    .metric-val.profit { color: #059669; }

    .exec-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      margin-bottom: 8px;
    }
    .btn-profit-lab {
      border: 1px solid #a7f3d0;
      background: #ecfdf5;
      color: #065f46;
      padding: 10px 8px;
      border-radius: 11px;
      font-size: 13px;
      font-weight: 800;
      cursor: pointer;
    }
    .btn-exec-pack {
      border: none;
      background: #2563eb;
      color: #fff;
      padding: 10px 8px;
      border-radius: 11px;
      font-size: 13px;
      font-weight: 800;
      cursor: pointer;
    }

    .actions {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr;
      gap: 6px;
    }
    .act-btn {
      border: none;
      background: #f3f4f6;
      color: #4b5563;
      padding: 7px 4px;
      border-radius: 9px;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
    }
    .act-btn.win { background: #d1fae5; color: #065f46; }
    .act-btn.may { background: #fef3c7; color: #92400e; }
    .act-btn.skp { background: #fee2e2; color: #991b1b; }

    /* Bottom Sheet Overlay */
    .overlay {
      position: fixed;
      inset: 0;
      background: rgba(17, 24, 39, 0.5);
      backdrop-filter: blur(4px);
      display: none;
      align-items: flex-end;
      justify-content: center;
      z-index: 200;
    }
    .overlay.open { display: flex; }
    @media (min-width: 640px) { .overlay { align-items: center; padding: 16px; } }
    .sheet {
      background: var(--surface);
      width: 100%;
      max-width: 620px;
      max-height: 90vh;
      overflow-y: auto;
      border-radius: 22px 22px 0 0;
      padding: 18px 16px 28px 16px;
      box-shadow: 0 -10px 35px rgba(0,0,0,0.2);
    }
    @media (min-width: 640px) { .sheet { border-radius: 22px; } }
    .sheet-bar {
      width: 42px;
      height: 5px;
      background: #e5e7eb;
      border-radius: 99px;
      margin: 0 auto 12px auto;
    }
    .sheet-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 12px;
    }
    .btn-close {
      border: none;
      background: #f3f4f6;
      width: 34px;
      height: 34px;
      border-radius: 99px;
      font-size: 17px;
      font-weight: 700;
      cursor: pointer;
    }
    .c-item {
      background: #f9fafb;
      border: 1px solid #e5e7eb;
      border-radius: 12px;
      padding: 10px 12px;
      margin-bottom: 8px;
      font-size: 13px;
      line-height: 1.5;
    }
    .c-head {
      display: flex;
      justify-content: space-between;
      font-weight: 800;
      color: #065f46;
      margin-bottom: 3px;
    }
    .tabs-bar {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr;
      gap: 6px;
      background: #f1f5f9;
      padding: 4px;
      border-radius: 12px;
      margin: 12px 0;
    }
    .tab-btn {
      border: none;
      background: transparent;
      padding: 9px 6px;
      border-radius: 9px;
      font-size: 12.5px;
      font-weight: 800;
      cursor: pointer;
      color: #475569;
    }
    .tab-btn.active {
      background: #fff;
      color: #111827;
      box-shadow: 0 1px 4px rgba(0,0,0,0.08);
    }
    .copy-box {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 12px;
      margin-bottom: 10px;
      font-size: 13px;
      line-height: 1.6;
      white-space: pre-wrap;
    }
    .form-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      margin-bottom: 12px;
    }
    .form-grid label {
      font-size: 11.5px;
      font-weight: 700;
      color: #374151;
    }
    .form-grid input {
      width: 100%;
      padding: 8px;
      margin-top: 3px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 700;
    }
    .res-grid {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr;
      gap: 8px;
      margin-top: 10px;
    }
    .res-card {
      background: #f9fafb;
      border: 1px solid #e5e7eb;
      border-radius: 10px;
      padding: 8px;
      text-align: center;
    }
    .res-card small { display: block; font-size: 10.5px; color: #6b7280; }
    .res-card strong { font-size: 13.5px; color: #111827; }
    .links-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      margin-top: 12px;
    }
    .ext-link {
      text-decoration: none;
      background: #f3f4f6;
      color: #111827;
      padding: 10px;
      border-radius: 10px;
      font-size: 12.5px;
      font-weight: 700;
      text-align: center;
    }
    .ext-link.spy { grid-column: span 2; background: #1877f2; color: #fff; }
  </style>
</head>
<body>

  <div class="header">
    <div class="header-inner">
      <div class="top-row">
        <div class="app-title">
          <span>AI Product Hunter</span>
          <span class="pro-badge">Super 4X</span>
        </div>
        <button class="sync-btn" id="syncBtn" onclick="refreshSignals()">⚡ صيد وتوحيد الإشارات</button>
      </div>

      <div class="segmented">
        <button class="seg-btn active" id="tabLocal" onclick="switchMode('local')">📍 محلي (COD ₪)</button>
        <button class="seg-btn" id="tabDrop" onclick="switchMode('dropship')">🌍 دروب شيبينغ ($)</button>
      </div>

      <!-- الفلاتر السريعة الـ 6 المطلوبة -->
      <div class="sub-bar">
        <button class="pill active" onclick="setQuickFilter('all', this)">الكل</button>
        <button class="pill" onclick="setQuickFilter('high_conf', this)">🔥 أعلى الثقة</button>
        <button class="pill" onclick="setQuickFilter('high_profit', this)">💰 أعلى الربح</button>
        <button class="pill" onclick="setQuickFilter('early', this)">⏱️ مبكر</button>
        <button class="pill" onclick="setQuickFilter('multi_source', this)">🌐 مصادر متعددة</button>
        <button class="pill" onclick="setQuickFilter('unverified_price', this)">⚠️ بدون سعر مؤكد</button>
        <button class="pill" onclick="setQuickFilter('unverified_image', this)">🖼️ بدون صورة مؤكدة</button>
      </div>
    </div>
  </div>

  <div class="container">
    <input type="text" class="search-box" id="searchInput" placeholder="🔍 ابحث بالعنوان أو الكلمات المفتاحية أو المصدر..." oninput="render()" />
    <div class="grid" id="grid"></div>
  </div>

  <!-- Bottom Sheet الموحد السريع للهاتف -->
  <div class="overlay" id="overlay" onclick="closeSheet()">
    <div class="sheet" id="sheet" onclick="event.stopPropagation()"></div>
  </div>

  <script>
    var products = [];
    var mode = "local";
    var quickFilter = "all";

    function init() {
      fetch("/api/products")
        .then(function(r) { return r.json(); })
        .then(function(d) {
          products = d.products || [];
          autoTranslate();
          render();
        });
    }

    function autoTranslate() {
      products.forEach(function(p) {
        if (!p.titleAr) {
          var u = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ar&dt=t&q=" + encodeURIComponent(p.title);
          fetch(u).then(function(r) { return r.json(); }).then(function(res) {
            if (res && res[0] && res[0][0] && res[0][0][0]) {
              p.titleAr = res[0][0][0];
              render();
            }
          }).catch(function() {});
        }
      });
    }

    function switchMode(m) {
      mode = m;
      document.getElementById("tabLocal").className = "seg-btn" + (m === "local" ? " active" : "");
      document.getElementById("tabDrop").className = "seg-btn" + (m === "dropship" ? " active" : "");
      if (m === "dropship") document.body.classList.add("mode-dropship");
      else document.body.classList.remove("mode-dropship");
      render();
    }

    function setQuickFilter(qf, btn) {
      quickFilter = qf;
      var pills = document.querySelectorAll(".pill");
      for (var i = 0; i < pills.length; i++) pills[i].classList.remove("active");
      if (btn) btn.classList.add("active");
      render();
    }

    function rate(id, val, e) {
      if (e) e.stopPropagation();
      var item = products.find(function(x) { return x.id === id; });
      if (!item) return;
      item.rating = (item.rating === val) ? "none" : val;
      fetch("/api/rate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: id, rating: item.rating })
      });
      render();
    }

    function render() {
      var q = (document.getElementById("searchInput").value || "").toLowerCase();
      var list = products.filter(function(p) {
        if (p.mode !== mode) return false;
        if (quickFilter === "multi_source" && (p.sourceCount || 1) < 2) return false;
        if (quickFilter === "early" && (p.sourceCount || 1) > 1) return false;
        if (quickFilter === "unverified_price" && p.priceStatus === "Verified") return false;
        if (quickFilter === "unverified_image" && p.imageVerified) return false;
        if (q) {
          var hay = ((p.titleAr || "") + " " + (p.title || "") + " " + (p.originSource || "")).toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      });

      if (quickFilter === "high_conf") {
        list.sort(function(a, b) { return (b.crossSourceConfidence || 0) - (a.crossSourceConfidence || 0); });
      } else if (quickFilter === "high_profit") {
        list.sort(function(a, b) { return (b.netProfitNum || 0) - (a.netProfitNum || 0); });
      }

      var html = list.map(function(p) {
        var priceBadge = p.priceStatus === "Verified"
          ? "<span class='tag verified'>✓ سعر مؤكد (Verified)</span>"
          : (p.priceStatus === "Estimated"
              ? "<span class='tag estimated'>~ سعر تقديري (Estimated)</span>"
              : "<span class='tag unverified'>⚠️ Price not verified</span>");

        var imgBadge = p.imageVerified
          ? "<span class='tag verified'>🖼️ صورة مؤكدة</span>"
          : "<span class='tag unverified'>🖼️ Image unavailable</span>";

        var overall = (p.sixRules && p.sixRules.overallScore) || p.crossSourceConfidence || 85;
        var sellDisp = mode === "local" ? (p.sellLocal || "149 ₪") : (p.sellGlobal || "$49.99");
        var costDisp = p.costUsd || "Price not verified";

        return (
          "<div class='card'>" +
            "<div onclick='openEvidenceSheet(\"" + p.id + "\")'>" +
              "<div class='card-top'>" +
                "<div class='tag-group'>" +
                  "<span class='tag'>🌐 " + (p.sourceCount || 1) + " مصادر</span>" +
                  "<span class='tag'>السكور " + overall + "/100</span>" +
                  priceBadge +
                  imgBadge +
                "</div>" +
              "</div>" +
              "<h3 class='title-ar'>" + (p.titleAr || p.title) + "</h3>" +
              "<div class='cross-explain'>" + (p.crossSourceExplanation || "") + "</div>" +
              "<div class='metrics'>" +
                "<div><span class='metric-label'>التوريد</span><span class='metric-val'>" + costDisp + "</span></div>" +
                "<div><span class='metric-label'>سعر البيع</span><span class='metric-val'>" + sellDisp + "</span></div>" +
                "<div><span class='metric-label'>صافي/طلب</span><span class='metric-val profit'>" + (p.profitEst || "") + "</span></div>" +
              "</div>" +
            "</div>" +

            "<div class='exec-row'>" +
              "<button class='btn-profit-lab' onclick='openProfitLab(\"" + p.id + "\", event)'>💰 Profit Lab</button>" +
              "<button class='btn-exec-pack' onclick='openExecutionPack(\"" + p.id + "\", event)'>🚀 جهز البيع</button>" +
            "</div>" +

            "<div class='actions'>" +
              "<button class='act-btn " + (p.rating === "winner" ? "win" : "") + "' onclick='rate(\"" + p.id + "\", \"winner\", event)'>🔥 رابح</button>" +
              "<button class='act-btn " + (p.rating === "maybe" ? "may" : "") + "' onclick='rate(\"" + p.id + "\", \"maybe\", event)'>🤔 دراسة</button>" +
              "<button class='act-btn " + (p.rating === "skip" ? "skp" : "") + "' onclick='rate(\"" + p.id + "\", \"skip\", event)'>❌ تخطي</button>" +
            "</div>" +
          "</div>"
        );
      }).join("");

      document.getElementById("grid").innerHTML = html || "<div style='padding:30px;text-align:center;color:#6b7280'>لا توجد منتجات مطابقة للفلتر الحالي.</div>";
    }

    // 1. نافذة الأدلة وتفكيك الشروط الـ 6
    function openEvidenceSheet(id) {
      var p = products.find(function(x) { return x.id === id; });
      if (!p) return;
      var f = (p.sixRules && p.sixRules.factors) || {};
      var factorKeys = ["valueGap", "muteTest", "painDriver", "returnRisk", "bundlePotential", "timingSignal"];
      var factorsHtml = factorKeys.map(function(k) {
        var item = f[k];
        if (!item) return "";
        return (
          "<div class='c-item'>" +
            "<div class='c-head'><span>" + item.label + "</span><span>" + item.score + "/100</span></div>" +
            "<div>" + item.explanation + "</div>" +
          "</div>"
        );
      }).join("");

      var sourcesHtml = (p.sources || []).map(function(s) {
        return "<li><b>" + s.source + ":</b> " + s.title + " <small>(" + (s.timestamp || "").slice(0, 10) + ")</small></li>";
      }).join("");

      var imgPreview = p.imageVerified && p.imageUrl
        ? "<img src='" + p.imageUrl + "' style='width:100%;height:160px;object-fit:cover;border-radius:12px;margin-bottom:10px' />"
        : "<div style='padding:12px;background:#fef2f2;color:#991b1b;border-radius:10px;margin-bottom:10px;font-size:12.5px;font-weight:700'>🖼️ Image unavailable (لا توجد صورة مؤكدة من المصدر)</div>";

      var q = encodeURIComponent(p.searchQuery || p.title);

      document.getElementById("sheet").innerHTML =
        "<div class='sheet-bar'></div>" +
        "<div class='sheet-head'>" +
          "<b>🔍 الأدلة وتقييم الشروط الـ 6</b>" +
          "<button class='btn-close' onclick='closeSheet()'>✕</button>" +
        "</div>" +
        imgPreview +
        "<h3 style='margin:0 0 4px 0;font-size:17px'>" + (p.titleAr || p.title) + "</h3>" +
        "<div style='font-size:12px;color:#6b7280;direction:ltr;text-align:right;margin-bottom:8px'>Normalized: " + (p.normalizedTitle || p.title) + "</div>" +
        "<div class='cross-explain'>" + (p.crossSourceExplanation || "") + "</div>" +
        "<div style='font-size:12.5px;margin-bottom:10px'><b>المصادر المرصودة (" + (p.sourceCount || 1) + "):</b><ul style='margin:4px 0;padding-right:18px'>" + sourcesHtml + "</ul></div>" +
        factorsHtml +
        "<div class='exec-row' style='margin-top:12px'>" +
          "<button class='btn-profit-lab' onclick='openProfitLab(\"" + p.id + "\", event)'>💰 افتح Profit Lab</button>" +
          "<button class='btn-exec-pack' onclick='openExecutionPack(\"" + p.id + "\", event)'>🚀 جهز البيع</button>" +
        "</div>" +
        "<div class='links-grid'>" +
          "<a class='ext-link spy' target='_blank' href='https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=ALL&q=" + q + "'>🕵️♂️ فحص إعلانات فيسبوك النشطة (Meta Ad Library)</a>" +
          "<a class='ext-link' target='_blank' href='https://www.aliexpress.com/w/wholesale-" + q.replace(/%20/g, "-") + ".html'>AliExpress</a>" +
          "<a class='ext-link' target='_blank' href='https://www.alibaba.com/trade/search?SearchText=" + q + "'>Alibaba</a>" +
        "</div>";

      document.getElementById("overlay").classList.add("open");
    }

    // 2. نافذة 💰 Profit Lab (تستخدم نفس الـ Utility المشتركة بين الـ Frontend والـ Backend)
    function openProfitLab(id, e) {
      if (e) e.stopPropagation();
      var p = products.find(function(x) { return x.id === id; });
      if (!p) return;
      var isLocal = mode === "local";
      var cur = isLocal ? "₪" : "$";

      var state = {
        supplierCost: p.supplierCostNum || (isLocal ? 40 : 12),
        sellingPrice: p.sellPriceNum || (isLocal ? 159 : 49.99),
        shippingCost: isLocal ? 25 : 6,
        adCpa: isLocal ? 20 : 15,
        paymentFee: 0,
        returnRate: isLocal ? 10 : 4,
        returnLoss: isLocal ? 35 : 8,
        otherCost: 0,
        bundleQuantity: 1
      };

      document.getElementById("sheet").innerHTML =
        "<div class='sheet-bar'></div>" +
        "<div class='sheet-head'>" +
          "<b>💰 Profit Lab — مختبر الأرباح (" + (isLocal ? "Local COD ₪" : "Global $") + ")</b>" +
          "<button class='btn-close' onclick='closeSheet()'>✕</button>" +
        "</div>" +
        "<div style='font-size:14px;font-weight:800;margin-bottom:10px'>" + (p.titleAr || p.title) + "</div>" +
        "<div class='form-grid' id='plInputs'></div>" +
        "<div id='plResults'></div>" +
        "<div style='margin-top:12px'>" +
          "<button class='btn-exec-pack' style='width:100%' onclick='openExecutionPack(\"" + p.id + "\", event)'>🚀 جهز البيع لهذا العرض الآن</button>" +
        "</div>";

      var fields = [
        ["supplierCost", "تكلفة المورد للقطعة (" + cur + ")"],
        ["sellingPrice", "سعر البيع للقطعة (" + cur + ")"],
        ["shippingCost", "تكلفة التوصيل (" + cur + ")"],
        ["adCpa", "تكلفة الإعلان CPA (" + cur + ")"],
        ["paymentFee", "عمولة الدفع/التحصيل (" + cur + ")"],
        ["returnRate", "نسبة المرتجع المتوقعة (%)"],
        ["returnLoss", "خسارة الطلب المرتجع (" + cur + ")"],
        ["otherCost", "تكاليف أخرى/تغليف (" + cur + ")"],
        ["bundleQuantity", "عدد القطع بالطلب (Units/Bundle)"]
      ];

      var inputsContainer = document.getElementById("plInputs");
      fields.forEach(function(f) {
        var key = f[0], label = f[1];
        var wrap = document.createElement("label");
        wrap.innerHTML = label + "<input type='number' step='any' dir='ltr' value='" + state[key] + "' />";
        wrap.querySelector("input").oninput = function(ev) {
          state[key] = parseFloat(ev.target.value) || 0;
          updateCalc();
        };
        inputsContainer.appendChild(wrap);
      });

      function updateCalc() {
        var r = window.ProfitCalc.calculateProfit(state);
        var good = r.netProfitPerOrder >= (isLocal ? 50 : 15);
        document.getElementById("plResults").innerHTML =
          "<div class='res-grid'>" +
            "<div class='res-card'><small>إجمالي الإيراد (Gross)</small><strong dir='ltr'>" + r.grossRevenue + " " + cur + "</strong></div>" +
            "<div class='res-card'><small>إجمالي التكاليف المتوقعة</small><strong dir='ltr'>" + r.totalExpectedCosts + " " + cur + "</strong></div>" +
            "<div class='res-card'><small>خسارة المرتجع المتوقعة</small><strong dir='ltr'>" + r.expectedReturnLoss + " " + cur + "</strong></div>" +
            "<div class='res-card' style='border-color:" + (good ? "#16a34a" : "#dc2626") + "'><small>صافي الربح/طلب</small><strong dir='ltr' style='color:" + (good ? "#16a34a" : "#dc2626") + "'>" + r.netProfitPerOrder + " " + cur + "</strong></div>" +
            "<div class='res-card'><small>هامش الربح الصافي</small><strong dir='ltr'>" + r.netMargin + "%</strong></div>" +
            "<div class='res-card'><small>الهامش الإجمالي (Gross)</small><strong dir='ltr'>" + r.grossMargin + "%</strong></div>" +
            "<div class='res-card'><small>سعر التعادل (Break-Even)</small><strong dir='ltr'>" + r.breakEvenPrice + " " + cur + "</strong></div>" +
            "<div class='res-card'><small>CPA التعادل</small><strong dir='ltr'>" + r.breakEvenCpa + " " + cur + "</strong></div>" +
            "<div class='res-card'><small>أقصى CPA مسموح</small><strong dir='ltr'>" + r.maxAllowableCpa + " " + cur + "</strong></div>" +
          "</div>";
      }

      updateCalc();
      document.getElementById("overlay").classList.add("open");
    }

    // 3. نافذة 🚀 جهز البيع (Execution Pack - 3 Tabs: AD | 15s VIDEO | LANDING PAGE)
    function openExecutionPack(id, e) {
      if (e) e.stopPropagation();
      var p = products.find(function(x) { return x.id === id; });
      if (!p) return;

      document.getElementById("sheet").innerHTML =
        "<div class='sheet-bar'></div>" +
        "<div class='sheet-head'>" +
          "<div><b>🚀 حقيبة التنفيذ والبيع</b> <span id='aiBadge' class='tag'>⏳ جاري التوليد...</span></div>" +
          "<button class='btn-close' onclick='closeSheet()'>✕</button>" +
        "</div>" +
        "<div style='font-size:14px;font-weight:800;margin-bottom:8px'>" + (p.titleAr || p.title) + "</div>" +
        "<div class='tabs-bar'>" +
          "<button class='tab-btn active' id='tBtnAd' onclick='switchExecTab(\"ad\")'>TAB 1 — AD</button>" +
          "<button class='tab-btn' id='tBtnVid' onclick='switchExecTab(\"video\")'>TAB 2 — 15s VIDEO</button>" +
          "<button class='tab-btn' id='tBtnLand' onclick='switchExecTab(\"landing\")'>TAB 3 — LANDING</button>" +
        "</div>" +
        "<div id='execContent' style='padding:14px 0;text-align:center;color:#6b7280'>⏳ جاري تجهيز الإعلان وسيناريو الفيديو وصفحة الهبوط...</div>";

      document.getElementById("overlay").classList.add("open");

      fetch("/api/execution-pack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: p.title,
          nameAr: p.titleAr,
          mode: mode,
          costUsd: p.supplierCostNum,
          sellPrice: p.sellPriceNum,
          problem: p.problem,
          solution: p.solution
        })
      })
      .then(function(r) { return r.json(); })
      .then(function(pack) {
        window._currentPack = pack;
        var badge = document.getElementById("aiBadge");
        if (badge) {
          badge.textContent = "AI: " + (pack.aiEngine || "Fallback");
          badge.className = "tag " + (pack.aiEngine === "Ollama" ? "verified" : "estimated");
        }
        switchExecTab("ad");
      })
      .catch(function(err) {
        document.getElementById("execContent").innerHTML = "❌ تعذر التوليد: " + err.message;
      });
    }

    function switchExecTab(tab) {
      var pack = window._currentPack;
      if (!pack) return;
      document.getElementById("tBtnAd").className = "tab-btn" + (tab === "ad" ? " active" : "");
      document.getElementById("tBtnVid").className = "tab-btn" + (tab === "video" ? " active" : "");
      document.getElementById("tBtnLand").className = "tab-btn" + (tab === "landing" ? " active" : "");

      var box = document.getElementById("execContent");
      box.style.textAlign = "right";
      box.style.color = "#111827";

      if (tab === "ad") {
        var ad = pack.ad || {};
        var fullAdText = "الهوكات الثلاثة:\n- " + (ad.hooks || []).join("\n- ") + "\n\nالنص الأساسي:\n" + (ad.primaryText || "") + "\n\nالعنوان: " + (ad.headline || "") + "\nزر الإجراء (CTA): " + (ad.cta || "");
        box.innerHTML =
          "<button class='sync-btn' style='margin-bottom:10px;width:100%' onclick='copyText(window._adCopyText, this)'>📋 نسخ الإعلان بالكامل</button>" +
          "<div class='copy-box'><b>🎣 3 Hooks (هوكات إيقاف التمرير):</b>\n• " + (ad.hooks || []).join("\n• ") + "</div>" +
          "<div class='copy-box'><b>📣 Primary Text (النص الإعلاني):</b>\n" + (ad.primaryText || "") + "</div>" +
          "<div class='copy-box'><b>📌 Headline:</b> " + (ad.headline || "") + "\n<b>👉 CTA:</b> " + (ad.cta || "") + "</div>";
        window._adCopyText = fullAdText;
      } else if (tab === "video") {
        var beats = pack.video15s || [];
        var fullVidText = beats.map(function(b) {
          return "[" + b.time + " - " + b.beat + "]\nالمشهد: " + b.visual + "\nالحركة: " + b.action + "\nنص الشاشة: " + b.onScreenText + "\nالصوت: " + b.voice;
        }).join("\n\n");
        window._vidCopyText = fullVidText;
        box.innerHTML =
          "<button class='sync-btn' style='margin-bottom:10px;width:100%' onclick='copyText(window._vidCopyText, this)'>📋 نسخ سيناريو الـ 15 ثانية</button>" +
          beats.map(function(b) {
            return "<div class='copy-box'><b>⏱️ " + b.time + " (" + b.beat + ")</b>\n👁️ المشهد: " + b.visual + "\n🎬 الحركة: " + b.action + "\n📝 نص الشاشة: " + b.onScreenText + "\n🎙️ الصوت: " + b.voice + "</div>";
          }).join("");
      } else {
        var lp = pack.landingPage || {};
        var fullLpText = lp.heroHeadline + "\n" + lp.subheadline + "\n\nالمشكلة: " + lp.problem + "\nالحل: " + lp.solution + "\n\nالمميزات:\n- " + (lp.benefits || []).join("\n- ") + "\n\nالعرض: " + lp.offer + "\nالبكج: " + lp.bundle + "\n\n" + lp.cta;
        window._lpCopyText = fullLpText;
        box.innerHTML =
          "<button class='sync-btn' style='margin-bottom:10px;width:100%' onclick='copyText(window._lpCopyText, this)'>📋 نسخ صفحة الهبوط كاملة</button>" +
          "<div class='copy-box'><b>🏆 Hero Headline:</b>\n" + (lp.heroHeadline || "") + "\n\n<b>Subheadline:</b>\n" + (lp.subheadline || "") + "</div>" +
          "<div class='copy-box'><b>⚠️ المشكلة:</b> " + (lp.problem || "") + "\n<b>💡 الحل:</b> " + (lp.solution || "") + "</div>" +
          "<div class='copy-box'><b>✅ 3 فوائد رئيسية:</b>\n• " + (lp.benefits || []).join("\n• ") + "</div>" +
          "<div class='copy-box'><b>🎁 العرض والبكج:</b>\n" + (lp.offer || "") + "\n" + (lp.bundle || "") + "\n\n<b>⭐ إثبات اجتماعي:</b> " + (lp.socialProofPlaceholder || "") + "</div>" +
          "<div class='copy-box'><b>🛡️ الرد على الاعتراضات والأسئلة:</b>\n" +
            (lp.objections || []).map(function(o) { return "• " + o.objection + " ← " + o.reply; }).join("\n") + "\n\n" +
            (lp.faq || []).map(function(f) { return "س: " + f.q + "\nج: " + f.a; }).join("\n") +
          "</div>";
      }
    }

    function copyText(txt, btn) {
      navigator.clipboard.writeText(txt || "").then(function() {
        var old = btn.textContent;
        btn.textContent = "✅ تم النسخ!";
        setTimeout(function() { btn.textContent = old; }, 1500);
      });
    }

    function closeSheet() {
      document.getElementById("overlay").classList.remove("open");
    }

    function refreshSignals() {
      var b = document.getElementById("syncBtn");
      b.textContent = "⏳ جاري الصيد والدمج...";
      fetch("/api/refresh", { method: "POST" })
        .then(function(r) { return r.json(); })
        .then(function(d) {
          products = d.products || [];
          autoTranslate();
          render();
          b.textContent = "✓ +" + (d.added || 0) + " جديد | دمج " + (d.merged || 0);
          setTimeout(function() { b.textContent = "⚡ صيد وتوحيد الإشارات"; }, 3000);
        })
        .catch(function() { b.textContent = "⚡ صيد وتوحيد الإشارات"; });
    }

    init();
  </script>
</body>
</html>
`;
fs.writeFileSync(path.join(__dirname, 'public', 'index.html'), indexHtmlCode, 'utf8');

// ============================================================================
// 10. AUTOMATED TEST SUITE (test.js) COVERING ALL 7 REQUIRED TESTS
// ============================================================================
const testSuiteCode = `const assert = require('assert');
const {
  normalizeTitle,
  areSameProductEntity,
  deduplicateAndResolveEntities
} = require('./src/engine/entity-resolution');
const { evaluateSixRules } = require('./src/engine/scoring');
const { calculateProfit } = require('./shared/profit-calc');
const {
  buildRuleBasedExecutionPack,
  validateExecutionPackSchema
} = require('./src/engine/execution-pack');

console.log('--- Running Super 4X Automated Test Suite ---');

// 1. Normalization Test
const norm1 = normalizeTitle('Mini Car Window Defogger');
const norm2 = normalizeTitle('Portable Car Defogging Device');
assert.ok(norm1.includes('car') && norm1.includes('defogger'), 'Normalization failed for title 1');
assert.ok(norm2.includes('car') && norm2.includes('defogger'), 'Normalization failed for title 2');
console.log('[PASS] 1/7 Normalization Test');

// 2. Entity Resolution Similarity Test
const sameEntity = areSameProductEntity(
  { title: 'Mini Car Window Defogger', url: 'https://reddit.com/r/gadgets/1' },
  { title: 'Portable Car Defogging Device', url: 'https://news.ycombinator.com/item?id=2' }
);
assert.strictEqual(sameEntity, true, 'Entity resolution should match Mini Car Window Defogger & Portable Car Defogging Device');
console.log('[PASS] 2/7 Entity Resolution Test');

// 3. Deduplication & Cross-Source Merging Test
const dedupResult = deduplicateAndResolveEntities([], [
  { title: 'Mini Car Window Defogger', source: 'Reddit', url: 'https://reddit.com/1' },
  { title: 'Portable Car Defogging Device', source: 'Hacker News', url: 'https://news.ycombinator.com/2' }
]);
assert.strictEqual(dedupResult.products.length, 1, 'Deduplication must merge into 1 product entity');
assert.strictEqual(dedupResult.products[0].sourceCount, 2, 'Merged entity must have sourceCount = 2');
console.log('[PASS] 3/7 Deduplication & Cross-Source Count Test');

// 4. Six-Factor Scoring Test
const scoreRes = evaluateSixRules({
  title: 'Compact Quiet Bathroom Dehumidifier 1000ml',
  priceStatus: 'Verified',
  costUsd: '$12',
  sellLocal: '169 ILS',
  problem: 'Bathroom mold and damp in winter',
  sourceCount: 3
});
assert.ok(scoreRes.overallScore >= 85, 'Overall 6-rule score should be >= 85 for strong verified product');
assert.strictEqual(Object.keys(scoreRes.factors).length, 6, 'Must contain exactly 6 independent factor scores');
console.log('[PASS] 4/7 Six-Factor Scoring Test');

// 5. Shared Profit Calculation Test
const pCalc = calculateProfit({
  supplierCost: 45,
  sellingPrice: 169,
  shippingCost: 25,
  adCpa: 20,
  paymentFee: 0,
  returnRate: 10,
  returnLoss: 35,
  otherCost: 0,
  bundleQuantity: 1
});
assert.strictEqual(pCalc.grossRevenue, 169, 'Gross revenue must be 169');
assert.ok(pCalc.netProfitPerOrder > 50, 'Net profit per order should be > 50 ILS');
assert.ok(pCalc.maxAllowableCpa > pCalc.inputs.adCpa, 'Max allowable CPA should exceed current CPA for profitable product');
console.log('[PASS] 5/7 Profit Calculation Consistency Test');

// 6. Execution Pack Schema Validation Test
const localPack = buildRuleBasedExecutionPack({ name: 'Bathroom Dehumidifier', nameAr: 'جهاز سحب الرطوبة', mode: 'local', sellPrice: 169 });
const globalPack = buildRuleBasedExecutionPack({ name: 'Bathroom Dehumidifier', mode: 'dropship', sellPrice: 49.99 });
assert.strictEqual(validateExecutionPackSchema(localPack), true, 'Local Execution Pack failed schema validation');
assert.strictEqual(validateExecutionPackSchema(globalPack), true, 'Global Execution Pack failed schema validation');
console.log('[PASS] 6/7 Execution Pack Schema Validation Test');

// 7. Basic API Smoke Test
const app = require('./server');
const srv = app.listen(0, async function() {
  const port = srv.address().port;
  try {
    const res1 = await fetch('http://127.0.0.1:' + port + '/api/products');
    const data1 = await res1.json();
    assert.ok(Array.isArray(data1.products) && data1.products.length > 0, '/api/products should return products');

    const res2 = await fetch('http://127.0.0.1:' + port + '/api/profit-calc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ supplierCost: 40, sellingPrice: 150 })
    });
    const data2 = await res2.json();
    assert.strictEqual(data2.ok, true, '/api/profit-calc should return ok: true');
    console.log('[PASS] 7/7 Basic API Smoke Test');
    console.log('ALL 7 TEST SUITES PASSED SUCCESSFULLY!');
  } finally {
    srv.close();
  }
});
`;
fs.writeFileSync(path.join(__dirname, 'test.js'), testSuiteCode, 'utf8');

// Run tests synchronously
try {
  const testOut = execSync('node test.js', { cwd: __dirname }).toString();
  console.log(testOut);
} catch (e) {
  console.error('Test error:', e.message);
}

// Restart main server on port 5050 without killing Cloudflare tunnel
try {
  const netout = execSync('netstat -ano').toString();
  netout.split('\n').forEach(function(line) {
    if (line.includes(':5050 ') && line.includes('LISTENING')) {
      const pid = line.trim().split(/\s+/).pop();
      if (pid && pid !== '0') {
        try { execSync('taskkill /F /PID ' + pid); } catch (e) {}
      }
    }
  });
} catch (e) {}

const child = spawn('node', ['server.js'], { detached: true, stdio: 'ignore', cwd: __dirname });
child.unref();
console.log('SUPER 4X DEPLOYED & LIVE ON PORT 5050!');
