'use strict';
/**
 * Collector registry: static metadata for every data source.
 *
 * - `family` is the unit of independence. Several adapters can belong to one
 *   family (all Google News searches are one index), and evidence counts
 *   families, never adapters.
 * - `license.commercialUse` is 'allowed' only when the source's terms were
 *   read and permit it. Nothing is 'allowed' today: terms were not reviewed,
 *   so every collector is treated as personal-use-only until someone does.
 *   'restricted' means the terms (as reported) require an agreement.
 * - `observedAtBasis` says what an observation timestamp means for the source:
 *   'publication' (the item's own date), 'retrieval' (the source offers no date,
 *   so the time we asked is the only time we know) or 'none'.
 *
 * See docs/DATA_SOURCES.md and docs/strategy/RESEARCH.md for the evidence.
 */

const { RADAR_COLLECTORS: CORE_RADAR_COLLECTORS } = require('./radar-sources');
const feeds = require('./feeds');
const RADAR_COLLECTORS = Object.freeze(CORE_RADAR_COLLECTORS.concat(feeds.RADAR_COLLECTORS));

const VERIFIED_ON = '2026-12-15';

const COMMERCIAL = Object.freeze({ ALLOWED: 'allowed', RESTRICTED: 'restricted', UNVERIFIED: 'unverified' });

/** Product-discovery adapters (the original engine). The radar collectors are in radar-sources.js. */
const PRODUCT_COLLECTORS = [
  {
    id: 'reddit-didntknowiwantedthat',
    adapterName: 'Reddit Viral Gadgets',
    sourceLabel: 'Reddit r/DidntKnowIWantedThat',
    family: 'reddit',
    categories: ['product'],
    kind: 'discussion',
    reliability: 'C',
    observedAtBasis: 'publication',
    regions: ['global'],
    requiresKey: false,
    enabledByDefault: false,
    enableEnvVar: 'RADAR_ENABLE_REDDIT',
    disabledReason: 'Reddit answered unauthenticated requests with HTTP 403 (JSON) and 404 (RSS) when probed on 2026-12-15. Set RADAR_ENABLE_REDDIT=1 only if you have legitimate access.',
    budget: null,
    license: {
      personalUse: 'unverified',
      commercialUse: COMMERCIAL.RESTRICTED,
      termsUrl: null,
      notes: 'Commercial use of the Reddit Data API reportedly needs Reddit approval (vendor-reported, not read from Reddit). GummySearch closed over exactly this.'
    },
    verifiedOn: VERIFIED_ON
  },
  {
    id: 'hacker-news-search',
    adapterName: 'Hacker News Show/Hardware',
    sourceLabel: 'Hacker News Hardware Signal',
    family: 'hacker-news',
    categories: ['product', 'ai-tech'],
    kind: 'discussion',
    reliability: 'B',
    observedAtBasis: 'publication',
    regions: ['global'],
    requiresKey: false,
    enabledByDefault: true,
    budget: { perHour: 10000, basis: 'official (HN Search API page, per IP)' },
    license: {
      personalUse: 'unverified',
      commercialUse: COMMERCIAL.UNVERIFIED,
      termsUrl: 'https://hn.algolia.com/api',
      notes: 'The API page documents the rate limit but was not checked for a commercial-use statement.'
    },
    verifiedOn: VERIFIED_ON
  },
  {
    id: 'google-autocomplete',
    adapterName: 'Google Buyer-Intent Autocomplete',
    sourceLabel: 'Google Buyer-Intent Signal',
    family: 'google-autocomplete',
    categories: ['product', 'market-trend'],
    kind: 'measurement',
    reliability: 'B',
    observedAtBasis: 'retrieval',
    regions: ['global'],
    requiresKey: false,
    enabledByDefault: true,
    budget: null,
    license: {
      personalUse: 'unverified',
      commercialUse: COMMERCIAL.UNVERIFIED,
      termsUrl: null,
      notes: 'Unofficial public endpoint with no published terms or limits that were located. Light use only.'
    },
    verifiedOn: VERIFIED_ON
  },
  ...[
    ['google-news-amazon', 'Google News: Amazon trend headlines'],
    ['google-news-tiktok-gifts', 'Google News: TikTok / gift trend headlines'],
    ['google-news-aliexpress', 'Google News: AliExpress / Alibaba headlines'],
    ['google-news-kickstarter', 'Google News: Kickstarter / smart-home headlines']
  ].map(function (pair) {
    return {
      id: pair[0],
      adapterName: pair[1],
      sourceLabel: pair[1],
      family: 'google-news',
      categories: ['product'],
      kind: 'listing',
      reliability: 'D',
      observedAtBasis: 'publication',
      regions: ['global'],
      requiresKey: false,
      enabledByDefault: true,
      budget: null,
      license: {
        personalUse: 'unverified',
        commercialUse: COMMERCIAL.UNVERIFIED,
        termsUrl: null,
        notes: 'Search-result headlines from one index. Terms of the RSS feed were not located. Headlines are frequently listicles, not products.'
      },
      verifiedOn: VERIFIED_ON
    };
  })
];

/** Every known collector: product adapters first, then the radar collectors. */
const COLLECTORS = Object.freeze(PRODUCT_COLLECTORS.concat(feeds.PRODUCT_COLLECTORS).map(function (c) { return Object.assign({ pipeline: 'product' }, c); }).concat(RADAR_COLLECTORS));

/** Samples shipped with the app are not a collector, but they have a family and a label. */
const SAMPLE_SOURCE_LABEL_PREFIX = 'Sample data';

function byId(id) {
  return COLLECTORS.find(function (c) { return c.id === id; }) || null;
}

function byAdapterName(name) {
  return COLLECTORS.find(function (c) { return c.adapterName === name; }) || null;
}

function bySourceLabel(label) {
  return COLLECTORS.find(function (c) { return c.sourceLabel === label; }) || null;
}

/** True when the source has not been cleared for commercial use. */
function isPersonalUseOnly(collector) {
  return !collector || !collector.license || collector.license.commercialUse !== COMMERCIAL.ALLOWED;
}

/**
 * Policy decision for one collector given the environment.
 * @returns {{enabled:boolean, status?:string, reason?:string}}
 */
function collectorPolicy(collector, env) {
  const e = env || process.env;
  if (!collector) return { enabled: true };
  if (!collector.enabledByDefault && !(collector.enableEnvVar && e[collector.enableEnvVar] === '1')) {
    return { enabled: false, status: 'disabled', reason: collector.disabledReason || 'Disabled by default' };
  }
  if (e.RADAR_COMMERCIAL_MODE === '1' && isPersonalUseOnly(collector)) {
    return {
      enabled: false,
      status: 'excluded_commercial_mode',
      reason: 'Commercial mode is on and this source has not been cleared for commercial use (' + collector.license.commercialUse + ').'
    };
  }
  return { enabled: true };
}

/** Public, secret-free description used by the API and the settings screen. */
function describe(collector, env) {
  const policy = collectorPolicy(collector, env);
  return {
    id: collector.id,
    adapterName: collector.adapterName,
    sourceLabel: collector.sourceLabel,
    family: collector.family,
    categories: collector.categories.slice(),
    kind: collector.kind,
    reliability: collector.reliability,
    observedAtBasis: collector.observedAtBasis,
    regions: collector.regions.slice(),
    requiresKey: collector.requiresKey,
    pipeline: collector.pipeline,
    optionalKeyEnv: collector.optionalKeyEnv || null,
    keyConfigured: Boolean(collector.optionalKeyEnv && (env || process.env)[collector.optionalKeyEnv]),
    enabled: policy.enabled,
    status: policy.enabled ? 'enabled' : policy.status,
    statusReason: policy.reason || null,
    personalUseOnly: isPersonalUseOnly(collector),
    license: Object.assign({}, collector.license),
    budget: collector.budget ? Object.assign({}, collector.budget) : null,
    verifiedOn: collector.verifiedOn
  };
}

module.exports = {
  COLLECTORS,
  COMMERCIAL,
  SAMPLE_SOURCE_LABEL_PREFIX,
  byId,
  byAdapterName,
  bySourceLabel,
  isPersonalUseOnly,
  collectorPolicy,
  describe
};
