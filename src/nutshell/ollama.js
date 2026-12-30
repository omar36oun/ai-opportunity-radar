'use strict';
/**
 * Access to the local model (Ollama) for the "In a nutshell" summaries.
 *
 * It reads the same two settings the sales-copy generator already uses, so there is one place to configure it:
 *   OLLAMA_BASE_URL  where Ollama listens (default http://127.0.0.1:11434)
 *   OLLAMA_MODEL     which installed model to use (default: picked from what is installed, see pickModel)
 * plus three that belong to this feature only:
 *   RADAR_NUTSHELL_AI=off          never call a model; show the source's own excerpt instead
 *   RADAR_NUTSHELL_TIMEOUT_MS=n    give up on one summary after n milliseconds (default 120000)
 *   RADAR_NUTSHELL_ARABIC=auto|on|off   write Arabic summaries only with a model family known to write Arabic (auto, the
 *                                  default), with any model (on), or never (off: Arabic readers get the English summary)
 *
 *   RADAR_NUTSHELL_AUTOSTART=off   do not start Ollama when it is not running (default: start it, see below)
 *   OLLAMA_EXE=path                the Ollama program to start (default: found in the usual install places and on PATH)
 *
 * Nothing is ever downloaded or installed here. If Ollama is not running, the radar starts the INSTALLED program
 * (through the launcher app.js hands in: src/local-model/launcher.js; this file starts no process itself) and stops it
 * again after 15 idle minutes, but only a copy it started itself, by its own process id: an Ollama that something
 * else started is never touched.
 * If Ollama is missing, or has no model, the answer is a short reason ('unreachable', 'no-model', 'disabled') and
 * the caller falls back to the source's own excerpt.
 *
 * The request goes through plain fetch, not the SSRF-safe client: that client refuses loopback addresses on
 * purpose, and the local model IS a loopback address. The address comes from this machine's environment,
 * never from a request, and redirects are refused.
 */

const PROBE_TIMEOUT_MS = 2500;
const START_WAIT_MS = 20 * 1000;     // how long to wait for a freshly started Ollama to answer
const START_RETRY_MS = 60 * 1000;    // an automatic start is not tried again within this time (a manual retry always is)
const IDLE_STOP_MS = 15 * 60 * 1000; // a copy the radar started is stopped after this long without a request
const GOOD_FOR_MS = 60 * 1000;       // how long "it works" is remembered
const BAD_FOR_MS = 5 * 1000;         // how long "it is not there" is remembered (short: starting Ollama is noticed quickly)
const COOLDOWN_MS = 30 * 1000;       // after a failed generation, go straight to the excerpt for a while
const DEFAULT_GENERATE_TIMEOUT_MS = 120 * 1000;   // a CPU-only machine needs a while, the first time most of all
const NUM_CTX = 3072;                // the model's window: the rules, the source text and the answer must all fit
const MAX_BODY_BYTES = 1024 * 1024;  // nothing this feature asks for comes back bigger than this
const EMBEDDING = /embed|\bbge\b|bge-|minilm|nomic|\be5\b|e5-|gte-|rerank/i;
// Model families whose makers list Arabic among the languages they support. Anything else (Llama 3.x, Phi, Mistral 7B...)
// is not trusted to write Arabic: tested on this project's own items, Llama 3.2 produced fused, ungrammatical Arabic.
const ARABIC_FAMILIES = /^(?:qwen|gemma|aya|command-r|jais|allam|mistral-nemo|llama4|gpt-oss)/i;
const GB = 1024 * 1024 * 1024;

class OllamaError extends Error {
  /** @param {'unreachable'|'timeout'|'aborted'|'no-model'|'model-error'|'bad-response'} code */
  constructor(code, message) {
    super(message || code);
    this.name = 'OllamaError';
    this.code = code;
  }
}

/**
 * Which installed model to use when OLLAMA_MODEL is not set: not an embedding model, and the smallest one
 * between 1.5 and 9 GB (a 1B model follows the rules badly; a large one is far too slow without a GPU), else the
 * smallest there is (`strict`: no "else": the model must be of a sensible size). The choice is shown on screen next to every summary.
 */
function pickModel(models, strict) {
  const usable = (Array.isArray(models) ? models : []).filter(function (m) {
    return m && typeof m.name === 'string' && !EMBEDDING.test(m.name) && !/bert/i.test((m.details && m.details.family) || '');
  });
  const size = function (m) { return Number.isFinite(m.size) ? m.size : Infinity; };
  const bySize = usable.slice().sort(function (a, b) { return size(a) - size(b) || (a.name < b.name ? -1 : 1); });
  const sane = bySize.filter(function (m) { return size(m) >= 1.5 * GB && size(m) <= 9 * GB; });
  return (sane[0] || (strict ? null : bySize[0]) || {}).name || null;
}

/** Is this model name one of the families that write Arabic? ("registry/user/name:tag" is judged by its name.) */
function arabicCapable(name) {
  const base = String(name == null ? '' : name).split('/').pop();
  return ARABIC_FAMILIES.test(base);
}

/** The installed model to use for Arabic: an Arabic-capable family of a sensible size (1.5 to 9 GB), the smallest one; else null. */
function pickArabicModel(models) {
  return pickModel((Array.isArray(models) ? models : []).filter(function (m) { return m && arabicCapable(m.name); }), true);
}

/** "llama3.2" and "llama3.2:latest" are the same model. */
function sameModel(a, b) {
  const tag = function (n) { return /:/.test(n) ? n : n + ':latest'; };
  return tag(String(a)) === tag(String(b));
}

/** A signal that fires when `parent` aborts or after `ms`, whichever comes first. Call done() when finished. */
function deadline(parent, ms) {
  const ctrl = new AbortController();
  let timedOut = false;
  const onParent = function () { ctrl.abort(); };
  if (parent) { if (parent.aborted) ctrl.abort(); else parent.addEventListener('abort', onParent, { once: true }); }
  const timer = setTimeout(function () { timedOut = true; ctrl.abort(); }, ms);
  return {
    signal: ctrl.signal,
    timedOut: function () { return timedOut; },
    done: function () { clearTimeout(timer); if (parent) parent.removeEventListener('abort', onParent); }
  };
}

/** Is this address this machine? Only then may the radar start a server for it. */
function isLoopbackUrl(url) {
  try {
    const h = new URL(url).hostname.replace(/^\[|\]$/g, '');
    return h === 'localhost' || h === '127.0.0.1' || h === '::1';
  } catch (e) { return false; }
}


/**
 * @param {{env?:object, fetch?:Function, now?:Function, launcher?:{find:Function, launch:Function, kill:Function}, sleep?:Function}} [options]
 *   launcher  starts and stops the program (see src/local-model/launcher.js); without one the radar never starts Ollama
 */
function createOllama(options) {
  const opts = options || {};
  const env = opts.env || process.env;
  const launcher = opts.launcher || null;
  const sleep = opts.sleep || function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  let child = null;           // the Ollama this radar started: { pid, proc }
  let lastStartAt = 0;
  let startFailure = null;    // 'not-installed' | 'start-failed' | null
  let idleTimer = null;
  let starting = null;       // a start already in progress: everyone waits for the same one
  const doFetch = opts.fetch || function (u, o) { return fetch(u, o); };
  const now = opts.now || Date.now;
  let memo = null;            // { at, ttl, key, result }
  let cooldown = null;        // { until, reason }

  function settings() {
    const timeout = Number.parseInt(env.RADAR_NUTSHELL_TIMEOUT_MS, 10);
    return {
      baseUrl: String(env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/+$/, ''),
      model: String(env.OLLAMA_MODEL || '').trim(),
      arabic: /^(on|1|true|yes)$/i.test(String(env.RADAR_NUTSHELL_ARABIC || '').trim()) ? 'on' : (/^(off|0|false|no)$/i.test(String(env.RADAR_NUTSHELL_ARABIC || '').trim()) ? 'off' : 'auto'),
      enabled: !/^(off|0|false|no)$/i.test(String(env.RADAR_NUTSHELL_AI || '').trim()),
      generateTimeoutMs: timeout > 0 ? timeout : DEFAULT_GENERATE_TIMEOUT_MS
    };
  }

  // On by default for the real program (it uses the real environment). A caller that passes its own environment (tests)
  // gets no automatic start unless it asks for one, so a test can never launch a real Ollama by accident.
  function autostartAllowed() {
    const v = String(env.RADAR_NUTSHELL_AUTOSTART || '').trim();
    if (/^(on|1|true|yes)$/i.test(v)) return true;
    if (/^(off|0|false|no)$/i.test(v)) return false;
    return Boolean(launcher) && !opts.env;
  }

  /** Stop the copy this radar started (only that one, by its process id). */
  function stopOwn() {
    if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
    const c = child;
    child = null;
    if (!c || !c.pid) return false;
    launcher.kill(c.pid);
    return true;
  }

  function touchIdle() {
    if (!child) return;
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(stopOwn, IDLE_STOP_MS);
    if (idleTimer.unref) idleTimer.unref();
  }

  /**
   * Start "ollama serve" when nothing answers and this machine is the target. Returns true once it answers.
   * Sets startFailure to say why not. `force` (a reader pressed "Try again") ignores the one-minute wait.
   */
  async function startServer(parent, force) {
    const s = settings();
    startFailure = null;
    if (!launcher || !autostartAllowed() || !isLoopbackUrl(s.baseUrl)) return false;
    if (starting) return starting;
    if (!force && now() - lastStartAt < START_RETRY_MS) return false;
    if (!launcher.find()) { startFailure = 'ollama-not-installed'; return false; }
    lastStartAt = now();
    starting = (async function () {
      try {
        if (!child) {
          let started;
          try { started = launcher.launch(); } catch (e) { startFailure = e && e.code === 'not-installed' ? 'ollama-not-installed' : 'ollama-start-failed'; return false; }
          const proc = started.proc;
          if (proc && typeof proc.on === 'function') proc.on('error', function () { startFailure = 'ollama-start-failed'; child = null; });
          child = { pid: started.pid, proc: proc };
        }
        const until = now() + START_WAIT_MS;
        while (now() < until) {
          if (parent && parent.aborted) return false;
          try {
            const r = await request(s.baseUrl + '/api/tags', PROBE_TIMEOUT_MS, parent);
            if (r.ok && r.body) { touchIdle(); return true; }
          } catch (e) { if (e && e.code === 'aborted') return false; /* not up yet */ }
          if (startFailure) return false;
          await sleep(500);
        }
        startFailure = 'ollama-start-failed';
        return false;
      } finally { starting = null; }
    })();
    return starting;
  }

  /** One request, answer read in full, all under one deadline that also follows the reader leaving. */
  async function request(url, ms, parent, init) {
    const d = deadline(parent, ms);
    try {
      if (d.signal.aborted) throw new Error('aborted before the request was made');
      const res = await doFetch(url, Object.assign({ signal: d.signal, redirect: 'error', headers: { accept: 'application/json' } }, init));
      const declared = Number(res.headers && typeof res.headers.get === 'function' ? res.headers.get('content-length') : 0);
      if (declared > MAX_BODY_BYTES) return { ok: false, status: res.status, body: null, big: true };
      let body = null;
      try { body = await res.json(); } catch (e) { if (d.signal.aborted) throw e; /* not JSON: judged by status below */ }
      return { ok: res.ok, status: res.status, body: body, big: false };
    } catch (err) {
      if (d.timedOut()) throw new OllamaError('timeout');
      if (parent && parent.aborted) throw new OllamaError('aborted');
      throw new OllamaError('unreachable');
    } finally {
      d.done();
    }
  }

  /**
   * Is a model ready to write summaries? Remembered for a minute (or five seconds when the answer was no).
   * @returns {Promise<{ok:true, model:string, arabicModel:(string|null)}|{ok:false, reason:'disabled'|'unreachable'|'no-model'|'recent-failure'}>}
   */
  async function probe(parent, o) {
    const s = settings();
    const force = Boolean(o && o.force);
    if (!s.enabled) return { ok: false, reason: 'disabled' };
    if (force) { memo = null; cooldown = null; }
    if (cooldown && cooldown.until > now()) return { ok: false, reason: cooldown.reason };
    const key = s.baseUrl + '|' + s.model;
    if (memo && memo.key === key && now() - memo.at < memo.ttl) return memo.result;
    let result;
    try {
      let r;
      try {
        r = await request(s.baseUrl + '/api/tags', PROBE_TIMEOUT_MS, parent);
      } catch (e) {
        if (!e || e.code !== 'unreachable') throw e;
        // Nothing answers: start the installed Ollama (once), then ask again.
        if (!(await startServer(parent, force))) throw e;
        r = await request(s.baseUrl + '/api/tags', PROBE_TIMEOUT_MS, parent);
      }
      if (!r.ok || !r.body) throw new OllamaError('unreachable');
      const models = Array.isArray(r.body.models) ? r.body.models : [];
      const model = s.model ? (models.some(function (m) { return m && sameModel(m.name, s.model); }) ? s.model : null) : pickModel(models);
      // The model to use when the reader's language is Arabic, if there is one that can really write it.
      let arabicModel = null;
      if (model && s.arabic === 'on') arabicModel = model;
      else if (model && s.arabic === 'auto') arabicModel = s.model ? (arabicCapable(s.model) ? s.model : null) : pickArabicModel(models);
      result = model ? { ok: true, model: model, arabicModel: arabicModel } : { ok: false, reason: 'no-model' };
    } catch (err) {
      if (err && err.code === 'aborted') throw err;
      result = { ok: false, reason: 'unreachable' };
      if (startFailure) result.detail = startFailure;
    }
    if (result.ok) touchIdle();
    memo = { at: now(), ttl: result.ok ? GOOD_FOR_MS : BAD_FOR_MS, key: key, result: result };
    return result;
  }

  /**
   * Ask the model. Throws OllamaError; never returns an empty answer.
   * @param {{system:string, user:string}} messages
   * @param {{model:string, signal?:AbortSignal}} o
   * @returns {Promise<string>}
   */
  async function chat(messages, o) {
    const s = settings();
    try {
      const r = await request(s.baseUrl + '/api/chat', s.generateTimeoutMs, o.signal, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          model: o.model,
          stream: false,
          keep_alive: '10m',
          messages: [{ role: 'system', content: messages.system }, { role: 'user', content: messages.user }],
          options: { temperature: 0.2, top_p: 0.9, num_predict: 260, num_ctx: NUM_CTX, seed: 7 }
        })
      });
      if (r.status === 404) throw new OllamaError('no-model');
      if (!r.ok) throw new OllamaError('model-error', r.big ? 'response too large' : 'HTTP ' + r.status);
      const text = r.body && r.body.message && r.body.message.content;
      if (typeof text !== 'string' || !text.trim()) throw new OllamaError('bad-response');
      // If the prompt filled the window, the server drops its OLDEST part, which is the rules. Never trust that answer.
      if (Number(r.body.prompt_eval_count) >= NUM_CTX - 4) throw new OllamaError('model-error', 'prompt did not fit the context window');
      touchIdle();
      return text;
    } catch (err) {
      const e = err instanceof OllamaError ? err : new OllamaError('model-error');
      // Do not keep hammering something that just failed; a reader's own abort is not a failure.
      if (e.code !== 'aborted') { cooldown = { until: now() + COOLDOWN_MS, reason: e.code === 'no-model' ? 'no-model' : 'recent-failure' }; memo = null; }
      throw e;
    }
  }

  /** Forget what was learned about the model's health (used when the settings change, and by tests). */
  function reset() { memo = null; cooldown = null; }

  /** What the radar knows about the local model service (for the health and settings views). */
  function status() {
    return { autostart: autostartAllowed(), startedByRadar: Boolean(child), pid: child ? child.pid || null : null, installed: Boolean(launcher && launcher.find()), lastFailure: startFailure };
  }

  return { settings: settings, probe: probe, chat: chat, reset: reset, stop: stopOwn, status: status };
}

module.exports = { createOllama, isLoopbackUrl, OllamaError, pickModel, pickArabicModel, arabicCapable, sameModel, NUM_CTX };
