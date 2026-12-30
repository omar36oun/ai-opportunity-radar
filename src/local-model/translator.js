'use strict';
/**
 * The optional English -> Arabic translator (quickmt-en-ar, a 185M-parameter CTranslate2 model).
 *
 * Why it exists: a 3B general model (Qwen 2.5) wrote Arabic that was often fused with English words or simply wrong,
 * while a small model built only for translation gave fluent, faithful Arabic in under a second. See docs/ARABIC.md
 * for the measured comparison.
 *
 * Like the Ollama launcher, this is one of the few places that start a program, and it is handed to the
 * "In a nutshell" feature by app.js. Rules:
 *   - it is OPTIONAL and installed only by the owner with `npm run setup:translator`; nothing is downloaded here;
 *   - it needs the folder that script creates (a Python environment, the model, INSTALLED.json); without it,
 *     available() is false and the feature behaves as before;
 *   - it runs tools/translator/server.py on 127.0.0.1 with a random port, one request at a time, and stops it after
 *     15 idle minutes or when the radar exits; only the process it started is ever stopped.
 */
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const MODEL_NAME = 'quickmt-en-ar';
const IDLE_STOP_MS = 15 * 60 * 1000;
const START_TIMEOUT_MS = 60 * 1000;
const REQUEST_TIMEOUT_MS = 30 * 1000;
const SERVER = path.join(__dirname, '..', '..', 'tools', 'translator', 'server.py');

/** Where the translator is installed: RADAR_TRANSLATOR_DIR, else a per-user folder outside the project and its data. */
function defaultDir(env) {
  if (env.RADAR_TRANSLATOR_DIR) return String(env.RADAR_TRANSLATOR_DIR);
  if (process.platform === 'win32' && env.LOCALAPPDATA) return path.join(env.LOCALAPPDATA, 'AIOpportunityRadar', 'translator');
  return path.join(env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'ai-opportunity-radar', 'translator');
}

function locations(dir) {
  const win = process.platform === 'win32';
  return {
    dir: dir,
    python: win ? path.join(dir, 'venv', 'Scripts', 'python.exe') : path.join(dir, 'venv', 'bin', 'python'),
    model: path.join(dir, 'model'),
    weights: path.join(dir, 'model', 'model.bin'),
    marker: path.join(dir, 'INSTALLED.json')
  };
}

/**
 * @param {{env?:object, spawn?:Function, spawnSync?:Function, exists?:Function, fetch?:Function, command?:{exe:string,args:string[]}}} [options]
 *   all replaceable in tests; `command` replaces the Python program with another one that prints "READY <port>"
 */
function createTranslator(options) {
  const opts = options || {};
  const env = opts.env || process.env;
  const doSpawn = opts.spawn || spawn;
  const doSpawnSync = opts.spawnSync || spawnSync;
  const exists = opts.exists || function (p) { return fs.existsSync(p); };
  const doFetch = opts.fetch || fetch;
  const mode = /^(off|0|false|no)$/i.test(String(env.RADAR_TRANSLATOR || '').trim()) ? 'off' : 'auto';
  const where = locations(defaultDir(env));

  let proc = null;
  let port = null;
  let starting = null;
  let idleTimer = null;
  let chain = Promise.resolve();   // one request at a time

  function available() {
    if (mode === 'off') return false;
    if (opts.command) return true;
    try { return exists(where.python) && exists(where.weights) && exists(SERVER); } catch (e) { return false; }
  }

  function stop() {
    if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
    const p = proc;
    proc = null; port = null; starting = null;
    if (!p || !p.pid) return;
    try {
      if (process.platform === 'win32') doSpawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      else process.kill(p.pid, 'SIGTERM');
    } catch (e) { /* already gone */ }
  }

  function touchIdle() {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(stop, IDLE_STOP_MS);
    if (idleTimer.unref) idleTimer.unref();
  }

  /** Start the server and wait for its "READY <port>" line. */
  function start() {
    if (proc && port) return Promise.resolve(port);
    if (starting) return starting;
    starting = new Promise(function (resolve, reject) {
      const exe = opts.command ? opts.command.exe : where.python;
      const args = opts.command ? opts.command.args : ['-I', SERVER, '--model', where.model, '--port', '0'];
      let child;
      try {
        child = doSpawn(exe, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], env: Object.assign({}, env, { OMP_NUM_THREADS: '4' }) });
      } catch (e) { reject(new Error('translator-unavailable')); return; }
      proc = child;
      let buf = '';
      let settled = false;
      const done = function (err, p) { if (settled) return; settled = true; clearTimeout(timer); if (err) { stop(); reject(err); } else resolve(p); };
      const timer = setTimeout(function () { done(new Error('translator-timeout')); }, START_TIMEOUT_MS);
      if (timer.unref) timer.unref();
      child.stdout.on('data', function (d) {
        buf += d.toString('utf8');
        const m = /READY (\d+)/.exec(buf);
        if (m) { port = Number(m[1]); done(null, port); }
      });
      child.on('error', function () { done(new Error('translator-unavailable')); });
      child.on('exit', function () { if (proc === child) { proc = null; port = null; starting = null; } done(new Error('translator-unavailable')); });
    });
    starting.catch(function () { starting = null; });
    return starting;
  }

  /**
   * Translate one English text. Never throws.
   * @returns {Promise<{ok:true, text:string, seconds:number}|{ok:false, reason:'translator-unavailable'|'translator-timeout'|'translator-error'|'aborted'}>}
   */
  function translate(text, signal) {
    const run = chain.then(async function () {
      if (signal && signal.aborted) return { ok: false, reason: 'aborted' };
      if (!available()) return { ok: false, reason: 'translator-unavailable' };
      try {
        const p = await start();
        const ctl = new AbortController();
        const timer = setTimeout(function () { ctl.abort(); }, REQUEST_TIMEOUT_MS);
        const onAbort = function () { ctl.abort(); };
        if (signal) signal.addEventListener('abort', onAbort, { once: true });
        try {
          const res = await doFetch('http://127.0.0.1:' + p + '/translate', {
            method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: String(text) }), signal: ctl.signal
          });
          if (!res.ok) return { ok: false, reason: 'translator-error' };
          const body = await res.json();
          if (!body || typeof body.text !== 'string') return { ok: false, reason: 'translator-error' };
          touchIdle();
          return { ok: true, text: body.text, seconds: Number(body.seconds) || 0 };
        } finally {
          clearTimeout(timer);
          if (signal) signal.removeEventListener('abort', onAbort);
        }
      } catch (err) {
        if (signal && signal.aborted) return { ok: false, reason: 'aborted' };
        if (err && err.name === 'AbortError') { stop(); return { ok: false, reason: 'translator-timeout' }; }
        return { ok: false, reason: err && err.message === 'translator-timeout' ? 'translator-timeout' : 'translator-unavailable' };
      }
    });
    chain = run.catch(function () { /* keep the chain alive */ });
    return run;
  }

  function status() {
    return { available: available(), mode: mode, model: MODEL_NAME, running: Boolean(proc && port), dir: where.dir };
  }

  return { available: available, translate: translate, stop: stop, status: status, name: MODEL_NAME };
}

module.exports = { createTranslator, defaultDir, locations, MODEL_NAME };
