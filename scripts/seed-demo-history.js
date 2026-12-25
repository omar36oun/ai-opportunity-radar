'use strict';
/**
 * Builds a DEMO copy of a data folder, for documentation screenshots only.
 *
 *   node scripts/seed-demo-history.js <source-data-dir> <new-demo-data-dir>
 *
 * Why it exists: the radar draws a growth chart only when an item has at least two daily readings, and the
 * "what's new" strip needs a previous refresh to compare with. A freshly collected database has neither,
 * so screenshots of it would show empty charts and zero changes. This script copies a database that was
 * collected for real (press "Update all" in a throw-away data folder first) and adds, to that COPY:
 *
 *   - SYNTHETIC history: for about a third of the items that have a main metric, 5-10 invented earlier
 *     daily readings (rising fast, steady, rising slowly or spiky); some series miss one day on purpose,
 *     so the chart shows its gap instead of bridging it;
 *   - a SYNTHETIC baseline "from yesterday" (some items absent, some with a weaker evidence status or score),
 *     so the "what's new" strip has something to count.
 *
 * Safety rules
 *   - The source folder is only read. The output folder must be a different folder and must not already
 *     contain a database (nothing is ever overwritten).
 *   - Never point the app at the result for real research: the history is invented. Any picture taken
 *     from it must be described as "live data with synthetic history".
 *
 * Typical use (see docs/DEVELOPMENT.md, "Regenerating screenshots"):
 *   RADAR_DATA_DIR=/tmp/radar-real PORT=5090 npm start      # then press "Update all" once, stop the server
 *   node scripts/seed-demo-history.js /tmp/radar-real /tmp/radar-demo
 *   RADAR_DATA_DIR=/tmp/radar-demo PORT=5091 npm start
 *   node scripts/capture-screenshots.js --base http://127.0.0.1:5091
 */
const fs = require('fs');
const path = require('path');
const { snapshotOf } = require('../src/radar/api');

const DB_NAME = 'hunter-db.json';
const DAY = 86400000;
const dayKey = (ms) => new Date(ms).toISOString().slice(0, 10);

// The main metric of each kind of item: the one a growth chart is drawn from.
const PRIMARY_METRIC = {
  repo: 'github.stars',
  model: 'huggingface.likes',
  space: 'huggingface.likes',
  package: 'npm.weeklyDownloads',
  'pain-point': 'hacker-news.points',
  story: 'hacker-news.points'
};

/** Value of one invented earlier reading. Four deterministic shapes, chosen by the item's position. */
function inventedValue(shape, latest, daysBack, totalDays) {
  const progress = (totalDays - daysBack + 1) / (totalDays + 1); // 0 (oldest) .. 1 (just before today)
  if (shape === 0) return latest * (0.15 + 0.8 * progress * progress);         // rising fast
  if (shape === 1) return latest * (0.96 + 0.05 * Math.sin(daysBack));         // steady
  if (shape === 2) return latest * (0.6 + 0.4 * progress);                     // rising slowly
  return latest * (0.5 + 0.45 * Math.abs(Math.sin(daysBack * 1.7)));           // spiky
}

/** Adds synthetic earlier readings to roughly a third of the items. Returns how many were changed. */
function addSyntheticHistory(opportunities, now) {
  let changed = 0;
  opportunities.forEach((entity, index) => {
    const metric = PRIMARY_METRIC[entity.kind];
    if (!metric || !Array.isArray(entity.trail) || !entity.trail.length) return;
    const latest = entity.trail[entity.trail.length - 1];
    const value = latest.m && latest.m[metric];
    if (typeof value !== 'number' || index % 3 !== 0) return;

    const days = 5 + (index % 6);       // 5 to 10 earlier days
    const shape = index % 4;
    const earlier = [];
    for (let back = days; back >= 1; back--) {
      const reading = Math.max(0, Math.round(inventedValue(shape, value, back, days)));
      earlier.push({ day: dayKey(now - back * DAY), m: Object.assign({}, latest.m, { [metric]: reading }) });
    }
    if (index % 9 === 0 && earlier.length > 5) earlier.splice(3, 1);   // one missing day: the chart must break, not bridge
    entity.trail = earlier.concat(entity.trail.filter((point) => point.day !== earlier[earlier.length - 1].day));
    changed++;
  });
  return changed;
}

/** A baseline "taken yesterday": some items did not exist yet, some had weaker evidence or a lower score. */
function makeBaseline(opportunities, now) {
  const snapshot = snapshotOf(opportunities, now);
  const entries = {};
  Object.keys(snapshot).forEach((id, index) => {
    if (index % 11 === 0) return;                                   // absent then: counted as new
    const entry = Object.assign({}, snapshot[id]);
    if (index % 7 === 0) entry.s = 'insufficient_evidence';         // evidence has improved since
    else if (index % 13 === 0 && entry.s === 'early_signal') entry.s = 'corroborated';   // evidence has weakened since
    if (typeof entry.v === 'number' && index % 5 === 0) entry.v = Math.max(0, entry.v - 9);   // the score moved
    entries[id] = entry;
  });
  return { at: new Date(now - DAY).toISOString(), entries: entries };
}

function main() {
  const [sourceDir, outDir] = process.argv.slice(2);
  if (!sourceDir || !outDir) {
    console.error('Usage: node scripts/seed-demo-history.js <source-data-dir> <new-demo-data-dir>');
    process.exit(2);
  }
  const sourceFile = path.join(path.resolve(sourceDir), DB_NAME);
  const outFile = path.join(path.resolve(outDir), DB_NAME);
  if (sourceFile === outFile) throw new Error('The output folder must differ from the source folder.');
  if (fs.existsSync(outFile)) throw new Error('Refusing to overwrite an existing database: ' + outFile);
  if (!fs.existsSync(sourceFile)) throw new Error('No ' + DB_NAME + ' in ' + sourceDir + '. Collect real data there first.');

  const db = JSON.parse(fs.readFileSync(sourceFile, 'utf8'));
  if (!Array.isArray(db.opportunities)) throw new Error('The source database has no radar items (no "opportunities" list). Press "Update all" in it first.');
  const now = Date.now();
  const withHistory = addSyntheticHistory(db.opportunities, now);

  db.settings = db.settings || {};
  db.settings.baseline = makeBaseline(db.opportunities, now);
  // Pretend the previous refresh happened a couple of hours ago so the next one would rotate the baseline.
  if (db.settings.lastRefresh) db.settings.lastRefresh.at = new Date(now - 2 * 3600000).toISOString();

  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(db));
  console.log('Wrote ' + outFile);
  console.log('  items: ' + db.opportunities.length + ', with synthetic history: ' + withHistory + ', baseline entries: ' + Object.keys(db.settings.baseline.entries).length);
  console.log('  Remember: pictures taken from this copy show live data with SYNTHETIC history.');
}

try {
  main();
} catch (error) {
  console.error('Seeding failed:', error.message);
  process.exit(1);
}
