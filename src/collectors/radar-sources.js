'use strict';
/**
 * Metadata of the "radar" collectors: the sources behind the AI & Technology,
 * Business and Market-trend categories (the product adapters live in registry.js).
 *
 * This file is data only. The code that talks to each source is in
 * src/radar/collectors/<name>.js and is matched to these entries by `id`.
 *
 * Licensing: every entry is `commercialUse: 'unverified'` because nobody has read
 * each source's terms for commercial reuse. They are therefore personal-use only
 * and are excluded when RADAR_COMMERCIAL_MODE=1. Do not change a source to
 * 'allowed' without reading its terms and recording where you read them.
 *
 * Budgets are the limits we enforce ourselves (see src/radar/budget.js). Where the
 * source publishes a limit we use it; otherwise we pick a polite one and say so.
 */

const VERIFIED_ON = '2026-12-25';

/** Fill the fields every radar collector shares so each entry stays short. */
function source(def) {
  return Object.assign({
    kind: 'listing',
    reliability: 'C',
    observedAtBasis: 'publication',
    regions: ['global'],
    requiresKey: false,        // true would mean the collector cannot run without a key
    optionalKeyEnv: null,      // name of an env var that RAISES limits when set (never a secret itself)
    enabledByDefault: true,
    pipeline: 'radar',
    verifiedOn: VERIFIED_ON
  }, def);
}

const unverified = (termsUrl, notes) => ({
  personalUse: 'unverified',
  commercialUse: 'unverified',
  termsUrl: termsUrl,
  notes: notes
});

const RADAR_COLLECTORS = Object.freeze([
  source({
    id: 'github-new-repos',
    adapterName: 'GitHub new repositories',
    sourceLabel: 'GitHub new repositories',
    family: 'github',
    categories: ['ai-tech', 'market-trend'],
    kind: 'measurement',
    reliability: 'B',
    observedAtBasis: 'retrieval',
    optionalKeyEnv: 'GITHUB_TOKEN',
    budget: { perMinute: 10, perHour: 60, basis: 'official: unauthenticated search 10/min, core 60/h; a token raises both (GITHUB_TOKEN, optional)' },
    license: unverified('https://docs.github.com/en/site-policy/github-terms/github-terms-of-service',
      'Stars, forks and dates are read from the public REST API. GitHub terms and the Acceptable Use Policy apply; reuse of the data in a product was not reviewed.')
  }),
  source({
    id: 'github-issue-demand',
    adapterName: 'GitHub most-requested features',
    sourceLabel: 'GitHub most-requested features',
    family: 'github',
    categories: ['business', 'ai-tech'],
    kind: 'discussion',
    reliability: 'B',
    optionalKeyEnv: 'GITHUB_TOKEN',
    budget: { perMinute: 10, perHour: 60, basis: 'shares the GitHub search budget' },
    license: unverified('https://docs.github.com/en/site-policy/github-terms/github-terms-of-service',
      'Open issues with many reactions are public. Issue text belongs to its authors; only titles and counts are kept.')
  }),
  source({
    id: 'huggingface-trending',
    adapterName: 'Hugging Face trending',
    sourceLabel: 'Hugging Face trending',
    family: 'huggingface',
    categories: ['ai-tech'],
    kind: 'measurement',
    reliability: 'B',
    observedAtBasis: 'retrieval',
    budget: { perMinute: 20, basis: 'self-imposed politeness limit (Hugging Face documents limits but publishes no figures)' },
    license: unverified('https://huggingface.co/terms-of-service',
      'Public model and Space listings (likes, downloads, trending score). Each model has its own licence; this tool stores only metadata.')
  }),
  source({
    id: 'npm-ai-packages',
    adapterName: 'npm AI and agent packages',
    sourceLabel: 'npm AI and agent packages',
    family: 'npm',
    categories: ['ai-tech'],
    kind: 'measurement',
    reliability: 'B',
    observedAtBasis: 'retrieval',
    budget: { perMinute: 30, basis: 'self-imposed politeness limit (npm publishes none that was located)' },
    license: unverified('https://docs.npmjs.com/policies/terms',
      'Registry search metadata and the public downloads API (daily counts). npm terms were not reviewed for reuse.')
  }),
  source({
    id: 'hacker-news-show',
    adapterName: 'Hacker News Show HN',
    sourceLabel: 'Hacker News Show HN',
    family: 'hacker-news',
    categories: ['ai-tech'],
    kind: 'discussion',
    reliability: 'B',
    budget: { perHour: 10000, basis: 'official (HN Search API page, per IP)' },
    license: unverified('https://hn.algolia.com/api', 'Same API as the product signal. Titles, points and comment counts only.')
  }),
  source({
    id: 'hacker-news-asks',
    adapterName: 'Hacker News unmet needs',
    sourceLabel: 'Hacker News unmet needs',
    family: 'hacker-news',
    categories: ['business'],
    kind: 'discussion',
    reliability: 'C',
    budget: { perHour: 10000, basis: 'official (HN Search API page, per IP)' },
    license: unverified('https://hn.algolia.com/api', 'Comments are written by users; only a short excerpt, the link and counts are stored.')
  }),
  source({
    id: 'lobsters-hottest',
    adapterName: 'Lobsters hottest',
    sourceLabel: 'Lobsters hottest',
    family: 'lobsters',
    categories: ['ai-tech'],
    kind: 'discussion',
    reliability: 'C',
    budget: { perMinute: 6, basis: 'self-imposed politeness limit (no published limit located)' },
    license: unverified('https://lobste.rs/about', 'Small invite-only community. Terms for reuse were not located.')
  }),
  source({
    id: 'producthunt-feed',
    adapterName: 'Product Hunt launches',
    sourceLabel: 'Product Hunt launches',
    family: 'producthunt',
    categories: ['ai-tech', 'business', 'product'],
    kind: 'listing',
    reliability: 'C',
    budget: { perMinute: 6, basis: 'self-imposed politeness limit' },
    license: unverified('https://www.producthunt.com/terms',
      'Public Atom feed of recent launches (title, short text, date; no vote counts). The GraphQL API is non-commercial by default and needs a token, so it is not used.')
  }),
  source({
    id: 'stackexchange-unmet',
    adapterName: 'Stack Exchange unanswered needs',
    sourceLabel: 'Stack Exchange unanswered needs',
    family: 'stackexchange',
    categories: ['business'],
    kind: 'discussion',
    reliability: 'B',
    optionalKeyEnv: 'STACKEXCHANGE_KEY',
    budget: { perDay: 300, basis: 'observed: quota_max 300 per day without a key (response field); a free key raises it' },
    license: unverified('https://stackoverflow.com/legal/api-terms-of-use',
      'Posts are CC BY-SA 4.0 (the API returns content_license per item), so attribution is required. API terms of use were not reviewed for commercial reuse.')
  }),
  source({
    id: 'wikipedia-pageviews',
    adapterName: 'Wikipedia pageviews',
    sourceLabel: 'Wikipedia pageviews',
    family: 'wikipedia',
    categories: ['market-trend'],
    kind: 'measurement',
    reliability: 'A',
    observedAtBasis: 'publication',
    budget: { perMinute: 60, basis: 'self-imposed politeness limit; Wikimedia asks for a descriptive User-Agent' },
    license: unverified('https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use',
      'Daily article view counts from the Wikimedia analytics API. A descriptive User-Agent is sent. Reuse terms for the counts were not reviewed.')
  })
]);

module.exports = { RADAR_COLLECTORS, VERIFIED_ON };
