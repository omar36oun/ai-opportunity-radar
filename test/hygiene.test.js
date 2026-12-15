'use strict';
// `node --test` (the runner that works on Node 20 and 22) executes EVERY .js file
// under test/. A helper or fixture written in JavaScript would silently run as a
// test, so only *.test.js files and non-JS fixtures may live here.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

test('test/ contains only *.test.js files and non-JavaScript fixtures', () => {
  const stray = walk(__dirname).filter((f) => /\.(c|m)?js$/.test(f) && !/\.test\.js$/.test(f));
  assert.deepStrictEqual(stray.map((f) => path.relative(__dirname, f)), []);
});

test('package.json keeps a glob-free test command and the declared Node range', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.ok(!/[*?]/.test(pkg.scripts.test), 'globs in `node --test` need Node 21+, but engines allows Node 20');
  assert.match(pkg.engines.node, />=20/);
});
