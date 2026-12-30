'use strict';
/**
 * "In a nutshell" ("باختصار، ما الفكرة؟"): a plain-language sentence or two under an opportunity's title.
 *
 *   content.js   the packet: only text the SOURCE wrote about the item, flattened, capped and hashed
 *   prompt.js    the prompt (source text only between markers) and the checks on what the model writes back
 *   ollama.js    the local model (the same OLLAMA_* settings as the sales-copy generator; nothing is installed)
 *   intro.js     a trend topic's Wikipedia introduction, fetched when the topic is opened
 *   cache.js     summaries remembered per item, language and content, in a small file beside the database
 *   service.js   what to show: summary, excerpt, or an explicit "not enough information"
 *   router.js    GET /api/v2/opportunities/:id/nutshell
 *
 * This feature is display-only. It does not import any scorer, never writes to the database and is never
 * called during a refresh; tests in test/nutshell-isolation.test.js hold it to that.
 *
 * @param {{dbFile:string, find:Function, now?:Function, offline?:boolean, ollama?:object, intro?:object, log?:Function}} options
 *   dbFile   only its folder is used: the cache file lives beside it
 *   find     (id) -> { kind: 'entity'|'product', item } | null, read-only (supplied by app.js)
 *   offline  a test app: no model and no Wikipedia unless a replacement is passed in explicitly
 *   ollama   replaces the model client; intro replaces the Wikipedia lookup (tests)
 *   launcher starts the installed model program when it is not running (src/local-model/launcher.js, supplied by app.js)
 */
const path = require('path');
const { createCache } = require('./cache');
const { createOllama } = require('./ollama');
const { createIntro } = require('./intro');
const { createService } = require('./service');
const { createRouter } = require('./router');

/** What a test app uses for a trend topic's introduction: Wikipedia is never contacted. */
const OFFLINE_INTRO = Object.freeze({ lookup: async function () { return { ok: false, reason: 'unavailable' }; } });

function createNutshell(options) {
  const now = options.now || Date.now;
  const log = options.log;
  const cache = createCache({ file: path.join(path.dirname(options.dbFile), 'nutshell-cache.json'), now: now, log: log });
  // The model's health checks use the real clock, never an injected test clock.
  const ollama = options.ollama || createOllama(options.offline ? { env: { RADAR_NUTSHELL_AI: 'off' } } : { launcher: options.launcher });
  const intro = options.intro || (options.offline ? OFFLINE_INTRO : createIntro({ cache: cache, now: now }));
  const service = createService({ find: options.find, cache: cache, ollama: ollama, intro: intro, translator: options.translator || null, now: now });
  return { router: createRouter(service, { log: log }), service: service, cache: cache, ollama: ollama, translator: options.translator || null };
}

module.exports = { createNutshell };
