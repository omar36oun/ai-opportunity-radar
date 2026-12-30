'use strict';
/**
 * Optional: install the local English -> Arabic translator ("npm run setup:translator").
 *
 * The radar works without it. With it, Arabic summaries are the English summary translated by quickmt-en-ar, a
 * 185M-parameter model made only for English -> Arabic (about 360 MB, CC-BY-4.0, https://huggingface.co/quickmt/quickmt-en-ar).
 *
 * What this does, in order (nothing else, and nothing outside the install folder):
 *   1. finds Python 3.9+ on this computer;
 *   2. makes a private virtual environment in the install folder and installs two pinned packages from PyPI
 *      (ctranslate2, sentencepiece);
 *   3. downloads the model files from Hugging Face at a pinned revision and checks their SHA-256 / size
 *      (or copies them from --model-from <folder> when you already have them);
 *   4. writes INSTALLED.json (versions, hashes, licence) so the radar knows the install is complete.
 *
 * The install folder is RADAR_TRANSLATOR_DIR, or %LOCALAPPDATA%\AIOpportunityRadar\translator on Windows,
 * or ~/.local/share/ai-opportunity-radar/translator elsewhere. Remove that folder to uninstall.
 * Usage: node scripts/setup-translator.js [--model-from <folder>] [--dry-run]
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { defaultDir, locations } = require('../src/local-model/translator');

const REVISION = '37f2b37486c29b457971295d7711b5ac1869775d';
const BASE = 'https://huggingface.co/quickmt/quickmt-en-ar/resolve/' + REVISION + '/';
const FILES = [
  { name: 'model.bin', size: 360843109, sha256: '2b053bf9e989a3685f902eafac1d8128f8fcf833b90fdd142254f08bd73ca5af' },
  { name: 'src.spm.model', size: 589684, sha256: 'acf054421b5ed52bd6aee14564fb8595b9a6b492df669e971d43fba9edb33c16' },
  { name: 'tgt.spm.model', size: 642429, sha256: 'c7b8bf117088a901628696f60ddd15e047057ccbdcf9b0996ca19e2779a234c7' },
  { name: 'source_vocabulary.json', size: 339573 },
  { name: 'target_vocabulary.json', size: 731023 },
  { name: 'config.json', size: 223 }
];
const PACKAGES = ['ctranslate2==4.9.5', 'sentencepiece==0.2.3'];

function say(m) { process.stdout.write(m + '\n'); }
function die(m) { process.stderr.write('\nSetup stopped: ' + m + '\n'); process.exit(1); }

function findPython() {
  const tries = process.platform === 'win32' ? [['py', ['-3']], ['python', []], ['python3', []]] : [['python3', []], ['python', []]];
  for (const [exe, pre] of tries) {
    const r = spawnSync(exe, pre.concat(['-c', 'import sys;print(sys.version_info[0]*100+sys.version_info[1])']), { encoding: 'utf8' });
    if (r.status === 0 && Number(String(r.stdout).trim()) >= 309) return { exe: exe, pre: pre };
  }
  return null;
}

function sha256(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }

function verify(file, spec) {
  if (!fs.existsSync(file) || fs.statSync(file).size !== spec.size) return false;
  return spec.sha256 ? sha256(file) === spec.sha256 : true;
}

async function download(spec, dest) {
  const res = await fetch(BASE + spec.name);
  if (!res.ok) die('could not download ' + spec.name + ' (HTTP ' + res.status + ').');
  const tmp = dest + '.part';
  fs.writeFileSync(tmp, Buffer.from(await res.arrayBuffer()));
  fs.renameSync(tmp, dest);
}

async function main() {
  const args = process.argv.slice(2);
  const from = args.includes('--model-from') ? args[args.indexOf('--model-from') + 1] : null;
  const dry = args.includes('--dry-run');
  const where = locations(defaultDir(process.env));
  say('Install folder: ' + where.dir);
  const py = findPython();
  if (!py) die('Python 3.9 or newer was not found. Install it from python.org, then run this again.');
  say('Python found: ' + py.exe);
  if (dry) { say('Dry run: nothing was changed.'); return; }

  fs.mkdirSync(where.model, { recursive: true });
  const venv = path.join(where.dir, 'venv');
  if (!fs.existsSync(where.python)) {
    say('Creating a private Python environment ...');
    const r = spawnSync(py.exe, py.pre.concat(['-m', 'venv', venv]), { stdio: 'inherit' });
    if (r.status !== 0) die('could not create the Python environment.');
  }
  say('Installing ' + PACKAGES.join(', ') + ' (about 40 MB) ...');
  const pip = spawnSync(where.python, ['-I', '-m', 'pip', 'install', '--disable-pip-version-check', '--only-binary=:all:'].concat(PACKAGES), { stdio: 'inherit' });
  if (pip.status !== 0) die('pip could not install the packages.');

  for (const spec of FILES) {
    const dest = path.join(where.model, spec.name);
    if (verify(dest, spec)) { say('  ok       ' + spec.name); continue; }
    if (from && fs.existsSync(path.join(from, spec.name))) {
      fs.copyFileSync(path.join(from, spec.name), dest);
      say('  copied   ' + spec.name);
    } else {
      say('  download ' + spec.name + ' (' + Math.round(spec.size / 1048576) + ' MB) ...');
      await download(spec, dest);
    }
    if (!verify(dest, spec)) { fs.rmSync(dest, { force: true }); die(spec.name + ' does not match its expected size or SHA-256.'); }
  }

  const versions = spawnSync(where.python, ['-I', '-c', 'import ctranslate2,sentencepiece;print(ctranslate2.__version__, sentencepiece.__version__)'], { encoding: 'utf8' });
  if (versions.status !== 0) die('the installed packages cannot be loaded.');
  fs.writeFileSync(where.marker, JSON.stringify({
    model: 'quickmt/quickmt-en-ar', revision: REVISION, license: 'CC-BY-4.0',
    attribution: 'quickmt-en-ar by the quickmt authors, https://huggingface.co/quickmt/quickmt-en-ar, licensed CC-BY-4.0',
    packages: PACKAGES, runtime: String(versions.stdout).trim(), installedAt: new Date().toISOString()
  }, null, 2) + '\n');
  say('\nDone. The radar will start the translator by itself when an Arabic summary needs it,');
  say('and stop it after 15 idle minutes. To switch it off: set RADAR_TRANSLATOR=off.');
  say('Model: quickmt-en-ar (CC-BY-4.0), https://huggingface.co/quickmt/quickmt-en-ar');
}

main().catch(function (e) { die(e && e.message ? e.message : String(e)); });
