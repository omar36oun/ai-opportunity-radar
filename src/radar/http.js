'use strict';
/**
 * HTTP access for the radar collectors.
 *
 * Every request goes through the SSRF-safe client (public addresses only,
 * redirects re-checked, size and time capped), is counted against a budget, and
 * carries a descriptive User-Agent. Optional API keys are attached here and only
 * here, only to the host they belong to, and are never logged or returned:
 * error messages name the host and status, never the URL (a key may be in it).
 */
const { safeFetch } = require('../util/safe-fetch');
const { createBudgets } = require('./budget');

const USER_AGENT = 'ai-opportunity-radar/1.0 (+https://github.com/omar36oun/ai-opportunity-radar)';
const DEFAULT_MAX_BYTES = 1500000;

class HttpError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'HttpError';
    this.code = code; // 'budget_exhausted' | 'http_error' | 'bad_json'
  }
}

/**
 * Optional credentials. `host` restricts where the secret may be sent.
 * `apply` returns the header or query parameter for the configured value.
 */
const CREDENTIALS = Object.freeze({
  GITHUB_TOKEN: { host: 'api.github.com', header: function (v) { return { authorization: 'Bearer ' + v }; } },
  STACKEXCHANGE_KEY: { host: 'api.stackexchange.com', query: function (v) { return { key: v }; } }
});

function hostOf(url) {
  try { return new URL(url).host; } catch (e) { return 'invalid-url'; }
}

/**
 * @param {{fetch?:Function, budgets?:object, env?:object, now?:Function}} [options]
 *   fetch   replacement for safeFetch (tests inject a fake)
 *   budgets a budget set from createBudgets()
 *   env     environment holding the optional keys (default process.env)
 */
function createHttp(options) {
  const opts = options || {};
  const doFetch = opts.fetch || safeFetch;
  const budgets = opts.budgets || createBudgets({ now: opts.now });
  const env = opts.env || process.env;

  function credentialFor(url) {
    const host = hostOf(url);
    const name = Object.keys(CREDENTIALS).find(function (n) { return CREDENTIALS[n].host === host && env[n]; });
    return name ? { name: name, def: CREDENTIALS[name], value: env[name] } : null;
  }

  /** True when the optional key for this URL's host is configured (raises the budget). */
  function authenticatedFor(url) {
    return Boolean(credentialFor(url));
  }

  async function request(url, o) {
    const cfg = o || {};
    const cred = credentialFor(url);
    if (cfg.budget && !budgets.take(cfg.budget, Boolean(cred))) {
      throw new HttpError('Request budget for "' + cfg.budget + '" is used up for now', 'budget_exhausted');
    }
    let finalUrl = url;
    const headers = Object.assign({ 'user-agent': USER_AGENT, accept: cfg.accept || 'application/json' }, cfg.headers);
    if (cred && cred.def.header) Object.assign(headers, cred.def.header(cred.value));
    if (cred && cred.def.query) {
      const u = new URL(url);
      Object.entries(cred.def.query(cred.value)).forEach(function (kv) { u.searchParams.set(kv[0], kv[1]); });
      finalUrl = u.toString();
    }
    const res = await doFetch(finalUrl, { headers: headers, timeoutMs: cfg.timeoutMs || 9000, maxBytes: cfg.maxBytes || DEFAULT_MAX_BYTES });
    // GitHub-style headers: stop early instead of provoking a 403.
    const remaining = res.headers && res.headers['x-ratelimit-remaining'];
    const reset = res.headers && res.headers['x-ratelimit-reset'];
    if (cfg.budget && remaining !== undefined && Number(remaining) === 0 && Number(reset) > 0) {
      budgets.blockUntil(cfg.budget, Number(reset) * 1000);
    }
    if (res.status < 200 || res.status >= 300) {
      throw new HttpError('HTTP ' + res.status + ' from ' + hostOf(url), 'http_error');
    }
    return res;
  }

  async function getJson(url, o) {
    const res = await request(url, o);
    try {
      return { json: JSON.parse(res.body), headers: res.headers || {} };
    } catch (e) {
      throw new HttpError('Invalid JSON from ' + hostOf(url), 'bad_json');
    }
  }

  async function getText(url, o) {
    const res = await request(url, Object.assign({ accept: 'application/atom+xml, application/xml, text/xml, */*' }, o));
    return { text: res.body, headers: res.headers || {} };
  }

  return { getJson: getJson, getText: getText, budgets: budgets, authenticatedFor: authenticatedFor, userAgent: USER_AGENT };
}

module.exports = { createHttp, HttpError, USER_AGENT };
