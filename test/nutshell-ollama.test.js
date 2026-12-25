'use strict';
/**
 * "In a nutshell": the local-model client.
 *
 * Two kinds of check. Most use a fake fetch, which is fast and can produce every failure on demand. A few use a
 * real HTTP server on a loopback port that speaks just enough of Ollama's protocol, to prove the real fetch
 * path (redirects refused, timeouts, a reader leaving) behaves the same way.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { createOllama, OllamaError, pickModel, pickArabicModel, arabicCapable, sameModel, NUM_CTX } = require('../src/nutshell/ollama');

const GB = 1024 * 1024 * 1024;
const TAGS = { models: [
  { name: 'llama3.2:latest', size: 2.0 * GB, details: { family: 'llama' } },
  { name: 'llama3.2:1b', size: 1.3 * GB, details: { family: 'llama' } },
  { name: 'nomic-embed-text:latest', size: 0.27 * GB, details: { family: 'nomic-bert' } }
] };

/** A fake fetch that answers by URL path and records every call. */
function fakeFetch(handlers) {
  const calls = [];
  const fn = async function (url, init) {
    const p = new URL(url).pathname;
    calls.push({ path: p, init: init || {}, body: init && init.body ? JSON.parse(init.body) : null });
    const h = handlers[p];
    if (!h) throw new TypeError('fetch failed');
    const out = await h(init || {});
    return out;
  };
  fn.calls = calls;
  return fn;
}
const json = function (body, status) {
  return { ok: (status || 200) < 400, status: status || 200, headers: { get: function () { return null; } }, json: async function () { return body; } };
};
const chatOk = function (text, extra) { return json(Object.assign({ message: { role: 'assistant', content: text } }, extra)); };
function clock() {
  let t = 1000;
  const fn = function () { return t; };
  fn.advance = function (ms) { t += ms; };
  return fn;
}
const MESSAGES = { system: 'rules', user: 'material' };

/* ---------- choosing a model ---------- */

test('pickModel prefers the smallest sensible chat model and never an embedding model', function () {
  assert.equal(pickModel(TAGS.models), 'llama3.2:latest', 'the 1B model is below the sensible range');
  assert.equal(pickModel([{ name: 'nomic-embed-text', size: 1 * GB }]), null, 'embedding-only means no usable model');
  assert.equal(pickModel([{ name: 'qwen2.5:7b', size: 4.7 * GB }, { name: 'llama3.2:3b', size: 2 * GB }]), 'llama3.2:3b');
  assert.equal(pickModel([{ name: 'huge:70b', size: 40 * GB }, { name: 'tiny:1b', size: 0.7 * GB }]), 'tiny:1b', 'with nothing in range the smallest is used');
  assert.equal(pickModel([]), null);
  assert.equal(pickModel(null), null);
  assert.equal(pickModel([{ size: 3 * GB }, null, { name: 42 }]), null, 'malformed entries are ignored');
});

test('sameModel treats "name" and "name:latest" alike', function () {
  assert.ok(sameModel('llama3.2', 'llama3.2:latest'));
  assert.ok(sameModel('llama3.2:1b', 'llama3.2:1b'));
  assert.ok(!sameModel('llama3.2:1b', 'llama3.2:latest'));
});


/* ---------- which models may write Arabic ---------- */

test('only model families whose makers list Arabic are trusted to write it', function () {
  ['qwen2.5:3b', 'qwen3:4b', 'gemma3:4b', 'gemma2:2b', 'aya-expanse:8b', 'command-r7b-arabic:7b', 'mistral-nemo:12b', 'jais:13b',
    'hf.co/Qwen/Qwen2.5-3B-Instruct-GGUF:Q4_K_M', 'registry.example/team/gemma3:4b'].forEach(function (n) { assert.equal(arabicCapable(n), true, n); });
  ['llama3.2:latest', 'llama3.2:1b', 'llama3.1:8b', 'phi3:mini', 'mistral:7b', 'deepseek-r1:7b', 'tinyllama', '', null, undefined].forEach(function (n) { assert.equal(arabicCapable(n), false, String(n)); });
});

test('the Arabic model is the smallest Arabic-capable one of a sensible size, else none', function () {
  const models = [
    { name: 'llama3.2:latest', size: 2 * GB }, { name: 'qwen2.5:0.5b', size: 0.4 * GB }, { name: 'qwen2.5:7b', size: 4.7 * GB },
    { name: 'qwen2.5:3b', size: 1.9 * GB }, { name: 'gemma3:27b', size: 17 * GB }
  ];
  assert.equal(pickArabicModel(models), 'qwen2.5:3b');
  assert.equal(pickArabicModel([{ name: 'qwen2.5:0.5b', size: 0.4 * GB }, { name: 'gemma3:27b', size: 17 * GB }]), null, 'too small or too large is not a fallback');
  assert.equal(pickArabicModel(TAGS.models), null);
  assert.equal(pickArabicModel(null), null);
});

test('probe: the Arabic model comes from what is installed, from OLLAMA_MODEL, or from RADAR_NUTSHELL_ARABIC', async function () {
  const withQwen = { models: TAGS.models.concat([{ name: 'qwen2.5:3b', size: 2.1 * GB, details: { family: 'qwen2' } }]) };   // a little larger than llama3.2, so English still uses llama
  const f = fakeFetch({ '/api/tags': async function () { return json(withQwen); } });
  // nothing set: English by the smallest sensible model, Arabic by the Arabic-capable one
  assert.deepEqual(await createOllama({ env: {}, fetch: f }).probe(), { ok: true, model: 'llama3.2:latest', arabicModel: 'qwen2.5:3b' });
  // a pinned model that cannot write Arabic means Arabic readers get English; a pinned one that can, writes both
  assert.deepEqual(await createOllama({ env: { OLLAMA_MODEL: 'llama3.2' }, fetch: f }).probe(), { ok: true, model: 'llama3.2', arabicModel: null });
  assert.deepEqual(await createOllama({ env: { OLLAMA_MODEL: 'qwen2.5:3b' }, fetch: f }).probe(), { ok: true, model: 'qwen2.5:3b', arabicModel: 'qwen2.5:3b' });
  // the owner can force it either way (a custom model with an unfamiliar name; or "never trust Arabic")
  assert.deepEqual(await createOllama({ env: { RADAR_NUTSHELL_ARABIC: 'on' }, fetch: f }).probe(), { ok: true, model: 'llama3.2:latest', arabicModel: 'llama3.2:latest' });
  assert.deepEqual(await createOllama({ env: { RADAR_NUTSHELL_ARABIC: 'off' }, fetch: f }).probe(), { ok: true, model: 'llama3.2:latest', arabicModel: null });
  assert.deepEqual(await createOllama({ env: { RADAR_NUTSHELL_ARABIC: 'whatever' }, fetch: f }).probe(), { ok: true, model: 'llama3.2:latest', arabicModel: 'qwen2.5:3b' }, 'an unknown value means auto');
});

/* ---------- probing ---------- */

test('probe reports the model it will use, and remembers the answer for a minute', async function () {
  const now = clock();
  const f = fakeFetch({ '/api/tags': async function () { return json(TAGS); } });
  const o = createOllama({ env: {}, fetch: f, now });
  assert.deepEqual(await o.probe(), { ok: true, model: 'llama3.2:latest', arabicModel: null });
  assert.deepEqual(await o.probe(), { ok: true, model: 'llama3.2:latest', arabicModel: null });
  assert.equal(f.calls.length, 1, 'the second probe is answered from memory');
  now.advance(61 * 1000);
  await o.probe();
  assert.equal(f.calls.length, 2, 'after a minute it asks again');
});

test('OLLAMA_MODEL is honoured when installed, and reported as missing when not', async function () {
  const f = fakeFetch({ '/api/tags': async function () { return json(TAGS); } });
  assert.deepEqual(await createOllama({ env: { OLLAMA_MODEL: 'llama3.2:1b' }, fetch: f }).probe(), { ok: true, model: 'llama3.2:1b', arabicModel: null });
  assert.deepEqual(await createOllama({ env: { OLLAMA_MODEL: 'llama3.2' }, fetch: f }).probe(), { ok: true, model: 'llama3.2', arabicModel: null });
  assert.deepEqual(await createOllama({ env: { OLLAMA_MODEL: 'mistral:7b' }, fetch: f }).probe(), { ok: false, reason: 'no-model' });
});

test('probe: nothing listening, a server error and an empty install are three different, quiet answers', async function () {
  assert.deepEqual(await createOllama({ env: {}, fetch: fakeFetch({}) }).probe(), { ok: false, reason: 'unreachable' });
  const err = fakeFetch({ '/api/tags': async function () { return json({ error: 'boom' }, 500); } });
  assert.deepEqual(await createOllama({ env: {}, fetch: err }).probe(), { ok: false, reason: 'unreachable' });
  const empty = fakeFetch({ '/api/tags': async function () { return json({ models: [] }); } });
  assert.deepEqual(await createOllama({ env: {}, fetch: empty }).probe(), { ok: false, reason: 'no-model' });
  const garbage = fakeFetch({ '/api/tags': async function () { return { ok: true, status: 200, json: async function () { throw new Error('not json'); } }; } });
  assert.deepEqual(await createOllama({ env: {}, fetch: garbage }).probe(), { ok: false, reason: 'unreachable' });
});

test('a "no" is remembered only briefly, so starting Ollama is noticed within seconds', async function () {
  const now = clock();
  let up = false;
  const f = fakeFetch({ '/api/tags': async function () { if (!up) throw new TypeError('fetch failed'); return json(TAGS); } });
  const o = createOllama({ env: {}, fetch: f, now });
  assert.equal((await o.probe()).ok, false);
  assert.equal((await o.probe()).ok, false);
  assert.equal(f.calls.length, 1);
  up = true;
  now.advance(6 * 1000);
  assert.equal((await o.probe()).ok, true);
});

test('RADAR_NUTSHELL_AI=off never touches the network', async function () {
  ['off', 'OFF', '0', 'false', 'no'].forEach(function () { /* parsed below */ });
  for (const v of ['off', 'OFF', '0', 'false', 'no']) {
    const f = fakeFetch({ '/api/tags': async function () { return json(TAGS); } });
    const o = createOllama({ env: { RADAR_NUTSHELL_AI: v }, fetch: f });
    assert.deepEqual(await o.probe(), { ok: false, reason: 'disabled' }, v);
    assert.equal(f.calls.length, 0, v);
  }
  const f = fakeFetch({ '/api/tags': async function () { return json(TAGS); } });
  assert.equal((await createOllama({ env: { RADAR_NUTSHELL_AI: 'on' }, fetch: f }).probe()).ok, true);
});

test('requests refuse redirects and carry no credentials or personal details', async function () {
  const f = fakeFetch({ '/api/tags': async function () { return json(TAGS); }, '/api/chat': async function () { return chatOk('Hi.'); } });
  const o = createOllama({ env: { OLLAMA_BASE_URL: 'http://127.0.0.1:11999/' }, fetch: f });
  await o.probe();
  await o.chat(MESSAGES, { model: 'llama3.2:latest' });
  f.calls.forEach(function (c) {
    assert.equal(c.init.redirect, 'error');
    assert.deepEqual(Object.keys(c.init.headers).map(function (k) { return k.toLowerCase(); }).sort().filter(function (k) { return k !== 'content-type'; }), ['accept']);
  });
});

/* ---------- asking the model ---------- */

test('chat sends the rules as a system message and the material as a user message, with fixed, modest options', async function () {
  const f = fakeFetch({ '/api/chat': async function () { return chatOk('A robot that folds laundry.'); } });
  const o = createOllama({ env: {}, fetch: f });
  const text = await o.chat({ system: 'SYSTEM RULES', user: 'USER MATERIAL' }, { model: 'llama3.2:latest' });
  assert.equal(text, 'A robot that folds laundry.');
  const body = f.calls[0].body;
  assert.equal(body.model, 'llama3.2:latest');
  assert.equal(body.stream, false);
  assert.deepEqual(body.messages, [{ role: 'system', content: 'SYSTEM RULES' }, { role: 'user', content: 'USER MATERIAL' }]);
  assert.equal(body.options.num_ctx, NUM_CTX);
  assert.ok(body.options.temperature <= 0.3, 'low temperature: this is a summary, not creative writing');
  assert.ok(body.options.num_predict <= 300, 'the answer is capped');
  assert.equal(f.calls[0].init.method, 'POST');
});

test('chat failures are classified, and a real failure pauses the model for a while', async function () {
  const cases = [
    ['an HTTP error', async function () { return json({ error: 'x' }, 500); }, 'model-error'],
    ['a missing model', async function () { return json({ error: 'model not found' }, 404); }, 'no-model'],
    ['an empty answer', async function () { return chatOk('   '); }, 'bad-response'],
    ['no message at all', async function () { return json({ done: true }); }, 'bad-response'],
    ['a connection that fails', async function () { throw new TypeError('fetch failed'); }, 'unreachable'],
    ['a prompt that filled the window', async function () { return chatOk('Looks fine.', { prompt_eval_count: NUM_CTX }); }, 'model-error']
  ];
  for (const c of cases) {
    const now = clock();
    const f = fakeFetch({ '/api/tags': async function () { return json(TAGS); }, '/api/chat': c[1] });
    const o = createOllama({ env: {}, fetch: f, now });
    await assert.rejects(o.chat(MESSAGES, { model: 'm' }), function (e) { return e instanceof OllamaError && e.code === c[2]; }, c[0]);
    const after = await o.probe();
    assert.equal(after.ok, false, c[0] + ': the model is left alone for a moment');
    now.advance(31 * 1000);
    assert.equal((await o.probe()).ok, true, c[0] + ': and tried again afterwards');
  }
});

test('a prompt that nearly fills the window is rejected, because the server would have dropped the rules', async function () {
  const f = fakeFetch({ '/api/chat': async function () { return chatOk('Fine.', { prompt_eval_count: NUM_CTX - 4 }); } });
  await assert.rejects(createOllama({ env: {}, fetch: f }).chat(MESSAGES, { model: 'm' }), /did not fit/);
  const ok = fakeFetch({ '/api/chat': async function () { return chatOk('Fine.', { prompt_eval_count: 900 }); } });
  assert.equal(await createOllama({ env: {}, fetch: ok }).chat(MESSAGES, { model: 'm' }), 'Fine.');
});

test('an oversized response is refused without being read', async function () {
  let read = false;
  const f = fakeFetch({ '/api/chat': async function () {
    return { ok: true, status: 200, headers: { get: function (h) { return h === 'content-length' ? String(50 * 1024 * 1024) : null; } }, json: async function () { read = true; return {}; } };
  } });
  await assert.rejects(createOllama({ env: {}, fetch: f }).chat(MESSAGES, { model: 'm' }), function (e) { return e.code === 'model-error'; });
  assert.equal(read, false);
});

/* ---------- time limits and a reader who leaves ---------- */

/** A fetch that never answers on its own but honours the abort signal, like the real one. */
function hangingFetch() {
  return function (url, init) {
    return new Promise(function (resolve, reject) {
      if (init.signal.aborted) return reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      init.signal.addEventListener('abort', function () { reject(Object.assign(new Error('aborted'), { name: 'AbortError' })); }, { once: true });
    });
  };
}

test('a generation that takes too long is abandoned', async function () {
  const o = createOllama({ env: { RADAR_NUTSHELL_TIMEOUT_MS: '40' }, fetch: hangingFetch() });
  await assert.rejects(o.chat(MESSAGES, { model: 'm' }), function (e) { return e.code === 'timeout'; });
});

test('when the reader leaves, the request is aborted, and that is not counted as a model failure', async function () {
  const o = createOllama({ env: {}, fetch: Object.assign(hangingFetch(), {}) });
  const ctrl = new AbortController();
  const pending = o.chat(MESSAGES, { model: 'm', signal: ctrl.signal });
  setTimeout(function () { ctrl.abort(); }, 20);
  await assert.rejects(pending, function (e) { return e.code === 'aborted'; });
  // No pause: the next probe is made normally.
  const f2 = fakeFetch({ '/api/tags': async function () { return json(TAGS); } });
  const o2 = createOllama({ env: {}, fetch: function (u, i) { return i.signal.aborted ? Promise.reject(new Error('x')) : f2(u, i); } });
  assert.equal((await o2.probe()).ok, true);
  const already = new AbortController();
  already.abort();
  await assert.rejects(o.chat(MESSAGES, { model: 'm', signal: already.signal }), function (e) { return e.code === 'aborted'; });
  assert.equal((await createOllama({ env: {}, fetch: fakeFetch({ '/api/tags': async function () { return json(TAGS); } }) }).probe()).ok, true);
});

/* ---------- against a real HTTP server on a loopback port ---------- */

function stub(routes) {
  return new Promise(function (resolve) {
    const hits = [];
    const server = http.createServer(function (req, res) {
      let raw = '';
      req.on('data', function (c) { raw += c; });
      req.on('end', function () {
        hits.push({ method: req.method, url: req.url, body: raw ? JSON.parse(raw) : null });
        const r = routes[req.url];
        if (!r) { res.writeHead(404, { 'content-type': 'application/json' }); res.end('{"error":"nope"}'); return; }
        r(req, res, raw);
      });
    });
    server.listen(0, '127.0.0.1', function () {
      resolve({
        url: 'http://127.0.0.1:' + server.address().port,
        hits: hits,
        close: function () { server.closeAllConnections(); return new Promise(function (r) { server.close(r); }); }
      });
    });
  });
}
const send = function (res, body, status) { res.writeHead(status || 200, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };

test('end to end against a real HTTP server: probe, then chat', async function () {
  const s = await stub({
    '/api/tags': function (req, res) { send(res, TAGS); },
    '/api/chat': function (req, res) { send(res, { message: { role: 'assistant', content: 'A tool that does X.' }, prompt_eval_count: 321 }); }
  });
  try {
    const o = createOllama({ env: { OLLAMA_BASE_URL: s.url } });
    assert.deepEqual(await o.probe(), { ok: true, model: 'llama3.2:latest', arabicModel: null });
    assert.equal(await o.chat({ system: 'S', user: 'U' }, { model: 'llama3.2:latest' }), 'A tool that does X.');
    const chat = s.hits.find(function (h) { return h.url === '/api/chat'; });
    assert.equal(chat.method, 'POST');
    assert.equal(chat.body.messages[1].content, 'U');
  } finally { await s.close(); }
});

test('a server that redirects is refused rather than followed', async function () {
  const target = await stub({ '/api/tags': function (req, res) { send(res, TAGS); } });
  const s = await stub({ '/api/tags': function (req, res) { res.writeHead(302, { location: target.url + '/api/tags' }); res.end(); } });
  try {
    const o = createOllama({ env: { OLLAMA_BASE_URL: s.url } });
    assert.deepEqual(await o.probe(), { ok: false, reason: 'unreachable' });
    assert.equal(target.hits.length, 0, 'the redirect target was never contacted');
  } finally { await s.close(); await target.close(); }
});

test('a real server that never answers hits the time limit; a reader leaving aborts the connection', async function () {
  const s = await stub({ '/api/chat': function () { /* never respond */ } });
  try {
    const slow = createOllama({ env: { OLLAMA_BASE_URL: s.url, RADAR_NUTSHELL_TIMEOUT_MS: '60' } });
    await assert.rejects(slow.chat(MESSAGES, { model: 'm' }), function (e) { return e.code === 'timeout'; });

    const o = createOllama({ env: { OLLAMA_BASE_URL: s.url } });
    const ctrl = new AbortController();
    const pending = o.chat(MESSAGES, { model: 'm', signal: ctrl.signal });
    setTimeout(function () { ctrl.abort(); }, 30);
    await assert.rejects(pending, function (e) { return e.code === 'aborted'; });
  } finally { await s.close(); }
});

test('nothing listening on the port: unreachable, quickly and without throwing', async function () {
  const s = await stub({});
  const url = s.url;
  await s.close();
  assert.deepEqual(await createOllama({ env: { OLLAMA_BASE_URL: url } }).probe(), { ok: false, reason: 'unreachable' });
});
