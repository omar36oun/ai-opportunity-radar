'use strict';
/**
 * Entity resolution, user state and schema v2 for the radar pipeline.
 * Pure functions and temp files only; nothing touches the network.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { makeSignal } = require('../src/radar/signal');
const registry = require('../src/collectors/registry');
const { resolveEntities, cleanUserState, jaccard, contentTokens, USER_STATES, MAX_ENTITIES } = require('../src/radar/entities');
const { CURRENT_SCHEMA_VERSION, migrateUp, migrateDown } = require('../src/db/migrations');
const { readFull, writeAtomic, readRaw } = require('../src/db/store');

const NOW = Date.parse('2026-12-25T12:00:00Z');
const NOW_ISO = new Date(NOW).toISOString();
const DAY = 86400000;
const meta = function (id) { return registry.COLLECTORS.find(function (c) { return c.id === id; }); };
const sig = function (collector, fields, retrievedAt) { return makeSignal(meta(collector), fields, retrievedAt || NOW_ISO); };

const repo = function (name, extra) {
  return sig('github-new-repos', Object.assign({ category: 'ai-tech', kind: 'repo', identity: ['github:' + name], title: name, text: 'An agent toolkit', url: 'https://github.com/' + name, metrics: { stars: 100 }, observedAt: NOW_ISO }, extra));
};
const show = function (name, id) {
  return sig('hacker-news-show', { category: 'ai-tech', kind: 'story', identity: ['github:' + name, 'hn:' + id], title: 'Show HN: ' + name, url: 'https://github.com/' + name, metrics: { points: 50, comments: 10 }, observedAt: NOW_ISO });
};
const pain = function (collector, id, title, extra) {
  return sig(collector, Object.assign({ category: 'business', kind: 'pain-point', identity: [id], title: title, text: '', url: 'https://example.com/' + id, metrics: {}, observedAt: NOW_ISO }, extra));
};

test('signals that share an identity key become one entity with two independent families', () => {
  const r = resolveEntities([], [repo('acme/kit'), show('acme/kit', '1')], NOW);
  assert.equal(r.entities.length, 1);
  const e = r.entities[0];
  assert.equal(e.signals.length, 2);
  assert.deepEqual(Array.from(new Set(e.signals.map((s) => s.family))).sort(), ['github', 'hacker-news']);
  assert.equal(e.kind, 'repo', 'the repository names the entity, not the forum post');
  assert.equal(e.title, 'acme/kit');
});

test('merging never crosses categories, even with an identical identity key', () => {
  const a = sig('github-new-repos', { category: 'ai-tech', kind: 'repo', identity: ['url:x.com/a'], title: 'Thing A' });
  const b = sig('stackexchange-unmet', { category: 'business', kind: 'pain-point', identity: ['url:x.com/a'], title: 'Thing A needed' });
  assert.equal(resolveEntities([], [a, b], NOW).entities.length, 2);
});

test('the same pain voiced by two different sources merges; unrelated pains do not', () => {
  const a = pain('hacker-news-asks', 'hn:1', 'Is there a tool for invoicing freelancers across currencies?');
  const b = pain('stackexchange-unmet', 'se:softwarerecs:2', 'Invoicing software for freelancers with multiple currencies');
  const c = pain('stackexchange-unmet', 'se:softwarerecs:3', 'Recommend a podcast editing workflow for beginners');
  const r = resolveEntities([], [a, b, c], NOW);
  assert.equal(r.entities.length, 2);
  const merged = r.entities.find((e) => e.signals.length === 2);
  assert.ok(merged, 'invoicing pains should merge');
  assert.deepEqual(merged.signals.map((s) => s.family).sort(), ['hacker-news', 'stackexchange']);
});

test('short or generic pain statements are not merged on a few shared words', () => {
  const a = pain('hacker-news-asks', 'hn:1', 'Is there a tool for notes?');
  const b = pain('hacker-news-asks', 'hn:2', 'Is there a tool for tasks?');
  assert.equal(resolveEntities([], [a, b], NOW).entities.length, 2);
  assert.ok(contentTokens('Is there a tool for notes?').length < 3);
  assert.equal(jaccard([], ['a']), 0);
});

test('an entity keeps its id when later signals add identity keys', () => {
  const first = resolveEntities([], [repo('acme/kit', { identity: ['npm:acme-kit'] })], NOW);
  const id = first.entities[0].id;
  const second = resolveEntities(first.entities, [repo('acme/kit', { identity: ['npm:acme-kit', 'github:acme/kit'] }), show('acme/kit', '9')], NOW);
  assert.equal(second.entities.length, 1);
  assert.equal(second.entities[0].id, id);
  assert.ok(second.entities[0].identity.includes('github:acme/kit'));
});

test('refreshing again replaces a source\'s old statement; counts cannot be inflated by repetition', () => {
  let state = resolveEntities([], [repo('acme/kit', { metrics: { stars: 100 } })], NOW).entities;
  for (let i = 0; i < 5; i++) state = resolveEntities(state, [repo('acme/kit', { metrics: { stars: 100 + i } })], NOW).entities;
  assert.equal(state.length, 1);
  assert.equal(state[0].signals.length, 1, 'one signal per source and item');
  assert.equal(state[0].signals[0].metrics.stars, 104, 'the newest statement wins');
});

test('refresh never touches the user\'s own state', () => {
  let state = resolveEntities([], [repo('acme/kit')], NOW).entities;
  state[0].user = cleanUserState({ state: 'watch', note: 'check again in January' }, NOW_ISO);
  state = resolveEntities(state, [repo('acme/kit', { metrics: { stars: 500 } })], NOW).entities;
  assert.equal(state[0].user.state, 'watch');
  assert.equal(state[0].user.note, 'check again in January');
});

test('the trail keeps one entry per day, so a same-day refresh does not add points', () => {
  let state = resolveEntities([], [repo('acme/kit', { metrics: { stars: 100 } })], NOW).entities;
  state = resolveEntities(state, [repo('acme/kit', { metrics: { stars: 120 } })], NOW).entities;
  assert.equal(state[0].trail.length, 1);
  assert.equal(state[0].trail[0].m['github.stars'], 120);
  const tomorrow = new Date(NOW + DAY).toISOString();
  state = resolveEntities(state, [sig('github-new-repos', { category: 'ai-tech', kind: 'repo', identity: ['github:acme/kit'], title: 'acme/kit', metrics: { stars: 200 } }, tomorrow)], NOW + DAY).entities;
  assert.equal(state[0].trail.length, 2);
});

test('retention: unsaved entities expire, saved ones never do', () => {
  const old = new Date(NOW - 60 * DAY).toISOString();
  const stale = resolveEntities([], [sig('github-new-repos', { category: 'ai-tech', kind: 'repo', identity: ['github:old/a'], title: 'old/a' }, old), sig('github-new-repos', { category: 'ai-tech', kind: 'repo', identity: ['github:old/b'], title: 'old/b' }, old)], NOW - 60 * DAY).entities;
  stale[1].user = cleanUserState({ state: 'validated', note: 'I verified this myself' }, NOW_ISO);
  const r = resolveEntities(stale, [], NOW);
  assert.equal(r.entities.length, 1);
  assert.equal(r.entities[0].title, 'old/b');
  assert.equal(r.dropped, 1);
});

test('the store is capped; saved entities survive the cap', () => {
  const many = [];
  for (let i = 0; i < MAX_ENTITIES + 20; i++) many.push(sig('github-new-repos', { category: 'ai-tech', kind: 'repo', identity: ['github:o/r' + i], title: 'o/r' + i }));
  const r = resolveEntities([], many, NOW);
  assert.equal(r.entities.length, MAX_ENTITIES);
});

test('user state: only known states are accepted; notes are cleaned and capped', () => {
  assert.deepEqual(USER_STATES, ['none', 'watch', 'emerging', 'validated', 'dismissed']);
  assert.throws(() => cleanUserState({ state: 'approved' }, NOW_ISO), RangeError);
  assert.throws(() => cleanUserState({}, NOW_ISO), RangeError);
  const c = cleanUserState({ state: 'watch', note: 'a\u0000b' + 'x'.repeat(900) }, NOW_ISO);
  assert.equal(c.note.length, 500);
  assert.ok(!/\u0000/.test(c.note));
});

// ---------------------------------------------------------------- schema v2 --
function tmp() { return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'radar-db-')), 'db.json'); }

test('schema v2: a v1 file gains empty radar collections and keeps its products', () => {
  const v1 = { schemaVersion: 1, products: [{ id: 'p1', sources: [] }] };
  const up = migrateUp(v1);
  assert.equal(up.schemaVersion, 2);
  assert.equal(CURRENT_SCHEMA_VERSION, 2);
  assert.deepEqual(up.opportunities, []);
  assert.deepEqual(up.settings, {});
  assert.deepEqual(up.products, v1.products);
  assert.equal(v1.opportunities, undefined, 'the input is never mutated');
});

test('schema v2 down: refuses to discard radar data unless explicitly allowed', () => {
  const db = { schemaVersion: 2, products: [], opportunities: [{ id: 'opp-1' }], settings: {} };
  assert.throws(() => migrateDown(db, 1), /would discard stored radar data/);
  const down = migrateDown(db, 1, { allowDataLoss: true });
  assert.equal(down.schemaVersion, 1);
  assert.equal(down.opportunities, undefined);
  const empty = migrateDown({ schemaVersion: 2, products: [], opportunities: [], settings: {} }, 1);
  assert.equal(empty.schemaVersion, 1, 'nothing to lose, so no refusal');
});

test('upgrading a v1 file on save writes a byte-identical backup first and keeps products', () => {
  const file = tmp();
  const original = JSON.stringify({ schemaVersion: 1, products: [{ id: 'keep-me', title: 'x' }], lastUpdated: 'x' }, null, 2);
  fs.writeFileSync(file, original);
  writeAtomic(file, readFull(file));
  const backups = fs.readdirSync(path.dirname(file)).filter((f) => f.includes('.bak-v1-'));
  assert.equal(backups.length, 1);
  assert.equal(fs.readFileSync(path.join(path.dirname(file), backups[0]), 'utf8'), original, 'backup is byte-identical');
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(saved.schemaVersion, 2);
  assert.equal(saved.products[0].id, 'keep-me');
});

test('a product-only writer cannot wipe the radar collections', () => {
  const file = tmp();
  writeAtomic(file, { products: [{ id: 'a' }], opportunities: [{ id: 'opp-1' }], settings: { trendTopics: [] } });
  writeAtomic(file, { products: [{ id: 'a' }, { id: 'b' }] });   // older code path: no opportunities key
  const full = readFull(file);
  assert.equal(full.products.length, 2);
  assert.equal(full.opportunities.length, 1);
  assert.deepEqual(full.settings, { trendTopics: [] });
  assert.equal(readRaw(file).length, 2, 'readRaw still returns the products array');
});

test('a database written by a newer build is never overwritten', () => {
  const file = tmp();
  fs.writeFileSync(file, JSON.stringify({ schemaVersion: CURRENT_SCHEMA_VERSION + 1, products: [{ id: 'future' }] }));
  assert.throws(() => readFull(file), /newer than this build/);
  assert.throws(() => writeAtomic(file, { products: [] }), /newer than this build/);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).products[0].id, 'future');
});
