'use strict';
/**
 * Evidence derivation for radar entities (AI & tech, business, market trends).
 *
 * The collectors report numbers and dates. This module turns them into Evidence
 * records (see evidence.js) and says, for every record, what class of claim it
 * is and what it cannot tell you:
 *
 *   fact         a date or state the source itself states (last push, issue open)
 *   measurement  a number a source reported, or exact arithmetic on such numbers
 *   estimate     a derived quantity that rests on an assumption (stars per day
 *                assumes even accumulation) or a cohort-relative rank
 *   inference    a keyword rule over text ("would pay"); the quote is kept
 *
 * Nothing here scores anything. Scorers (scorers/*.js) read these records.
 * Unknown stays unknown: a number that is missing produces no record, and a
 * percentile that cannot be computed (cohort too small) produces no record.
 */
const ev = require('./evidence');
const registry = require('../collectors/registry');
const { tokenize } = require('./relevance');
const { measuresOf, EMPTY_COHORT, SCALE_KEYS, VELOCITY_KEYS, PAIN_KEYS, TREND_SCALE_KEY } = require('./radar-measures');

const MIN_TREND_VIEWS = 1000;   // below this, a weekly growth ratio is noise
const LABELS = Object.freeze({
  'github.repo.stars': 'GitHub stars', 'github.repo.starsPerDay': 'GitHub stars per day since creation',
  'huggingface.model.likes': 'Hugging Face likes', 'huggingface.model.downloads': 'Hugging Face downloads',
  'huggingface.space.likes': 'Hugging Face Space likes',
  'huggingface.model.trendingScore': 'Hugging Face trending score', 'huggingface.space.trendingScore': 'Hugging Face Space trending score',
  'npm.package.weeklyDownloads': 'npm weekly downloads', 'npm.package.weeklyGrowth': 'npm weekly download growth',
  'github.pain-point.reactions': 'GitHub issue reactions', 'stackexchange.pain-point.votes': 'Stack Exchange votes',
  'stackexchange.pain-point.views': 'Stack Exchange views', 'hacker-news.pain-point.points': 'Ask HN points',
  'hacker-news.pain-point.comments': 'Ask HN comments', 'wikipedia.topic-series.total28d': 'Wikipedia views (28 days)'
});

/** Phrases that state an unmet need (inference, quote kept). */
const UNMET_PHRASES = ['is there a tool', 'is there a service', 'is there an app', 'is there any', 'looking for a tool', 'looking for an app',
  'i wish there was', 'wish there were', 'wish there was', 'need a tool', 'anyone know of', 'alternative to', 'there should be'];
/** Phrases that state willingness to pay (inference, quote kept). */
const PAY_PHRASES = ['would pay', 'willing to pay', 'happy to pay', 'gladly pay', 'i would buy', 'paid tool', 'paying for', 'per month', 'subscription', 'my budget'];
/** Repositories that collect links or teach, rather than being a tool. */
const COLLECTION = /\bawesome\b|\bcurated list\b|\broadmap\b|\bcheat ?sheets?\b|\binterview (questions|prep)\b|\btutorials?\b|\bcourses?\b|\bcollection of\b|\bfree resources\b|\bbooks?\b|\blearn(ing)? (to|how|about)\b/i;
const ARTIFACT_KINDS = new Set(['repo', 'model', 'space', 'package', 'launch']);

function reliabilityOf(collectorId) {
  const c = registry.COLLECTORS.find(function (x) { return x.id === collectorId; });
  return c ? c.reliability : 'D';
}

function fmt(n) {
  return Math.abs(n) >= 100 ? String(Math.round(n)) : String(Math.round(n * 100) / 100);
}

function dateOnly(iso) {
  return String(iso || '').slice(0, 10);
}

function daysBetween(fromIso, now) {
  const t = Date.parse(fromIso);
  return Number.isFinite(t) ? Math.max(0, (now - t) / 86400000) : null;
}

function matchPhrase(text, phrases) {
  const low = ' ' + String(text || '').toLowerCase().replace(/\s+/g, ' ') + ' ';
  const hit = phrases.find(function (p) { return low.includes(p); });
  if (!hit) return null;
  const i = low.indexOf(hit);
  return low.slice(Math.max(0, i - 30), Math.min(low.length, i + hit.length + 50)).trim();
}

/** Index of what the other radar entities say, used to see whether a trend topic shows up elsewhere. */
function buildCorpus(entities) {
  const items = [];
  (entities || []).forEach(function (e) {
    if (e.category === 'market-trend') return;
    (e.signals || []).forEach(function (s) {
      items.push({ family: s.family, tokens: tokenize(s.title + ' ' + s.text + ' ' + (s.tags || []).join(' ')).join(' '), retrievedAt: s.retrievedAt, entity: e.id });
    });
  });
  return items;
}

function derive(entity, options) {
  const o = options || {};
  const now = o.now;
  const cohort = o.cohort || EMPTY_COHORT;
  const evidence = [];
  const skipped = [];
  const signals = entity.signals || [];
  const category = o.category || entity.category;

  function add(input) {
    try { evidence.push(ev.createEvidence(input)); } catch (err) { if (err instanceof ev.EvidenceError) skipped.push(err.message); else throw err; }
  }
  const base = function (s, method) { return { collectorId: s.collectorId, family: s.family, url: s.url, method: method }; };
  const measures = measuresOf(entity, now);

  // 1. Every signal is a dated mention. Several from one family count once (framework rule P3).
  signals.forEach(function (s) {
    add({
      class: 'measurement', kind: 'signal-mention', claim: s.source + ' lists "' + s.title + '"',
      provenance: base(s, 'collector:' + s.collectorId), observedAt: s.observedAt, retrievedAt: s.retrievedAt, reliability: reliabilityOf(s.collectorId),
      limitations: ['Reported by the source; its own claims are not independently checked.'].concat(s.observedAt ? [] : ['The source gave no date, so recency is unknown.'])
    });
    const lastActive = (s.facts && (s.facts.updatedAt || s.facts.pushedAt || s.facts.lastModified)) || s.observedAt;
    if (lastActive) {
      add({
        class: 'fact', kind: 'activity', claim: s.source + ': last activity on ' + dateOnly(lastActive), value: dateOnly(lastActive),
        provenance: base(s, 'collector:' + s.collectorId), observedAt: lastActive, retrievedAt: s.retrievedAt, reliability: reliabilityOf(s.collectorId), limitations: []
      });
    }
  });

  const cohortNote = 'Percentile among the candidates this radar holds. A search already filtered them for traction, so this says "strong among candidates", not "strong in the market".';
  function rankEvidence(keys, kind, classOf) {
    keys.forEach(function (k) {
      const m = measures[k];
      if (!m) return;
      const p = cohort.percentile(k, m.value);
      if (!p) return; // cohort too small: unknown, not guessed
      add({
        class: classOf(k), kind: kind, value: p.pct, unit: 'percentile',
        claim: LABELS[k] + ': ' + fmt(m.value) + ' (' + p.pct + 'th percentile of ' + p.n + ' candidates)',
        provenance: base(m.signal, 'cohort-percentile'), observedAt: m.signal.observedAt, retrievedAt: m.signal.retrievedAt, reliability: reliabilityOf(m.signal.collectorId),
        limitations: [cohortNote].concat(/starsPerDay/.test(k) ? ['Assumes stars accumulated evenly since the repository was created.'] : [], /weeklyGrowth/.test(k) ? ['Compares the last 7 days with the average week of the last 30, which overlap.'] : [])
      });
    });
  }

  let relevance;
  if (category === 'ai-tech') {
    rankEvidence(VELOCITY_KEYS, 'momentum', function (k) { return /trendingScore/.test(k) ? 'measurement' : 'estimate'; });
    rankEvidence(SCALE_KEYS, 'adoption', function () { return 'measurement'; });
    signals.forEach(function (s) {
      // Builder activity: dated, source-stated signs that someone is still working on it.
      let when = null;
      let note = null;
      let archived = false;
      if (s.family === 'github' && s.kind === 'repo') { when = s.facts.pushedAt; note = 'last push'; archived = Boolean(s.facts.archived); }
      else if (s.family === 'huggingface' && s.kind === 'model') { when = s.facts.lastModified; note = 'last update'; }
      else if (s.family === 'npm') { when = s.facts.publishedAt; note = 'latest release'; }
      if (when) {
        const age = daysBetween(when, now);
        const value = archived ? 10 : age === null ? null : age <= 7 ? 100 : age <= 30 ? 75 : age <= 90 ? 45 : 20;
        if (value !== null) {
          add({
            class: 'fact', kind: 'builder-activity', value: value,
            claim: s.source + ': ' + note + ' ' + dateOnly(when) + (archived ? ' (repository is archived)' : '') + (s.facts.license ? ', licence ' + s.facts.license : ''),
            provenance: base(s, 'collector:' + s.collectorId), observedAt: when, retrievedAt: s.retrievedAt, reliability: reliabilityOf(s.collectorId), limitations: []
          });
        }
      }
      if ((s.family === 'hacker-news' || s.family === 'lobsters') && s.kind === 'story') {
        const points = s.metrics.points !== undefined ? s.metrics.points : s.metrics.score;
        const total = (points || 0) + (s.metrics.comments || 0);
        add({
          class: 'measurement', kind: 'discussion', value: Math.min(100, Math.round(35 * Math.log10(1 + total))), unit: 'index',
          claim: s.source + ': ' + (points || 0) + ' points, ' + (s.metrics.comments || 0) + ' comments',
          provenance: base(s, 'collector:' + s.collectorId), observedAt: s.observedAt, retrievedAt: s.retrievedAt, reliability: reliabilityOf(s.collectorId),
          limitations: ['Index = 35 x log10(1 + points + comments), capped at 100. Attention on a forum is not purchasing demand.']
        });
      }
    });
    const hasArtifact = signals.some(function (s) { return ARTIFACT_KINDS.has(s.kind) || (s.tags || []).includes('show-hn'); });
    const text = signals.map(function (s) { return s.title + ' ' + s.text; }).join(' ');
    const collection = signals.some(function (s) { return ARTIFACT_KINDS.has(s.kind) && COLLECTION.test(s.title + ' ' + s.text); });
    relevance = collection
      ? { label: 'collection', reasons: ['A curated list, course or learning resource rather than a tool or product.'] }
      : hasArtifact
        ? { label: 'artifact', reasons: ['A repository, model, package or launched product was identified.'] }
        : { label: 'discussion_only', reasons: ['Only discussion of a link was seen; no repository, model, package or launch was identified.'] };
  } else if (category === 'business') {
    rankEvidence(PAIN_KEYS, 'pain-intensity', function () { return 'measurement'; });
    signals.forEach(function (s) {
      const q = matchPhrase(s.title + ' ' + s.text, UNMET_PHRASES);
      if (s.family === 'github' && s.facts.state === 'open') {
        add({
          class: 'fact', kind: 'unmet-need', value: 90, claim: 'GitHub: feature request still open, last updated ' + dateOnly(s.facts.updatedAt),
          provenance: base(s, 'collector:' + s.collectorId), observedAt: s.facts.updatedAt, retrievedAt: s.retrievedAt, reliability: reliabilityOf(s.collectorId), limitations: []
        });
      } else if (s.family === 'stackexchange' && s.metrics.answers === 0 && s.facts.isAnswered === false) {
        add({
          class: 'fact', kind: 'unmet-need', value: 90, claim: 'Stack Exchange (' + s.facts.site + '): question has no answers',
          provenance: base(s, 'collector:' + s.collectorId), observedAt: s.retrievedAt, retrievedAt: s.retrievedAt, reliability: reliabilityOf(s.collectorId), limitations: []
        });
      } else if (q) {
        add({
          class: 'inference', kind: 'unmet-need', value: 60, quote: q, claim: s.source + ': wording that states an unmet need',
          provenance: base(s, 'phrase-rule'), observedAt: s.observedAt, retrievedAt: s.retrievedAt, reliability: reliabilityOf(s.collectorId),
          limitations: ['Keyword rule over the text; it can match a rhetorical or unrelated sentence.']
        });
      }
      const pay = matchPhrase(s.title + ' ' + s.text, PAY_PHRASES);
      if (pay) {
        add({
          class: 'inference', kind: 'willingness-to-pay', value: 60, quote: pay, claim: s.source + ': wording that mentions paying',
          provenance: base(s, 'phrase-rule'), observedAt: s.observedAt, retrievedAt: s.retrievedAt, reliability: reliabilityOf(s.collectorId),
          limitations: ['Keyword rule over the text; mentioning payment is not a commitment to pay.']
        });
      }
    });
    relevance = signals.some(function (s) { return s.kind === 'pain-point'; })
      ? { label: 'pain_statement', reasons: ['A problem or feature request stated by real users was identified.'] }
      : { label: 'unknown', reasons: ['No problem statement was identified.'] };
  } else if (category === 'market-trend') {
    const s = signals.find(function (x) { return x.family === 'wikipedia'; });
    if (s) {
      const m = s.metrics;
      if (Number.isFinite(m.weeklyGrowth) && m.total28d >= MIN_TREND_VIEWS) {
        add({
          class: 'measurement', kind: 'trend-momentum', value: Math.round(m.weeklyGrowth * 1000) / 10, unit: 'percent',
          claim: 'Wikipedia (' + s.facts.lang + ') "' + s.title + '": ' + Math.round(m.lastWeek) + ' views last week vs ' + Math.round(m.baselineWeek) + ' per week before (' + (m.weeklyGrowth >= 0 ? '+' : '') + Math.round(m.weeklyGrowth * 100) + '%)',
          provenance: base(s, 'weekly-sums'), observedAt: s.observedAt, retrievedAt: s.retrievedAt, reliability: reliabilityOf(s.collectorId),
          limitations: ['Pageviews measure reader interest in an article, not market demand.', 'Exact arithmetic on four reported weekly sums; one news event can cause a spike.']
        });
      }
      const weekly = s.facts.weekly;
      if (Array.isArray(weekly) && weekly.length === 4) {
        let rises = 0;
        for (let i = 1; i < 4; i++) if (weekly[i] > weekly[i - 1]) rises++;
        add({
          class: 'measurement', kind: 'trend-persistence', value: Math.round((rises / 3) * 100), unit: 'index',
          claim: 'Weekly views ' + weekly.join(' → ') + ' (' + rises + ' of 3 weeks higher than the week before)',
          provenance: base(s, 'weekly-sums'), observedAt: s.observedAt, retrievedAt: s.retrievedAt, reliability: reliabilityOf(s.collectorId),
          limitations: ['Four weeks is a short history; it separates a sustained rise from a one-week spike, nothing more.']
        });
      }
      rankEvidence([TREND_SCALE_KEY], 'trend-scale', function () { return 'estimate'; });
      // Does the topic also appear in what other sources are producing right now?
      const topicTokens = tokenize(s.title).filter(function (t) { return t.length > 2; });
      if (topicTokens.length && Array.isArray(o.corpus)) {
        const phrase = ' ' + topicTokens.join(' ') + ' ';
        const byFamily = new Map();
        o.corpus.forEach(function (c) {
          if ((' ' + c.tokens + ' ').includes(phrase)) {
            const cur = byFamily.get(c.family) || { entities: new Set(), newest: '' };
            cur.entities.add(c.entity);
            if (c.retrievedAt > cur.newest) cur.newest = c.retrievedAt;
            byFamily.set(c.family, cur);
          }
        });
        byFamily.forEach(function (v, family) {
          if (v.entities.size < 2) return; // one stray match is noise
          add({
            class: 'inference', kind: 'trend-corpus', value: v.entities.size, claim: v.entities.size + ' current ' + family + ' items mention "' + s.title + '"',
            provenance: { collectorId: null, family: family, url: null, method: 'keyword-match' }, observedAt: v.newest, retrievedAt: v.newest, reliability: 'C',
            limitations: ['Keyword match on titles and descriptions; may include unrelated items.']
          });
        });
      }
    }
    relevance = s ? { label: 'tracked_topic', reasons: ['A Wikipedia article chosen as a topic to track.'] } : { label: 'unknown', reasons: ['No pageview series was available.'] };
  } else {
    relevance = { label: 'unknown', reasons: ['Unsupported category.'] };
  }

  const relRec = signals.length ? signals.map(function (s) { return s.retrievedAt; }).sort().pop() : null;
  if (relRec) {
    add({
      class: 'inference', kind: 'relevance', claim: 'Relevance rule result: ' + relevance.label, value: relevance.label,
      provenance: { collectorId: null, family: 'radar-rules', url: null, method: 'radar-relevance@1' }, observedAt: relRec, retrievedAt: relRec, reliability: 'C',
      limitations: ['English keyword rules; text in other languages is not judged.']
    });
  }
  return {
    evidence: evidence, skipped: skipped,
    relevance: { label: relevance.label, score: null, matched: [], reasons: relevance.reasons, method: 'radar-relevance@1' }
  };
}

module.exports = { derive, buildCorpus, LABELS, UNMET_PHRASES, PAY_PHRASES, MIN_TREND_VIEWS };
