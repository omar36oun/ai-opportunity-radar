'use strict';
const crypto = require('crypto');
const { familyOfSource } = require('./source-families');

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

function observationTime(s) {
  return (s && (s.observedAt || s.retrievedAt || s.timestamp)) || null;
}

/**
 * Cross-source metrics.
 *
 * `sourceCount` (legacy) counts distinct adapter labels. `familyCount` counts
 * independent source FAMILIES and is the number that may be described as
 * corroboration: several adapters reading one index (Google News) are one family.
 * `signalVelocity` and `crossSourceConfidence` keep their legacy formulas so the
 * product.v1 baseline is unchanged; they are functions of source count only and
 * do not measure speed or truth.
 */
function computeCrossSourceMetrics(sourcesList, firstSeenIso, lastSeenIso) {
  const list = sourcesList || [];
  const uniqueSources = [];
  const seenNames = new Set();
  list.forEach(function(s) {
    const label = (s.source || s.name || 'Source').split('(')[0].trim();
    if (!seenNames.has(label)) {
      seenNames.add(label);
      uniqueSources.push(s);
    }
  });
  const count = Math.max(1, uniqueSources.length);
  const families = Array.from(new Set(list.map(function(s) {
    return s.family || familyOfSource(s.source || s.name);
  }))).sort();
  const familyCount = Math.max(1, families.length);

  const baseConf = count === 1 ? 64 : (count === 2 ? 82 : Math.min(98, 88 + (count - 2) * 4));
  const velocity = Math.min(100, count * 28 + 15);

  // The observation window comes from real timestamps; nothing is assumed.
  const times = list.map(function(s) { return Date.parse(observationTime(s)); })
    .filter(function(t) { return Number.isFinite(t); })
    .sort(function(a, b) { return a - b; });
  const firstObservedAt = times.length ? new Date(times[0]).toISOString() : null;
  const lastObservedAt = times.length ? new Date(times[times.length - 1]).toISOString() : null;
  const sharedIndex = count > familyCount;

  const explanationAr = 'عائلات المصادر المستقلة: ' + familyCount + ' · مرات الرصد عبر الموصّلات: ' + count +
    (firstObservedAt ? ' · أول رصد ' + firstObservedAt.slice(0, 10) + ' · آخر رصد ' + lastObservedAt.slice(0, 10) : ' · تاريخ الرصد غير معروف') +
    (sharedIndex ? ' · بعض الموصّلات تقرأ نفس الفهرس فلا تُعدّ مصادر مستقلة' : '');
  const explanationEn = 'Independent source families: ' + familyCount + ' · adapter hits: ' + count +
    (firstObservedAt ? ' · first seen ' + firstObservedAt.slice(0, 10) + ' · last seen ' + lastObservedAt.slice(0, 10) : ' · observation date unknown') +
    (sharedIndex ? ' · some adapters read the same index, so they are not independent sources' : '');

  return {
    sourceCount: count,
    familyCount: familyCount,
    families: families,
    signalVelocity: velocity,
    crossSourceConfidence: baseConf,
    crossSourceExplanation: explanationAr,
    crossSourceExplanationEn: explanationEn,
    firstObservedAt: firstObservedAt,
    lastObservedAt: lastObservedAt
  };
}

/** Deterministic id for a NEW entity: the same title yields the same id on every run. */
function stableEntityId(canonicalUrl, normalizedTitle, rawTitle) {
  const key = normalizedTitle || String(rawTitle || '') || String(canonicalUrl || '');
  return 'ent-' + crypto.createHash('sha1').update(key).digest('hex').slice(0, 12);
}

function deduplicateAndResolveEntities(existingProducts, incomingSignals) {
  const list = (existingProducts || []).slice();
  let mergedCount = 0;
  let addedCount = 0;

  (incomingSignals || []).forEach(function(sig) {
    if (!sig || !sig.title) return;
    const nowIso = sig.timestamp || new Date().toISOString();
    const urlInfo = canonicalizeUrl(sig.url || sig.sourceUrl);
    const sourceLabel = sig.source || 'Public Signal';
    const sigSourceObj = {
      source: sourceLabel,
      family: sig.family || familyOfSource(sourceLabel),
      collectorId: sig.collectorId || null,
      title: sig.title,
      url: urlInfo.canonicalUrl || sig.url || '',
      domain: urlInfo.domain,
      timestamp: nowIso, // legacy field: when we retrieved it
      retrievedAt: sig.retrievedAt || nowIso,
      observedAt: sig.observedAt || null,
      text: typeof sig.text === 'string' && sig.text ? sig.text.slice(0, 400) : undefined,
      publisher: typeof sig.publisher === 'string' && sig.publisher ? sig.publisher.slice(0, 80) : undefined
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
      } else {
        // The same headline from the same source, seen again: fill in what an earlier sighting did not have
        // (the publication date, the description). Never overwrite something already known.
        const known = matched.sources.find(function(s) { return s.source === sigSourceObj.source && normalizeTitle(s.title) === normalizeTitle(sigSourceObj.title); });
        if (known) {
          if (!known.observedAt && sigSourceObj.observedAt) known.observedAt = sigSourceObj.observedAt;
          if (!known.text && sigSourceObj.text) known.text = sigSourceObj.text;
          if (!known.publisher && sigSourceObj.publisher) known.publisher = sigSourceObj.publisher;
        }
      }
      matched.lastSeen = nowIso.slice(0, 10);
      const cs = computeCrossSourceMetrics(matched.sources, matched.firstSeen, matched.lastSeen);
      matched.sourceCount = cs.sourceCount;
      matched.familyCount = cs.familyCount;
      matched.families = cs.families;
      matched.signalVelocity = cs.signalVelocity;
      matched.crossSourceConfidence = cs.crossSourceConfidence;
      matched.crossSourceExplanation = cs.crossSourceExplanation;
      if (sig.imageUrl && !matched.imageUrl) {
        matched.imageUrl = sig.imageUrl;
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
        id: sig.id || stableEntityId(urlInfo.canonicalUrl, normT, sig.title),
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
        familyCount: cs.familyCount,
        families: cs.families,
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
  stableEntityId: stableEntityId,
  deduplicateAndResolveEntities: deduplicateAndResolveEntities
};
