'use strict';
const fs = require('fs');
const path = require('path');
const { CURRENT_SCHEMA_VERSION, schemaVersionOf, migrateUp } = require('./migrations');

/**
 * Read the JSON database. A missing file is empty; a corrupt file is set aside.
 * Older schemas are upgraded IN MEMORY only: reading never writes. The file on
 * disk is upgraded the next time the app saves, after a backup (see writeAtomic).
 */
function readRaw(file) {
  if (!fs.existsSync(file)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    const migrated = migrateUp(parsed);
    return Array.isArray(migrated.products) ? migrated.products : [];
  } catch (err) {
    if (/newer than this build/.test(err.message)) throw err; // never discard data written by a newer build
    const backup = file + '.corrupt-' + Date.now();
    try { fs.renameSync(file, backup); } catch (e) { /* best effort */ }
    console.error('[db] ' + path.basename(file) + ' was unreadable (' + err.message + '); moved to ' + path.basename(backup));
    return [];
  }
}

/** Write JSON atomically: temp file in the same directory, then rename. */
function writeJsonAtomic(file, payload) {
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

/** Copy the current file next to itself (never overwrites an existing backup). */
function backupExisting(file, label) {
  if (!fs.existsSync(file)) return null;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const target = file + '.bak-' + label + '-' + stamp;
  fs.copyFileSync(file, target, fs.constants.COPYFILE_EXCL);
  return target;
}

/** On-disk schema version, or null when there is no readable file. */
function onDiskVersion(file) {
  try {
    return schemaVersionOf(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch (e) {
    return null;
  }
}

/**
 * Save the database. If the file on disk has an older schema, a backup copy is
 * made first, then the new file is written atomically at the current schema.
 */
function writeAtomic(file, data) {
  const payload = Object.assign({}, data, { schemaVersion: CURRENT_SCHEMA_VERSION, lastUpdated: new Date().toISOString() });
  const existing = onDiskVersion(file);
  if (existing !== null && existing !== CURRENT_SCHEMA_VERSION) {
    const backup = backupExisting(file, 'v' + existing);
    console.warn('[db] upgrading ' + path.basename(file) + ' from schema v' + existing + ' to v' + CURRENT_SCHEMA_VERSION + '; backup: ' + path.basename(backup));
  }
  writeJsonAtomic(file, payload);
  return payload;
}

module.exports = { readRaw, writeAtomic, writeJsonAtomic, backupExisting, onDiskVersion };
