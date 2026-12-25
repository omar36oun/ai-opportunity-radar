'use strict';
/**
 * "In a nutshell": the summary cache.
 *
 * It is only a cache, so what matters is that it never gets in the way: entries expire, the file stays small,
 * a damaged or unwritable file costs nothing but the cached copies, and what comes out is always a copy.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createCache } = require('../src/nutshell/cache');

function tmpFile() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nutshell-cache-')), 'nutshell-cache.json');
}
function clock(start) {
  let t = start || 1700000000000;
  const fn = function () { return t; };
  fn.advance = function (ms) { t += ms; };
  return fn;
}

test('a stored value comes back, as a copy', function () {
  const cache = createCache({ file: tmpFile() });
  const value = { text: 'A robot that folds laundry.', basis: [{ role: 'description' }] };
  cache.set('k', value);
  value.text = 'changed after storing';
  const got = cache.get('k');
  assert.equal(got.text, 'A robot that folds laundry.');
  got.basis.push('tampered');
  assert.equal(cache.get('k').basis.length, 1, 'changing a returned value must not change the cache');
  assert.equal(cache.get('missing'), undefined);
});

test('values survive a restart (a second cache on the same file)', function () {
  const file = tmpFile();
  createCache({ file }).set('opp-1|ar|abc', { text: 'ملخص' });
  assert.deepEqual(createCache({ file }).get('opp-1|ar|abc'), { text: 'ملخص' });
});

test('entries expire after the time limit and are gone from the file after the next save', function () {
  const now = clock();
  const file = tmpFile();
  const cache = createCache({ file, now, ttlMs: 1000 });
  cache.set('old', { n: 1 });
  now.advance(999);
  assert.deepEqual(cache.get('old'), { n: 1 });
  now.advance(2);
  assert.equal(cache.get('old'), undefined);
  cache.set('fresh', { n: 2 });
  const onDisk = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(Object.keys(onDisk.entries), ['fresh']);
});

test('the file stays bounded: the least recently used entries go first', function () {
  const now = clock();
  const cache = createCache({ file: tmpFile(), now, maxEntries: 3 });
  ['a', 'b', 'c'].forEach(function (k) { cache.set(k, { k }); now.advance(10); });
  assert.ok(cache.get('a'));                 // reading "a" makes it the most recently used
  now.advance(10);
  cache.set('d', { k: 'd' });                // over the limit: "b" is now the oldest
  assert.equal(cache.size(), 3);
  assert.equal(cache.get('b'), undefined);
  assert.ok(cache.get('a') && cache.get('c') && cache.get('d'));
});

test('a damaged or foreign file is treated as empty and replaced on the next save', function () {
  const file = tmpFile();
  fs.writeFileSync(file, '{ this is not json', 'utf8');
  const cache = createCache({ file });
  assert.equal(cache.size(), 0);
  cache.set('k', { ok: true });
  assert.deepEqual(createCache({ file }).get('k'), { ok: true });

  fs.writeFileSync(file, JSON.stringify({ version: 99, entries: { k: { value: 1, at: 1, used: 1 } } }), 'utf8');
  assert.equal(createCache({ file }).size(), 0, 'an unknown version is ignored, not trusted');

  fs.writeFileSync(file, JSON.stringify({ version: 1, entries: { bad: 'x', worse: { value: 1 } } }), 'utf8');
  assert.equal(createCache({ file }).size(), 0, 'malformed entries are dropped');
});

test('writes are atomic: no temporary file is left behind and the file is always valid JSON', function () {
  const file = tmpFile();
  const cache = createCache({ file });
  for (let i = 0; i < 5; i++) cache.set('k' + i, { i });
  const names = fs.readdirSync(path.dirname(file));
  assert.deepEqual(names, ['nutshell-cache.json']);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).version, 1);
});

test('a file that cannot be written does not break the cache: it keeps working in memory and complains once', function () {
  const blocker = tmpFile();
  fs.writeFileSync(blocker, 'a regular file where a folder would be needed', 'utf8');
  const messages = [];
  const cache = createCache({ file: path.join(blocker, 'sub', 'cache.json'), log: function (m) { messages.push(m); } });
  assert.doesNotThrow(function () { cache.set('a', { n: 1 }); cache.set('b', { n: 2 }); });
  assert.deepEqual(cache.get('a'), { n: 1 });
  assert.equal(messages.length, 1, 'one warning, not one per write');
  assert.match(messages[0], /could not be written/);
});

test('it only ever stores plain JSON data', function () {
  const cache = createCache({ file: tmpFile() });
  cache.set('k', { when: new Date(0), nothing: undefined, nested: { a: [1, 2] } });
  const got = cache.get('k');
  assert.equal(got.when, '1970-01-01T00:00:00.000Z');
  assert.equal('nothing' in got, false);
  assert.deepEqual(got.nested, { a: [1, 2] });
});
