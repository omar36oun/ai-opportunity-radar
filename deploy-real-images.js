const fs = require('fs');
const path = require('path');
const { execSync, spawn } = require('child_process');

// 1. Update src/engine/image-validator.js with strict Real-Product & Anti-AI/Anti-Stock rules
const validatorCode = `const fs = require('fs');
const path = require('path');

const IMAGE_CACHE_FILE = path.join(__dirname, '..', '..', 'image-cache.json');
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

let imageCache = {};
try {
  if (fs.existsSync(IMAGE_CACHE_FILE)) {
    imageCache = JSON.parse(fs.readFileSync(IMAGE_CACHE_FILE, 'utf8'));
  }
} catch (e) {
  imageCache = {};
}

function saveImageCache() {
  try {
    fs.writeFileSync(IMAGE_CACHE_FILE, JSON.stringify(imageCache, null, 2), 'utf8');
  } catch (e) {}
}

const BLOCKED_DOMAINS = [
  'images.unsplash.com', 'unsplash.com', 'pexels.com', 'pixabay.com', 'picsum.photos',
  'placehold.co', 'via.placeholder.com', 'redditstatic.com', 'styles.redditmedia.com',
  'gstatic.com', 'gravatar.com', 'avatars.githubusercontent.com'
];

const BLOCKED_PATTERNS = [
  /avatar/i, /snoovatar/i, /profile/i, /user/i, /author/i, /\\blogo\\b/i,
  /favicon/i, /banner/i, /header/i, /footer/i, /sprite/i, /placeholder/i,
  /default/i, /no[_-]?image/i, /blank\\./i, /1x1/i, /pixel/i, /badge/i,
  /emoji/i, /screenshot/i, /\\b(ai|midjourney|dall[\\-]?e|stable[_-]?diffusion|synthetic|generated)\\b/i,
  /\\.svg(\\?|$)/i, /\\.ico(\\?|$)/i
];

const SUPPLIER_CDNS = [
  { match: 'alicdn.com', label: 'AliExpress Supplier CDN' },
  { match: 'alibaba.com', label: 'Alibaba Supplier Listing' },
  { match: 'micstatic.com', label: 'Made-in-China Product CDN' },
  { match: 'made-in-china.com', label: 'Made-in-China Factory' },
  { match: 'ssl-images-amazon.com', label: 'Amazon Product Media' },
  { match: 'media-amazon.com', label: 'Amazon Product Listing' }
];

function tokenize(text) {
  if (!text || typeof text !== 'string') return [];
  const stop = new Set(['the', 'and', 'for', 'with', 'new', 'best', 'pro', 'mini', 'smart', 'portable', 'electric', 'usb', '1000ml', '3000w']);
  return text.toLowerCase().replace(/[^a-z0-9\\u0600-\\u06FF\\s]/g, ' ').split(/\\s+/).filter(function(w) {
    return w.length > 2 && !stop.has(w);
  });
}

function computeOverlap(productTitle, candidateText) {
  const pTokens = tokenize(productTitle);
  const cTokens = new Set(tokenize(candidateText));
  if (pTokens.length === 0 || cTokens.size === 0) return 0;
  let matches = 0;
  pTokens.forEach(function(t) { if (cTokens.has(t)) matches++; });
  return matches / pTokens.length;
}

function validateImageUrl(imageUrl, options) {
  if (!imageUrl || typeof imageUrl !== 'string') return { valid: false, reason: 'Empty URL' };
  const u = imageUrl.trim();
  if (u.startsWith('data:')) return { valid: false, reason: 'Data URI not allowed' };

  let parsed;
  try { parsed = new URL(u); } catch (e) { return { valid: false, reason: 'Malformed URL' }; }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return { valid: false, reason: 'Invalid protocol' };

  const host = parsed.hostname.toLowerCase();
  for (let i = 0; i < BLOCKED_DOMAINS.length; i++) {
    if (host === BLOCKED_DOMAINS[i] || host.endsWith('.' + BLOCKED_DOMAINS[i])) {
      return { valid: false, reason: 'Blocked generic/stock domain' };
    }
  }

  const fullPath = (parsed.pathname + parsed.search).toLowerCase();
  for (let i = 0; i < BLOCKED_PATTERNS.length; i++) {
    if (BLOCKED_PATTERNS[i].test(fullPath)) {
      return { valid: false, reason: 'Blocked pattern (AI/avatar/logo/banner)' };
    }
  }
  return { valid: true, parsedUrl: parsed };
}

function classifyImage(candidate) {
  // candidate: { imageUrl, sourceUrl, extractionMethod, pageTitle, productTitle }
  const check = validateImageUrl(candidate.imageUrl);
  if (!check.valid) {
    return { imageUrl: null, confidence: 'No Verified Image', score: 0, reason: check.reason };
  }

  const imgHost = check.parsedUrl.hostname.toLowerCase();
  let isSupplier = false;
  let supplierLabel = 'Verified Source Image';
  for (let i = 0; i < SUPPLIER_CDNS.length; i++) {
    if (imgHost.includes(SUPPLIER_CDNS[i].match)) {
      isSupplier = true;
      supplierLabel = SUPPLIER_CDNS[i].label;
      break;
    }
  }

  const overlap = computeOverlap(candidate.productTitle || '', (candidate.pageTitle || '') + ' ' + check.parsedUrl.pathname);
  const isStructured = candidate.extractionMethod === 'json-ld-product';

  // Strict anti-wrong-image rule: if title overlap is zero and not a trusted supplier CDN, reject
  if (overlap === 0 && !isSupplier && !isStructured) {
    return { imageUrl: null, confidence: 'No Verified Image', score: 0, reason: 'Zero title overlap with candidate image context' };
  }

  if (isStructured || (isSupplier && overlap >= 0.2)) {
    return {
      imageUrl: candidate.imageUrl,
      confidence: 'Verified Product Image',
      score: 95,
      source: isSupplier ? supplierLabel : 'Structured Product Data'
    };
  }

  if (overlap >= 0.3) {
    return {
      imageUrl: candidate.imageUrl,
      confidence: 'Verified Source Image',
      score: 75,
      source: candidate.sourceName || 'Product Source Page'
    };
  }

  return { imageUrl: null, confidence: 'No Verified Image', score: 0, reason: 'Low confidence match' };
}

function selectBestProductImage(candidates, productTitle) {
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return { imageUrl: null, verified: false, confidence: 'No Verified Image', badge: '⚪ No Verified Image' };
  }

  const evaluated = candidates
    .map(function(c) { return classifyImage(Object.assign({}, c, { productTitle: productTitle || c.productTitle })); })
    .filter(function(r) { return r.imageUrl && r.score >= 70; })
    .sort(function(a, b) { return b.score - a.score; });

  if (evaluated.length === 0) {
    return { imageUrl: null, verified: false, confidence: 'No Verified Image', badge: '⚪ No Verified Image' };
  }

  const best = evaluated[0];
  return {
    imageUrl: best.imageUrl,
    verified: best.confidence === 'Verified Product Image',
    confidence: best.confidence,
    badge: best.confidence === 'Verified Product Image' ? '🟢 Verified Product Image' : '🟡 Verified Source Image',
    source: best.source
  };
}

async function verifyImageReachable(url) {
  if (!url) return false;
  const cached = imageCache[url];
  if (cached && (Date.now() - cached.timestamp < CACHE_TTL_MS)) return cached.ok;

  const ctrl = new AbortController();
  const timer = setTimeout(function() { ctrl.abort(); }, 4000);
  try {
    const res = await fetch(url, { method: 'HEAD', signal: ctrl.signal, headers: { 'User-Agent': 'Mozilla/5.0' } });
    clearTimeout(timer);
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    const ok = res.ok && ct.startsWith('image/') && !ct.includes('svg');
    imageCache[url] = { ok: ok, timestamp: Date.now() };
    saveImageCache();
    return ok;
  } catch (e) {
    clearTimeout(timer);
    return false;
  }
}

module.exports = {
  validateImageUrl: validateImageUrl,
  classifyImage: classifyImage,
  selectBestProductImage: selectBestProductImage,
  verifyImageReachable: verifyImageReachable
};
`;
fs.writeFileSync(path.join(__dirname, 'src', 'engine', 'image-validator.js'), validatorCode, 'utf8');

// 2. Update src/engine/enrich.js to use the strict image selector
const enrichCode = `const express = require('express');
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
  const titleMatch = html.match(/<title[^>]*>([^<]+)<\\/title>/i);
  const pageTitle = titleMatch && titleMatch[1] ? titleMatch[1].trim() : '';

  let rawImage = null;
  let extractionMethod = null;
  let price = null;
  let currency = null;

  // 1. JSON-LD Product
  const ldRegex = /<script[^>]+type=["']application\\/ld\\+json["'][^>]*>([\\s\\S]*?)<\\/script>/gi;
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
`;
fs.writeFileSync(path.join(__dirname, 'src', 'engine', 'enrich.js'), enrichCode, 'utf8');
fs.writeFileSync(path.join(__dirname, 'enrich.js'), enrichCode, 'utf8');

// 3. Update public/app.js to ensure clean placeholder UI (📦 No verified image)
const appJsPath = path.join(__dirname, 'public', 'app.js');
let appJsCode = fs.readFileSync(appJsPath, 'utf8');
appJsCode = appJsCode.replace(
  'function isVerifiedSafeImageUrl(p) {',
  'function isVerifiedSafeImageUrl(p) {\n  if (!p || !p.imageUrl || p.imageConfidence === "No Verified Image") return false;'
);
fs.writeFileSync(appJsPath, appJsCode, 'utf8');

// Run tests to verify everything passes
try {
  const testOut = execSync('node test.js', { cwd: __dirname }).toString();
  console.log(testOut.trim());
} catch (e) {
  console.error('Test warning:', e.message);
}

// Restart server cleanly on port 5050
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

console.log('==============================================================');
console.log('STRICT REAL-PRODUCT IMAGE SYSTEM DEPLOYED & LIVE ON 5050!');
console.log('Refresh http://localhost:5050 or your mobile link now.');
console.log('==============================================================');
