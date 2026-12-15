'use strict';
const test = require('node:test');
const assert = require('node:assert');
const registry = require('../src/collectors/registry');
const { FAMILIES } = require('../src/engine/source-families');

test('registry entries are complete, unique and use known families', () => {
  const ids = new Set();
  const labels = new Set();
  registry.COLLECTORS.forEach((c) => {
    assert.ok(!ids.has(c.id), 'duplicate id ' + c.id);
    ids.add(c.id);
    assert.ok(!labels.has(c.sourceLabel), 'duplicate source label ' + c.sourceLabel);
    labels.add(c.sourceLabel);
    assert.ok(FAMILIES[c.family], c.id + ' uses an undefined family');
    assert.ok(['A', 'B', 'C', 'D'].includes(c.reliability));
    assert.ok(['publication', 'retrieval', 'none'].includes(c.observedAtBasis));
    assert.ok(Array.isArray(c.categories) && c.categories.length > 0);
    assert.ok(Array.isArray(c.regions) && c.regions.length > 0);
    assert.ok(Object.values(registry.COMMERCIAL).includes(c.license.commercialUse), c.id + ' has an invalid commercialUse');
    assert.ok(c.license.notes && c.license.notes.length > 10, c.id + ' must document its licensing');
    assert.match(c.verifiedOn, /^\d{4}-\d{2}-\d{2}$/);
  });
});

test('no source is claimed as cleared for commercial use without review', () => {
  registry.COLLECTORS.forEach((c) => {
    assert.notStrictEqual(c.license.commercialUse, registry.COMMERCIAL.ALLOWED, c.id);
    assert.strictEqual(registry.isPersonalUseOnly(c), true);
  });
});

test('reddit is restricted and off by default; everything else is on', () => {
  const reddit = registry.byId('reddit-didntknowiwantedthat');
  assert.strictEqual(reddit.license.commercialUse, registry.COMMERCIAL.RESTRICTED);
  assert.strictEqual(registry.collectorPolicy(reddit, {}).enabled, false);
  assert.strictEqual(registry.collectorPolicy(reddit, { RADAR_ENABLE_REDDIT: '1' }).enabled, true);
  assert.strictEqual(registry.collectorPolicy(reddit, { RADAR_ENABLE_REDDIT: 'yes' }).enabled, false, 'only "1" enables it');
  registry.COLLECTORS.filter((c) => c !== reddit).forEach((c) => assert.strictEqual(registry.collectorPolicy(c, {}).enabled, true, c.id));
});

test('commercial mode excludes personal-use-only sources, even ones that were switched on', () => {
  const env = { RADAR_COMMERCIAL_MODE: '1', RADAR_ENABLE_REDDIT: '1' };
  registry.COLLECTORS.forEach((c) => {
    const p = registry.collectorPolicy(c, env);
    assert.strictEqual(p.enabled, false, c.id);
    assert.strictEqual(p.status, 'excluded_commercial_mode');
  });
});

test('describe() exposes licensing and status, and nothing secret-shaped', () => {
  const d = registry.describe(registry.byId('hacker-news-search'), {});
  assert.strictEqual(d.personalUseOnly, true);
  assert.strictEqual(d.status, 'enabled');
  assert.ok(d.license.notes);
  assert.ok(!/apikey|token|secret|password/i.test(Object.keys(d).join(' ')));
  const off = registry.describe(registry.byId('reddit-didntknowiwantedthat'), {});
  assert.strictEqual(off.status, 'disabled');
  assert.ok(off.statusReason);
});
