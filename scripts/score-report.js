#!/usr/bin/env node
'use strict';
/**
 * Before/after scoring report: legacy product.v1 against evidence-based product.v2.
 *
 *   node scripts/score-report.js                       fixture headlines only
 *   node scripts/score-report.js --db <file>           also every entity in a database file
 *   node scripts/score-report.js --now 2026-12-15T12:00:00Z
 *
 * Read-only: a database file is read with the in-memory migration and never written.
 * Point it at a COPY of real data if you want to be certain.
 */
const fs = require('fs');
const path = require('path');
const { hydrateProductEntity } = require('../src/app');
const { readRaw } = require('../src/db/store');
const scoring = require('../src/scoring/registry');
const { evaluateSixRules } = require('../src/engine/scoring');
const SEED = require('../src/data/seed-products');

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i === -1 ? null : args[i + 1]; };
const now = opt('--now') ? Date.parse(opt('--now')) : Date.now();
const dbFile = opt('--db');

const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const f1 = (n) => (n === null || n === undefined ? '—' : String(Math.round(n * 10) / 10));
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

function fixtureEntity(title, label, family) {
  const t = new Date(now - 86400000).toISOString();
  return hydrateProductEntity({
    id: 'fx', title: title, mode: 'global', firstSeen: t.slice(0, 10), lastSeen: t.slice(0, 10),
    sources: [{ source: label, family: family, title: title, url: 'https://example.com/x', domain: 'example.com', timestamp: t, retrievedAt: t, observedAt: t }]
  });
}

const headlines = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'test', 'fixtures', 'headlines.json'), 'utf8'));
const out = [];
out.push('# Scoring report: product.v1 (legacy) vs product.v2 (evidence-based)');
out.push('');
out.push('Generated ' + new Date(now).toISOString() + '. Fixture headlines are synthetic and each is given ONE source (Hacker News family, observed one day ago).');
out.push('');
out.push('## Fixture groups');
out.push('');
out.push('| Group | n | Legacy avg (min–max) | v2 statuses | v2 rank scores |');
out.push('|---|---|---|---|---|');
['irrelevant', 'listicles', 'offCategory', 'relevant'].forEach((k) => {
  const rows = headlines[k].map((t) => {
    const e = fixtureEntity(t, 'Hacker News', 'hacker-news');
    return { legacy: evaluateSixRules(e).overallScore, a: scoring.assess(e, now) };
  });
  const legacy = rows.map((r) => r.legacy);
  const st = {};
  rows.forEach((r) => { st[r.a.status] = (st[r.a.status] || 0) + 1; });
  const ranks = rows.map((r) => r.a.rankScore).filter((x) => x !== null);
  out.push('| ' + k + ' | ' + rows.length + ' | ' + f1(avg(legacy)) + ' (' + Math.min.apply(null, legacy) + '–' + Math.max.apply(null, legacy) + ') | ' +
    Object.keys(st).map((s) => s + ' ' + st[s]).join(', ') + ' | ' + (ranks.length ? f1(Math.min.apply(null, ranks)) + '–' + f1(Math.max.apply(null, ranks)) : 'none (not ranked)') + ' |');
});

if (dbFile) {
  const raw = readRaw(dbFile);
  const ids = new Set(raw.map((p) => p.id));
  const entities = raw.map(hydrateProductEntity).concat(SEED.filter((s) => !ids.has(s.id)).map(hydrateProductEntity));
  out.push('');
  out.push('## Entities in ' + path.basename(dbFile) + ' (' + entities.length + ')');
  out.push('');
  out.push('| Title | Families | Legacy | v2 status | Rank | Confidence | Coverage |');
  out.push('|---|---|---|---|---|---|---|');
  const rows = entities.map((e) => ({ e: e, a: scoring.assess(e, now), legacy: evaluateSixRules(e).overallScore }));
  rows.sort((x, y) => (y.a.rankScore === null ? -1 : y.a.rankScore) - (x.a.rankScore === null ? -1 : x.a.rankScore));
  rows.forEach((r) => {
    out.push('| ' + cut(r.e.title.replace(/\|/g, '/'), 56) + ' | ' + (r.a.families.join(', ') || (r.a.sample ? 'sample' : 'none')) + ' | ' + r.legacy + ' | ' + r.a.status + ' | ' + f1(r.a.rankScore) + ' | ' + f1(r.a.confidence) + ' | ' + Math.round(r.a.coverage * 100) + '% |');
  });
  const st = {};
  rows.forEach((r) => { st[r.a.status] = (st[r.a.status] || 0) + 1; });
  out.push('');
  out.push('Status counts: ' + Object.keys(st).map((s) => s + ' ' + st[s]).join(', ') + '.');
  out.push('Legacy scores range ' + Math.min.apply(null, rows.map((r) => r.legacy)) + '–' + Math.max.apply(null, rows.map((r) => r.legacy)) + '; none of them is a validated score.');
}
console.log(out.join('\n'));
