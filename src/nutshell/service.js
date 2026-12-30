'use strict';
/**
 * "In a nutshell": what to show under an opportunity's title, and how to get it.
 *
 * One question, answered in the most honest way that is available right now:
 *
 *   ai            a plain-language summary written by the local model from the source's own text,
 *                 checked on the way out, and remembered so the next open is instant
 *   excerpt       the source's own first sentences, labelled as an excerpt, when no model can be used
 *   insufficient  an explicit "the source says too little to explain this" (never a guess)
 *   pending       (quick requests only) the model is being asked; the page shows a placeholder
 *
 * What this module never does: change, store or look at a score, a confidence value, an evidence status or
 * an assessment; write to the database; run during a refresh. It is asked about ONE item, when that item is
 * opened. Source text is data: it only ever reaches the model between the markers built in prompt.js, and
 * whatever the model writes back is checked before it is shown (prompt.validateOutput).
 *
 * Dependencies are passed in, so the tests can replace the database lookup, the model and Wikipedia:
 *   find(id)  -> { kind: 'entity'|'product', item } | null      (read-only)
 *   cache     summary cache (cache.js)
 *   ollama    { settings(), probe(signal), chat(messages, {model, signal}) }   (ollama.js)
 *   intro     { lookup(topic, signal) }                                         (intro.js)
 */
const crypto = require('crypto');
const { packetOfEntity, packetOfProduct, withIntro, excerptOf, basisOf } = require('./content');
const { validateTranslation, PROMPT_VERSION, buildMessages, buildTranslation, buildBackTranslation, roundTripOk, validateOutput, groundingOf } = require('./prompt');
const { topicOf } = require('./intro');

const MAX_QUEUE = 4;   // one summary is written at a time (a laptop CPU); a few more may wait, the rest get the excerpt

/**
 * Every reason code the service can send, in `modelReason` (why there is no AI summary) and `reason` (why there is
 * nothing to show). The screen has a text for each in both languages; test/nutshell-ui.test.js holds the two lists together.
 */
const REASONS = Object.freeze({
  model: Object.freeze(['disabled', 'ollama-unreachable', 'ollama-not-installed', 'ollama-start-failed', 'no-model-installed', 'recent-failure', 'model-timeout', 'model-error', 'invalid-output', 'model-declined', 'busy', 'short-source', 'source-language', 'model-no-arabic', 'source-arabic']),
  insufficient: Object.freeze(['title-only', 'no-description', 'intro-unavailable', 'headline-only', 'facts-only'])
});

/** Why the model could not be used, in the words of the screen's hint line. */
const PROBE_REASONS = Object.freeze({ disabled: 'disabled', unreachable: 'ollama-unreachable', 'no-model': 'no-model-installed', 'recent-failure': 'recent-failure' });
/** Why the radar could not start the model itself (set by the model client; anything else is ignored). */
const START_REASONS = Object.freeze(['ollama-not-installed', 'ollama-start-failed']);
const CHAT_REASONS = Object.freeze({ timeout: 'model-timeout', unreachable: 'ollama-unreachable', 'no-model': 'no-model-installed', 'model-error': 'model-error', 'bad-response': 'model-error' });

/** One task at a time, a short waiting line, and tasks whose reader has left are dropped before they start. */
function createQueue(max) {
  let running = false;
  const waiting = [];
  function pump() {
    if (running) return;
    const job = waiting.shift();
    if (!job) return;
    if (job.signal && job.signal.aborted) { job.resolve({ aborted: true }); return pump(); }
    running = true;
    Promise.resolve().then(job.task).then(job.resolve, function () { job.resolve({ ok: false, modelReason: 'model-error' }); }).then(function () { running = false; pump(); });
  }
  return {
    run: function (task, signal) {
      if (waiting.length >= max) return Promise.resolve({ ok: false, modelReason: 'busy' });
      return new Promise(function (resolve) { waiting.push({ task: task, signal: signal, resolve: resolve }); pump(); });
    },
    size: function () { return waiting.length + (running ? 1 : 0); }
  };
}

/**
 * @param {{find:Function, cache:object, ollama:object, intro:object, now?:Function}} deps
 */
function createService(deps) {
  const now = deps.now || Date.now;
  const queue = createQueue(MAX_QUEUE);
  const flights = new Map();   // cache key -> { waiters, ctrl, promise }: one model run per summary, however many readers wait

  /** Every response has the same fields; unknown stays null. */
  function answer(id, lang, patch) {
    return Object.assign({
      ok: true, id: id, lang: lang, mode: 'insufficient', text: null, textScript: null, from: null, sourceUrl: null,
      model: null, reason: null, modelReason: null, basis: [], cached: false, generatedAt: null, next: 'done'
    }, patch);
  }

  /** Join (or start) the single model run for this key. Resolves {aborted:true} when this reader leaves. */
  function share(key, signal, start) {
    let f = flights.get(key);
    if (f && f.ctrl.signal.aborted) f = null;   // that run was cancelled a moment ago: start a fresh one
    if (!f) {
      const ctrl = new AbortController();
      f = { waiters: 0, ctrl: ctrl, promise: null };
      const mine = f;
      f.promise = start(ctrl.signal).finally(function () { if (flights.get(key) === mine) flights.delete(key); });
      flights.set(key, f);
    }
    const flight = f;
    flight.waiters++;
    return new Promise(function (resolve) {
      let left = false;
      const leave = function () {
        if (left) return;
        left = true;
        flight.waiters--;
        if (flight.waiters <= 0) flight.ctrl.abort();   // nobody is waiting any more: stop the model
        resolve({ aborted: true });
      };
      if (signal) { if (signal.aborted) { leave(); return; } signal.addEventListener('abort', leave, { once: true }); }
      const settle = function (value) {
        if (left) return;
        left = true;
        if (signal) signal.removeEventListener('abort', leave);
        resolve(value);
      };
      flight.promise.then(settle, function () { settle({ ok: false, modelReason: 'model-error' }); });
    });
  }

  /** Ask the model once, check what it wrote, remember the outcome. Never throws. */
  async function generate(key, packet, lang, model, signal) {
    if (signal && signal.aborted) return { aborted: true };   // everyone who wanted this left while it waited in line
    const messages = buildMessages(packet, lang, crypto.randomBytes(8).toString('hex'));
    return runModel(key, messages, lang, model, groundingOf(packet), signal);
  }

  /** Send prepared messages, check the answer against `source`, remember the outcome. Never throws. */
  async function runModel(key, messages, lang, model, source, signal, verify) {
    let raw;
    try {
      raw = await deps.ollama.chat(messages, { model: model, signal: signal });
    } catch (err) {
      const code = err && err.code;
      if (code === 'aborted') return { aborted: true };
      return { ok: false, modelReason: CHAT_REASONS[code] || 'model-error' };
    }
    const checked = validateOutput(raw, lang, source);
    const at = new Date(now()).toISOString();
    if (checked.ok && verify) {
      // An extra check that needs the model again (the Arabic round trip). false = the text cannot be trusted.
      const verdict = await verify(checked.text);
      if (verdict === 'aborted') return { aborted: true };
      if (verdict !== true) {
        deps.cache.set(key, { failed: 'invalid-output', model: model, at: at });
        return { ok: false, modelReason: 'invalid-output' };
      }
    }
    if (checked.ok) {
      deps.cache.set(key, { text: checked.text, model: model, at: at });
      return { ok: true, text: checked.text, model: model, at: at };
    }
    // The model answered but the answer cannot be shown. With a fixed seed it would answer the same way next time,
    // so remember that, and spare the reader (and the CPU) another run until the prompt or the model changes.
    const modelReason = checked.reason === 'declined' ? 'model-declined' : 'invalid-output';
    deps.cache.set(key, { failed: modelReason, model: model, at: at });
    return { ok: false, modelReason: modelReason };
  }

  /**
   * Arabic for an English source: write the English summary first (all the usual checks), then translate THAT text.
   * The Arabic is checked against the English (numbers, names), so the translation cannot add facts. When the
   * translation fails, the English summary is handed back so the reader still gets something true.
   */
  async function generateArabic(arKey, enKey, packet, model, signal) {
    let en = deps.cache.get(enKey);
    if (en && typeof en.failed === 'string') return { ok: false, modelReason: en.failed };
    if (!(en && typeof en.text === 'string')) {
      const r = await generate(enKey, packet, 'en', model, signal);
      if (!r.ok) return r;
      en = r;
    }
    const messages = buildTranslation(en.text, crypto.randomBytes(8).toString('hex'));
    // Round trip: translate the Arabic back to English and compare with the English summary. A small model that
    // cannot really write Arabic produces fluent-looking nonsense that every surface check accepts; this exposes it.
    const verify = async function (arabic) {
      try {
        const back = await deps.ollama.chat(buildBackTranslation(arabic, crypto.randomBytes(8).toString('hex')), { model: model, signal: signal });
        const b = validateOutput(back, 'en', null);
        return b.ok && roundTripOk(b.text, en.text);
      } catch (err) {
        return err && err.code === 'aborted' ? 'aborted' : false;
      }
    };
    const out = await runModel(arKey, messages, 'ar', model, en.text, signal, verify);
    if (!out.ok && !out.aborted) out.en = { text: en.text, model: en.model, at: en.at };
    return out;
  }

  /**
   * The one wording the local models use all the time that a translator turns into nonsense: "a code project" becomes
   * "a project of secret symbols". Said plainly, it translates well. The translation is still checked against the
   * original English, so this cannot add a fact.
   */
  function forTranslator(text) { return String(text).replace(/\bcode project\b/gi, function (m) { return m[0] === 'C' ? 'Software project' : 'software project'; }); }

  /** Is the dedicated English -> Arabic translator installed and allowed? (src/local-model/translator.js) */
  function translatorOn() { return Boolean(deps.translator && deps.translator.available()); }

  /**
   * Arabic through the dedicated translator: take the English summary (already checked when it was written), translate
   * it, and check the Arabic against the English (numbers, names, script, length). A translator that is not running or
   * answers badly never loses the reader's summary: the English one is handed back. Never throws.
   */
  async function translateEnglish(arKey, en, signal) {
    const keep = { text: en.text, model: en.model, at: en.at };
    const t = await deps.translator.translate(forTranslator(en.text), signal);
    if (!t.ok) return t.reason === 'aborted' ? { aborted: true } : { ok: false, modelReason: 'model-no-arabic', en: keep };
    const checked = validateTranslation(t.text, en.text);
    const at = new Date(now()).toISOString();
    if (!checked.ok) {
      deps.cache.set(arKey, { failed: 'invalid-output', model: deps.translator.name, at: at });
      return { ok: false, modelReason: 'invalid-output', en: keep };
    }
    const label = (en.model ? en.model + ' + ' : '') + deps.translator.name;
    deps.cache.set(arKey, { text: checked.text, model: label, at: at });
    return { ok: true, text: checked.text, model: label, at: at };
  }

  /** English summary first (any local model), then the translator. */
  async function generateWithTranslator(arKey, enKey, packet, model, signal) {
    let en = deps.cache.get(enKey);
    if (en && typeof en.failed === 'string') return { ok: false, modelReason: en.failed };
    if (!(en && typeof en.text === 'string')) {
      const r = await generate(enKey, packet, 'en', model, signal);
      if (!r.ok) return r;
      en = r;
    }
    return translateEnglish(arKey, en, signal);
  }

  /**
   * @param {{id:string, lang:'ar'|'en', quick?:boolean, signal?:AbortSignal}} req
   * @returns {Promise<object>} the response body, or {notFound:true}, or {aborted:true}
   */
  async function get(req) {
    const id = req.id;
    const lang = req.lang;
    if (req.signal && req.signal.aborted) return { aborted: true };   // the reader is already gone: do no work
    const found = deps.find(id);
    if (!found) return { notFound: true };

    let packet = found.kind === 'entity' ? packetOfEntity(found.item) : packetOfProduct(found.item);

    // A trend topic has no description of its own; its Wikipedia introduction is fetched now, once, and cached.
    let sourceUrl = null;
    let introReason = null;
    if (found.kind === 'entity' && packet.level === 'bare') {
      const topic = topicOf(found.item);
      if (topic) {
        const r = await deps.intro.lookup(topic, req.signal);
        if (r.reason === 'aborted') return { aborted: true };
        if (r.ok) { packet = withIntro(packet, { from: r.from, text: r.text }); sourceUrl = r.url; }
        else introReason = r.reason === 'unavailable' ? 'intro-unavailable' : 'no-description';
      }
    }

    const excerpt = excerptOf(packet);
    const basis = basisOf(packet);
    const excerptAnswer = function (modelReason, next) {
      return answer(id, lang, { mode: 'excerpt', text: excerpt.text, textScript: excerpt.textScript, from: excerpt.from, sourceUrl: sourceUrl, modelReason: modelReason, basis: basis, next: next || 'done' });
    };
    // Nothing descriptive to show. `why` is the honest reason; the model's own reason (if it matters) rides along.
    const insufficientAnswer = function (why, modelReason, next) {
      return answer(id, lang, { mode: next === 'wait-for-ai' ? 'pending' : 'insufficient', reason: next === 'wait-for-ai' ? null : why, modelReason: modelReason || null, basis: basis, sourceUrl: sourceUrl, next: next || 'done' });
    };
    const fallback = function (modelReason, next) {
      if (excerpt) return excerptAnswer(modelReason, next);
      const why = packet.level === 'bare' ? (introReason || 'title-only') : (packet.level === 'facts' ? 'facts-only' : 'headline-only');
      return insufficientAnswer(why, modelReason, next);
    };

    // 1. The source says nothing about it beyond a name: there is nothing honest to summarise, and no model is asked.
    if (packet.level === 'bare') return insufficientAnswer(introReason || 'title-only', null);

    // 2. A summary written earlier, or a remembered "the model could not do this one".
    const configured = deps.ollama.settings().model || 'auto';
    // With the translator installed, Arabic is a different product (translated English) and gets its own cache keys.
    const mt = lang === 'ar' && translatorOn();
    const keyFor = function (l) { return [id, l, packet.hash, PROMPT_VERSION, configured].concat(l === 'ar' && mt ? ['mt'] : []).join('|'); };
    // `l` is the language the text is in, which is not always the language that was asked for (see step 5).
    const aiAnswer = function (l, r, extra) {
      return answer(id, lang, Object.assign({ mode: 'ai', text: r.text, textScript: l === 'ar' ? 'ar' : 'latin', model: r.model || null, basis: basis, sourceUrl: sourceUrl, generatedAt: r.at || null }, extra));
    };
    const hit = deps.cache.get(keyFor(lang));
    if (hit && typeof hit.text === 'string') return aiAnswer(lang, hit, { cached: true });
    // "Try again" ignores a remembered failure: the model may be running now.
    if (hit && typeof hit.failed === 'string' && !req.retry) {
      // A failed Arabic translation: the reader still gets the English summary that was written first.
      const en = lang === 'ar' ? deps.cache.get(keyFor('en')) : null;
      if (en && typeof en.text === 'string') return aiAnswer('en', en, { cached: true, modelReason: 'model-no-arabic' });
      return fallback(hit.failed);
    }

    // 3. Too short to be worth a model run (a name and a word or two): the source's own words are the answer.
    if (!packet.aiWorthy) return fallback('short-source');
    // A source in a script the model is not checked for (Hebrew, for example): its own words are shown, never a summary.
    if (excerpt && excerpt.textScript === 'other') return fallback('source-language');

    // 4. Can a model be used at all?
    let probe;
    try {
      probe = await deps.ollama.probe(req.signal, { force: Boolean(req.retry) });
    } catch (err) {
      if (err && err.code === 'aborted') return { aborted: true };
      probe = { ok: false, reason: 'unreachable' };
    }
    if (!probe.ok) {
      // No model right now. An Arabic reader still gets the English summary written earlier, if there is one.
      if (lang === 'ar') {
        const en = deps.cache.get(keyFor('en'));
        if (en && typeof en.text === 'string') {
          // The translator does not need the language model: an English summary written earlier can still become Arabic.
          if (mt && !(excerpt && excerpt.textScript === 'ar')) {
            if (req.quick) return excerptAnswer(null, 'wait-for-ai');
            const arKey = keyFor('ar');
            const done = await share(arKey, req.signal, function (signal) { return queue.run(function () { return translateEnglish(arKey, en, signal); }, signal); });
            if (done.aborted) return { aborted: true };
            if (done.ok) return aiAnswer('ar', done);
          }
          return aiAnswer('en', en, { cached: true });
        }
      }
      return fallback((START_REASONS.includes(probe.detail) ? probe.detail : null) || PROBE_REASONS[probe.reason] || 'model-error');
    }

    // 5. The model and the language it writes. Arabic, to read or to write, only with a model family known to handle it
    //    (tested here: Llama 3.2 turns Arabic into garbled text). A source written in Arabic is then shown as it is (the
    //    excerpt); an Arabic reader of an English source is given the English summary, the same one the English screen
    //    shows, which the opt-in translation can turn into Arabic. Both are better than Arabic that may be garbled.
    const sourceArabic = Boolean(excerpt) && excerpt.textScript === 'ar';
    if (sourceArabic && !probe.arabicModel) return fallback('source-arabic');
    let writeLang = lang;
    let model = probe.model;
    const viaTranslator = mt && !sourceArabic;
    if (viaTranslator) writeLang = 'ar';   // the Arabic comes from the translator; the language model only writes English
    else if (sourceArabic || lang === 'ar') { if (probe.arabicModel) model = probe.arabicModel; else writeLang = 'en'; }
    const key = keyFor(writeLang);
    const note = writeLang === lang ? null : 'model-no-arabic';
    if (writeLang !== lang) {
      const en = deps.cache.get(key);
      if (en && typeof en.text === 'string') return aiAnswer('en', en, { cached: true, modelReason: note });
      if (en && typeof en.failed === 'string') return fallback(en.failed);
    }

    // 6. Quick requests answer at once with the excerpt (or a placeholder) and let the page ask again for the summary.
    if (req.quick) return excerpt ? excerptAnswer(null, 'wait-for-ai') : insufficientAnswer(null, null, 'wait-for-ai');

    // 7. Ask the model (one run per summary, one at a time), then show what came back or fall back honestly.
    const viaEnglish = writeLang === 'ar' && !sourceArabic;
    const outcome = await share(key, req.signal, function (signal) {
      return queue.run(function () {
        if (viaTranslator) return generateWithTranslator(key, keyFor('en'), packet, model, signal);
        return viaEnglish ? generateArabic(key, keyFor('en'), packet, model, signal) : generate(key, packet, writeLang, model, signal);
      }, signal);
    });
    if (outcome.aborted) return { aborted: true };
    if (outcome.ok) return aiAnswer(writeLang, outcome, { modelReason: note });
    if (viaEnglish && outcome.en) return aiAnswer('en', outcome.en, { modelReason: 'model-no-arabic' });
    return fallback(outcome.modelReason);
  }

  return { get: get, queueSize: function () { return queue.size(); } };
}

module.exports = { createService, createQueue, MAX_QUEUE, REASONS };
