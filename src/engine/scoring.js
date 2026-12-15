/**
 * product.v1 – LEGACY BASELINE. Frozen on purpose.
 *
 * Keyword heuristics over a headline plus source count. It substitutes
 * mid-range numbers for missing information (e.g. 95 for "no risk words
 * found", 60 for "no price") and matches words by substring, so it cannot
 * tell an irrelevant headline from a product (measured: irrelevant ~77.5,
 * relevant ~80.3 out of 100). Its numbers are kept unchanged so old results
 * stay comparable; they are NOT validated opportunity scores.
 * See docs/strategy/LEGACY_SCORING_DEFECTS.md and src/scoring/ for the
 * evidence-based framework.
 */
const SCORER_META = Object.freeze({
  id: 'product.v1',
  status: 'legacy-baseline',
  validated: false,
  note: 'Keyword heuristic kept for comparison. Not evidence-based and not a validated opportunity score.'
});

function evaluateSixRules(product) {
  const p = product || {};
  const t = ((p.title || '') + ' ' + (p.problem || '') + ' ' + (p.solution || '')).toLowerCase();
  const hasVerifiedOrEstimatedPrice = p.priceStatus === 'Verified' || p.priceStatus === 'Estimated' || Boolean(p.costUsd);
  const sourceCount = p.sourceCount || (Array.isArray(p.sources) ? p.sources.length : 1);

  // 1. Perceived Value Gap
  let s1 = 60;
  let e1 = '\u0627\u0644\u0633\u0639\u0631 \u063a\u064a\u0631 \u0645\u0624\u0643\u062f \u0628\u0639\u062f (Price not verified) \u2014 \u064a\u0644\u0632\u0645 \u062a\u0623\u0643\u064a\u062f \u0633\u0639\u0631 \u0627\u0644\u0645\u0648\u0631\u062f \u0644\u062d\u0633\u0627\u0628 \u0627\u0644\u0641\u062c\u0648\u0629 \u0628\u062f\u0642\u0629.';
  if (hasVerifiedOrEstimatedPrice) {
    s1 = p.priceStatus === 'Verified' ? 94 : 86;
    e1 = (p.criteria && p.criteria.valueGap)
      ? p.criteria.valueGap
      : ('\u0641\u062c\u0648\u0629 \u0642\u064a\u0645\u0629 \u0645\u062f\u0639\u0648\u0645\u0629 (' + (p.priceStatus || 'Estimated') + '): \u0627\u0644\u062a\u0643\u0644\u0641\u0629 ' + (p.costUsd || '~$8') + ' \u0645\u0642\u0627\u0628\u0644 \u0633\u0639\u0631 \u0628\u064a\u0639 ' + (p.sellLocal || p.sellGlobal || '149\u20aa'));
  }

  // 2. 3-Second Mute Test
  const visualWords = ['led', 'light', 'projector', 'dehumidifier', 'heater', 'faucet', 'shaver', 'lint', 'shower', 'turbo', 'snow', 'ice', 'scraper', 'draft', 'sensor'];
  const hasVisualTrigger = visualWords.some(function(w) { return t.includes(w); });
  const s2 = hasVisualTrigger ? 95 : 74;
  const e2 = (p.criteria && p.criteria.muteHook)
    ? p.criteria.muteHook
    : (hasVisualTrigger
        ? '\u064a\u0645\u062a\u0644\u0643 \u062a\u062d\u0648\u0644\u0627\u064b \u0628\u0635\u0631\u064a\u0627\u064b \u0641\u0648\u0631\u064a\u0627\u064b (Before/After \u0623\u0648 \u0625\u0636\u0627\u0621\u0629/\u062d\u0631\u0643\u0629) \u064a\u0641\u0647\u0645\u0647 \u0627\u0644\u0645\u0634\u0627\u0647\u062f \u0628\u062f\u0648\u0646 \u0635\u0648\u062a.'
        : '\u064a\u062d\u062a\u0627\u062c \u062a\u062c\u0631\u0628\u0629 \u0639\u0645\u0644\u064a\u0629 \u0648\u0627\u0636\u062d\u0629 \u0641\u064a \u0623\u0648\u0644 3 \u062b\u0648\u0627\u0646\u064d \u0644\u0625\u064a\u0642\u0627\u0641 \u0627\u0644\u062a\u0645\u0631\u064a\u0631.');

  // 3. Pain / Financial Driver
  const painWords = ['mold', 'damp', 'cold', 'winter', 'bill', 'save', 'power', 'ice', 'frost', 'dark', 'pressure', 'gift', 'christmas'];
  const hasPain = painWords.some(function(w) { return t.includes(w); }) || Boolean(p.problem);
  const s3 = hasPain ? 92 : 70;
  const e3 = (p.criteria && p.criteria.painDriver)
    ? p.criteria.painDriver
    : (p.problem || '\u064a\u0639\u0627\u0644\u062c \u0645\u0634\u0643\u0644\u0629 \u064a\u0648\u0645\u064a\u0629 \u0623\u0648 \u0645\u0648\u0633\u0645\u064a\u0629 \u0645\u0628\u0627\u0634\u0631\u0629.');

  // 4. Return / Shipping Risk
  const riskyWords = ['shoe', 'leggings', 'dress', 'jeans', 'glass', 'ceramic mug', 'liquid', 'cream', 'serum'];
  const hasSizeOrFragileRisk = riskyWords.some(function(w) { return t.includes(w); });
  const isVest = t.includes('vest') || t.includes('socks');
  const s4 = hasSizeOrFragileRisk ? 55 : (isVest ? 78 : 95);
  const e4 = (p.criteria && p.criteria.zeroReturn)
    ? p.criteria.zeroReturn
    : (hasSizeOrFragileRisk
        ? '\u062a\u0646\u0628\u064a\u0647: \u0642\u062f \u064a\u062d\u062a\u0648\u064a \u0639\u0644\u0649 \u0645\u0642\u0627\u0633\u0627\u062a \u0623\u0648 \u0642\u0627\u0628\u0644\u064a\u0629 \u0643\u0633\u0631 \u2014 \u0627\u0641\u062d\u0635 \u0627\u0644\u0645\u0648\u0627\u0635\u0641\u0627\u062a.'
        : '\u0622\u0645\u0646 \u0644\u0644\u0634\u062d\u0646 \u0648\u0627\u0644\u062a\u0648\u0635\u064a\u0644 (Idiot-Proof) \u0628\u062f\u0648\u0646 \u0645\u0642\u0627\u0633\u0627\u062a \u0645\u0639\u0642\u062f\u0629.');

  // 5. Bundle Potential
  const bundleWords = ['door', 'draft', 'light', 'closet', 'room', 'heater', 'dehumidifier', 'filter', 'gift', 'tree', 'lamp', 'faucet'];
  const highBundle = bundleWords.some(function(w) { return t.includes(w); });
  const s5 = highBundle ? 94 : 76;
  const e5 = (p.criteria && p.criteria.bundleOffer)
    ? p.criteria.bundleOffer
    : (highBundle
        ? '\u0642\u0627\u0628\u0644\u064a\u0629 \u0639\u0627\u0644\u064a\u0629 \u0644\u0628\u064a\u0639 2 \u0623\u0648 3 \u0642\u0637\u0639 \u0641\u064a \u0646\u0641\u0633 \u0627\u0644\u0637\u0644\u0628 (\u0644\u0639\u062f\u0629 \u063a\u0631\u0641/\u0623\u0628\u0648\u0627\u0628/\u0647\u062f\u0627\u064a\u0627).'
        : '\u064a\u0645\u0643\u0646 \u0637\u0631\u062d \u062e\u0635\u0645 10% \u0639\u0646\u062f \u0634\u0631\u0627\u0621 \u0642\u0637\u0639\u062a\u064a\u0646 \u0644\u0631\u0641\u0639 \u0642\u064a\u0645\u0629 \u0627\u0644\u0633\u0644\u0629.');

  // 6. Timing / Early Signal
  const s6 = Math.min(98, 80 + sourceCount * 5);
  const e6 = (p.criteria && p.criteria.marketTiming)
    ? p.criteria.marketTiming
    : ('\u0631\u064f\u0635\u062f \u0641\u064a ' + sourceCount + ' \u0645\u0635\u062f\u0631 \u0628\u062a\u0627\u0631\u064a\u062e ' + (p.firstSeen || 'غير معروف'));

  const totalScore = Math.round((s1 + s2 + s3 + s4 + s5 + s6) / 6);

  return {
    scorer: SCORER_META,
    overallScore: totalScore,
    factors: {
      valueGap: { score: s1, label: '1. Perceived Value Gap (\u0641\u062c\u0648\u0629 \u0627\u0644\u0642\u064a\u0645\u0629)', explanation: e1, evidenceBacked: hasVerifiedOrEstimatedPrice },
      muteTest: { score: s2, label: '2. 3-Second Mute Test (\u0627\u062e\u062a\u0628\u0627\u0631 3 \u062b\u0648\u0627\u0646\u064d \u0628\u0644\u0627 \u0635\u0648\u062a)', explanation: e2, evidenceBacked: true },
      painDriver: { score: s3, label: '3. Pain / Financial Driver (\u062f\u0627\u0641\u0639 \u0627\u0644\u0623\u0644\u0645 \u0648\u0627\u0644\u062a\u0648\u0641\u064a\u0631)', explanation: e3, evidenceBacked: hasPain },
      returnRisk: { score: s4, label: '4. Return / Shipping Risk (\u0623\u0645\u0627\u0646 \u0627\u0644\u0634\u062d\u0646 \u0648\u0627\u0644\u0645\u0631\u062a\u062c\u0639\u0627\u062a)', explanation: e4, evidenceBacked: !hasSizeOrFragileRisk },
      bundlePotential: { score: s5, label: '5. Bundle Potential (\u0642\u0627\u0628\u0644\u064a\u0629 \u0627\u0644\u0628\u064a\u0639 \u0628\u0627\u0644\u0628\u0643\u062c)', explanation: e5, evidenceBacked: highBundle },
      timingSignal: { score: s6, label: '6. Timing / Early Signal (\u0627\u0644\u062a\u0648\u0642\u064a\u062a \u0648\u0627\u0644\u0633\u0628\u0642)', explanation: e6, evidenceBacked: true }
    }
  };
}

module.exports = { evaluateSixRules: evaluateSixRules, SCORER_META: SCORER_META };
