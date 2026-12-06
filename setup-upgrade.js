const fs = require('fs');
const path = require('path');
const { execSync, spawn } = require('child_process');

// 1. Write enrich.js
const enrichCode = `const express = require('express');
const dns = require('dns').promises;
const net = require('net');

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

function pickImage(html, base) {
  const m =
    html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i) ||
    html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i);
  if (!m) return null;
  try { return new URL(m[1].replace(/&amp;/g, '&'), base).href; } catch (e) { return null; }
}

router.get('/api/enrich', async (req, res) => {
  const url = String(req.query.url || '');
  if (memo.has(url)) return res.json(memo.get(url));
  try {
    const u = await assertPublic(url);
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    const r = await fetch(u.href, {
      signal: ctrl.signal,
      redirect: 'follow',
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; RadarBot/1.0)' },
    });
    clearTimeout(t);
    const html = (await r.text()).slice(0, 300000);
    const titleMatch = html.match(/<title[^>]*>([^<]+)<\\/title>/i);
    const out = {
      image: pickImage(html, u.href),
      title: titleMatch && titleMatch[1] ? titleMatch[1].trim() : null,
    };
    memo.set(url, out);
    res.json(out);
  } catch (e) {
    res.json({ image: null, error: e.message });
  }
});

module.exports = router;
`;
fs.writeFileSync(path.join(__dirname, 'enrich.js'), enrichCode, 'utf8');

// 2. Write sales-kit.js
const salesKitCode = `const express = require('express');
const fs = require('fs');
const path = require('path');

const router = express.Router();
const CACHE_FILE = path.join(__dirname, 'sales-kit-cache.json');
let cache = {};
try { cache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')); } catch (e) {}

const MODEL = process.env.KIT_MODEL || 'claude-3-5-sonnet-latest';

function buildPrompt(opts) {
  const local = opts.mode === 'local';
  const cur = local ? '\\u20aa' : '\\u0024';
  return 'You are a direct-response copywriter for ' +
    (local
      ? 'cash-on-delivery e-commerce targeting Arabic-speaking customers (write in natural Palestinian Arabic dialect, prices in ILS)'
      : 'global dropshipping stores (write in punchy English, prices in USD)') +
    '.\\nProduct: ' + opts.name +
    '\\nFactory cost: \\u0024' + (opts.costUsd || '?') + ' | Selling price: ' + (opts.sellPrice || '?') + ' ' + cur +
    '\\nRules: no fake claims, no medical promises. First 3 seconds of video must work with sound OFF. Return ONLY valid JSON with keys: hooks, fbAd, video, landing, codCallScript, objections.';
}

function buildFallbackKit(opts) {
  const pName = opts.nameAr || opts.name;
  const p1 = Number(opts.sellPrice) || 129;
  const p2 = Math.round(p1 * 2 * 0.9);
  const p3 = Math.round(p1 * 3 * 0.85);

  if (opts.mode !== 'local') {
    return {
      hooks: [
        'Stop scrolling if you still have not seen this ' + opts.name + ' in action!',
        'Why did nobody think of this sooner? Watch the first 3 seconds \\ud83d\\udc40',
        'The #1 winter upgrade everyone is switching to this season:'
      ],
      fbAd: {
        primary: '\\ud83d\\udd25 Tired of the old way?\\n\\nMeet the ' + opts.name + ' - designed to save you time, space, and money from day one.\\n\\n\\u2705 Plug & play in seconds\\n\\u2705 Built to last\\n\\u2705 Bundle Deal: Buy 2 & Save 10%!\\n\\n\\ud83d\\udc49 Tap Shop Now before this batch sells out!',
        headline: 'Get Yours Today - Limited Winter Stock',
        description: 'Fast Tracked Shipping'
      },
      video: [
        { time: '0-3s', visual: 'Close-up visual transformation showing the product solving the problem instantly.', textOnScreen: 'Wait for it... \\ud83d\\udc40', voice: 'If you deal with this every winter, watch this.' },
        { time: '3-7s', visual: 'Hand unboxing and turning on the product with one single button.', textOnScreen: 'Works in 3 seconds!', voice: 'No tools, no complicated setup - just plug it in and watch it work.' },
        { time: '7-12s', visual: 'Side-by-side comparison of before vs. after using the product.', textOnScreen: 'Saves money & space \\u2705', voice: 'It replaces bulky, expensive alternatives at a fraction of the cost.' },
        { time: '12-15s', visual: 'Showing the 2-pack bundle box pointing to the shop button.', textOnScreen: 'Bundle Deal: Extra 15% OFF', voice: 'Grab yours now from the link below while the winter sale is live!' }
      ],
      landing: {
        headline: opts.name + ' - The Smart Winter Upgrade',
        subheadline: 'Practical, compact, and engineered for instant results right out of the box.',
        bullets: [
          'Instant visual results within seconds of turning it on',
          'Compact, durable build that fits anywhere effortlessly',
          'Energy-efficient design that pays for itself this season',
          'One-button operation - zero complicated installation',
          'Perfect practical gift for family and friends'
        ],
        offer: '\\ud83c\\udf81 Bundle Offer: 1 for \\u0024' + p1 + ' | 2-Pack for \\u0024' + p2 + ' (Save 10%) | 3-Pack for \\u0024' + p3 + ' (Save 15%)',
        faq: [
          { q: 'How fast is shipping?', a: 'Orders are processed within 24 hours with full tracking.' },
          { q: 'Is it easy to use?', a: 'Yes! It works straight out of the box in less than 30 seconds.' },
          { q: 'What if I need help?', a: 'Our support team backs every order with a satisfaction guarantee.' }
        ]
      },
      codCallScript: 'Hi, confirming your order for ' + opts.name + '. Would you like to upgrade to the 2-pack with 10% off before we ship today?',
      objections: [
        { objection: 'Is it worth the price?', reply: 'It pays for itself in the first month by replacing much pricier alternatives.' },
        { objection: 'Does it need installation?', reply: 'Zero tools needed - anyone can set it up in under a minute.' },
        { objection: 'Why get the 2-pack?', reply: 'Most customers order a second one for another room, and the bundle saves 10%.' }
      ]
    };
  }

  return {
    hooks: [
      '\\u0644\\u064a\\u0634 \\u062a\\u062f\\u0641\\u0639 \\u0645\\u0626\\u0627\\u062a \\u0627\\u0644\\u0634\\u0648\\u0627\\u0643\\u0644 \\u0643\\u0644 \\u0634\\u062a\\u0627\\u0621 \\u0648\\u0625\\u0646\\u062a \\u0628\\u062a\\u0642\\u062f\\u0631 \\u062a\\u062d\\u0644 \\u0627\\u0644\\u0645\\u0634\\u0643\\u0644\\u0629 \\u0645\\u0646 \\u062c\\u0630\\u0648\\u0631\\u0647\\u0627 \\u0628\\u0640 ' + p1 + '\\u20aa \\u0628\\u0633\\u061f',
      '\\u0623\\u0648\\u0644 3 \\u062b\\u0648\\u0627\\u0646\\u064a \\u0628\\u0627\\u0644\\u0641\\u064a\\u062f\\u064a\\u0648 \\u0628\\u062a\\u0641\\u0631\\u062c\\u064a\\u0643 \\u0644\\u064a\\u0634 \\u0643\\u0644 \\u0628\\u064a\\u062a \\u0628\\u0627\\u0644\\u0628\\u0644\\u062f \\u0644\\u0627\\u0632\\u0645 \\u064a\\u0643\\u0648\\u0646 \\u0641\\u064a\\u0647 (' + pName + ') \\u0647\\u0627\\u062f \\u0627\\u0644\\u0634\\u062a\\u0627\\u0621!',
      '\\u0627\\u0644\\u062d\\u0644 \\u0627\\u0644\\u0630\\u0643\\u064a \\u0627\\u0644\\u0644\\u064a \\u0631\\u064a\\u0651\\u062d \\u0645\\u0626\\u0627\\u062a \\u0627\\u0644\\u0628\\u064a\\u0648\\u062a \\u0639\\u0646\\u0627 \\u0645\\u0646 \\u0623\\u0643\\u0628\\u0631 \\u0648\\u062c\\u0639 \\u0631\\u0627\\u0633 \\u0628\\u0627\\u0644\\u0634\\u062a\\u0627\\u0621:'
    ],
    fbAd: {
      primary: '\\ud83d\\udd25 \\u0627\\u0644\\u062d\\u0644 \\u0627\\u0644\\u0639\\u0645\\u0644\\u064a \\u0627\\u0644\\u0644\\u064a \\u0643\\u0644 \\u0628\\u064a\\u062a \\u0628\\u0627\\u0644\\u0628\\u0644\\u062f \\u0628\\u064a\\u062d\\u062a\\u0627\\u062c\\u0647!\\n\\n\\u0645\\u0639 (' + pName + ')\\u060c \\u0627\\u0646\\u0633\\u0649 \\u0627\\u0644\\u0637\\u0631\\u0642 \\u0627\\u0644\\u062a\\u0642\\u0644\\u064a\\u062f\\u064a\\u0629 \\u0627\\u0644\\u0645\\u0643\\u0644\\u0641\\u0629.\\n\\n\\u2705 \\u0628\\u064a\\u0634\\u062a\\u063a\\u0644 \\u0641\\u0648\\u0631\\u0627\\u064b \\u0645\\u0646 \\u0623\\u0648\\u0644 \\u0643\\u0628\\u0633\\u0629 \\u0628\\u062f\\u0648\\u0646 \\u062a\\u0631\\u0643\\u064a\\u0628 \\u0645\\u0639\\u0642\\u062f\\n\\u2705 \\u062a\\u0648\\u0641\\u064a\\u0631 \\u062d\\u0642\\u064a\\u0642\\u064a \\u0628\\u0627\\u0644\\u0648\\u0642\\u062a \\u0648\\u0627\\u0644\\u0645\\u0635\\u0631\\u0648\\u0641\\n\\u2705 \\u062c\\u0648\\u062f\\u0629 \\u0639\\u0627\\u0644\\u064a\\u0629 \\u0648\\u0645\\u0643\\u0641\\u0648\\u0644\\n\\n\\ud83c\\udf81 \\u0639\\u0631\\u0636 \\u0627\\u0644\\u0628\\u0643\\u062c \\u0627\\u0644\\u0623\\u0648\\u0641\\u0631 \\u0644\\u0644\\u0628\\u064a\\u062a:\\n- \\u0642\\u0637\\u0639\\u0629 \\u0648\\u0627\\u062d\\u062f\\u0629: ' + p1 + '\\u20aa\\n- \\u0642\\u0637\\u0639\\u062a\\u064a\\u0646 (\\u062e\\u0635\\u0645 10%): ' + p2 + '\\u20aa \\u0641\\u0642\\u0637!\\n- 3 \\u0642\\u0637\\u0639 (\\u062e\\u0635\\u0645 15%): ' + p3 + '\\u20aa\\n\\n\\ud83d\\ude9a \\u0627\\u0644\\u062a\\u0648\\u0635\\u064a\\u0644 \\u0644\\u0628\\u0627\\u0628 \\u0627\\u0644\\u0628\\u064a\\u062a \\u0648\\u0627\\u0644\\u062f\\u0641\\u0639 \\u0639\\u0646\\u062f \\u0627\\u0644\\u0627\\u0633\\u062a\\u0644\\u0627\\u0645!',
      headline: '\\u0627\\u0644\\u062f\\u0641\\u0639 \\u0639\\u0646\\u062f \\u0627\\u0644\\u0627\\u0633\\u062a\\u0644\\u0627\\u0645 - \\u062e\\u0635\\u0645 \\u0639\\u0644\\u0649 \\u0627\\u0644\\u0642\\u0637\\u0639\\u062a\\u064a\\u0646',
      description: '\\u062a\\u0648\\u0635\\u064a\\u0644 \\u0633\\u0631\\u064a\\u0639 \\u0644\\u0643\\u0644 \\u0627\\u0644\\u0645\\u0646\\u0627\\u0637\\u0642 \\ud83d\\ude9a'
    },
    video: [
      { time: '0-3s', visual: '\\u0644\\u0642\\u0637\\u0629 \\u0645\\u0628\\u0627\\u0634\\u0631\\u0629 \\u0644\\u0644\\u0645\\u0634\\u0643\\u0644\\u0629 \\u062b\\u0645 \\u062a\\u0634\\u063a\\u064a\\u0644 \\u0627\\u0644\\u0645\\u0646\\u062a\\u062c \\u0644\\u062d\\u0644\\u0647\\u0627 \\u0641\\u0648\\u0631\\u0627\\u064b (\\u0628\\u062f\\u0648\\u0646 \\u0635\\u0648\\u062a).', textOnScreen: '\\u0634\\u0648\\u0641 \\u0627\\u0644\\u0641\\u0631\\u0642 \\u0628\\u0640 3 \\u062b\\u0648\\u0627\\u0646\\u064a! \\ud83d\\udc40', voice: '\\u0625\\u0630\\u0627 \\u0628\\u062a\\u0639\\u0627\\u0646\\u064a \\u0645\\u0646 \\u0647\\u0627\\u0644\\u0645\\u0634\\u0643\\u0644\\u0629 \\u0643\\u0644 \\u0634\\u062a\\u0627\\u0621\\u060c \\u0634\\u0648\\u0641 \\u0647\\u0627\\u062f \\u0627\\u0644\\u062d\\u0644.' },
      { time: '3-7s', visual: '\\u062a\\u0634\\u063a\\u064a\\u0644 \\u0627\\u0644\\u0645\\u0646\\u062a\\u062c \\u0628\\u064a\\u062f \\u0648\\u0627\\u062d\\u062f\\u0629 \\u0648\\u0628\\u0643\\u0628\\u0633\\u0629 \\u0632\\u0631.', textOnScreen: '\\u0628\\u062f\\u0648\\u0646 \\u062a\\u0643\\u0633\\u064a\\u0631 \\u0648\\u0644\\u0627 \\u0641\\u0646\\u064a \\u2705', voice: '\\u0644\\u0627 \\u0628\\u062f\\u0647 \\u0645\\u0639\\u0644\\u0645 \\u0648\\u0644\\u0627 \\u062a\\u0645\\u062f\\u064a\\u062f\\u0627\\u062a\\u060c \\u0628\\u062a\\u0634\\u063a\\u0644\\u0647 \\u0628\\u062b\\u0648\\u0627\\u0646\\u064a.' },
      { time: '7-12s', visual: '\\u0625\\u0638\\u0647\\u0627\\u0631 \\u0627\\u0644\\u0646\\u062a\\u064a\\u062c\\u0629 \\u0627\\u0644\\u0646\\u0647\\u0627\\u0626\\u064a\\u0629 \\u0648\\u0627\\u0644\\u062a\\u0648\\u0641\\u064a\\u0631.', textOnScreen: '\\u0628\\u064a\\u0648\\u0641\\u0631 \\u0639\\u0644\\u064a\\u0643 \\u0645\\u0626\\u0627\\u062a \\u0627\\u0644\\u0634\\u0648\\u0627\\u0643\\u0644', voice: '\\u0628\\u064a\\u0648\\u0641\\u0631 \\u0639\\u0644\\u064a\\u0643 \\u0645\\u0635\\u0627\\u0631\\u064a\\u0641 \\u0627\\u0644\\u0635\\u064a\\u0627\\u0646\\u0629 \\u0648\\u0627\\u0644\\u0643\\u0647\\u0631\\u0628\\u0627\\u0621 \\u0637\\u0648\\u0644 \\u0627\\u0644\\u0634\\u062a\\u0627\\u0621.' },
      { time: '12-15s', visual: '\\u0639\\u0631\\u0636 \\u0628\\u0643\\u062c \\u0627\\u0644\\u0642\\u0637\\u0639\\u062a\\u064a\\u0646 \\u0645\\u0639 \\u0627\\u0644\\u0625\\u0634\\u0627\\u0631\\u0629 \\u0644\\u0632\\u0631 \\u0627\\u0644\\u0637\\u0644\\u0628.', textOnScreen: '\\u0627\\u0644\\u062f\\u0641\\u0639 \\u0639\\u0646\\u062f \\u0627\\u0644\\u0627\\u0633\\u062a\\u0644\\u0627\\u0645 \\ud83d\\ude9a', voice: '\\u0627\\u0637\\u0644\\u0628 \\u0627\\u0644\\u0622\\u0646 \\u0648\\u0627\\u0633\\u062a\\u0641\\u064a\\u062f \\u0645\\u0646 \\u062e\\u0635\\u0645 \\u0627\\u0644\\u0642\\u0637\\u0639\\u062a\\u064a\\u0646 \\u0644\\u0628\\u0627\\u0628 \\u0628\\u064a\\u062a\\u0643!' }
    ],
    landing: {
      headline: pName + ' - \\u0627\\u0644\\u062d\\u0644 \\u0627\\u0644\\u0639\\u0645\\u0644\\u064a \\u0648\\u0627\\u0644\\u0623\\u0648\\u0641\\u0631 \\u0644\\u0628\\u064a\\u062a\\u0643',
      subheadline: '\\u0646\\u062a\\u064a\\u062c\\u0629 \\u0641\\u0648\\u0631\\u064a\\u0629 \\u0645\\u0646 \\u0623\\u0648\\u0644 \\u0627\\u0633\\u062a\\u062e\\u062f\\u0627\\u0645 \\u0648\\u0627\\u0644\\u062f\\u0641\\u0639 \\u0639\\u0646\\u062f \\u0627\\u0644\\u0627\\u0633\\u062a\\u0644\\u0627\\u0645.',
      bullets: [
        '\\u064a\\u062d\\u0644 \\u0627\\u0644\\u0645\\u0634\\u0643\\u0644\\u0629 \\u0645\\u0646 \\u062c\\u0630\\u0648\\u0631\\u0647\\u0627 \\u0648\\u064a\\u0648\\u0641\\u0631 \\u0645\\u0635\\u0627\\u0631\\u064a\\u0641 \\u0627\\u0644\\u0635\\u064a\\u0627\\u0646\\u0629 \\u0648\\u0627\\u0644\\u0643\\u0647\\u0631\\u0628\\u0627\\u0621',
        '\\u0633\\u0647\\u0644 \\u0627\\u0644\\u062a\\u0634\\u063a\\u064a\\u0644 \\u0628\\u0644\\u0645\\u0633\\u0629 \\u0648\\u0627\\u062d\\u062f\\u0629 \\u0628\\u062f\\u0648\\u0646 \\u0641\\u0646\\u064a',
        '\\u062d\\u062c\\u0645 \\u0639\\u0645\\u0644\\u064a \\u0648\\u0623\\u0646\\u064a\\u0642 \\u064a\\u0646\\u0627\\u0633\\u0628 \\u0643\\u0644 \\u0627\\u0644\\u063a\\u0631\\u0641',
        '\\u062e\\u0627\\u0645\\u0627\\u062a \\u0645\\u062a\\u064a\\u0646\\u0629 \\u062a\\u062a\\u062d\\u0645\\u0644 \\u0627\\u0644\\u0627\\u0633\\u062a\\u062e\\u062f\\u0627\\u0645 \\u0627\\u0644\\u064a\\u0648\\u0645\\u064a',
        '\\u062a\\u0648\\u0635\\u064a\\u0644 \\u0633\\u0631\\u064a\\u0639 \\u0644\\u0628\\u0627\\u0628 \\u0627\\u0644\\u0628\\u064a\\u062a \\u0648\\u0627\\u0644\\u062f\\u0641\\u0639 \\u0639\\u0646\\u062f \\u0627\\u0644\\u0627\\u0633\\u062a\\u0644\\u0627\\u0645'
      ],
      offer: '\\ud83c\\udf81 \\u0639\\u0631\\u0648\\u0636 \\u0627\\u0644\\u062a\\u0648\\u0641\\u064a\\u0631: \\u0642\\u0637\\u0639\\u0629 \\u0628\\u0640 ' + p1 + '\\u20aa | \\u0642\\u0637\\u0639\\u062a\\u064a\\u0646 \\u0628\\u0640 ' + p2 + '\\u20aa (\\u062a\\u0648\\u0641\\u064a\\u0631 10%) | 3 \\u0642\\u0637\\u0639 \\u0628\\u0640 ' + p3 + '\\u20aa (\\u062a\\u0648\\u0641\\u064a\\u0631 15%)',
      faq: [
        { q: '\\u0643\\u064a\\u0641 \\u0637\\u0631\\u064a\\u0642\\u0629 \\u0627\\u0644\\u062f\\u0641\\u0639 \\u0648\\u0627\\u0644\\u062a\\u0648\\u0635\\u064a\\u0644\\u061f', a: '\\u0627\\u0644\\u062a\\u0648\\u0635\\u064a\\u0644 \\u0644\\u0628\\u0627\\u0628 \\u0627\\u0644\\u0628\\u064a\\u062a \\u062e\\u0644\\u0627\\u0644 2-3 \\u0623\\u064a\\u0627\\u0645 \\u0648\\u0627\\u0644\\u062f\\u0641\\u0639 \\u0643\\u0627\\u0634 \\u0639\\u0646\\u062f \\u0627\\u0644\\u0627\\u0633\\u062a\\u0644\\u0627\\u0645.' },
        { q: '\\u0647\\u0644 \\u064a\\u062d\\u062a\\u0627\\u062c \\u0644\\u062a\\u0631\\u0643\\u064a\\u0628 \\u0635\\u0639\\u0628\\u061f', a: '\\u0623\\u0628\\u062f\\u0627\\u064b\\u060c \\u062c\\u0627\\u0647\\u0632 \\u0644\\u0644\\u062a\\u0634\\u063a\\u064a\\u0644 \\u0627\\u0644\\u0641\\u0648\\u0631\\u064a \\u0645\\u0646 \\u0623\\u0648\\u0644 \\u062f\\u0642\\u064a\\u0642\\u0629.' },
        { q: '\\u0644\\u064a\\u0634 \\u0627\\u0644\\u0623\\u063a\\u0644\\u0628 \\u0628\\u064a\\u0637\\u0644\\u0628 \\u0639\\u0631\\u0636 \\u0627\\u0644\\u0642\\u0637\\u0639\\u062a\\u064a\\u0646\\u061f', a: '\\u0644\\u0623\\u0646 \\u0643\\u0644 \\u0628\\u064a\\u062a \\u0628\\u064a\\u062d\\u062a\\u0627\\u062c \\u0623\\u0643\\u062b\\u0631 \\u0645\\u0646 \\u0642\\u0637\\u0639\\u0629 \\u0648\\u0627\\u0644\\u0628\\u0643\\u062c \\u0628\\u064a\\u0648\\u0641\\u0631 10% \\u0648\\u0646\\u0641\\u0633 \\u0627\\u0644\\u062a\\u0648\\u0635\\u064a\\u0644.' }
      ]
    },
    codCallScript: '\\u064a\\u0639\\u0637\\u064a\\u0643 \\u0627\\u0644\\u0639\\u0627\\u0641\\u064a\\u0629\\u060c \\u0628\\u0646\\u062a\\u0635\\u0644 \\u0646\\u0623\\u0643\\u062f \\u0637\\u0644\\u0628\\u064a\\u062a\\u0643 \\u0644\\u0640 (' + pName + '). \\u0627\\u0644\\u0637\\u0631\\u062f \\u0637\\u0627\\u0644\\u0639 \\u0628\\u0643\\u0631\\u0629\\u060c \\u0628\\u062a\\u062d\\u0628 \\u0646\\u0641\\u0639\\u0644 \\u0644\\u0643 \\u0639\\u0631\\u0636 \\u0627\\u0644\\u0642\\u0637\\u0639\\u062a\\u064a\\u0646 \\u0628\\u0640 ' + p2 + '\\u20aa \\u0628\\u062f\\u0644 ' + (p1 * 2) + '\\u20aa \\u0639\\u0634\\u0627\\u0646 \\u062a\\u0643\\u0633\\u0628 \\u0627\\u0644\\u062e\\u0635\\u0645 \\u0639\\u0644\\u0649 \\u0646\\u0641\\u0633 \\u0627\\u0644\\u062a\\u0648\\u0635\\u064a\\u0644\\u061f',
    objections: [
      { objection: '\\u0627\\u0644\\u0633\\u0639\\u0631 \\u063a\\u0627\\u0644\\u064a \\u0634\\u0648\\u064a!', reply: '\\u0647\\u0627\\u062f \\u0627\\u0644\\u0645\\u0628\\u0644\\u063a \\u0628\\u062a\\u062f\\u0641\\u0639\\u0647 \\u0645\\u0631\\u0629 \\u0648\\u062d\\u062f\\u0629 \\u0648\\u0628\\u064a\\u0648\\u0641\\u0631 \\u0639\\u0644\\u064a\\u0643 \\u0623\\u0636\\u0639\\u0627\\u0641\\u0647\\u060c \\u0648\\u0639\\u0631\\u0636 \\u0627\\u0644\\u0642\\u0637\\u0639\\u062a\\u064a\\u0646 \\u0639\\u0644\\u064a\\u0647 \\u062e\\u0635\\u0645 10%.' },
      { objection: '\\u0628\\u0641\\u0643\\u0631 \\u0648\\u0628\\u0631\\u062c\\u0639\\u0644\\u0643\\u0645.', reply: '\\u0627\\u0644\\u0643\\u0645\\u064a\\u0629 \\u0628\\u0633\\u0639\\u0631 \\u0627\\u0644\\u0639\\u0631\\u0636 \\u0645\\u062d\\u062f\\u0648\\u062f\\u0629 \\u0648\\u0627\\u0644\\u062f\\u0641\\u0639 \\u0639\\u0646\\u062f \\u0627\\u0644\\u0627\\u0633\\u062a\\u0644\\u0627\\u0645\\u060c \\u0628\\u0646\\u0642\\u062f\\u0631 \\u0646\\u062d\\u062c\\u0632\\u0644\\u0643 \\u0637\\u0644\\u0628\\u0643 \\u0627\\u0644\\u064a\\u0648\\u0645.' },
      { objection: '\\u0647\\u0644 \\u0646\\u062a\\u064a\\u062c\\u062a\\u0647 \\u0645\\u0636\\u0645\\u0648\\u0646\\u0629\\u061f', reply: '\\u0646\\u0639\\u0645 100%\\u060c \\u0627\\u0644\\u0645\\u0648\\u062f\\u064a\\u0644 \\u0627\\u0644\\u0623\\u0635\\u0644\\u064a \\u0645\\u0643\\u0641\\u0648\\u0644 \\u0648\\u0628\\u062a\\u062f\\u0641\\u0639 \\u0628\\u0639\\u062f \\u0645\\u0627 \\u062a\\u0633\\u062a\\u0644\\u0645 \\u0627\\u0644\\u0637\\u0631\\u062f \\u0628\\u0625\\u064a\\u062f\\u0643.' }
    ]
  };
}

router.post('/api/sales-kit', express.json({ limit: '50kb' }), async (req, res) => {
  const body = req.body || {};
  const name = body.name;
  const nameAr = body.nameAr;
  const mode = body.mode || 'local';
  const costUsd = body.costUsd;
  const sellPrice = body.sellPrice;
  const angle = body.angle || '';
  const fresh = body.fresh;

  if (!name) return res.status(400).json({ error: 'name is required' });

  const key = [name, mode, sellPrice, angle].join('|');
  if (cache[key] && !fresh) return res.json(Object.assign({}, cache[key], { cached: true }));

  if (process.env.ANTHROPIC_API_KEY) {
    try {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': process.env.ANTHROPIC_API_KEY,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: MODEL,
          max_tokens: 2500,
          messages: [{ role: 'user', content: buildPrompt({ name, mode, costUsd, sellPrice, angle }) }],
        }),
      });
      const data = await r.json();
      if (r.ok) {
        const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
        const kit = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
        cache[key] = kit;
        fs.writeFile(CACHE_FILE, JSON.stringify(cache), () => {});
        return res.json(kit);
      }
    } catch (e) {}
  }

  const fallback = buildFallbackKit({ name, nameAr, mode, costUsd, sellPrice });
  cache[key] = fallback;
  fs.writeFile(CACHE_FILE, JSON.stringify(cache), () => {});
  res.json(fallback);
});

module.exports = router;
`;
fs.writeFileSync(path.join(__dirname, 'sales-kit.js'), salesKitCode, 'utf8');

// 3. Write public/radar-ui.js
const radarUiCode = `(function () {
  function makeEl(h) { const d = document.createElement('div'); d.innerHTML = h.trim(); return d.firstChild; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function(c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }

  function calc(p) {
    const r = p.returnPct / 100;
    const price = p.sell * p.qty * (1 - p.bundleDisc / 100);
    const cogs = p.costUsd * p.fx * p.qty;
    const okProfit = price - cogs - p.delivery;
    const netPerOrder = (1 - r) * okProfit - r * (2 * p.delivery) - p.cpa;
    const beCpa = (1 - r) * okProfit - r * (2 * p.delivery);
    const beRoas = beCpa > 0 ? price / beCpa : Infinity;
    return { price: price, cogs: cogs, netPerOrder: netPerOrder, beCpa: beCpa, beRoas: beRoas };
  }
  function fmt(n) { return isFinite(n) ? n.toFixed(1) : '\\u221e'; }

  function calcView(root, init) {
    const st = {
      costUsd: +init.costUsd || 5, fx: 3.6, sell: +init.sellPrice || 120,
      qty: 1, bundleDisc: 0, delivery: 25, cpa: 20, returnPct: 10,
    };
    const fields = [
      ['costUsd', '\\u062a\\u0643\\u0644\\u0641\\u0629 \\u0627\\u0644\\u0635\\u064a\\u0646 (\\u0024)'],
      ['fx', '\\u0633\\u0639\\u0631 \\u0627\\u0644\\u062f\\u0648\\u0644\\u0627\\u0631 (\\u20aa)'],
      ['sell', '\\u0633\\u0639\\u0631 \\u0627\\u0644\\u0642\\u0637\\u0639\\u0629 (\\u20aa)'],
      ['delivery', '\\u0627\\u0644\\u062a\\u0648\\u0635\\u064a\\u0644 (\\u20aa)'],
      ['cpa', '\\u062a\\u0643\\u0644\\u0641\\u0629 \\u0627\\u0644\\u0625\\u0639\\u0644\\u0627\\u0646 \\u0644\\u0643\\u0644 \\u0637\\u0644\\u0628 (\\u20aa)'],
      ['returnPct', '\\u0646\\u0633\\u0628\\u0629 \\u0627\\u0644\\u0631\\u0627\\u062c\\u0639 %']
    ];
    const box = makeEl('<div dir="rtl" style="padding:14px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:16px;margin:12px 0">' +
      '<b style="font-size:14px;color:#065f46">\\ud83e\\uddee \\u062d\\u0627\\u0633\\u0628\\u0629 \\u0627\\u0644\\u0623\\u0631\\u0628\\u0627\\u062d \\u0627\\u0644\\u062a\\u0641\\u0627\\u0639\\u0644\\u064a\\u0629 (1 / 2 / 3 \\u0642\\u0637\\u0639)</b>' +
      '<div class="g" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px"></div>' +
      '<div class="out" style="margin-top:12px"></div></div>');
    const g = box.querySelector('.g');
    fields.forEach(function(pair) {
      const k = pair[0], label = pair[1];
      const w = makeEl('<label style="font-size:12px;color:#374151;font-weight:600">' + label +
        '<input type="number" inputmode="decimal" step="any" value="' + st[k] + '" dir="ltr" ' +
        'style="width:100%;padding:8px;margin-top:3px;border-radius:8px;border:1px solid #cbd5e1;font-weight:700"></label>');
      w.querySelector('input').oninput = function(e) { st[k] = +e.target.value || 0; draw(); };
      g.appendChild(w);
    });
    const out = box.querySelector('.out');
    function draw() {
      const rows = [1, 2, 3].map(function(q) {
        const disc = q === 1 ? 0 : (q === 2 ? 10 : 15);
        const r = calc(Object.assign({}, st, { qty: q, bundleDisc: disc }));
        const good = r.netPerOrder >= 50;
        return '<tr style="text-align:center;border-bottom:1px solid #e5e7eb">' +
          '<td style="padding:6px 2px;font-weight:700">' + q + ' \\u0642\\u0637\\u0639\\u0629</td>' +
          '<td dir="ltr" style="padding:6px 2px">' + fmt(r.price) + '\\u20aa</td>' +
          '<td dir="ltr" style="padding:6px 2px;color:' + (good ? '#16a34a' : '#dc2626') + ';font-weight:800">' + fmt(r.netPerOrder) + '\\u20aa</td>' +
          '<td dir="ltr" style="padding:6px 2px">' + fmt(r.beCpa) + '\\u20aa</td>' +
          '<td dir="ltr" style="padding:6px 2px">' + fmt(r.beRoas) + 'x</td></tr>';
      }).join('');
      out.innerHTML = '<table style="width:100%;font-size:13px;border-collapse:collapse;background:#fff;border-radius:10px;overflow:hidden">' +
        '<tr style="background:#f3f4f6;color:#4b5563;font-size:11px"><th style="padding:6px">\\u0627\\u0644\\u0639\\u0631\\u0636</th><th>\\u0633\\u0639\\u0631 \\u0627\\u0644\\u0628\\u0643\\u062c</th><th>\\u0635\\u0627\\u0641\\u064a/\\u0637\\u0644\\u0628</th><th>\\u0623\\u0642\\u0635\\u0649 CPA</th><th>ROAS \\u0627\\u0644\\u062a\\u0639\\u0627\\u062f\\u0644</th></tr>' +
        rows + '</table>' +
        '<div style="font-size:11px;color:#6b7280;margin-top:6px">\\u062e\\u0635\\u0645 \\u0627\\u0644\\u0628\\u0643\\u062c: 10% \\u0644\\u0644\\u0642\\u0637\\u0639\\u062a\\u064a\\u0646 \\u064815% \\u0644\\u0644\\u062b\\u0644\\u0627\\u062b. \\u0627\\u0644\\u0623\\u062e\\u0636\\u0631 = \\u0635\\u0627\\u0641\\u064a 50\\u20aa \\u0623\\u0648 \\u0623\\u0643\\u062b\\u0631.</div>';
    }
    draw();
    root.appendChild(box);
  }

  function kitView(root, init) {
    const box = makeEl('<div dir="rtl" style="margin:12px 0">' +
      '<button class="go" style="width:100%;padding:13px;border-radius:12px;border:0;font-size:14px;font-weight:800;background:#2563eb;color:#fff;cursor:pointer;box-shadow:0 4px 12px rgba(37,99,235,0.2)">\\ud83d\\ude80 \\u0648\\u0644\\u0651\\u062f \\u062d\\u0642\\u064a\\u0628\\u0629 \\u0627\\u0644\\u0628\\u064a\\u0639 \\u0627\\u0644\\u0643\\u0627\\u0645\\u0644\\u0629 (\\u0625\\u0639\\u0644\\u0627\\u0646 + \\u0641\\u064a\\u062f\\u064a\\u0648 + \\u0635\\u0641\\u062d\\u0629 \\u0647\\u0628\\u0648\\u0637 + COD)</button>' +
      '<div class="res"></div></div>');
    const res = box.querySelector('.res');
    function copy(t, btn) {
      navigator.clipboard.writeText(t).then(function() {
        const old = btn.textContent;
        btn.textContent = '\\u2705';
        setTimeout(function() { btn.textContent = old; }, 1500);
      });
    }
    function sec(title, text) {
      const d = makeEl('<div style="margin-top:10px;padding:12px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:12px">' +
        '<div style="display:flex;justify-content:space-between;align-items:center"><b>' + title + '</b><button style="border:1px solid #cbd5e1;background:#fff;border-radius:6px;padding:4px 8px;cursor:pointer">\\ud83d\\udccb \\u0646\\u0633\\u062e</button></div>' +
        '<div style="white-space:pre-wrap;font-size:13px;line-height:1.6;margin-top:6px;color:#1f2937">' + esc(text) + '</div></div>');
      const b = d.querySelector('button');
      b.onclick = function() { copy(text, b); };
      return d;
    }
    box.querySelector('.go').onclick = async function(e) {
      e.target.disabled = true;
      res.textContent = '\\u23f3 \\u062c\\u0627\\u0631\\u064a \\u062a\\u0648\\u0644\\u064a\\u062f \\u062d\\u0642\\u064a\\u0628\\u0629 \\u0627\\u0644\\u0628\\u064a\\u0639...';
      try {
        const r = await fetch('/api/sales-kit', {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(init),
        });
        const k = await r.json();
        if (k.error) throw new Error(k.error);
        res.innerHTML = '';
        res.append(
          sec('\\ud83c\\udfa3 \\u0647\\u0648\\u0643\\u0627\\u062a \\u062e\\u0627\\u0637\\u0641\\u0629 (\\u0623\\u0648\\u0644 \\u0633\\u0637\\u0631)', k.hooks.join('\\n')),
          sec('\\ud83d\\udce3 \\u0625\\u0639\\u0644\\u0627\\u0646 \\u0641\\u064a\\u0633\\u0628\\u0648\\u0643 \\u0648\\u0625\\u0646\\u0633\\u062a\\u063a\\u0631\\u0627\\u0645', k.fbAd.primary + '\\n\\n' + k.fbAd.headline + '\\n' + k.fbAd.description),
          sec('\\ud83c\\udfac \\u0633\\u064a\\u0646\\u0627\\u0631\\u064a\\u0648 \\u0641\\u064a\\u062f\\u064a\\u0648 15 \\u062b\\u0627\\u0646\\u064a\\u0629', k.video.map(function(v) { return '[' + v.time + '] ' + v.visual + '\\n   \\u0646\\u0635: ' + v.textOnScreen + '\\n   \\u0635\\u0648\\u062a: ' + v.voice; }).join('\\n\\n')),
          sec('\\ud83d\\uded2 \\u0635\\u0641\\u062d\\u0629 \\u0627\\u0644\\u0647\\u0628\\u0648\\u0637 (Landing Page)', k.landing.headline + '\\n' + k.landing.subheadline + '\\n\\n' + k.landing.bullets.map(function(b) { return '\\u2022 ' + b; }).join('\\n') + '\\n\\n' + k.landing.offer + '\\n\\n' +
            k.landing.faq.map(function(f) { return '\\u0633: ' + f.q + '\\n\\u062c: ' + f.a; }).join('\\n\\n')),
          sec('\\ud83d\\udcde \\u0633\\u0643\\u0631\\u0628\\u062a \\u0645\\u0643\\u0627\\u0644\\u0645\\u0629 \\u062a\\u0623\\u0643\\u064a\\u062f \\u0627\\u0644\\u0637\\u0644\\u0628 (COD)', k.codCallScript),
          sec('\\ud83d\\udee1\\ufe0f \\u0631\\u062f\\u0648\\u062f \\u0627\\u0644\\u0627\\u0639\\u062a\\u0631\\u0627\\u0636\\u0627\\u062a', k.objections.map(function(o) { return '"' + o.objection + '"\\n\\u2190 ' + o.reply; }).join('\\n\\n'))
        );
      } catch (err) { res.textContent = '\\u274c ' + err.message; }
      e.target.disabled = false;
    };
    root.appendChild(box);
  }

  window.RadarUI = {
    mount: function(root, product) {
      if (!root) return;
      root.innerHTML = '';
      calcView(root, product);
      kitView(root, product);
    },
    imageFor: async function(url) {
      try { return (await (await fetch('/api/enrich?url=' + encodeURIComponent(url))).json()).image; } catch (e) { return null; }
    }
  };
})();
`;
fs.writeFileSync(path.join(__dirname, 'public', 'radar-ui.js'), radarUiCode, 'utf8');

// 4. Patch server.js
const srvFile = path.join(__dirname, 'server.js');
let srv = fs.readFileSync(srvFile, 'utf8');
if (!srv.includes("require('./sales-kit')")) {
  srv = srv.replace(
    'app.use(express.static(path.join(__dirname, "public")));',
    'app.use(express.static(path.join(__dirname, "public")));\napp.use(require(\'./sales-kit\'));\napp.use(require(\'./enrich\'));'
  );
  fs.writeFileSync(srvFile, srv, 'utf8');
}

// 5. Patch public/index.html
const idxFile = path.join(__dirname, 'public', 'index.html');
let idx = fs.readFileSync(idxFile, 'utf8');
if (!idx.includes('sheet-extra')) {
  idx = idx.replace("<div class='links-grid'>", "<div id='sheet-extra'></div><div class='links-grid'>");
}
if (!idx.includes('RadarUI.mount')) {
  idx = idx.replace(
    'document.getElementById("overlay").classList.add("open");',
    'document.getElementById("overlay").classList.add("open");\n' +
    '      var numCost = parseFloat(String(p.costUsd || "8").replace(/[^0-9.]/g, "")) || 8;\n' +
    '      var numSell = parseFloat(String(p.sellLocal || "129").replace(/[^0-9.]/g, "")) || 129;\n' +
    '      if (window.RadarUI) {\n' +
    '        RadarUI.mount(document.getElementById("sheet-extra"), { name: p.title, nameAr: p.titleAr, mode: mode, costUsd: numCost, sellPrice: numSell });\n' +
    '      }'
  );
}
if (!idx.includes('/radar-ui.js')) {
  idx = idx.replace('</body>', '<script src="/radar-ui.js"></script>\n</body>');
}
fs.writeFileSync(idxFile, idx, 'utf8');

// 6. Restart server on port 5050 cleanly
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
console.log('SUCCESS: RadarUI + SalesKit + Enrich installed and server restarted on port 5050!');
