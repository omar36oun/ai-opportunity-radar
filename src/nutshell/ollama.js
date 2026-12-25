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
 * Nothing is ever downloaded or installed here. If Ollama is not running, or has no model, the answer is a
 * short reason ('unreachable', 'no-model', 'disabled') and the caller falls back to the source's own excerpt.
 *
 * The request goes through plain fetch, not the SSRF-safe client: that client refuses loopback addresses on
 * purpose, and the local model IS a loopback address. The address comes from this machine's environment,
 * never from a request, and redirects are refused.
 */

const PROBE_TIMEOUT_MS = 2500;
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

/**
 * @param {{env?:object, fetch?:Function, now?:Function}} [options]  all replaceable in tests
 */
function createOllama(options) {
  const opts = options || {};
  const env = opts.env || process.env;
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
  async function probe(parent) {
    const s = settings();
    if (!s.enabled) return { ok: false, reason: 'disabled' };
    if (cooldown && cooldown.until > now()) return { ok: false, reason: cooldown.reason };
    const key = s.baseUrl + '|' + s.model;
    if (memo && memo.key === key && now() - memo.at < memo.ttl) return memo.result;
    let result;
    try {
      const r = await request(s.baseUrl + '/api/tags', PROBE_TIMEOUT_MS, parent);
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
    }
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

  return { settings: settings, probe: probe, chat: chat, reset: reset };
}

module.exports = { createOllama, OllamaError, pickModel, pickArabicModel, arabicCapable, sameModel, NUM_CTX };
