'use strict';
/**
 * Captures real screenshots of the running app into ./screenshots.
 *
 * Prerequisites (not project dependencies):
 *   npm install --no-save playwright-core     # and a locally installed Chrome or Edge
 *   npm start                                 # in another terminal
 *   node scripts/capture-screenshots.js
 *
 * Environment: BASE_URL (default http://127.0.0.1:5050), BROWSER_CHANNEL (default "chrome").
 */
const path = require('path');
const fs = require('fs');

let chromium;
try {
  ({ chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core'));
} catch (e) {
  console.error('playwright-core is not installed. Run: npm install --no-save playwright-core');
  process.exit(1);
}

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:5050';
const OUT = path.join(__dirname, '..', 'screenshots');
fs.mkdirSync(OUT, { recursive: true });

async function shot(page, name, options) {
  await page.waitForTimeout(400);
  await page.screenshot(Object.assign({ path: path.join(OUT, name + '.png') }, options || {}));
  console.log('saved', name + '.png');
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });

  // ---- Desktop -----------------------------------------------------------
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  const page = await desktop.newPage();
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.waitForSelector('.p-card');
  await shot(page, 'dashboard');

  // Open the details sheet of a sample entry (it has the fullest data).
  const sampleCard = page.locator('.p-card', { hasText: 'Sample' }).first();
  await sampleCard.locator('.p-content').click();
  await page.waitForSelector('#sheetBackdrop.open');
  await shot(page, 'opportunity-details');
  const factorCount = await page.locator('.factor-row').count();
  console.log('six-factor rows rendered:', factorCount);
  await page.locator('#sheetBox button.btn-outline', { hasText: /\S/ }).first().click(); // profit calculator
  await page.waitForSelector('#pInputs input');
  await shot(page, 'profit-lab');
  await page.locator('#sheetBox .close-btn').click();

  // Execution pack (ad / video / landing page copy).
  await sampleCard.locator('button.btn-primary').click();
  await page.waitForSelector('#execOut .section-block', { timeout: 30000 });
  await shot(page, 'execution-pack');
  await page.locator('#sheetBox .close-btn').click();

  // Settings page.
  await page.locator('#navSettings').click();
  await shot(page, 'settings');
  await desktop.close();

  // ---- Mobile ------------------------------------------------------------
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true
  });
  const m = await mobile.newPage();
  await m.goto(BASE_URL, { waitUntil: 'networkidle' });
  await m.waitForSelector('.p-card');
  await shot(m, 'dashboard-mobile');
  await mobile.close();

  await browser.close();
})().catch((err) => { console.error(err); process.exit(1); });
