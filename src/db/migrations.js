'use strict';
/**
 * Database schema migrations. Pure functions: no file access here.
 *
 *   v0  legacy file: { products, lastUpdated } with no schemaVersion
 *   v1  every stored source carries its family and separate retrieval /
 *       observation timestamps (so independence and freshness are real data)
 *   v2  adds the radar collections: `opportunities` (AI & tech, business and
 *       trend entities with the user's own state) and `settings` (trend topics,
 *       switched-off collectors). Products are untouched.
 *
 * Every step has an `up` and a `down`. `down` drops the fields `up` added; it
 * cannot recover information that only exists in the newer data (for example a
 * publication date captured after the upgrade, or radar opportunities), which is
 * why the store always writes a backup before migrating. A step that would lose
 * user data declares `losesData(db)`, and migrateDown refuses to run it unless the
 * caller passes { allowDataLoss: true }.
 */
const { familyOfSource } = require('../engine/source-families');

const CURRENT_SCHEMA_VERSION = 2;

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
  },
  {
    from: 1,
    to: 2,
    up: function (db) {
      if (!Array.isArray(db.opportunities)) db.opportunities = [];
      if (!db.settings || typeof db.settings !== 'object' || Array.isArray(db.settings)) db.settings = {};
      return db;
    },
    /** True when going back to v1 would discard radar data the user may care about. */
    losesData: function (db) {
      const settings = db.settings && typeof db.settings === 'object' ? db.settings : {};
      return (Array.isArray(db.opportunities) && db.opportunities.length > 0) || Object.keys(settings).length > 0;
    },
    down: function (db) {
      delete db.opportunities;
      delete db.settings;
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

/**
 * Return a COPY of `db` downgraded to `target`.
 * @param {object} [options]  { allowDataLoss: true } to run steps that discard stored data
 */
function migrateDown(db, target, options) {
  const allowDataLoss = Boolean(options && options.allowDataLoss);
  let out = clone(db);
  let v = schemaVersionOf(out);
  while (v > target) {
    const step = MIGRATIONS.find(function (m) { return m.to === v; });
    if (!step) throw new Error('No downgrade from schema v' + v);
    if (step.losesData && step.losesData(out) && !allowDataLoss) {
      throw new Error('Downgrading from schema v' + v + ' would discard stored radar data. Back it up and pass { allowDataLoss: true } to proceed.');
    }
    out = step.down(out);
    v = step.from;
    if (v === 0) delete out.schemaVersion; else out.schemaVersion = v;
  }
  return out;
}

module.exports = { CURRENT_SCHEMA_VERSION, MIGRATIONS, schemaVersionOf, migrateUp, migrateDown };
