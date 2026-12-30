'use strict';
/**
 * The radar starts an INSTALLED Ollama when none answers (and only then), and stops only what it started.
 * Regression for: "the model is not running" with a retry button that did nothing.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createOllama } = require('../src/nutshell/ollama');
const { createLauncher } = require('../src/local-model/launcher');

function rig(options) {
  const o = options || {};
  let clock = 1000000;
  let up = Boolean(o.up);
  const calls = { launch: 0, kill: [], fetch: 0 };
  const launcher = o.launcher === null ? null : {
    find: () => (o.installed === false ? null : 'C:/fake/ollama.exe'),
    launch: () => { calls.launch++; if (o.launchThrows) throw new Error('boom'); if (!o.neverUp) up = true; return { pid: 4242, proc: { on() {} } }; },
    kill: (pid) => calls.kill.push(pid)
  };
  const fetch = async () => {
    calls.fetch++;
    if (!up) throw new Error('ECONNREFUSED');
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ models: [{ name: 'llama3.2:latest', size: 2 * 1024 ** 3 }] }) };
  };
  const ollama = createOllama({ env: Object.assign({ RADAR_NUTSHELL_AUTOSTART: 'on' }, o.env), fetch, now: () => clock, sleep: async (ms) => { clock += ms; }, launcher });
  return { ollama, calls, advance: (ms) => { clock += ms; } };
}

test('nothing answers: the installed Ollama is started once and the probe then succeeds', async () => {
  const r = rig();
  const p = await r.ollama.probe(undefined, { force: true });
  assert.equal(p.ok, true);
  assert.equal(p.model, 'llama3.2:latest');
  assert.equal(r.calls.launch, 1);
  assert.equal(r.ollama.status().startedByRadar, true);
});

test('an Ollama that is already running is never started again or stopped', async () => {
  const r = rig({ up: true });
  assert.equal((await r.ollama.probe()).ok, true);
  assert.equal(r.calls.launch, 0);
  r.ollama.stop();
  assert.deepEqual(r.calls.kill, [], 'nothing it did not start is stopped');
});

test('stop() ends only the copy the radar started, by its process id', async () => {
  const r = rig();
  await r.ollama.probe(undefined, { force: true });
  r.ollama.stop();
  assert.deepEqual(r.calls.kill, [4242]);
  r.ollama.stop();
  assert.deepEqual(r.calls.kill, [4242], 'a second stop does nothing');
});

test('not installed: a clear reason, nothing is launched', async () => {
  const r = rig({ installed: false });
  const p = await r.ollama.probe(undefined, { force: true });
  assert.equal(p.ok, false);
  assert.equal(p.reason, 'unreachable');
  assert.equal(p.detail, 'ollama-not-installed');
  assert.equal(r.calls.launch, 0);
});

test('a program that will not start, or never answers, is reported as a failed start', async () => {
  const a = rig({ launchThrows: true });
  assert.equal((await a.ollama.probe(undefined, { force: true })).detail, 'ollama-start-failed');
  const b = rig({ neverUp: true });
  assert.equal((await b.ollama.probe(undefined, { force: true })).detail, 'ollama-start-failed');
});

test('automatic starts wait a minute between tries; "Try again" does not wait', async () => {
  const r = rig({ neverUp: true });
  await r.ollama.probe();
  assert.equal(r.calls.launch, 1);
  r.advance(10000);
  await r.ollama.probe();
  assert.equal(r.calls.launch, 1, 'too soon for another automatic start');
  await r.ollama.probe(undefined, { force: true });
  assert.equal(r.calls.launch, 1, 'the program it started is still its own; it waits for it again instead of starting a second copy');
});

test('autostart can be switched off, and a remote model address is never started from here', async () => {
  const off = rig({ env: { RADAR_NUTSHELL_AUTOSTART: 'off' } });
  assert.equal((await off.ollama.probe(undefined, { force: true })).ok, false);
  assert.equal(off.calls.launch, 0);
  const remote = rig({ env: { OLLAMA_BASE_URL: 'http://192.168.1.50:11434' } });
  assert.equal((await remote.ollama.probe(undefined, { force: true })).ok, false);
  assert.equal(remote.calls.launch, 0);
});

test('tests and callers with their own environment never start anything unless they ask', async () => {
  const launcher = { find: () => 'x', launch: () => { throw new Error('must not start'); }, kill() {} };
  const o = createOllama({ env: {}, fetch: async () => { throw new Error('down'); }, launcher });
  assert.equal((await o.probe()).ok, false);
});

test('the launcher starts a hidden, one-model "ollama serve" and stops only the pid it is given', () => {
  const seen = { spawn: null, sync: null };
  const l = createLauncher({
    env: { OLLAMA_EXE: 'C:/x/ollama.exe', PATH: '' },
    exists: (p) => p === 'C:/x/ollama.exe',
    spawn: (exe, args, opts) => { seen.spawn = { exe, args, opts }; return { pid: 77, unref() {} }; },
    spawnSync: (cmd, args) => { seen.sync = { cmd, args }; }
  });
  const started = l.launch();
  assert.equal(started.pid, 77);
  assert.deepEqual(seen.spawn.args, ['serve']);
  assert.equal(seen.spawn.opts.windowsHide, true);
  assert.equal(seen.spawn.opts.env.OLLAMA_MAX_LOADED_MODELS, '1');
  l.kill(77);
  if (process.platform === 'win32') assert.deepEqual(seen.sync.args.slice(0, 2), ['/PID', '77']);
  assert.throws(() => createLauncher({ env: { PATH: '' }, exists: () => false }).launch(), (e) => e.code === 'not-installed');
});
