'use strict';
const fs = require('fs');
const path = require('path');

/** Read the JSON database; a missing file is empty, a corrupt file is set aside. */
function readRaw(file) {
  if (!fs.existsSync(file)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(parsed.products) ? parsed.products : [];
  } catch (err) {
    const backup = file + '.corrupt-' + Date.now();
    try { fs.renameSync(file, backup); } catch (e) { /* best effort */ }
    console.error('[db] ' + path.basename(file) + ' was unreadable (' + err.message + '); moved to ' + path.basename(backup));
    return [];
  }
}

/** Atomic write: temp file in the same directory, then rename over the target. */
function writeAtomic(file, data) {
  const payload = Object.assign({}, data, { lastUpdated: new Date().toISOString() });
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmp, file);
  return payload;
}

module.exports = { readRaw, writeAtomic };
