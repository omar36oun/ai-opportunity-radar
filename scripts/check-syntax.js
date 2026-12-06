'use strict';
// Dependency-free "lint": syntax-check every JavaScript file in the project.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SKIP = new Set(['node_modules', '.git', 'data', 'screenshots']);

function walk(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach(function (e) {
    if (SKIP.has(e.name)) return;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else if (e.name.endsWith('.js')) out.push(full);
  });
  return out;
}

const files = walk(ROOT, []);
let failed = 0;
files.forEach(function (f) {
  const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
  if (r.status !== 0) { failed++; console.error(r.stderr); }
});
console.log('Checked ' + files.length + ' files, ' + failed + ' with syntax errors.');
process.exit(failed ? 1 : 0);
