'use strict';
/**
 * The source packet: everything the "In a nutshell" feature may know about one item, and nothing else.
 *
 * Why a packet and not the raw record: a stored item mixes three kinds of text.
 *   1. text the SOURCE wrote (a repository description, a product tagline, a post, a headline);
 *   2. lines OUR collectors wrote ("Feature requested in x (633 reactions)", "Hugging Face Space (gradio)");
 *   3. numbers, scores, notes and marks that belong to the radar or to the user.
 * Only the first kind says what the thing is, so only the first kind goes in. Collector lines, scores, the
 * evidence assessment and the user's notes never reach the model, which also means a summary cannot repeat
 * or distort them.
 *
 * Every text is flattened to plain text (no markup, no invisible characters) and capped. The packet is
 * data: nothing in it is ever an instruction, whatever it says.
 *
 * The packet is also what the cache key is made of, so when a source changes its description the packet
 * hash changes and the old summary is not reused.
 */
const crypto = require('crypto');
const { clean, wordsOf, firstSentences, dominantScript } = require('./text');

const MAX_PARTS = 6;
const MAX_TOTAL = 1600;    // characters of source material per item
const MAX_PART = 500;
const MAX_TITLE = 200;
const MAX_FACT = 80;
const MAX_TAGS = 6;
const MIN_WORDS_FOR_AI = 4;
const GENERIC_TAGS = new Set(['launch', 'show-hn', 'ask-hn', 'wikipedia', 'en', 'ar']);

/**
 * How to read each kind of signal ("family/kind"):
 *   title  what the title is: 'name' (an identifier or product name, not a sentence) or prose the author
 *          wrote ('headline', 'question', 'request')
 *   text   the role of the `text` field when the SOURCE wrote it, or null when it is a collector line
 *   facts  structured attributes worth passing on, with the label the model sees
 * A kind that is not listed is read the safe way: its title is a headline and its text is ignored.
 */
const RULES = ({
  'github/repo': { title: 'name', text: 'description' },
  'github/pain-point': { title: 'request', text: null, facts: { repo: 'Project' } },
  'hacker-news/story': { title: 'headline', text: 'post' },
  'hacker-news/pain-point': { title: 'question', text: 'post' },
  'huggingface/model': { title: 'name', text: null, facts: { pipelineTag: 'Task', author: 'Author' } },
  'huggingface/space': { title: 'name', text: null, facts: { sdk: 'App framework' } },
  'npm/package': { title: 'name', text: 'description' },
  'producthunt/launch': { title: 'name', text: 'tagline' },
  'lobsters/story': { title: 'headline', text: 'description' },
  'stackexchange/pain-point': { title: 'question', text: null, facts: { site: 'Asked on' } },
  'wikipedia/topic-series': { title: 'name', text: null }
});
// Publisher feeds (radar pipeline): the headline is the title and the feed's own short description is the text.
const FEED_RULE = Object.freeze({ title: 'headline', text: 'description' });
['techcrunch', 'theverge', 'arstechnica', 'huggingface-blog', 'geektime', 'techtime', 'globes', 'devto'].forEach(function (fam) { RULES[fam + '/story'] = FEED_RULE; });
RULES['huggingface-papers/paper'] = FEED_RULE;
Object.freeze(RULES);
const DEFAULT_RULE = Object.freeze({ title: 'headline', text: null });

/** Roles that say what the thing IS (as opposed to a headline that merely mentions it). */
const DESCRIPTIVE = Object.freeze(['description', 'tagline', 'post', 'intro', 'problem', 'solution']);
const PRIORITY = Object.freeze(DESCRIPTIVE.concat(['request', 'question', 'headline']));

function norm(text) {
  return String(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** A part adds nothing when almost all of its words already appear in a part we keep ("Show: X" after the description "X"). */
function repeats(words, kept) {
  return kept.some(function (set) { return words.filter(function (w) { return set.has(w); }).length / words.length >= 0.85; });
}

/** Parts in reading order (what the thing is first, then headlines), without repeats, within the size budget. */
function arrange(parts) {
  const sorted = parts.map(function (p, i) { return { p: p, i: i }; }).sort(function (a, b) {
    return (PRIORITY.indexOf(a.p.role) - PRIORITY.indexOf(b.p.role)) || (a.i - b.i);
  }).map(function (x) { return x.p; });
  const out = [];
  const kept = [];
  let total = 0;
  sorted.forEach(function (p) {
    const words = norm(p.text).split(' ').filter(Boolean);
    if (!words.length || repeats(words, kept)) return;
    if (out.length >= MAX_PARTS || total + p.text.length > MAX_TOTAL) return;
    kept.push(new Set(words));
    out.push(p);
    total += p.text.length;
  });
  return out;
}

function part(role, from, text, max) {
  const t = clean(text, max || MAX_PART);
  return t ? { role: role, from: clean(from, 80), text: t } : null;
}

function finish(base, parts, facts, tags) {
  const arranged = arrange(parts.filter(Boolean));
  const descriptive = arranged.filter(function (p) { return DESCRIPTIVE.indexOf(p.role) !== -1; });
  const words = arranged.reduce(function (n, p) { return n + wordsOf(p.text).length; }, 0);
  // 'described'  the source wrote something about it
  // 'headline'   only a headline-like title (a restatement is all there is to give)
  // 'facts'      only structured facts (an AI model's task, an app's framework)
  // 'bare'       a name and nothing else: there is nothing to explain
  let level = 'bare';
  if (descriptive.length) level = 'described';
  else if (words >= MIN_WORDS_FOR_AI) level = 'headline';
  else if (facts.length && (base.kind === 'model' || base.kind === 'space')) level = 'facts';
  const packet = Object.assign({}, base, { parts: arranged, facts: facts.slice(0, 4), tags: tags, level: level, words: words, aiWorthy: level === 'facts' || (level === 'described' && words >= MIN_WORDS_FOR_AI) });
  packet.hash = crypto.createHash('sha256').update(JSON.stringify([packet.id, packet.category, packet.kind, packet.title, packet.parts, packet.facts, packet.tags])).digest('hex').slice(0, 32);
  return packet;
}

/** The packet of a radar entity (AI & tech, business, trends). The user's mark and note are never read. */
function packetOfEntity(e) {
  const parts = [];
  const facts = [];
  const tags = [];
  (e.signals || []).forEach(function (s) {
    const rule = RULES[s.family + '/' + s.kind] || DEFAULT_RULE;
    if (rule.title !== 'name') parts.push(part(rule.title, s.source, s.title, 240));
    if (rule.text) parts.push(part(rule.text, s.source, s.text));
    Object.keys(rule.facts || {}).forEach(function (k) {
      const v = s.facts && s.facts[k];
      if (typeof v === 'string' && clean(v, MAX_FACT)) facts.push({ label: rule.facts[k], value: clean(v, MAX_FACT) });
    });
    (s.tags || []).forEach(function (t) {
      const c = clean(t, 30).toLowerCase();
      if (c && !GENERIC_TAGS.has(c) && tags.indexOf(c) === -1) tags.push(c);
    });
  });
  if (!(e.signals || []).length && e.title) parts.push(part('headline', '', e.title, 240));
  const uniqueFacts = facts.filter(function (f, i) { return facts.findIndex(function (g) { return g.label === f.label && g.value === f.value; }) === i; });
  return finish({ id: e.id, category: e.category, kind: e.kind, title: clean(e.title, MAX_TITLE) }, parts, uniqueFacts, tags.slice(0, MAX_TAGS));
}

/** The packet of a product from the product list: its headlines, and the problem and solution when someone wrote them. */
function packetOfProduct(p) {
  const parts = [];
  const seen = new Set();
  (p.sources || []).forEach(function (s) {
    const t = clean(s && s.title, 240);
    if (t && !seen.has(t) && seen.size < 3) { seen.add(t); parts.push(part('headline', s.source, t, 240)); }
  });
  if (!seen.size && p.title) parts.push(part('headline', p.originSource, p.title, 240));
  // What a source wrote about it (a feed's own description): the only product text that is not a headline.
  (p.sources || []).slice(0, 3).forEach(function (s) { if (s && s.text) parts.push(part('description', s.source, s.text)); });
  parts.push(part('problem', p.originSource, p.problem));
  parts.push(part('solution', p.originSource, p.solution));
  return finish({ id: p.id, category: 'product', kind: 'product', title: clean(p.title, MAX_TITLE) }, parts, [], []);
}

/** Add text found at open time (the introduction of a trend topic). The hash changes with it. */
function withIntro(packet, intro) {
  if (!intro || !intro.text) return packet;
  const p = part('intro', intro.from, intro.text, 700);
  if (!p) return packet;
  return finish({ id: packet.id, category: packet.category, kind: packet.kind, title: packet.title }, packet.parts.concat([p]), packet.facts, packet.tags);
}

/**
 * The source's own words, shortened: up to two sentences of the most descriptive part, with links removed.
 * Null when the source wrote nothing about the thing (a headline repeats the title, so it is not an excerpt).
 * @returns {{text:string, role:string, from:string, textScript:'ar'|'latin'|'other'|'none'}|null}
 */
function excerptOf(packet) {
  const p = packet.parts.find(function (x) { return DESCRIPTIVE.indexOf(x.role) !== -1; });
  if (!p) return null;
  const text = firstSentences(p.text.replace(/\b(?:https?:\/\/|www\.)\S+/gi, ' ').replace(/\s+/g, ' ').trim(), 2, 280);
  return text ? { text: text, role: p.role, from: p.from, textScript: dominantScript(text) } : null;
}

/** What a summary was written from, as short labels for the screen: [{role, from}], without repeats. */
function basisOf(packet) {
  const out = [];
  packet.parts.forEach(function (p) {
    if (!out.some(function (b) { return b.role === p.role && b.from === p.from; })) out.push({ role: p.role, from: p.from });
  });
  if (packet.facts.length) out.push({ role: 'facts', from: '' });
  return out;
}

module.exports = { packetOfEntity, packetOfProduct, withIntro, excerptOf, basisOf, RULES, DESCRIPTIVE, MIN_WORDS_FOR_AI };
