const express = require('express');
const dns = require('dns').promises;
const net = require('net');
const { classifyImage, verifyImageReachable } = require('./image-validator');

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
    const u = await assertPublic(urlStr);
    const ctrl = new AbortController();
    const t = setTimeout(function() { ctrl.abort(); }, 5000);
    const r = await fetch(u.href, {
      signal: ctrl.signal,
      redirect: 'follow',
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; ProductRadar/4.3)' }
    });
    clearTimeout(t);
    const html = (await r.text()).slice(0, 300000);
    const out = extractProductMetadata(html, u.href, productTitle);

    if (out.image) {
      const ok = await verifyImageReachable(out.image);
      if (!ok) out.image = null;
    }
    return out;
  } catch (e) {
    return { image: null, imageStatus: 'No verified image', error: e.message };
  }
}

router.get('/api/enrich', async function(req, res) {
  const url = String(req.query.url || '');
  const title = String(req.query.title || '');
  const out = await enrichUrlSafe(url, title);
  res.json(out);
});

module.exports = router;
module.exports.enrichUrlSafe = enrichUrlSafe;
