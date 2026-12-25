'use strict';
/**
 * Topics tracked by the Wikipedia pageviews collector. Wikipedia pageviews are the
 * one trend measure that needs no history of our own: the API returns the daily
 * series, so growth can be computed on the first run.
 *
 * Topics are plain Wikipedia article titles in an edition (en or ar). The user
 * can add or remove topics in Settings; the list is stored in the database.
 * Titles that do not exist are skipped and reported, never guessed.
 */

const LANGS = Object.freeze(['en', 'ar']);

const DEFAULT_TOPICS = Object.freeze([
  { title: 'Large language model', lang: 'en' },
  { title: 'Artificial intelligence', lang: 'en' },
  { title: 'Retrieval-augmented generation', lang: 'en' },
  { title: 'Model Context Protocol', lang: 'en' },
  { title: 'Vibe coding', lang: 'en' },
  { title: 'Home automation', lang: 'en' },
  { title: 'Heat pump', lang: 'en' },
  { title: 'Electric bicycle', lang: 'en' },
  { title: 'Solar panel', lang: 'en' },
  { title: 'Dropshipping', lang: 'en' },
  { title: 'Creator economy', lang: 'en' },
  { title: 'Telehealth', lang: 'en' },
  { title: 'Software as a service', lang: 'en' },
  { title: 'Cryptocurrency', lang: 'en' },
  { title: 'ذكاء اصطناعي', lang: 'ar' },
  { title: 'تجارة إلكترونية', lang: 'ar' }
]);

const MAX_TOPICS = 40;

/** Validate user input: returns a clean {title, lang} or null. */
function cleanTopic(input) {
  if (!input || typeof input.title !== 'string') return null;
  const title = input.title.replace(/[\u0000-\u001f<>#?/\\]/g, ' ').replace(/\s+/g, ' ').trim();
  const lang = LANGS.includes(input.lang) ? input.lang : 'en';
  if (title.length < 2 || title.length > 80) return null;
  return { title: title, lang: lang };
}

/** Clean a whole list: valid entries only, no duplicates, capped. */
function cleanTopics(list) {
  const seen = new Set();
  const out = [];
  (Array.isArray(list) ? list : []).forEach(function (t) {
    const c = cleanTopic(t);
    if (!c) return;
    const key = c.lang + ':' + c.title.toLowerCase();
    if (seen.has(key) || out.length >= MAX_TOPICS) return;
    seen.add(key);
    out.push(c);
  });
  return out;
}

module.exports = { DEFAULT_TOPICS, LANGS, MAX_TOPICS, cleanTopic, cleanTopics };
