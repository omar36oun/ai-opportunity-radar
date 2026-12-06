'use strict';
const test = require('node:test');
const assert = require('node:assert');

const {
  normalizeTitle,
  areSameProductEntity,
  deduplicateAndResolveEntities,
  canonicalizeUrl
} = require('../src/engine/entity-resolution');
const { evaluateSixRules } = require('../src/engine/scoring');
const { calculateProfit } = require('../shared/profit-calc');
const {
  buildRuleBasedExecutionPack,
  validateExecutionPackSchema,
  parsePackRequest
} = require('../src/engine/execution-pack');
const {
  validateImageUrl,
  classifyImage,
  selectBestProductImage
} = require('../src/engine/image-validator');

test('normalizeTitle maps synonyms so differently worded titles share tokens', () => {
  const a = normalizeTitle('Mini Car Window Defogger');
  const b = normalizeTitle('Portable Car Defogging Device');
  assert.ok(a.includes('car') && a.includes('defogger'));
  assert.ok(b.includes('car') && b.includes('defogger'));
});

test('areSameProductEntity matches near-duplicate titles from different sources', () => {
  assert.strictEqual(areSameProductEntity(
    { title: 'Mini Car Window Defogger', url: 'https://reddit.com/r/gadgets/1' },
    { title: 'Portable Car Defogging Device', url: 'https://news.ycombinator.com/item?id=2' }
  ), true);
  assert.strictEqual(areSameProductEntity(
    { title: 'Compact Bathroom Dehumidifier' },
    { title: 'LED Christmas Window Projector' }
  ), false);
});

test('deduplicateAndResolveEntities merges cross-source duplicates into one entity', () => {
  const r = deduplicateAndResolveEntities([], [
    { title: 'Mini Car Window Defogger', source: 'Reddit', url: 'https://reddit.com/1' },
    { title: 'Portable Car Defogging Device', source: 'Hacker News', url: 'https://news.ycombinator.com/2' }
  ]);
  assert.strictEqual(r.products.length, 1);
  assert.strictEqual(r.products[0].sourceCount, 2);
  assert.strictEqual(r.addedCount, 1);
  assert.strictEqual(r.mergedCount, 1);
});

test('deduplicate does not count the same source twice', () => {
  const sig = { title: 'Mini Car Window Defogger', source: 'Reddit', url: 'https://reddit.com/1' };
  const r = deduplicateAndResolveEntities([], [sig, sig]);
  assert.strictEqual(r.products.length, 1);
  assert.strictEqual(r.products[0].sourceCount, 1);
});

test('canonicalizeUrl strips tracking parameters and tolerates garbage', () => {
  const c = canonicalizeUrl('https://www.example.com/p/1?utm_source=x&ref=y&id=7');
  assert.strictEqual(c.domain, 'example.com');
  assert.ok(!c.canonicalUrl.includes('utm_source') && c.canonicalUrl.includes('id=7'));
  assert.strictEqual(canonicalizeUrl(null).domain, 'unknown');
});

test('six-factor scoring returns six factors and rewards priced, multi-source items', () => {
  const strong = evaluateSixRules({
    title: 'Compact Quiet Bathroom Dehumidifier 1000ml',
    priceStatus: 'Verified', costUsd: '$12', sellLocal: '169 ILS',
    problem: 'Bathroom mold and damp in winter', sourceCount: 3
  });
  const weak = evaluateSixRules({ title: 'Some article', sourceCount: 1 });
  assert.strictEqual(Object.keys(strong.factors).length, 6);
  assert.ok(strong.overallScore >= 85);
  assert.ok(strong.overallScore > weak.overallScore);
});

test('calculateProfit is consistent for a typical local order', () => {
  const r = calculateProfit({
    supplierCost: 45, sellingPrice: 169, shippingCost: 25, adCpa: 20,
    paymentFee: 0, returnRate: 10, returnLoss: 35, otherCost: 0, bundleQuantity: 1
  });
  assert.strictEqual(r.grossRevenue, 169);
  assert.ok(r.netProfitPerOrder > 50);
  assert.ok(r.maxAllowableCpa > r.inputs.adCpa);
});

test('calculateProfit survives empty or non-numeric input', () => {
  const r = calculateProfit({ supplierCost: 'abc' });
  assert.ok(Number.isFinite(r.netProfitPerOrder));
});

test('rule-based execution pack validates against its schema (local and dropship)', () => {
  const local = buildRuleBasedExecutionPack({ name: 'Bathroom Dehumidifier', mode: 'local', sellPrice: 169 });
  const global = buildRuleBasedExecutionPack({ name: 'Bathroom Dehumidifier', mode: 'dropship', sellPrice: 49.99 });
  assert.strictEqual(validateExecutionPackSchema(local), true);
  assert.strictEqual(validateExecutionPackSchema(global), true);
  assert.strictEqual(validateExecutionPackSchema({ ad: {} }), false);
});

test('parsePackRequest strips markup, whitelists mode and rejects a missing name', () => {
  assert.strictEqual(parsePackRequest({}), null);
  const p = parsePackRequest({ name: '<img src=x onerror=alert(1)>Heater', mode: 'evil', sellPrice: -5 });
  assert.ok(!p.name.includes('<'));
  assert.strictEqual(p.mode, 'local');
  assert.strictEqual(p.sellPrice, undefined);
});

test('image validation rejects stock, avatar and logo URLs and accepts supplier CDNs', () => {
  assert.strictEqual(validateImageUrl('https://images.unsplash.com/photo-123').valid, false);
  assert.strictEqual(validateImageUrl('https://www.redditstatic.com/avatars/avatar_default_02.png').valid, false);
  assert.strictEqual(validateImageUrl('https://example.com/assets/site-logo.png').valid, false);
  assert.strictEqual(validateImageUrl('data:image/png;base64,AAAA').valid, false);
  assert.strictEqual(validateImageUrl('javascript:alert(1)').valid, false);
  assert.strictEqual(validateImageUrl('https://ae01.alicdn.com/kf/S123456789_800x800.jpg').valid, true);
});

test('image classification rejects an image whose page is about a different product', () => {
  const r = classifyImage({
    imageUrl: 'https://ae01.alicdn.com/kf/S99999_800x800.jpg',
    sourceUrl: 'https://www.aliexpress.com/item/1.html',
    extractionMethod: 'og-product',
    productTitle: 'Compact Quiet Bathroom Dehumidifier 1000ml',
    pageTitle: 'Mens Leather Running Shoes Size 42'
  });
  assert.strictEqual(r.imageUrl, null);
});

test('selectBestProductImage prefers structured supplier data over a blog thumbnail', () => {
  const best = selectBestProductImage([
    {
      imageUrl: 'https://external-blog.com/post-thumb.jpg',
      sourceUrl: 'https://external-blog.com/dehumidifier-review',
      extractionMethod: 'og-image',
      pageTitle: 'Compact Quiet Bathroom Dehumidifier Review'
    },
    {
      imageUrl: 'https://ae01.alicdn.com/kf/Dehumidifier1000ml.jpg',
      sourceUrl: 'https://www.aliexpress.com/item/dehumidifier.html',
      extractionMethod: 'json-ld-product',
      pageTitle: 'Compact Quiet Bathroom Dehumidifier 1000ml'
    }
  ], 'Compact Quiet Bathroom Dehumidifier 1000ml');
  assert.strictEqual(best.imageUrl, 'https://ae01.alicdn.com/kf/Dehumidifier1000ml.jpg');
  assert.strictEqual(best.imageConfidence, 'Verified Product Image');
});
