const express = require('express');
const { OLLAMA_BASE_URL, OLLAMA_MODEL } = require('../config');
const { sanitizeText } = require('../util/text');

const router = express.Router();

function validateExecutionPackSchema(pack) {
  if (!pack || typeof pack !== 'object') return false;
  if (!pack.ad || !Array.isArray(pack.ad.hooks) || pack.ad.hooks.length < 3) return false;
  if (!pack.ad.primaryText || !pack.ad.headline || !pack.ad.cta) return false;
  if (!Array.isArray(pack.video15s) || pack.video15s.length < 4) return false;
  if (!pack.landingPage || !pack.landingPage.heroHeadline || !Array.isArray(pack.landingPage.benefits)) return false;
  return true;
}

function buildRuleBasedExecutionPack(opts) {
  const isLocal = (opts.mode || 'local') === 'local';
  const titleEn = opts.name || 'Smart Winter Product';
  const titleAr = opts.nameAr || titleEn;
  const sellPrice = Number(opts.sellPrice) || (isLocal ? 149 : 49.99);
  const bundle2Price = Math.round(sellPrice * 2 * 0.9);
  const bundle3Price = Math.round(sellPrice * 3 * 0.85);
  const problemText = opts.problem || (isLocal
    ? '\u0627\u0644\u0631\u0637\u0648\u0628\u0629 \u0648\u0627\u0644\u0628\u0631\u062f \u0648\u0645\u0635\u0631\u0648\u0641 \u0627\u0644\u0643\u0647\u0631\u0628\u0627\u0621 \u0627\u0644\u0639\u0627\u0644\u064a \u0641\u064a \u0627\u0644\u0628\u064a\u062a \u062e\u0644\u0627\u0644 \u0641\u0635\u0644 \u0627\u0644\u0634\u062a\u0627\u0621.'
    : 'Dealing with bulky, expensive winter solutions that waste time and energy.');
  const solutionText = opts.solution || (isLocal
    ? '\u062d\u0644 \u0639\u0645\u0644\u064a \u064a\u0634\u062a\u063a\u0644 \u0641\u0648\u0631\u0627\u064b \u0645\u0646 \u0623\u0648\u0644 \u0643\u0628\u0633\u0629 \u0648\u064a\u0648\u0641\u0631 \u0639\u0644\u064a\u0643 \u0645\u0635\u0627\u0631\u064a\u0641 \u0627\u0644\u0635\u064a\u0627\u0646\u0629 \u0648\u0627\u0644\u0643\u0647\u0631\u0628\u0627\u0621.'
    : 'Compact, plug-and-play design that delivers immediate visual results right out of the box.');

  if (!isLocal) {
    return {
      aiEngine: 'Fallback',
      mode: 'dropship',
      currency: '$',
      ad: {
        hooks: [
          'Watch the first 3 seconds to see why households are switching to ' + titleEn + ' 👀',
          'Stop overpaying for winter home fixes when this $' + sellPrice + ' gadget solves it in seconds:',
          'The practical winter upgrade you did not know you needed until today:'
        ],
        primaryText: 'Tired of dealing with the same winter hassle?\n\n' + problemText + '\n\nMeet ' + titleEn + ': ' + solutionText + '\n\n✅ Instant setup right out of the box\n✅ Compact & durable build\n✅ Bundle & Save: Grab 2 for $' + bundle2Price + ' (Save 10%)',
        headline: titleEn + ' — Bundle & Save 10%',
        cta: 'Shop Now — Fast Tracked Shipping'
      },
      video15s: [
        { time: '0-3 sec', beat: 'Pattern interrupt / visual hook', visual: 'Extreme close-up of the problem followed by instant activation of ' + titleEn + '.', action: 'Hand switches on the unit; immediate visual change occurs.', onScreenText: 'Watch what happens in 3 seconds 👀', voice: 'Stop scrolling if you deal with this every winter.' },
        { time: '3-8 sec', beat: 'Problem → product', visual: 'Split screen showing the old frustrating way vs. placing the compact product in place.', action: 'Plug & play setup in one motion without tools.', onScreenText: 'Zero tools. Zero hassle.', voice: 'Instead of expensive fixes, this sets up in ten seconds.' },
        { time: '8-12 sec', beat: 'Demonstration / benefit', visual: 'Clear demonstration of the product working continuously and efficiently.', action: 'Point to the key feature and clean finish.', onScreenText: 'Saves money & space ✅', voice: 'It works quietly and saves you money all season long.' },
        { time: '12-15 sec', beat: 'Offer + CTA', visual: 'Two product boxes side-by-side with bundle discount badge.', action: 'Finger taps the Shop Now button on screen.', onScreenText: 'Buy 2 & Save 10% — Tap Below 👇', voice: 'Grab the 2-pack bundle now before this batch sells out!' }
      ],
      landingPage: {
        heroHeadline: titleEn + ' — Practical Winter Solution in Seconds',
        subheadline: solutionText,
        problem: problemText,
        solution: solutionText,
        benefits: [
          'Works straight out of the box in under 30 seconds with zero tools',
          'Built from durable, shipping-safe materials for daily use',
          'Pays for itself by reducing seasonal maintenance and energy waste'
        ],
        offer: 'Single Unit: $' + sellPrice,
        bundle: '🔥 Best Value Bundle: 2 Units for $' + bundle2Price + ' (10% OFF) | 3 Units for $' + bundle3Price + ' (15% OFF)',
        socialProofPlaceholder: '⭐ Rated 4.8/5 by early winter buyers (Verified Buyer Reviews Placeholder)',
        objections: [
          { objection: 'Is installation complicated?', reply: 'No tools or technician required — plug and play in seconds.' },
          { objection: 'Why order the 2-pack?', reply: 'Most homes use one in two different rooms, and bundling saves 10%.' }
        ],
        faq: [
          { q: 'How long does shipping take?', a: 'Orders ship within 24–48 hours with full tracking.' },
          { q: 'What is included in the box?', a: 'Complete ready-to-use unit with user guide.' }
        ],
        cta: 'Claim Your Bundle Discount Now'
      }
    };
  }

  return {
    aiEngine: 'Fallback',
    mode: 'local',
    currency: '₪',
    ad: {
      hooks: [
        '\u0623\u0648\u0644 3 \u062b\u0648\u0627\u0646\u064a \u0628\u0627\u0644\u0641\u064a\u062f\u064a\u0648 \u0628\u062a\u062e\u062a\u0635\u0631 \u0644\u0643 \u0643\u064a\u0641 \u062a\u062e\u0644\u0635 \u0645\u0646 \u0647\u0627\u0644\u0645\u0634\u0643\u0644\u0629 \u0628\u0627\u0644\u0628\u064a\u062a \u0647\u0627\u062f \u0627\u0644\u0634\u062a\u0627\u0621 \ud83d\udc47',
        '\u0628\u062f\u0644 \u0645\u0627 \u062a\u062f\u0641\u0639 \u0645\u0626\u0627\u062a \u0627\u0644\u0634\u0648\u0627\u0643\u0644 \u0643\u0644 \u0634\u062a\u0648\u064a\u0629\u060c \u0634\u0648\u0641 \u0627\u0644\u062d\u0644 \u0627\u0644\u0639\u0645\u0644\u064a \u0628\u0640 ' + sellPrice + '\u20aa \u0628\u0633:',
        '\u0627\u0644\u0645\u0646\u062a\u062c \u0627\u0644\u0630\u0643\u064a \u0627\u0644\u0644\u064a \u0643\u0644 \u0628\u064a\u062a \u0641\u064a \u0627\u0644\u0628\u0644\u062f \u0628\u064a\u0644\u0632\u0645\u0647 \u0645\u0639 \u062f\u062e\u0644\u0629 \u0627\u0644\u0634\u062a\u0627\u0621:'
      ],
      primaryText: '\ud83d\udd25 \u0644\u064a\u0634 \u062a\u0636\u0644 \u062a\u0639\u0627\u0646\u064a \u0645\u0646 \u0646\u0641\u0633 \u0627\u0644\u0645\u0634\u0643\u0644\u0629 \u0643\u0644 \u0634\u062a\u0627\u0621\u061f\n\n' + problemText + '\n\n\u0645\u0639 (' + titleAr + '):\n' + solutionText + '\n\n\u2705 \u0628\u064a\u0634\u062a\u063a\u0644 \u0641\u0648\u0631\u0627\u064b \u0628\u062f\u0648\u0646 \u062a\u0643\u0633\u064a\u0631 \u0648\u0644\u0627 \u0645\u0639\u0644\u0645\n\u2705 \u0639\u0645\u0644\u064a \u0648\u0645\u0648\u0641\u0631 \u062c\u062f\u0627\u064b\n\n\ud83c\udf81 \u0639\u0631\u0636 \u0627\u0644\u0628\u064a\u062a \u0627\u0644\u0623\u0648\u0641\u0631:\n- \u0642\u0637\u0639\u0629 \u0648\u0627\u062d\u062f\u0629: ' + sellPrice + '\u20aa\n- \u0639\u0631\u0636 \u0627\u0644\u0642\u0637\u0639\u062a\u064a\u0646 (\u062e\u0635\u0645 10%): ' + bundle2Price + '\u20aa\n- \u0639\u0631\u0636 3 \u0642\u0637\u0639 (\u062e\u0635\u0645 15%): ' + bundle3Price + '\u20aa\n\n\ud83d\ude9a \u062a\u0648\u0635\u064a\u0644 \u0633\u0631\u064a\u0639 \u0644\u0628\u0627\u0628 \u0627\u0644\u0628\u064a\u062a \u0648\u0627\u0644\u062f\u0641\u0639 \u0639\u0646\u062f \u0627\u0644\u0627\u0633\u062a\u0644\u0627\u0645!',
      headline: '\u0627\u0644\u062f\u0641\u0639 \u0639\u0646\u062f \u0627\u0644\u0627\u0633\u062a\u0644\u0627\u0645 \u2014 \u062e\u0635\u0645 10% \u0639\u0644\u0649 \u0627\u0644\u0642\u0637\u0639\u062a\u064a\u0646',
      cta: '\u0627\u0637\u0644\u0628 \u0627\u0644\u0622\u0646 \u2014 \u0627\u0644\u062f\u0641\u0639 \u0639\u0646\u062f \u0627\u0644\u0627\u0633\u062a\u0644\u0627\u0645'
    },
    video15s: [
      { time: '0-3 sec', beat: 'Pattern interrupt / visual hook', visual: '\u0644\u0642\u0637\u0629 \u0642\u0631\u064a\u0628\u0629 \u0648\u0627\u0636\u062d\u0629 \u0644\u0644\u0645\u0634\u0643\u0644\u0629 \u0641\u064a \u0627\u0644\u0628\u064a\u062a \u062b\u0645 \u062a\u0634\u063a\u064a\u0644 (' + titleAr + ') \u0641\u0648\u0631\u0627\u064b.', action: '\u064a\u0638\u0647\u0631 \u0627\u0644\u0641\u0631\u0642 \u0627\u0644\u0628\u0635\u0631\u064a \u0628\u062f\u0648\u0646 \u0627\u0644\u062d\u0627\u062c\u0629 \u0644\u0635\u0648\u062a.', onScreenText: '\u0634\u0648\u0641 \u0627\u0644\u0641\u0631\u0642 \u0628\u0640 3 \u062b\u0648\u0627\u0646\u064a! \ud83d\udc40', voice: '\u0625\u0630\u0627 \u0628\u062a\u0639\u0627\u0646\u064a \u0645\u0646 \u0647\u0627\u0644\u0645\u0634\u0643\u0644\u0629 \u0643\u0644 \u0634\u062a\u0627\u0621\u060c \u0647\u0627\u062f \u0627\u0644\u0641\u064a\u062f\u064a\u0648 \u0625\u0644\u0643.' },
      { time: '3-8 sec', beat: 'Problem → product', visual: '\u0625\u0638\u0647\u0627\u0631 \u0633\u0647\u0648\u0644\u0629 \u0648\u0636\u0639 \u0623\u0648 \u062a\u0631\u0643\u064a\u0628 \u0627\u0644\u0645\u0646\u062a\u062c \u0628\u064a\u062f \u0648\u0627\u062d\u062f\u0629.', action: '\u062a\u0634\u063a\u064a\u0644 \u0645\u0628\u0627\u0634\u0631 \u0628\u0643\u0628\u0633\u0629 \u0632\u0631 \u0648\u0627\u062d\u062f\u0629.', onScreenText: '\u0628\u062f\u0648\u0646 \u0645\u0639\u0644\u0645 \u0648\u0644\u0627 \u062a\u0643\u0633\u064a\u0631 \u2705', voice: '\u0644\u0627 \u0628\u062f\u0647 \u0641\u0646\u064a \u0648\u0644\u0627 \u062a\u0639\u0642\u064a\u062f\u060c \u0628\u062a\u0631\u0643\u0628\u0647 \u0648\u0628\u062a\u0634\u063a\u0644\u0647 \u0628\u062b\u0648\u0627\u0646\u064a.' },
      { time: '8-12 sec', beat: 'Demonstration / benefit', visual: '\u0627\u0633\u062a\u0639\u0631\u0627\u0636 \u0643\u0641\u0627\u0621\u0629 \u0627\u0644\u0645\u0646\u062a\u062c \u0648\u0634\u0643\u0644\u0647 \u0627\u0644\u0645\u0631\u062a\u0628 \u0641\u064a \u0627\u0644\u063a\u0631\u0641\u0629 \u0623\u0648 \u0627\u0644\u062d\u0645\u0627\u0645.', action: '\u0627\u0644\u062a\u0631\u0643\u064a\u0632 \u0639\u0644\u0649 \u0627\u0644\u0646\u062a\u064a\u062c\u0629 \u0627\u0644\u0639\u0645\u0644\u064a\u0629.', onScreenText: '\u062a\u0648\u0641\u064a\u0631 \u0648\u0631\u0627\u062d\u0629 \u0637\u0648\u0644 \u0627\u0644\u0634\u062a\u0627\u0621', voice: '\u0628\u064a\u0648\u0641\u0631 \u0639\u0644\u064a\u0643 \u0645\u0635\u0627\u0631\u064a\u0641 \u0627\u0644\u0643\u0647\u0631\u0628\u0627\u0621 \u0648\u0627\u0644\u0635\u064a\u0627\u0646\u0629 \u0645\u0646 \u0623\u0648\u0644 \u0623\u0633\u0628\u0648\u0639.' },
      { time: '12-15 sec', beat: 'Offer + CTA', visual: '\u0625\u0638\u0647\u0627\u0631 \u0639\u0631\u0636 \u0627\u0644\u0642\u0637\u0639\u062a\u064a\u0646 \u0645\u0639 \u0634\u0627\u0631\u0629 \u0627\u0644\u062f\u0641\u0639 \u0639\u0646\u062f \u0627\u0644\u0627\u0633\u062a\u0644\u0627\u0645.', action: '\u0627\u0644\u0625\u0634\u0627\u0631\u0629 \u0644\u0632\u0631 \u0627\u0644\u0637\u0644\u0628 \u0623\u0633\u0641\u0644 \u0627\u0644\u0641\u064a\u062f\u064a\u0648.', onScreenText: '\u0639\u0631\u0636 \u0627\u0644\u0642\u0637\u0639\u062a\u064a\u0646 \u0628\u0640 ' + bundle2Price + '\u20aa \u2014 \u0627\u0637\u0644\u0628 \u0627\u0644\u0622\u0646 \ud83d\udc47', voice: '\u0627\u0643\u0628\u0633 \u0639\u0644\u0649 \u0627\u0644\u0631\u0627\u0628\u0637 \u062a\u062d\u062a \u0648\u0627\u0637\u0644\u0628\u0647 \u0644\u0628\u0627\u0628 \u0627\u0644\u0628\u064a\u062a \u0648\u0627\u0644\u062f\u0641\u0639 \u0639\u0646\u062f \u0627\u0644\u0627\u0633\u062a\u0644\u0627\u0645!' }
    ],
    landingPage: {
      heroHeadline: titleAr + ' \u2014 \u0627\u0644\u062d\u0644 \u0627\u0644\u0639\u0645\u0644\u064a \u0648\u0627\u0644\u0623\u0648\u0641\u0631 \u0644\u0628\u064a\u062a\u0643 \u0647\u0627\u062f \u0627\u0644\u0634\u062a\u0627\u0621',
      subheadline: '\u062a\u0634\u063a\u064a\u0644 \u0641\u0648\u0631\u064a \u0628\u062f\u0648\u0646 \u062a\u0631\u0643\u064a\u0628 \u0645\u0639\u0642\u062f \u2014 \u062a\u0648\u0635\u064a\u0644 \u0644\u0628\u0627\u0628 \u0627\u0644\u0628\u064a\u062a \u0648\u0627\u0644\u062f\u0641\u0639 \u0639\u0646\u062f \u0627\u0644\u0627\u0633\u062a\u0644\u0627\u0645',
      problem: problemText,
      solution: solutionText,
      benefits: [
        '\u064a\u0639\u0627\u0644\u062c \u0627\u0644\u0645\u0634\u0643\u0644\u0629 \u0645\u0646 \u062c\u0630\u0648\u0631\u0647\u0627 \u0648\u064a\u0648\u0641\u0631 \u0645\u0635\u0627\u0631\u064a\u0641 \u0627\u0644\u0635\u064a\u0627\u0646\u0629 \u0648\u0627\u0644\u0643\u0647\u0631\u0628\u0627\u0621',
        '\u062c\u0627\u0647\u0632 \u0644\u0644\u062a\u0634\u063a\u064a\u0644 \u0627\u0644\u0645\u0628\u0627\u0634\u0631 \u0645\u0646 \u0623\u0648\u0644 \u062f\u0642\u064a\u0642\u0629 \u0628\u062f\u0648\u0646 \u0641\u0646\u064a \u0623\u0648 \u0639\u062f\u0629',
        '\u062a\u0635\u0645\u064a\u0645 \u0645\u062a\u064a\u0646 \u0648\u0622\u0645\u0646 \u064a\u0646\u0627\u0633\u0628 \u0643\u0644 \u0627\u0644\u063a\u0631\u0641 \u0648\u0627\u0644\u0645\u0643\u0627\u062a\u0628'
      ],
      offer: '\u0633\u0639\u0631 \u0627\u0644\u0642\u0637\u0639\u0629 \u0627\u0644\u0648\u0627\u062d\u062f\u0629: ' + sellPrice + '\u20aa',
      bundle: '\ud83c\udf81 \u0627\u0644\u0628\u0643\u062c \u0627\u0644\u0623\u0648\u0641\u0631 \u0644\u0644\u0628\u064a\u062a: \u0642\u0637\u0639\u062a\u064a\u0646 \u0628\u0640 ' + bundle2Price + '\u20aa (\u062a\u0648\u0641\u064a\u0631 10%) | 3 \u0642\u0637\u0639 \u0628\u0640 ' + bundle3Price + '\u20aa (\u062a\u0648\u0641\u064a\u0631 15%)',
      socialProofPlaceholder: '[\u0645\u0633\u0627\u062d\u0629 \u0645\u062e\u0635\u0635\u0629 \u0644\u0625\u0636\u0627\u0641\u0629 \u0644\u0642\u0637\u0627\u062a \u0634\u0627\u0634\u0629 \u0622\u0631\u0627\u0621 \u0627\u0644\u0632\u0628\u0627\u0626\u0646 \u0639\u0644\u0649 \u0648\u0627\u062a\u0633\u0627\u0628 \u0628\u0639\u062f \u0623\u0648\u0644 10 \u0637\u0644\u0628\u0627\u062a]',
      objections: [
        { objection: '\u0647\u0644 \u0628\u062f\u0647 \u0645\u0639\u0644\u0645 \u0623\u0648 \u062a\u0631\u0643\u064a\u0628 \u0635\u0639\u0628\u061f', reply: '\u0623\u0628\u062f\u0627\u064b\u060c \u0628\u062a\u0634\u063a\u0644\u0647 \u0628\u0646\u0641\u0633\u0643 \u062e\u0644\u0627\u0644 \u062b\u0648\u0627\u0646\u064a \u0645\u0646 \u0623\u0648\u0644 \u0645\u0627 \u062a\u0641\u062a\u062d \u0627\u0644\u0643\u0631\u062a\u0648\u0646\u0629.' },
        { objection: '\u0643\u064a\u0641 \u0623\u0636\u0645\u0646 \u062d\u0642\u064a\u061f', reply: '\u0627\u0644\u062f\u0641\u0639 \u0639\u0646\u062f \u0627\u0644\u0627\u0633\u062a\u0644\u0627\u0645 \u0628\u0639\u062f \u0645\u0627 \u064a\u0648\u0635\u0644\u0643 \u0627\u0644\u0637\u0631\u062f \u0644\u0628\u0627\u0628 \u0627\u0644\u0628\u064a\u062a.' }
      ],
      faq: [
        { q: '\u0643\u0645 \u064a\u0648\u0645 \u0628\u064a\u0627\u062e\u062f \u0627\u0644\u062a\u0648\u0635\u064a\u0644\u061f', a: '\u062e\u0644\u0627\u0644 2 \u0625\u0644\u0649 3 \u0623\u064a\u0627\u0645 \u0639\u0645\u0644 \u0644\u0628\u0627\u0628 \u0627\u0644\u0628\u064a\u062a.' },
        { q: '\u0644\u064a\u0634 \u0627\u0644\u0623\u063a\u0644\u0628 \u0628\u064a\u0627\u062e\u062f \u0639\u0631\u0636 \u0627\u0644\u0642\u0637\u0639\u062a\u064a\u0646\u061f', a: '\u0644\u0623\u0646\u0643 \u0628\u062a\u0643\u0633\u0628 \u062e\u0635\u0645 10% \u0648\u0628\u062a\u062f\u0641\u0639 \u062a\u0648\u0635\u064a\u0644 \u0645\u0631\u0629 \u0648\u0627\u062d\u062f\u0629 \u0644\u063a\u0631\u0641\u062a\u064a\u0646.' }
      ],
      cta: '\u0633\u062c\u0651\u0644 \u0637\u0644\u0628\u0643 \u0627\u0644\u0622\u0646 \u2014 \u0627\u0644\u062f\u0641\u0639 \u0639\u0646\u062f \u0627\u0644\u0627\u0633\u062a\u0644\u0627\u0645'
    }
  };
}

async function tryOllamaGeneration(opts, fallbackPack) {
  const baseUrl = (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
  let model = process.env.OLLAMA_MODEL || '';

  const ctrl = new AbortController();
  const t = setTimeout(function() { ctrl.abort(); }, 4500);
  try {
    if (!model) {
      const tagsRes = await fetch(baseUrl + '/api/tags', { signal: ctrl.signal });
      if (!tagsRes.ok) throw new Error('Ollama tags unreachable');
      const tagsJson = await tagsRes.json();
      const models = (tagsJson && tagsJson.models) || [];
      if (models.length === 0) throw new Error('No Ollama models installed');
      model = models[0].name;
    }
    clearTimeout(t);

    const genCtrl = new AbortController();
    const genTimer = setTimeout(function() { genCtrl.abort(); }, 12000);
    const prompt = 'Return ONLY valid JSON matching this schema: { "ad": { "hooks": ["","",""], "primaryText": "", "headline": "", "cta": "" }, "video15s": [{"time":"0-3 sec","beat":"","visual":"","action":"","onScreenText":"","voice":""},{"time":"3-8 sec","beat":"","visual":"","action":"","onScreenText":"","voice":""},{"time":"8-12 sec","beat":"","visual":"","action":"","onScreenText":"","voice":""},{"time":"12-15 sec","beat":"","visual":"","action":"","onScreenText":"","voice":""}], "landingPage": {"heroHeadline":"","subheadline":"","problem":"","solution":"","benefits":["","",""],"offer":"","bundle":"","socialProofPlaceholder":"","objections":[{"objection":"","reply":""}],"faq":[{"q":"","a":""}],"cta":""} }. Do not invent fake medical claims. Product: ' + (opts.name || '') + '. Mode: ' + (opts.mode || 'local');

    const gRes = await fetch(baseUrl + '/api/generate', {
      method: 'POST',
      signal: genCtrl.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: model, prompt: prompt, stream: false, format: 'json' })
    });
    clearTimeout(genTimer);
    if (!gRes.ok) throw new Error('Ollama generate HTTP ' + gRes.status);
    const gData = await gRes.json();
    const parsed = JSON.parse(gData.response || '{}');
    if (validateExecutionPackSchema(parsed)) {
      parsed.aiEngine = 'Ollama';
      parsed.ollamaModel = model;
      return parsed;
    }
  } catch (e) {
    clearTimeout(t);
  }
  return fallbackPack;
}

/** Normalise the untrusted request body into the options the generators expect. */
function parsePackRequest(body) {
  const b = body && typeof body === 'object' ? body : {};
  const name = sanitizeText(b.name, 200);
  if (!name) return null;
  const price = Number(b.sellPrice);
  return {
    name: name,
    nameAr: sanitizeText(b.nameAr, 200),
    mode: b.mode === 'dropship' ? 'dropship' : 'local',
    sellPrice: Number.isFinite(price) && price > 0 && price < 100000 ? price : undefined,
    problem: sanitizeText(b.problem, 400),
    solution: sanitizeText(b.solution, 400)
  };
}

async function handlePack(req, res) {
  const opts = parsePackRequest(req.body);
  if (!opts) return res.status(400).json({ error: 'name is required' });
  const pack = await tryOllamaGeneration(opts, buildRuleBasedExecutionPack(opts));
  res.json(pack);
}

router.post('/api/execution-pack', express.json({ limit: '50kb' }), handlePack);
// Backwards-compatible alias of the original API.
router.post('/api/sales-kit', express.json({ limit: '50kb' }), handlePack);

module.exports = router;
module.exports.buildRuleBasedExecutionPack = buildRuleBasedExecutionPack;
module.exports.validateExecutionPackSchema = validateExecutionPackSchema;
module.exports.parsePackRequest = parsePackRequest;
