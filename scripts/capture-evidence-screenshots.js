'use strict';
/**
 * Captures screenshots of the evidence views into ./screenshots.
 *
 * Self-contained: it builds a throwaway database of SYNTHETIC entities (dated relative to now,
 * so freshness is meaningful), starts the app on a free local port, drives it with a real browser
 * and shuts it down. It never reads or writes the real data directory and never touches the network.
 *
 * Prerequisites (not project dependencies): playwright-core and a local Chrome or Edge.
 *   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node scripts/capture-evidence-screenshots.js
 * Environment: BROWSER_CHANNEL (default "chrome").
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../src/app');
const { writeAtomic } = require('../src/db/store');

let chromium;
try {
  ({ chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core'));
} catch (e) {
  console.error('playwright-core is not installed. Set PLAYWRIGHT_CORE or run: npm install --no-save playwright-core');
  process.exit(1);
}

const OUT = path.join(__dirname, '..', 'screenshots');
fs.mkdirSync(OUT, { recursive: true });

const now = Date.now();
const ago = (days) => new Date(now - days * 86400000).toISOString();
function item(id, title, titleAr, sources) {
  return {
    id: id, title: title, titleAr: titleAr, mode: 'local', season: 'winter', category: 'synthetic', rating: 'none',
    firstSeen: ago(3).slice(0, 10), lastSeen: ago(1).slice(0, 10), sources: sources.map((s) => ({
      source: s[0], family: s[1], title: title, url: 'https://example.com/' + id, domain: 'example.com',
      timestamp: ago(0), retrievedAt: ago(0), observedAt: s[2] === null ? null : ago(s[2])
    }))
  };
}
const DB = [
  item('syn-vest', 'Heated vest powered by a power bank for cold winter days', 'سترة مدفّأة تعمل بمصدر طاقة محمول', [['Hacker News', 'hacker-news', 1], ['Google News: Amazon', 'google-news', 2]]),
  item('syn-lamp', 'Rechargeable LED desk lamp with wireless charging base', 'مصباح مكتب LED قابل للشحن مع قاعدة شحن لاسلكي', [['Hacker News', 'hacker-news', 1]]),
  item('syn-draft', 'Door draft stopper strip for winter insulation', 'شريط عزل لمنع تسرّب الهواء من الأبواب', [['Google Buyer-intent: door draft stopper', 'google-autocomplete', 0]]),
  item('syn-heater', 'Portable mini heater with tip-over protection', 'مدفأة صغيرة محمولة مع حماية من السقوط', [['Hacker News', 'hacker-news', 300]]),
  item('syn-guide', 'Best portable heaters of 2026, tested and ranked', 'أفضل المدافئ المحمولة لعام 2026', [['Google News: Amazon', 'google-news', 1]]),
  item('syn-news', 'Central bank holds interest rates steady', 'البنك المركزي يثبّت أسعار الفائدة', [['Google News: Amazon', 'google-news', 1]]),
  item('syn-saas', 'Founders say B2B invoicing software is broken', 'مؤسسون: برمجيات الفوترة بين الشركات معطّلة', [['Hacker News', 'hacker-news', 2]])
];

async function shot(page, name, options) {
  await page.waitForTimeout(500);
  await page.screenshot(Object.assign({ path: path.join(OUT, name + '.png') }, options || {}));
  console.log('saved', name + '.png');
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'radar-shots-'));
  const dbFile = path.join(dir, 'db.json');
  writeAtomic(dbFile, { products: DB });
  const app = createApp({ dbFile, runAdapters: async () => ({ signals: [], adapterReport: [] }) });
  const srv = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.waitForSelector('.p-card .chip');
    await shot(page, 'evidence-dashboard');

    // Details of the corroborated item, with the evidence list loaded.
    await page.locator('.p-card', { hasText: 'Heated vest' }).first().locator('.p-content').click();
    await page.waitForSelector('#sheetBackdrop.open');
    await page.waitForSelector('#evidencePane .ev-item');
    const tall = await browser.newContext({ viewport: { width: 760, height: 1900 }, deviceScaleFactor: 1 });
    const p2 = await tall.newPage();
    await p2.goto(base, { waitUntil: 'networkidle' });
    await p2.waitForSelector('.p-card .chip');
    await p2.locator('.p-card', { hasText: 'Heated vest' }).first().locator('.p-content').click();
    await p2.waitForSelector('#evidencePane .ev-item');
    await shot(p2, 'evidence-details');

    // Settings: collectors with licence labels and methodologies.
    const settingsCtx = await browser.newContext({ viewport: { width: 1280, height: 1250 }, deviceScaleFactor: 1 });
    const ps = await settingsCtx.newPage();
    await ps.goto(base, { waitUntil: 'networkidle' });
    await ps.locator('#navSettings').click();
    await ps.waitForSelector('#collectorsBlock .src-row');
    await ps.waitForSelector('#methodsBlock .src-row');
    await shot(ps, 'settings-sources');
    await page.locator('#sheetBox .close-btn').click();

    // English toggle (LTR) on the same data.
    await page.locator('#navRadar').click();
    await page.locator('#langBtn').click();
    await page.waitForSelector('.p-card .chip');
    await shot(page, 'evidence-dashboard-en');
    await page.locator('#langBtn').click();

    // Mobile.
    const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true });
    const pm = await mobile.newPage();
    await pm.goto(base, { waitUntil: 'networkidle' });
    await pm.waitForSelector('.p-card .chip');
    await shot(pm, 'evidence-dashboard-mobile');
  } finally {
    await browser.close();
    srv.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
