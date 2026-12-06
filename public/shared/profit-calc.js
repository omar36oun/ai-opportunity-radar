(function(root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ProfitCalc = factory();
  }
})(typeof self !== 'undefined' ? self : this, function() {
  function num(v, def) {
    var n = parseFloat(v);
    return isFinite(n) ? n : (def || 0);
  }

  function calculateProfit(input) {
    var raw = input || {};
    var supplierCost = Math.max(0, num(raw.supplierCost, 8));
    var sellingPrice = Math.max(0, num(raw.sellingPrice, 149));
    var shippingCost = Math.max(0, num(raw.shippingCost, 25));
    var adCpa = Math.max(0, num(raw.adCpa, 20));
    var paymentFee = Math.max(0, num(raw.paymentFee, 0));
    var returnRate = Math.min(100, Math.max(0, num(raw.returnRate, 10)));
    var returnLoss = Math.max(0, num(raw.returnLoss, shippingCost * 1.5));
    var otherCost = Math.max(0, num(raw.otherCost, 0));
    var bundleQuantity = Math.max(1, Math.round(num(raw.bundleQuantity || raw.unitsPerOrder, 1)));
    var unitsPerOrder = bundleQuantity;
    var bundleDiscountPct = num(raw.bundleDiscountPct, bundleQuantity === 1 ? 0 : (bundleQuantity === 2 ? 10 : 15));

    var r = returnRate / 100;
    var grossRevenue = sellingPrice * unitsPerOrder * (1 - bundleDiscountPct / 100);
    var productCostTotal = supplierCost * unitsPerOrder;
    var expectedReturnLoss = r * returnLoss;
    var deliveredRate = 1 - r;

    // Delivered orders incur product cost + shipping + payment fee; returned orders incur returnLoss
    var fulfillmentExpectedCost = deliveredRate * (productCostTotal + shippingCost + paymentFee) + expectedReturnLoss + otherCost;
    var totalExpectedCosts = fulfillmentExpectedCost + adCpa;
    var effectiveRevenue = deliveredRate * grossRevenue;

    var netProfitPerOrder = effectiveRevenue - totalExpectedCosts;
    var grossProfit = grossRevenue - productCostTotal - shippingCost;
    var grossMargin = grossRevenue > 0 ? (grossProfit / grossRevenue) * 100 : 0;
    var netMargin = grossRevenue > 0 ? (netProfitPerOrder / grossRevenue) * 100 : 0;

    var breakEvenCpa = effectiveRevenue - fulfillmentExpectedCost;
    var maxAllowableCpa = Math.max(0, breakEvenCpa);
    var breakEvenPrice = (deliveredRate * unitsPerOrder * (1 - bundleDiscountPct / 100)) > 0
      ? (fulfillmentExpectedCost + adCpa) / (deliveredRate * unitsPerOrder * (1 - bundleDiscountPct / 100))
      : 0;

    function round2(x) { return Math.round((x + Number.EPSILON) * 100) / 100; }

    return {
      inputs: {
        supplierCost: round2(supplierCost),
        sellingPrice: round2(sellingPrice),
        shippingCost: round2(shippingCost),
        adCpa: round2(adCpa),
        paymentFee: round2(paymentFee),
        returnRate: round2(returnRate),
        returnLoss: round2(returnLoss),
        otherCost: round2(otherCost),
        bundleQuantity: bundleQuantity,
        unitsPerOrder: unitsPerOrder,
        bundleDiscountPct: round2(bundleDiscountPct)
      },
      grossRevenue: round2(grossRevenue),
      totalExpectedCosts: round2(totalExpectedCosts),
      expectedReturnLoss: round2(expectedReturnLoss),
      netProfitPerOrder: round2(netProfitPerOrder),
      netMargin: round2(netMargin),
      grossMargin: round2(grossMargin),
      breakEvenPrice: round2(breakEvenPrice),
      breakEvenCpa: round2(breakEvenCpa),
      maxAllowableCpa: round2(maxAllowableCpa)
    };
  }

  return { calculateProfit: calculateProfit };
});
