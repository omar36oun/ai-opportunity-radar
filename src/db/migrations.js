'use strict';
/**
 * Database schema migrations. Pure functions: no file access here.
 *
 *   v0  legacy file: { products, lastUpdated } with no schemaVersion
 *   v1  every stored source carries its family and separate retrieval /
 *       observation timestamps (so independence and freshness are real data)
 *
 * Every step has an `up` and a `down`. `down` drops the fields `up` added; it
 * cannot recover information that only exists in v1 data (for example a
 * publication date captured after the upgrade), which is why the store always
 * writes a backup before migrating.
 */
const { familyOfSource } = require('../engine/source-families');

const CURRENT_SCHEMA_VERSION = 1;

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function forEachSource(db, fn) {
  (db.products || []).forEach(function (product) {
    if (Array.isArray(product.sources)) product.sources.forEach(function (s) { fn(s, product); });
  });
}

const MIGRATIONS = [
  {
    from: 0,
    to: 1,
    up: function (db) {
      forEachSource(db, function (s) {
        if (s.family === undefined) s.family = familyOfSource(s.source || s.name);
        if (s.retrievedAt === undefined) s.retrievedAt = s.timestamp || null;
        if (s.observedAt === undefined) s.observedAt = null; // unknown stays unknown
      });
      return db;
    },
    down: function (db) {
      forEachSource(db, function (s) {
        delete s.family;
        delete s.collectorId;
        delete s.retrievedAt;
        delete s.observedAt;
      });
      (db.products || []).forEach(function (p) {
        delete p.familyCount;
        delete p.families;
      });
      return db;
    }
  }
];

function schemaVersionOf(db) {
  return db && Number.isInteger(db.schemaVersion) && db.schemaVersion >= 0 ? db.schemaVersion : 0;
}

/** Return a migrated COPY of `db`. Never mutates the input. */
function migrateUp(db, target) {
  const to = target === undefined ? CURRENT_SCHEMA_VERSION : target;
  let out = clone(db || { products: [] });
  let v = schemaVersionOf(out);
  if (v > CURRENT_SCHEMA_VERSION) {
    throw new Error('Database schema v' + v + ' is newer than this build supports (v' + CURRENT_SCHEMA_VERSION + ')');
  }
  while (v < to) {
    const step = MIGRATIONS.find(function (m) { return m.from === v; });
    if (!step) throw new Error('No migration from schema v' + v);
    out = step.up(out);
    v = step.to;
    out.schemaVersion = v;
  }
  return out;
}

/** Return a COPY of `db` downgraded to `target`. */
function migrateDown(db, target) {
  let out = clone(db);
  let v = schemaVersionOf(out);
  while (v > target) {
    const step = MIGRATIONS.find(function (m) { return m.to === v; });
    if (!step) throw new Error('No downgrade from schema v' + v);
    out = step.down(out);
    v = step.from;
    if (v === 0) delete out.schemaVersion; else out.schemaVersion = v;
  }
  return out;
}

module.exports = { CURRENT_SCHEMA_VERSION, MIGRATIONS, schemaVersionOf, migrateUp, migrateDown };
