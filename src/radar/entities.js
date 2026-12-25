'use strict';
/**
 * Entity resolution for radar signals.
 *
 * Many sources describe the same thing: a GitHub repository, its npm package, a
 * Show HN post and a Lobsters story are four signals about ONE opportunity. This
 * module merges signals into entities ("opportunities") and keeps what a user
 * would want to keep:
 *
 *   - merge rule 1 (all categories): two signals sharing a typed identity key
 *     ("github:owner/repo", "npm:pkg", "hn:123", ...) belong to the same entity;
 *   - merge rule 2 (business pain points only): two statements of a problem whose
 *     TITLES share their content words strongly (Jaccard >= 0.5, at least 3 words
 *     each) are the same pain voiced by different people or sources. Only titles
 *     are compared: descriptions can be boilerplate that would drown the match;
 *   - merging never crosses categories;
 *   - an entity keeps its id forever, even when later signals add identity keys;
 *   - the latest signal per source is kept, so repeated refreshes never inflate
 *     counts: a source can only ever speak once per item;
 *   - the user's own state (watch / emerging / validated / dismissed + note) is
 *     never touched by a refresh;
 *   - old unsaved entities are dropped after MAX_AGE_DAYS, saved ones never.
 *
 * Pure functions: no network, no file access, deterministic for a given input.
 */
const crypto = require('crypto');
const { tokenize } = require('../scoring/relevance');

const MAX_SIGNALS_PER_ENTITY = 12;
const MAX_IDENTITY_KEYS = 12;
const MAX_TRAIL_DAYS = 45;
const MAX_AGE_DAYS = 45;
const MAX_ENTITIES = 600;
const DAY_MS = 86400000;

/** User states. "validated" is only ever set by a person, never by this code. */
const USER_STATES = Object.freeze(['none', 'watch', 'emerging', 'validated', 'dismissed']);

/** Which kind of signal names the entity (first match wins). */
const TITLE_KIND_ORDER = ['repo', 'model', 'package', 'space', 'launch', 'story', 'pain-point', 'topic-series', 'rising-term'];
/** Identity key priority when choosing the key that fixes an entity's id. */
const KEY_PRIORITY = ['github:', 'hf:', 'npm:', 'ph:', 'issue:', 'se:', 'hn:', 'lobsters:', 'topic:', 'term:', 'url:'];

/** Words that carry no meaning in a problem statement. */
const PAIN_STOPWORDS = new Set([
  'tool', 'app', 'service', 'software', 'website', 'site', 'platform', 'program', 'application', 'there', 'looking', 'wish',
  'need', 'want', 'way', 'simple', 'easy', 'good', 'best', 'free', 'any', 'recommend', 'recommendation', 'alternative',
  'know', 'anyone', 'someone', 'something', 'thing', 'does', 'that', 'this', 'with', 'for', 'the', 'and', 'can', 'how',
  'have', 'has', 'was', 'were', 'would', 'could', 'should', 'like', 'just', 'use', 'using', 'used', 'make', 'ask', 'hn'
]);

function userDefaults() {
  return { state: 'none', note: '', updatedAt: null };
}

/** Content words of a problem statement, stemmed, without filler. */
function contentTokens(text) {
  return Array.from(new Set(tokenize(text).filter(function (w) { return w.length > 2 && !PAIN_STOPWORDS.has(w) && !/^\d+$/.test(w); })));
}

function jaccard(a, b) {
  if (!a.length || !b.length) return 0;
  const sb = new Set(b);
  let inter = 0;
  a.forEach(function (t) { if (sb.has(t)) inter++; });
  return inter / (a.length + b.length - inter);
}

function keyRank(key) {
  const i = KEY_PRIORITY.findIndex(function (p) { return key.startsWith(p); });
  return i === -1 ? KEY_PRIORITY.length : i;
}

function entityId(category, keys, fallbackTitle) {
  const sorted = keys.slice().sort(function (a, b) { return keyRank(a) - keyRank(b) || (a < b ? -1 : 1); });
  const basis = sorted[0] || 'title:' + String(fallbackTitle || '').toLowerCase();
  return 'opp-' + crypto.createHash('sha1').update(category + '|' + basis).digest('hex').slice(0, 12);
}

function signalSlot(s) {
  return s.collectorId + '|' + (s.identity[0] || s.title.toLowerCase());
}

function dayOf(iso) {
  return String(iso || '').slice(0, 10);
}

/** Metrics of all signals, flat, with the source family as prefix ("github.stars"). */
function flatMetrics(signals) {
  const out = {};
  signals.forEach(function (s) {
    Object.keys(s.metrics || {}).forEach(function (k) { out[s.family + '.' + k] = s.metrics[k]; });
  });
  return out;
}

function chooseHeadline(signals) {
  const order = function (s) { const i = TITLE_KIND_ORDER.indexOf(s.kind); return i === -1 ? TITLE_KIND_ORDER.length : i; };
  return signals.slice().sort(function (a, b) {
    return order(a) - order(b) || (b.text ? 1 : 0) - (a.text ? 1 : 0) || (a.collectorId < b.collectorId ? -1 : 1);
  })[0];
}

/** Recompute the fields that are derived from the entity's signals. */
function refreshDerived(e) {
  const head = chooseHeadline(e.signals);
  e.kind = head.kind;
  e.title = head.title;
  e.summary = head.text || (e.signals.find(function (s) { return s.text; }) || {}).text || '';
  e.url = head.url || (e.signals.find(function (s) { return s.url; }) || {}).url || null;
  e.tags = Array.from(new Set([].concat.apply([], e.signals.map(function (s) { return s.tags; })))).slice(0, 12);
  const times = e.signals.map(function (s) { return s.retrievedAt; }).filter(Boolean).sort();
  e.lastSeen = times[times.length - 1] || e.lastSeen;
  e.firstSeen = e.firstSeen || times[0] || e.lastSeen;
}

function recordTrail(e) {
  const day = dayOf(e.lastSeen);
  if (!day) return;
  const entry = { day: day, m: flatMetrics(e.signals) };
  const rest = (e.trail || []).filter(function (t) { return t.day !== day; });
  e.trail = rest.concat([entry]).sort(function (a, b) { return a.day < b.day ? -1 : 1; }).slice(-MAX_TRAIL_DAYS);
}

function isSaved(e) {
  return Boolean(e.user && e.user.state && e.user.state !== 'none');
}

/**
 * Merge new signals into the stored entities.
 * @param {object[]} existing stored entities (not mutated)
 * @param {object[]} signals  signals from the radar runner
 * @param {number} now        epoch ms (for pruning)
 * @returns {{entities:object[], added:number, updated:number, dropped:number}}
 */
function resolveEntities(existing, signals, now) {
  const entities = (existing || []).map(function (e) { return JSON.parse(JSON.stringify(e)); });
  const byKey = new Map();          // "category|identity key" -> entity
  const painIndex = new Map();      // entity id -> one token list per member signal title (business only)
  const touched = new Set();
  let added = 0;

  function index(e) {
    e.identity.forEach(function (k) { byKey.set(e.category + '|' + k, e); });
    if (e.category === 'business') painIndex.set(e.id, e.signals.map(function (x) { return contentTokens(x.title); }));
  }
  entities.forEach(index);

  const ordered = (signals || []).filter(Boolean).slice().sort(function (a, b) {
    return a.collectorId < b.collectorId ? -1 : a.collectorId > b.collectorId ? 1 : (a.title < b.title ? -1 : a.title > b.title ? 1 : 0);
  });

  ordered.forEach(function (s) {
    let target = null;
    for (let i = 0; i < s.identity.length && !target; i++) target = byKey.get(s.category + '|' + s.identity[i]) || null;
    if (!target && s.category === 'business') {
      const tokens = contentTokens(s.title);
      if (tokens.length >= 3) {
        let best = 0;
        entities.forEach(function (e) {
          if (e.category !== 'business') return;
          (painIndex.get(e.id) || []).forEach(function (other) {
            if (other.length < 3) return;
            const j = jaccard(tokens, other);
            if (j >= 0.5 && j > best) { best = j; target = e; }
          });
        });
      }
    }
    if (!target) {
      target = {
        id: entityId(s.category, s.identity, s.title), category: s.category, kind: s.kind, title: s.title, summary: '', url: null,
        tags: [], identity: [], signals: [], firstSeen: null, lastSeen: null, trail: [], user: userDefaults()
      };
      entities.push(target);
      added++;
    }
    // A source speaks once per item: its newest statement replaces its older one.
    const slot = signalSlot(s);
    const rest = target.signals.filter(function (x) { return signalSlot(x) !== slot; });
    target.signals = rest.concat([s]).sort(function (a, b) { return (b.retrievedAt || '') < (a.retrievedAt || '') ? -1 : 1; }).slice(0, MAX_SIGNALS_PER_ENTITY);
    target.identity = Array.from(new Set(target.identity.concat(s.identity))).slice(0, MAX_IDENTITY_KEYS);
    touched.add(target.id);
    index(target);
    refreshDerived(target);
  });

  touched.forEach(function (id) { recordTrail(entities.find(function (e) { return e.id === id; })); });

  // Retention: unsaved entities not seen for MAX_AGE_DAYS go; saved ones always stay.
  const cutoff = now - MAX_AGE_DAYS * DAY_MS;
  let kept = entities.filter(function (e) { return isSaved(e) || Date.parse(e.lastSeen || 0) >= cutoff; });
  if (kept.length > MAX_ENTITIES) {
    const saved = kept.filter(isSaved);
    const rest = kept.filter(function (e) { return !isSaved(e); }).sort(function (a, b) { return (b.lastSeen || '') < (a.lastSeen || '') ? -1 : 1; });
    kept = saved.concat(rest.slice(0, Math.max(0, MAX_ENTITIES - saved.length)));
  }
  return { entities: kept, added: added, updated: touched.size - added, dropped: entities.length - kept.length };
}

/**
 * Validate a user-state change. Returns the clean state object or throws RangeError.
 * `validated` is allowed only here, as an explicit human decision.
 */
function cleanUserState(input, nowIso) {
  const b = input || {};
  if (!USER_STATES.includes(b.state)) throw new RangeError('state must be one of: ' + USER_STATES.join(', '));
  const note = typeof b.note === 'string' ? b.note.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 500) : '';
  return { state: b.state, note: note, updatedAt: nowIso };
}

module.exports = {
  resolveEntities, cleanUserState, contentTokens, jaccard, entityId, userDefaults, isSaved,
  USER_STATES, MAX_AGE_DAYS, MAX_ENTITIES, MAX_SIGNALS_PER_ENTITY, MAX_TRAIL_DAYS
};
