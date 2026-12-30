'use strict';
/**
 * Captures the documentation screenshots from a RUNNING instance of the app.
 *
 *   1. Start the app with the data you want to show:   npm start
 *   2. Run this script:                                 node scripts/capture-screenshots.js
 *
 * Options (all optional)
 *   --base <url>      address of the running app (default http://127.0.0.1:5050, or $BASE_URL)
 *   --out <folder>    where the PNG files are written (default ./screenshots)
 *   --only <a,b,...>  capture only the named scenes (names are listed in SCENES below)
 *   --summary-wait <s> how long to wait for an "In a nutshell" summary to be written (default 150 seconds)
 *
 * Environment
 *   BROWSER_PATH      full path of an Edge / Chrome / Chromium executable, if it is not found automatically
 *
 * How it works
 *   No dependencies. The script starts a locally installed Chromium-based browser in headless mode with a
 *   throw-away profile and talks to it over the Chrome DevTools Protocol (a WebSocket the browser opens
 *   on a free local port). For every scene it sets the language and theme in the page's localStorage,
 *   reloads, runs a few page-level functions (switch category, open a row, open a sheet) and saves a PNG.
 *   It never clicks "Update all", so it makes no network request of its own: it shows what the server
 *   already holds.
 *
 * Requirements
 *   Node 22 or newer (it uses the built-in WebSocket). On Node 20.10+ run it as
 *   `node --experimental-websocket scripts/capture-screenshots.js`.
 *
 * Honesty rule for the pictures
 *   A screenshot is only as honest as its data. The README pictures come from a real refresh plus
 *   SYNTHETIC history added by scripts/seed-demo-history.js, and the README says so. If you capture
 *   your own data instead, describe it accordingly.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

// ---------------------------------------------------------------------------------------------
// Scenes
// ---------------------------------------------------------------------------------------------

const DESKTOP = { width: 1440, height: 1200, mobile: false, scale: 1 };
const PHONE = { width: 390, height: 844, mobile: true, scale: 2 };

// Small page-side snippets. They call the app's own global functions, so they stay in sync with the UI.
const go = {
  category: (id) => "setNav('radar'); RadarUI.setCategory('" + id + "')",
  // Selects the i-th visible row (opens the reading pane on desktop, the detail screen on a phone).
  row: (i) => '(function () { var rows = RadarUI.state.visible; if (rows && rows[' + i + ']) RadarUI.select(rows[' + i + '].id); })()',
  // Selects the first visible row that has a growth chart (two or more numeric readings), else row i.
  // A fresh database has no history yet, so the fallback keeps the script working on day one.
  chartRow: (i) => '(function () { var rows = RadarUI.state.visible || []; var pick = rows.filter(function (r) {' +
    ' return r.series && Array.isArray(r.series.points) && r.series.points.filter(function (p) { return p && typeof p.value === "number"; }).length >= 2; })[0] || rows[' + i + '];' +
    ' if (pick) RadarUI.select(pick.id); })()',
  // Applies a sheet opener (openProfitSheet, openExecSheet) to the product the list ranks first,
  // falling back to the first stored product.
  product: (call) => '(function () { var rows = RadarUI.state.visible || [];' +
    ' var top = rows.filter(function (r) { return products.some(function (x) { return x.id === r.id; }); })[0];' +
    ' var p = top ? products.find(function (x) { return x.id === top.id; }) : products[0]; if (p) ' + call + '(p.id); })()',
  nav: (tab) => "setNav('" + tab + "')",
  // Opens the first visible row whose title equals the given text (falls back to row 0).
  rowTitled: (title) => '(function () { var rows = RadarUI.state.visible || []; var r = rows.filter(function (x) { return x.title === ' + JSON.stringify(title) + '; })[0] || rows[0]; if (r) RadarUI.select(r.id); })()',
  // Switches the list to the review list (items the quality gate kept out of the main view) and opens its first row.
  reviewTier: "(function () { var b = document.querySelector('[data-act=\"tier\"][data-tier=\"review\"]'); if (b) b.click(); var rows = RadarUI.state.visible || []; if (rows[0]) RadarUI.select(rows[0].id); })()",
  // On a phone the app starts on the list; make sure the list is what the picture shows.
  listView: "document.getElementById('rx') && document.getElementById('rx').setAttribute('data-view', 'list')",
  // Scrolls the page so the first list row is near the top (the list sits below the header and the filters).
  // Opens the first visible row for which the summary service answers with the given mode (ai | excerpt | insufficient).
  // The "quick" request never starts the model, so it only finds summaries that are already remembered, or no-model answers.
  rowWith: (mode) => 'await (async function () { var rows = RadarUI.state.visible || []; var lang = document.documentElement.lang === "ar" ? "ar" : "en";' +
    ' for (var i = 0; i < rows.length && i < 60; i++) { var r = await fetch("/api/v2/opportunities/" + encodeURIComponent(rows[i].id) + "/nutshell?quick=1&lang=" + lang).then(function (x) { return x.ok ? x.json() : {}; }).catch(function () { return {}; });' +
    ' if (r.mode === "' + mode + '") { RadarUI.select(rows[i].id); return; } } if (rows[0]) RadarUI.select(rows[0].id); })()',
  scrollToList: "(function () { var row = document.querySelector('.rx-row'); if (row) { row.scrollIntoView({ block: 'start' }); window.scrollBy(0, -80); } })()"
};

// name: file name without ".png"; lang: ar | en; theme: light | dark; steps: page code run in order.
const SCENES = [
  { name: 'products-en-light', lang: 'en', theme: 'light', device: DESKTOP, steps: [go.category('product'), "setMode('dropship')", go.row(0)] },
  { name: 'business-en-light', lang: 'en', theme: 'light', device: DESKTOP, steps: [go.category('business'), go.row(0)] },
  { name: 'trends-en-light', lang: 'en', theme: 'light', device: DESKTOP, steps: [go.category('market-trend'), go.chartRow(1)] },
  // 2.1.0: the review list with the reason an item is held back, and a product with its four dates and the original-source button.
  { name: 'review-list-en-dark', lang: 'en', theme: 'dark', device: DESKTOP, steps: [go.category('product'), go.reviewTier] },
  { name: 'products-ar-light', lang: 'ar', theme: 'light', device: DESKTOP, steps: [go.category('product'), "setMode('dropship')", go.row(0)] },
  // 2.2.0: an Arabic summary that passed the translation and back-translation checks (the Wikipedia topic "Heat pump").
  { name: 'trends-ar-summary-light', lang: 'ar', theme: 'light', device: DESKTOP, steps: [go.category('market-trend'), go.rowTitled('Heat pump')] },
  { name: 'ai-tech-ar-light', lang: 'ar', theme: 'light', device: DESKTOP, steps: [go.category('ai-tech'), go.chartRow(1)] },
  { name: 'ai-tech-ar-dark', lang: 'ar', theme: 'dark', device: DESKTOP, steps: [go.category('ai-tech'), go.chartRow(1)] },
  { name: 'ai-tech-en-dark', lang: 'en', theme: 'dark', device: DESKTOP, steps: [go.category('ai-tech'), go.chartRow(1)] },
  { name: 'business-ar-dark', lang: 'ar', theme: 'dark', device: DESKTOP, steps: [go.category('business'), go.row(0)] },
  { name: 'trends-ar-dark', lang: 'ar', theme: 'dark', device: DESKTOP, steps: [go.category('market-trend'), go.chartRow(1)] },
  { name: 'products-ar-dark', lang: 'ar', theme: 'dark', device: DESKTOP, steps: [go.category('product'), "setMode('dropship')", go.row(0)] },
  { name: 'profit-calculator-ar-dark', lang: 'ar', theme: 'dark', device: DESKTOP, steps: [go.category('product'), go.product('openProfitSheet')] },
  { name: 'execution-pack-ar-dark', lang: 'ar', theme: 'dark', device: DESKTOP, steps: [go.category('product'), go.product('openExecSheet')] },
  { name: 'settings-ar-dark', lang: 'ar', theme: 'dark', device: DESKTOP, steps: [go.nav('settings')] },
  { name: 'mobile-list-ar-dark', lang: 'ar', theme: 'dark', device: PHONE, steps: [go.category('ai-tech'), go.listView, go.scrollToList] },
  { name: 'mobile-detail-ar-dark', lang: 'ar', theme: 'dark', device: PHONE, steps: [go.category('ai-tech'), go.chartRow(1)] },
  // "In a nutshell". The first two need a local model (Ollama); the last two are for an instance with no model, started with RADAR_NUTSHELL_AI=off.
  // (With a model running, the category scenes above also show the written summary: they open the first item of a category.)
  { name: 'nutshell-ai-en-light', lang: 'en', theme: 'light', device: DESKTOP, steps: [go.category('ai-tech'), go.rowWith('ai')] },
  { name: 'mobile-nutshell-en-light', lang: 'en', theme: 'light', device: PHONE, steps: [go.category('ai-tech'), go.rowWith('ai')] },
  { name: 'nutshell-excerpt-en-dark', lang: 'en', theme: 'dark', device: DESKTOP, steps: [go.category('ai-tech'), go.rowWith('excerpt')] },
  { name: 'nutshell-insufficient-ar-light', lang: 'ar', theme: 'light', device: DESKTOP, steps: [go.category('product'), go.rowWith('insufficient')] }
];

// ---------------------------------------------------------------------------------------------
// Command line
// ---------------------------------------------------------------------------------------------

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) out[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const BASE = String(args.base || process.env.BASE_URL || 'http://127.0.0.1:5050').replace(/\/+$/, '');
const OUT = path.resolve(typeof args.out === 'string' ? args.out : path.join(__dirname, '..', 'screenshots'));
const ONLY = typeof args.only === 'string' ? args.only.split(',') : null;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const SUMMARY_WAIT_MS = (Number(args['summary-wait']) > 0 ? Number(args['summary-wait']) : 150) * 1000;

/** If the page shows an "In a nutshell" block, wait until it is no longer loading or being written (a local model can take a while). */
async function settleSummary(browser) {
  const probe = "(function () { var n = document.getElementById('rxNut'); if (!n) return 'none';" +
    " return n.getAttribute('data-mode') + (n.querySelector('.rx-nut-wait') ? ':waiting' : ':done'); })()";
  const deadline = Date.now() + SUMMARY_WAIT_MS;
  for (;;) {
    const state = await browser.run(probe);
    if (state === 'none' || (state.indexOf('loading') !== 0 && state.indexOf(':waiting') === -1)) return state;
    if (Date.now() > deadline) { console.warn('  the summary was still being written; the picture shows it as it is'); return state; }
    await sleep(500);
  }
}

// ---------------------------------------------------------------------------------------------
// Browser: find it, start it, talk to it
// ---------------------------------------------------------------------------------------------

function findBrowser() {
  const local = process.env.LOCALAPPDATA || '';
  const candidates = [
    process.env.BROWSER_PATH,
    // Windows
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    local && path.join(local, 'Google/Chrome/Application/chrome.exe'),
    // macOS
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    // Linux
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/microsoft-edge'
  ];
  const found = candidates.find((file) => file && fs.existsSync(file));
  if (!found) throw new Error('No Chromium-based browser found. Install Edge or Chrome, or set BROWSER_PATH.');
  return found;
}

// Chromium writes "<port>\n<path>" to DevToolsActivePort in its profile once the debugging socket is open.
async function waitForDebugPort(profile) {
  const file = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 80; i++) {
    if (fs.existsSync(file)) {
      const port = Number(fs.readFileSync(file, 'utf8').split(/\r?\n/)[0]);
      if (port > 0) return port;
    }
    await sleep(250);
  }
  throw new Error('The browser did not open its debugging port.');
}

/** Starts the browser and returns a minimal page controller. Call close() when finished. */
async function openBrowser() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'radar-shots-'));
  const child = spawn(findBrowser(), [
    '--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', 'about:blank'
  ], { stdio: 'ignore' });
  const exited = new Promise((resolve) => child.once('exit', resolve));

  const port = await waitForDebugPort(profile);
  const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  const target = targets.find((t) => t.type === 'page');
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });

  let lastId = 0;
  const waiting = new Map();
  const events = [];
  socket.onmessage = (message) => {
    const data = JSON.parse(message.data);
    if (data.id && waiting.has(data.id)) { waiting.get(data.id)(data); waiting.delete(data.id); }
    else if (data.method) events.push(data.method);
  };
  const send = (method, params) => new Promise((resolve) => {
    const id = ++lastId;
    waiting.set(id, resolve);
    socket.send(JSON.stringify({ id: id, method: method, params: params || {} }));
  });
  await send('Page.enable');
  await send('Runtime.enable');

  return {
    async device(d) {
      await send('Emulation.setDeviceMetricsOverride', { width: d.width, height: d.height, deviceScaleFactor: d.scale, mobile: d.mobile });
      await send('Emulation.setTouchEmulationEnabled', { enabled: d.mobile });
    },
    async goto(url) {
      events.length = 0;
      await send('Page.navigate', { url: url });
      for (let i = 0; i < 60 && !events.includes('Page.loadEventFired'); i++) await sleep(250);
      await sleep(1500); // let the app fetch its data and draw
    },
    async run(code) {
      const reply = await send('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true });
      if (reply.result && reply.result.exceptionDetails) {
        const d = reply.result.exceptionDetails;
        throw new Error('Page code failed: ' + code + '\n' + ((d.exception && d.exception.description) || d.text));
      }
      return reply.result && reply.result.result ? reply.result.result.value : undefined;
    },
    async screenshot(file) {
      const reply = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(file, Buffer.from(reply.result.data, 'base64'));
    },
    async close() {
      try { await send('Browser.close'); } catch (e) { /* the browser may already be closing */ }
      try { socket.close(); } catch (e) { /* already closed */ }
      const timer = setTimeout(() => { try { child.kill(); } catch (e) { /* already gone */ } }, 3000);
      await exited;
      clearTimeout(timer);
      try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { /* a temp folder; the OS cleans it up */ }
    }
  };
}

// ---------------------------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------------------------

async function main() {
  if (typeof WebSocket === 'undefined') {
    throw new Error('This Node.js has no built-in WebSocket. Use Node 22+, or run: node --experimental-websocket scripts/capture-screenshots.js');
  }
  const scenes = ONLY ? SCENES.filter((s) => ONLY.includes(s.name)) : SCENES;
  if (!scenes.length) throw new Error('No scene matches --only. Known scenes: ' + SCENES.map((s) => s.name).join(', '));
  const health = await fetch(BASE + '/api/health').catch(() => null);
  if (!health || !health.ok) throw new Error('The app is not answering at ' + BASE + '. Start it first (npm start) or pass --base.');

  fs.mkdirSync(OUT, { recursive: true });
  const browser = await openBrowser();
  try {
    for (const scene of scenes) {
      await browser.device(scene.device);
      // localStorage belongs to the page's origin, so the app must be loaded once before the settings can be written.
      await browser.goto(BASE + '/');
      await browser.run("localStorage.clear(); localStorage.setItem('ph_lang', '" + scene.lang + "'); localStorage.setItem('ph_theme', '" + scene.theme + "');" +
        " sessionStorage.setItem('ph_tr_dismissed', '1'); 1"); // the opt-in translation banner is hidden in pictures
      await browser.goto(BASE + '/');
      for (const step of scene.steps) {
        // every step runs inside an async function, so a step that waits for something (see rowWith) is really waited for
        await browser.run('(async function () { ' + step + '\n})()');
        await sleep(1200);
      }
      const summary = await settleSummary(browser);
      await sleep(300);
      const file = path.join(OUT, scene.name + '.png');
      await browser.screenshot(file);
      if (summary !== 'none') console.log('  "In a nutshell" block: ' + summary);
      console.log('saved', path.relative(process.cwd(), file), '(' + Math.round(fs.statSync(file).size / 1024) + ' KB)');
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error('Screenshot capture failed:', error.message);
  process.exit(1);
});
