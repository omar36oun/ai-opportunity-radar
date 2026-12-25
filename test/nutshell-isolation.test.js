'use strict';
/**
 * "In a nutshell" is display-only. These tests read the source files and hold the feature to that, so a
 * later edit cannot quietly connect a summary to a score, to the database writer or to a refresh:
 *
 *   - nothing but src/app.js (the one place that mounts it) imports the feature;
 *   - the feature imports no scorer, collector, engine or database module, only its own files and two small
 *     HTTP helpers of the radar (the SSRF-safe client and the request budgets);
 *   - the only file that writes anything is the summary cache, and the only route is a GET;
 *   - the packet builder reads a short, named list of fields of an item, and none of them is a score,
 *     an assessment, a status, a confidence or something the user wrote.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SRC = path.join(__dirname, '..', 'src');
const FEATURE = path.join(SRC, 'nutshell');

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(function (e) {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : (p.endsWith('.js') ? [p] : []);
  });
}
/** Source without comments or string contents' comment markers confusing the scans below. */
function code(file) {
  return fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
}
const featureFiles = walk(FEATURE);
const requiresOf = function (file) {
  const out = [];
  code(file).replace(/require\(\s*['"]([^'"]+)['"]\s*\)/g, function (m, spec) { out.push(spec); return m; });
  return out;
};

test('the feature has the files the documentation says it has, and no others', function () {
  assert.deepEqual(featureFiles.map(function (f) { return path.basename(f); }).sort(),
    ['cache.js', 'content.js', 'index.js', 'intro.js', 'ollama.js', 'prompt.js', 'router.js', 'service.js', 'text.js']);
});

test('only src/app.js imports the feature', function () {
  const importers = walk(SRC).filter(function (f) { return f.indexOf(FEATURE) !== 0; }).filter(function (f) {
    return requiresOf(f).some(function (spec) { return /(^|\/)nutshell(\/|$)/.test(spec); });
  }).map(function (f) { return path.relative(SRC, f).replace(/\\/g, '/'); });
  assert.deepEqual(importers, ['app.js'], 'scorers, collectors, the runner and the refresh must never depend on summaries');
});

test('the feature imports no scorer, collector, engine, adapter or database module', function () {
  const allowed = new Set(['crypto', 'fs', 'path', 'express',
    './cache', './content', './intro', './ollama', './prompt', './router', './service', './text',
    '../radar/http', '../radar/budget']);
  featureFiles.forEach(function (f) {
    requiresOf(f).forEach(function (spec) {
      assert.ok(allowed.has(spec), path.basename(f) + ' requires "' + spec + '", which is outside what the feature may use');
    });
  });
});

test('only the summary cache writes files, and nothing writes through the database layer', function () {
  const writers = /\b(writeFileSync|writeFile|appendFile|appendFileSync|renameSync|rmSync|unlinkSync|mkdirSync|createWriteStream)\b/;
  featureFiles.forEach(function (f) {
    const src = code(f);
    if (path.basename(f) !== 'cache.js') assert.ok(!writers.test(src), path.basename(f) + ' writes to disk');
    assert.ok(!/writeAtomic|writeJsonAtomic|backupExisting|readFull|readRaw/.test(src), path.basename(f) + ' must not touch the database layer; the lookup is handed in by app.js');
  });
});

test('the only route is a GET, and the only network access is the model (loopback) and Wikipedia (public, via the SSRF-safe client)', function () {
  const router = code(path.join(FEATURE, 'router.js'));
  assert.ok(/router\.get\(/.test(router));
  assert.ok(!/router\.(post|put|patch|delete|all|use)\(/.test(router));
  featureFiles.forEach(function (f) {
    const src = code(f);
    const name = path.basename(f);
    if (name !== 'ollama.js') assert.ok(!/\bfetch\(/.test(src), name + ' must not call fetch directly');
    assert.ok(!/require\(\s*['"](?:node:)?(?:http|https|net|dns|child_process)['"]\s*\)/.test(src), name + ' must not open connections of its own');
  });
  assert.ok(/\.getJson\(/.test(code(path.join(FEATURE, 'intro.js'))), 'Wikipedia is reached through the SSRF-safe client');
});

test('the packet builder reads only named, source-written fields of an item', function () {
  const src = code(path.join(FEATURE, 'content.js'));
  // item (e), signal (s) and product (p) fields, plus the packet's own parts
  const allowed = new Set(['id', 'category', 'kind', 'title', 'signals', 'family', 'source', 'text', 'facts', 'tags',
    'originSource', 'sources', 'problem', 'solution', 'role', 'from', 'length', 'push', 'concat', 'slice', 'map', 'filter',
    'forEach', 'find', 'findIndex', 'indexOf', 'some', 'reduce', 'sort', 'has', 'add', 'split', 'join',
    'p', 'i']);   // 'p' and 'i': the {p, i} wrapper used to keep the sort stable, not fields of an item
  const found = new Set();
  src.replace(/\b(?:e|s|p|x)\.([A-Za-z_][A-Za-z0-9_]*)/g, function (m, prop) { found.add(prop); return m; });
  found.forEach(function (prop) { assert.ok(allowed.has(prop), 'content.js reads ".' + prop + '", which is not on the list of fields a summary may use'); });
  const forbidden = ['assessment', 'rankScore', 'score', 'sixRules', 'trendScore', 'confidence', 'status', 'state', 'note', 'userState', 'flags', 'legacy', 'evidence', 'metrics', 'rating'];
  forbidden.forEach(function (prop) { assert.ok(!new RegExp('\\.' + prop + '\\b').test(src), 'content.js must not read ".' + prop + '"'); });
});

test('the service and router never look at a score, an assessment or an evidence status', function () {
  ['service.js', 'router.js', 'index.js', 'intro.js'].forEach(function (name) {
    const src = code(path.join(FEATURE, name));
    ['assessment', 'rankScore', 'sixRules', 'trendScore', 'confidence', 'evidence', 'userState'].forEach(function (word) {
      assert.ok(!new RegExp('\\b' + word + '\\b').test(src), name + ' mentions "' + word + '"');
    });
  });
});

test('app.js hands the feature a read-only lookup and nothing that can write', function () {
  const app = code(path.join(SRC, 'app.js'));
  const start = app.indexOf('createNutshell({');
  assert.ok(start > 0, 'the feature is created in app.js');
  const block = app.slice(start, app.indexOf('app.use(nutshell.router)', start));
  assert.ok(!/writeAtomic|scoring\.|radarApi\.|applyRadar/.test(block), 'the lookup given to the feature reads records and does nothing else');
  assert.ok(/readFull\(dbFile\)/.test(block) && /loadDb\(\)/.test(block));
});
