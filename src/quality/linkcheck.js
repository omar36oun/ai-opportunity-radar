'use strict';
/**
 * "Is the original page still there?" for the items the radar shows.
 *
 * A bounded check after a refresh: at most MAX_PER_RUN items, a few at a time, each through the SSRF-safe client
 * (public addresses only, redirects re-validated, small and time-capped). The result is stored on the item as
 *   linkCheck = { at, ok, status, permanent }
 * so the screen can say when the source was last checked. Only a page that is gone for good (404 or 410, or a name
 * that no longer exists) is "permanent" and sends the item to the review list; a timeout, a 403, a 429 or a 5xx
 * is a bad moment, not a dead link, and is recorded without any consequence.
 *
 * Aggregator links (Google News) and shop search pages are not checked: they would answer "fine" for a page that
 * leads nowhere, and a "checked" mark on them would claim more than was verified.
 */
const { isSearchPage } = require('./index');

const MAX_PER_RUN = 25;
const CONCURRENCY = 5;
const RECHECK_AFTER_MS = 3 * 86400000;
const TIMEOUT_MS = 6000;
const AGGREGATOR = /^https?:\/\/news\.google\.com\//i;

function isCheckable(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url) && !AGGREGATOR.test(url) && !isSearchPage(url);
}

/** Interpret one answer. `res` is { status } or an error with a code. */
function verdict(res, err, nowIso) {
  if (err) {
    const gone = err.code === 'ENOTFOUND';
    return { at: nowIso, ok: false, status: null, permanent: gone, note: gone ? 'name-not-found' : 'unreachable' };
  }
  const s = res.status;
  if (s >= 200 && s < 400) return { at: nowIso, ok: true, status: s, permanent: false };
  return { at: nowIso, ok: false, status: s, permanent: s === 404 || s === 410 };
}

/**
 * Check the links of the most recently seen items that have not been checked lately.
 * @param {{id:string, url:(string|null), lastSeen:(string|null), linkCheck?:object}[]} candidates
 * @param {{fetch:Function, now:Function}} deps  fetch is the SSRF-safe client (or a fake in tests)
 * @returns {Promise<Map<string, object>>} item id -> linkCheck
 */
async function checkLinks(candidates, deps) {
  const nowMs = deps.now();
  const nowIso = new Date(nowMs).toISOString();
  const due = candidates.filter(function (c) {
    if (!isCheckable(c.url)) return false;
    const last = c.linkCheck && Date.parse(c.linkCheck.at);
    return !(Number.isFinite(last) && nowMs - last < RECHECK_AFTER_MS);
  }).sort(function (a, b) { return String(b.lastSeen || '').localeCompare(String(a.lastSeen || '')) || (a.id < b.id ? -1 : 1); }).slice(0, MAX_PER_RUN);

  const out = new Map();
  let next = 0;
  async function worker() {
    while (next < due.length) {
      const c = due[next++];
      try {
        const res = await deps.fetch(c.url, { headers: { accept: 'text/html,*/*' }, timeoutMs: TIMEOUT_MS, maxBytes: 20000 });
        out.set(c.id, verdict(res, null, nowIso));
      } catch (err) {
        out.set(c.id, verdict(null, err, nowIso));
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, due.length) }, worker));
  return out;
}

module.exports = { checkLinks, isCheckable, verdict, MAX_PER_RUN, RECHECK_AFTER_MS };
