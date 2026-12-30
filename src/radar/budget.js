'use strict';
/**
 * Request budgets: a polite, enforced cap on how often we call each source.
 *
 * A budget key (for example "github-search") has one or more sliding windows,
 * such as "10 requests per 60 seconds". `take(key)` records a request and returns
 * true, or returns false when any window is full. Collectors treat `false` as
 * "skip this source for now" and report `budget_exhausted`; they never wait.
 *
 * Everything is in memory (limits reset when the server restarts) and the clock
 * is injected so tests can prove the caps without sleeping.
 */

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/**
 * Limits per budget key. Where the source publishes its limit we use it; the
 * others are our own politeness caps (see src/collectors/radar-sources.js).
 * `authenticated` applies when the optional key for that source is configured.
 */
const LIMITS = Object.freeze({
  'github-search': { anonymous: [{ windowMs: MIN, max: 10 }], authenticated: [{ windowMs: MIN, max: 30 }] },
  'hn': { anonymous: [{ windowMs: HOUR, max: 10000 }] },
  'huggingface': { anonymous: [{ windowMs: MIN, max: 20 }] },
  'npm': { anonymous: [{ windowMs: MIN, max: 30 }] },
  'lobsters': { anonymous: [{ windowMs: MIN, max: 6 }] },
  'feeds': { anonymous: [{ windowMs: MIN, max: 40 }] },
  'producthunt': { anonymous: [{ windowMs: MIN, max: 6 }] },
  'stackexchange': { anonymous: [{ windowMs: DAY, max: 300 }], authenticated: [{ windowMs: DAY, max: 10000 }] },
  'wikipedia': { anonymous: [{ windowMs: MIN, max: 60 }] }
});

function createBudgets(options) {
  const opts = options || {};
  const clock = opts.now || Date.now;
  const limits = opts.limits || LIMITS;
  const used = new Map();     // key -> array of request timestamps
  const blocked = new Map();  // key -> epoch ms until which the source asked us to stop

  function rulesFor(key, authenticated) {
    const entry = limits[key];
    if (!entry) return [];
    return (authenticated && entry.authenticated) ? entry.authenticated : entry.anonymous;
  }

  /** Record one request. Returns false (and records nothing) when a window is full or the source asked us to wait. */
  function take(key, authenticated) {
    const now = clock();
    if ((blocked.get(key) || 0) > now) return false;
    const rules = rulesFor(key, authenticated);
    const longest = rules.reduce(function (m, r) { return Math.max(m, r.windowMs); }, 0);
    const stamps = (used.get(key) || []).filter(function (t) { return now - t < longest; });
    const full = rules.some(function (r) {
      return stamps.filter(function (t) { return now - t < r.windowMs; }).length >= r.max;
    });
    used.set(key, stamps);
    if (full) return false;
    stamps.push(now);
    return true;
  }

  /** The source told us to stop (rate-limit headers). Honour it until `untilMs`. */
  function blockUntil(key, untilMs) {
    blocked.set(key, Math.max(blocked.get(key) || 0, untilMs));
  }

  /** Snapshot for the settings screen: requests used in the last window and any block. */
  function status(key, authenticated) {
    const now = clock();
    const rules = rulesFor(key, authenticated);
    return {
      key: key,
      blockedUntil: (blocked.get(key) || 0) > now ? new Date(blocked.get(key)).toISOString() : null,
      windows: rules.map(function (r) {
        const n = (used.get(key) || []).filter(function (t) { return now - t < r.windowMs; }).length;
        return { windowSeconds: r.windowMs / 1000, max: r.max, used: n };
      })
    };
  }

  return { take: take, blockUntil: blockUntil, status: status };
}

module.exports = { createBudgets, LIMITS };
