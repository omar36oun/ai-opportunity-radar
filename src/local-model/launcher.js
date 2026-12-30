'use strict';
/**
 * Starts and stops the local model program (Ollama) on this computer.
 *
 * This is the only place in the radar that launches a program. It is handed to the "In a nutshell" feature by
 * app.js, so the feature itself never touches child processes. Rules:
 *   - it only starts an Ollama that is INSTALLED (OLLAMA_EXE, the usual install folders, or PATH); nothing is downloaded;
 *   - it starts one hidden "ollama serve" with one model loaded at a time, one request at a time, unloaded after
 *     ten idle minutes, which is gentle on a laptop with 16 GB;
 *   - it remembers the process id of what it started and stops only that process (never one it did not start).
 */
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

/** The Ollama program: OLLAMA_EXE, the usual install places, then PATH. Null when there is none. */
function findOllamaExe(env, exists) {
  const win = process.platform === 'win32';
  const names = win ? ['ollama.exe'] : ['ollama'];
  const candidates = [];
  if (env.OLLAMA_EXE) candidates.push(String(env.OLLAMA_EXE));
  if (win) {
    if (env.LOCALAPPDATA) candidates.push(path.join(env.LOCALAPPDATA, 'Programs', 'Ollama', 'ollama.exe'));
    if (env.ProgramFiles) candidates.push(path.join(env.ProgramFiles, 'Ollama', 'ollama.exe'));
  } else {
    candidates.push('/usr/local/bin/ollama', '/usr/bin/ollama', '/opt/homebrew/bin/ollama');
  }
  String(env.PATH || env.Path || '').split(path.delimiter).filter(Boolean).forEach(function (dir) {
    names.forEach(function (n) { candidates.push(path.join(dir, n)); });
  });
  return candidates.find(function (c) { try { return exists(c); } catch (e) { return false; } }) || null;
}

/**
 * @param {{env?:object, spawn?:Function, spawnSync?:Function, exists?:Function}} [options]  all replaceable in tests
 * @returns {{find:()=>(string|null), launch:()=>{pid:number, proc:object}, kill:(pid:number)=>void}}
 */
function createLauncher(options) {
  const opts = options || {};
  const env = opts.env || process.env;
  const doSpawn = opts.spawn || spawn;
  const doSpawnSync = opts.spawnSync || spawnSync;
  const exists = opts.exists || function (p) { return fs.existsSync(p); };

  function find() { return findOllamaExe(env, exists); }

  /** Start "ollama serve", hidden and detached. Throws when there is no program or it cannot start. */
  function launch() {
    const exe = find();
    if (!exe) { const e = new Error('Ollama is not installed'); e.code = 'not-installed'; throw e; }
    const proc = doSpawn(exe, ['serve'], {
      detached: true, windowsHide: true, stdio: 'ignore',
      env: Object.assign({}, env, { OLLAMA_MAX_LOADED_MODELS: '1', OLLAMA_NUM_PARALLEL: '1', OLLAMA_KEEP_ALIVE: '10m' })
    });
    if (proc && typeof proc.unref === 'function') proc.unref();
    return { pid: proc && proc.pid, proc: proc };
  }

  /** Stop one process (and its children) that this launcher started. */
  function kill(pid) {
    if (!pid) return;
    try {
      if (process.platform === 'win32') doSpawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      else process.kill(pid, 'SIGTERM');
    } catch (e) { /* already gone */ }
  }

  return { find: find, launch: launch, kill: kill };
}

module.exports = { createLauncher, findOllamaExe };
