'use strict';
/**
 * The summary cache: one small JSON file next to the database.
 *
 * It remembers what is expensive to get again: summaries a local model wrote, and the introductions fetched
 * for trend topics. Opening the same item a second time (today, tomorrow, after a restart) then costs nothing.
 *
 * It is only a cache, so it is kept deliberately simple and forgiving:
 *   - entries expire (30 days by default) and the file is capped (600 entries, least recently used go first);
 *   - writes are atomic (temp file, then rename), so a crash never leaves half a file;
 *   - a missing, damaged or foreign file is treated as empty and replaced on the next save;
 *   - a failed write is reported once and otherwise ignored: the feature keeps working from memory.
 * Nothing else reads this file. In particular it is not the database: summaries are display text and are
 * never stored with an item or looked at by a scorer.
 */
const fs = require('fs');
const path = require('path');

const VERSION = 1;
const DEFAULT_MAX_ENTRIES = 600;
const DEFAULT_TTL_MS = 30 * 24 * 3600 * 1000;

/**
 * @param {{file:string, now?:Function, maxEntries?:number, ttlMs?:number, log?:Function}} options
 */
function createCache(options) {
  const file = options.file;
  const now = options.now || Date.now;
  const maxEntries = options.maxEntries || DEFAULT_MAX_ENTRIES;
  const ttlMs = options.ttlMs || DEFAULT_TTL_MS;
  const log = options.log || function (m) { console.error(m); };
  let map = null;          // key -> { value, at, used }
  let warned = false;

  function load() {
    if (map) return;
    map = new Map();
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (parsed && parsed.version === VERSION && parsed.entries && typeof parsed.entries === 'object') {
        Object.keys(parsed.entries).forEach(function (k) {
          const e = parsed.entries[k];
          if (e && typeof e.at === 'number' && typeof e.used === 'number' && e.value !== undefined) map.set(k, e);
        });
      }
    } catch (err) { /* missing or damaged: start empty */ }
  }

  function prune() {
    const t = now();
    map.forEach(function (e, k) { if (t - e.at > ttlMs) map.delete(k); });
    if (map.size <= maxEntries) return;
    Array.from(map.entries()).sort(function (a, b) { return a[1].used - b[1].used; })
      .slice(0, map.size - maxEntries).forEach(function (pair) { map.delete(pair[0]); });
  }

  function save() {
    const tmp = file + '.' + process.pid + '.tmp';
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const entries = {};
      map.forEach(function (e, k) { entries[k] = e; });
      fs.writeFileSync(tmp, JSON.stringify({ version: VERSION, entries: entries }), 'utf8');
      fs.renameSync(tmp, file);
    } catch (err) {
      try { fs.rmSync(tmp, { force: true }); } catch (e) { /* nothing to clean */ }
      if (!warned) { warned = true; log('[nutshell] the summary cache could not be written (' + (err && err.code || 'error') + '); continuing without saving'); }
    }
  }

  return {
    /** The stored value (a copy), or undefined when there is none or it has expired. */
    get: function (key) {
      load();
      const e = map.get(key);
      if (!e) return undefined;
      if (now() - e.at > ttlMs) { map.delete(key); return undefined; }
      e.used = now();
      return JSON.parse(JSON.stringify(e.value));
    },
    /** Store a JSON-serialisable value and write the file. */
    set: function (key, value) {
      load();
      const t = now();
      map.set(key, { value: JSON.parse(JSON.stringify(value)), at: t, used: t });
      prune();
      save();
    },
    size: function () { load(); return map.size; },
    file: file
  };
}

module.exports = { createCache, DEFAULT_MAX_ENTRIES, DEFAULT_TTL_MS };
