'use strict';
/**
 * product.v1 – registry entry for the frozen legacy heuristic.
 * The implementation stays in src/engine/scoring.js (numbers locked by a golden test).
 * It is listed so the API can say plainly what it is: an unvalidated baseline.
 */
const legacy = require('../../engine/scoring');

module.exports = Object.freeze({
  id: legacy.SCORER_META.id,
  version: '1.0.0',
  category: 'product',
  status: legacy.SCORER_META.status,
  validated: false,
  description: legacy.SCORER_META.note,
  evaluate: legacy.evaluateSixRules
});
