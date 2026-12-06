const assert = require('assert');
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

const {
  isUrlStructurallyValidProductImage,
  classifyImageConfidence,
  selectBestCrossSourceImage
} = require('./src/engine/image-validator');

// 8. Image Validation & Anti-Stock/Anti-Avatar Test
assert.strictEqual(isUrlStructurallyValidProductImage('https://images.unsplash.com/photo-123').valid, false, 'Must reject Unsplash stock photos');
assert.strictEqual(isUrlStructurallyValidProductImage('https://www.redditstatic.com/avatars/avatar_default_02.png').valid, false, 'Must reject Reddit avatars');
assert.strictEqual(isUrlStructurallyValidProductImage('https://example.com/assets/site-logo.png').valid, false, 'Must reject website logos');
assert.strictEqual(isUrlStructurallyValidProductImage('https://ae01.alicdn.com/kf/S123456789_800x800.jpg').valid, true, 'Must accept valid AliExpress product CDN image');

// 9. Wrong Image Prevention (Product A vs Product B mismatch)
const mismatchEval = classifyImageConfidence({
  imageUrl: 'https://ae01.alicdn.com/kf/S99999_800x800.jpg',
  sourceUrl: 'https://www.aliexpress.com/item/1.html',
  extractionMethod: 'og-product',
  productTitle: 'Compact Quiet Bathroom Dehumidifier 1000ml',
  pageTitle: 'Mens Leather Running Shoes Size 42'
});
assert.strictEqual(mismatchEval.imageUrl, null, 'Must reject image when page title is for a completely different product');

// 10. Source Priority & Cross-Source Image Selection Test
const bestImg = selectBestCrossSourceImage([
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
assert.strictEqual(bestImg.imageUrl, 'https://ae01.alicdn.com/kf/Dehumidifier1000ml.jpg', 'Must prioritize Tier 1 JSON-LD Supplier image over blog source image');
assert.strictEqual(bestImg.imageConfidence, 'Verified Product Image', 'Confidence must be Verified Product Image');
console.log('[PASS] 8/8 Image Accuracy & Wrong Image Prevention Tests');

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
