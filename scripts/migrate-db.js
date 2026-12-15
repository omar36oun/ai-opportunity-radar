#!/usr/bin/env node
'use strict';
/**
 * Upgrade or downgrade a database file to a given schema version.
 *
 *   node scripts/migrate-db.js <file> --to <version> [--dry-run]
 *
 * A backup copy is always written first. Use --dry-run to see what would change.
 * Downgrading removes fields the newer schema added; see src/db/migrations.js.
 */
const fs = require('fs');
const path = require('path');
const { CURRENT_SCHEMA_VERSION, schemaVersionOf, migrateUp, migrateDown } = require('../src/db/migrations');
const { backupExisting, writeJsonAtomic } = require('../src/db/store');

function main(argv) {
  const file = argv[0];
  const toIdx = argv.indexOf('--to');
  const dryRun = argv.includes('--dry-run');
  if (!file || toIdx === -1 || !/^\d+$/.test(argv[toIdx + 1] || '')) {
    console.error('Usage: node scripts/migrate-db.js <file> --to <version> [--dry-run]\nCurrent schema: v' + CURRENT_SCHEMA_VERSION);
    return 2;
  }
  const target = Number(argv[toIdx + 1]);
  if (target > CURRENT_SCHEMA_VERSION) {
    console.error('This build only knows schema versions up to v' + CURRENT_SCHEMA_VERSION);
    return 2;
  }
  const db = JSON.parse(fs.readFileSync(file, 'utf8'));
  const from = schemaVersionOf(db);
  if (from === target) {
    console.log(path.basename(file) + ' is already schema v' + target + '; nothing to do.');
    return 0;
  }
  const result = from < target ? migrateUp(db, target) : migrateDown(db, target);
  console.log((dryRun ? '[dry run] ' : '') + path.basename(file) + ': schema v' + from + ' -> v' + target + ', ' + (result.products || []).length + ' products');
  if (dryRun) return 0;
  const backup = backupExisting(file, 'v' + from);
  writeJsonAtomic(file, result);
  console.log('Backup written: ' + backup);
  return 0;
}

process.exitCode = main(process.argv.slice(2));
