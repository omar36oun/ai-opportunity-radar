const { selectBestCrossSourceImage } = require('./image-validator');
const STOP_WORDS = new Set([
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
    const domain = u.hostname.replace(/^www\./i, '').toLowerCase();
    return { canonicalUrl: u.origin + u.pathname + (u.search || ''), domain: domain };
  } catch (e) {
    return { canonicalUrl: rawUrl.trim(), domain: 'unknown' };
  }
}

function normalizeTitle(rawTitle) {
  if (!rawTitle || typeof rawTitle !== 'string') return '';
  return rawTitle
    .toLowerCase()
    .replace(/trending buyer search:\s*/gi, '')
    .replace(/[^a-z0-9\u0600-\u06FF\s]/gi, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map(function(w) { return SYNONYM_MAP[w] || w; })
    .join(' ')
    .trim();
}

function extractKeywords(rawTitle) {
  const norm = normalizeTitle(rawTitle);
  if (!norm) return [];
  const tokens = norm.split(/\s+/).filter(function(w) {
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
    ? '\u0625\u0634\u0627\u0631\u0629 \u0642\u0648\u064a\u0629 \u0645\u062a\u0642\u0627\u0637\u0639\u0629 \u2014 \u0638\u0647\u0631 \u0641\u064a ' + count + ' \u0645\u0635\u0627\u062f\u0631 \u0645\u0633\u062a\u0642\u0644\u0629 \u062e\u0644\u0627\u0644 \u0622\u062e\u0631 48 \u0633\u0627\u0639\u0629'
    : (count === 2
        ? '\u0625\u0634\u0627\u0631\u0629 \u0645\u062a\u0648\u0633\u0637\u0629/\u0642\u0648\u064a\u0629 \u2014 \u0638\u0647\u0631 \u0641\u064a \u0645\u0635\u062f\u0631\u064a\u0646 \u0645\u0633\u062a\u0642\u0644\u064a\u0646 \u062e\u0644\u0627\u0644 \u0622\u062e\u0631 48 \u0633\u0627\u0639\u0629'
        : '\u0625\u0634\u0627\u0631\u0629 \u0645\u0628\u0643\u0631\u0629 \u0645\u0646 \u0645\u0635\u062f\u0631 \u0648\u0627\u062d\u062f \u2014 \u0628\u0627\u0646\u062a\u0638\u0627\u0631 \u062a\u0642\u0627\u0637\u0639 \u0645\u0635\u0627\u062f\u0631 \u0625\u0636\u0627\u0641\u064a\u0629');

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
        category: sig.category || '\u0625\u0634\u0627\u0631\u0629 \u0645\u0628\u0643\u0631\u0629',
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
