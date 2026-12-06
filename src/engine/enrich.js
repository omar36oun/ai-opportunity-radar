const express = require('express');
const { safeFetch } = require('../util/safe-fetch');
const { sanitizeText } = require('../util/text');
const { classifyImage, verifyImageReachable } = require('./image-validator');

const router = express.Router();
const memo = new Map();

function extractProductMetadata(html, baseUrl, productTitle) {
  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const pageTitle = titleMatch && titleMatch[1] ? titleMatch[1].trim() : '';

  let rawImage = null;
  let extractionMethod = null;
  let price = null;
  let currency = null;

  // 1. JSON-LD Product
  const ldRegex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let ldMatch;
  while ((ldMatch = ldRegex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(ldMatch[1].trim());
      const nodes = Array.isArray(parsed) ? parsed : (parsed['@graph'] || [parsed]);
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (!n) continue;
        if (String(n['@type'] || '').toLowerCase().includes('product')) {
          if (!rawImage && n.image) {
            rawImage = Array.isArray(n.image) ? (n.image[0]?.url || n.image[0]) : (n.image.url || n.image);
            extractionMethod = 'json-ld-product';
          }
          const offers = n.offers ? (Array.isArray(n.offers) ? n.offers[0] : n.offers) : null;
          if (offers && (offers.price || offers.lowPrice)) {
            price = parseFloat(offers.price || offers.lowPrice);
            currency = offers.priceCurrency || 'USD';
          }
        }
      }
    } catch (e) {}
  }

  // 2. OpenGraph Image
  if (!rawImage) {
    const og = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
               html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
    if (og && og[1]) {
      rawImage = og[1];
      extractionMethod = 'og-product';
    }
  }

  if (rawImage && typeof rawImage === 'string') {
    try { rawImage = new URL(rawImage.replace(/&amp;/g, '&'), baseUrl).href; } catch (e) { rawImage = null; }
  }

  const evaluated = classifyImage({
    imageUrl: rawImage,
    sourceUrl: baseUrl,
    extractionMethod: extractionMethod,
    pageTitle: pageTitle,
    productTitle: productTitle || pageTitle
  });

  return {
    image: evaluated.imageUrl,
    imageConfidence: evaluated.confidence,
    imageStatus: evaluated.imageUrl ? evaluated.confidence : 'No verified image',
    detectedPrice: isFinite(price) ? price : null,
    currency: currency || null,
    title: pageTitle || null
  };
}

async function enrichUrlSafe(urlStr, productTitle) {
  if (!urlStr) return { image: null, imageStatus: 'No verified image' };
  try {
    const r = await safeFetch(urlStr, { maxBytes: 300000, timeoutMs: 5000, maxRedirects: 4, headers: { accept: 'text/html' } });
    const out = extractProductMetadata(r.body, r.finalUrl, productTitle);
    out.title = out.title ? sanitizeText(out.title, 200) : null;

    if (out.image) {
      const ok = await verifyImageReachable(out.image);
      if (!ok) { out.image = null; out.imageStatus = 'No verified image'; }
    }
    return out;
  } catch (err) {
    return { image: null, imageStatus: 'No verified image', error: 'fetch failed' };
  }
}

router.get('/api/enrich', async function(req, res) {
  const url = String(req.query.url || '').slice(0, 2048);
  const title = String(req.query.title || '').slice(0, 300);
  const out = await enrichUrlSafe(url, title);
  res.json(out);
});

module.exports = router;
module.exports.enrichUrlSafe = enrichUrlSafe;
