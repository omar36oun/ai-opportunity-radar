'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { CURRENT_SCHEMA_VERSION, schemaVersionOf, migrateUp, migrateDown } = require('../src/db/migrations');
const { readRaw, writeAtomic } = require('../src/db/store');

const V0 = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'db-v0.json'), 'utf8'));
const tmpFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'radar-db-')), 'hunter-db.json');
const backupsOf = (file) => fs.readdirSync(path.dirname(file)).filter((n) => n.includes('.bak-'));

test('v0 -> v1 adds family and separate timestamps; unknown stays null', () => {
  const up = migrateUp(V0);
  assert.strictEqual(up.schemaVersion, CURRENT_SCHEMA_VERSION);
  const s = up.products[0].sources;
  assert.deepStrictEqual(s.map((x) => x.family), ['google-news', 'google-news']);
  assert.strictEqual(s[0].retrievedAt, '2026-12-06T17:30:00.000Z');
  assert.strictEqual(s[0].observedAt, null, 'publication date was never recorded, so it stays unknown');
  assert.strictEqual(up.products[1].sources[0].family, 'hacker-news');
  assert.strictEqual(up.products[2].sources, undefined, 'entries without sources are left alone');
});

test('migration never mutates its input and is idempotent', () => {
  const before = JSON.stringify(V0);
  const once = migrateUp(V0);
  assert.strictEqual(JSON.stringify(V0), before);
  assert.deepStrictEqual(migrateUp(once), once);
});

test('down-migration restores the legacy shape exactly (reversible)', () => {
  const up = migrateUp(V0);
  const down = migrateDown(up, 0);
  assert.strictEqual(down.schemaVersion, undefined);
  assert.deepStrictEqual(down, V0);
});

test('a database written by a newer build is refused, not discarded', () => {
  assert.throws(() => migrateUp({ schemaVersion: CURRENT_SCHEMA_VERSION + 1, products: [] }), /newer than this build/);
  const file = tmpFile();
  fs.writeFileSync(file, JSON.stringify({ schemaVersion: CURRENT_SCHEMA_VERSION + 1, products: [{ id: 'x' }] }));
  assert.throws(() => readRaw(file), /newer than this build/);
  assert.ok(fs.existsSync(file), 'file must stay in place');
  assert.deepStrictEqual(backupsOf(file), []);
});

test('reading an old file upgrades in memory only and never writes', () => {
  const file = tmpFile();
  fs.writeFileSync(file, JSON.stringify(V0));
  const before = fs.readFileSync(file, 'utf8');
  const products = readRaw(file);
  assert.strictEqual(products[0].sources[0].family, 'google-news');
  assert.strictEqual(fs.readFileSync(file, 'utf8'), before, 'file on disk untouched by a read');
  assert.deepStrictEqual(backupsOf(file), []);
});

test('saving over an old file writes a byte-identical backup first, then the new schema', () => {
  const file = tmpFile();
  fs.writeFileSync(file, JSON.stringify(V0, null, 2));
  const original = fs.readFileSync(file, 'utf8');
  writeAtomic(file, { products: readRaw(file) });
  const backups = backupsOf(file);
  assert.strictEqual(backups.length, 1);
  assert.match(backups[0], /\.bak-v0-/);
  assert.strictEqual(fs.readFileSync(path.join(path.dirname(file), backups[0]), 'utf8'), original);
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.strictEqual(schemaVersionOf(saved), CURRENT_SCHEMA_VERSION);
  assert.strictEqual(saved.products.length, 3);
  assert.strictEqual(saved.products[0].rating, 'winner', 'user ratings survive');
});

test('saving a current-schema file makes no backup', () => {
  const file = tmpFile();
  writeAtomic(file, { products: [{ id: 'a' }] });
  writeAtomic(file, { products: [{ id: 'a' }, { id: 'b' }] });
  assert.deepStrictEqual(backupsOf(file), []);
  assert.strictEqual(JSON.parse(fs.readFileSync(file, 'utf8')).products.length, 2);
});

test('a corrupt file is still set aside, as before', () => {
  const file = tmpFile();
  fs.writeFileSync(file, '{ not json');
  const origError = console.error;
  console.error = () => {};
  try { assert.deepStrictEqual(readRaw(file), []); } finally { console.error = origError; }
  assert.ok(!fs.existsSync(file));
  assert.ok(fs.readdirSync(path.dirname(file)).some((n) => n.includes('.corrupt-')));
});
