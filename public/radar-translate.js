/* Opt-in machine translation of the text that comes from the data sources.
 *
 * The interface itself is translated by the dictionaries (i18n*.js). This file is about something
 * else: the titles, summaries and quotes the sources wrote. That text is somebody else's content, so:
 *   - it is NEVER translated without the user's consent (off by default, one switch in Settings, or the
 *     banner that offers it once per session);
 *   - the data is never changed: a translation is only DISPLAYED, labelled "machine translation", with the
 *     original one click (or one hover) away; exports and the database keep the original text;
 *   - repository and package names (a single token such as "owner/repo") and text already in the
 *     interface language are left alone;
 *   - nothing is invented: if the service fails, the original text stays on screen.
 *
 * Service: Google Translate's free web endpoint (translate.googleapis.com, client=gtx). It needs no key and
 * no account, but it is NOT an official API: it can slow down, change or stop at any time, and the text
 * (public source data, never the user's own data) is sent to Google while it is on. There is no paid
 * service anywhere. The request carries no cookies and no referrer.
 *
 * Elements opt in with data-tr:
 *   data-tr="row"    replace the text; the original is in the hover text (list rows);
 *   data-tr="block"  replace the text and add a "machine translation / show original" line under it;
 *   data-tr="below"  keep the original and add the translation under it (quotes).
 *
 * create(env) builds an engine with injectable storage, fetch, clock and language, so the logic is testable
 * without a browser; RadarTranslate is the engine wired to the real page.
 */
(function (root) {
  "use strict";

  var ENDPOINT = "https://translate.googleapis.com/translate_a/single";
  var KEY_ENABLED = "ph_autotranslate";   // "1" when the user switched it on (same key the older Settings checkbox used)
  var KEY_CACHE = "ph_tr_cache_v1";
  var KEY_DISMISSED = "ph_tr_dismissed";  // per browser session (sessionStorage)
  var ARABIC_WORD = /[\u0600-\u06FF]{2,}/;   // a word: at least two letters of the script
  var LATIN_WORD = /[A-Za-z]{2,}/;

  var DEFAULTS = {
    maxChars: 600,            // longer text is left in the original language
    cacheEntries: 400,        // remembered translations (oldest dropped first)
    concurrent: 3,            // simultaneous requests
    gapMs: 150,               // minimum time between two request starts
    sessionRequests: 500,     // requests per page load; a ceiling against a runaway loop
    failuresBeforePause: 3,   // consecutive failures that pause translation
    pauseMs: 10 * 60 * 1000
  };

  function words(re, s) { return s.split(/\s+/).filter(function (w) { return re.test(w); }).length; }

  /** Is this text worth translating into lang? Prose (two or more words) in the other script; never links or single-token names. */
  function needs(text, lang, maxChars) {
    var s = String(text == null ? "" : text).replace(/\s+/g, " ").trim();
    if (s.length < 4 || s.length > (maxChars || DEFAULTS.maxChars)) return false;
    if (/^https?:\/\//i.test(s)) return false;
    // "owner/repo", "package-name", "GPT-4o", "Rust 1.0": names and versions stay as they are.
    var ar = words(ARABIC_WORD, s);
    var lat = words(LATIN_WORD, s);
    if (lang === "ar") return lat >= 2 && lat > ar;
    if (lang === "en") return ar >= 2 && ar > lat;
    return false;
  }

  /** The service answers [[[translated, original, ...], ...], ...]: join every segment (a long text comes in several). */
  function parse(res) {
    if (!Array.isArray(res) || !Array.isArray(res[0])) return null;
    var out = res[0].map(function (seg) { return seg && typeof seg[0] === "string" ? seg[0] : ""; }).join("").trim();
    return out || null;
  }

  function create(env) {
    env = env || {};
    var limits = {};
    Object.keys(DEFAULTS).forEach(function (k) { limits[k] = env.limits && env.limits[k] != null ? env.limits[k] : DEFAULTS[k]; });
    var now = env.now || function () { return Date.now(); };
    var langOf = env.lang || function () { return root.I18N && root.I18N.getLang ? root.I18N.getLang() : "ar"; };
    var wait = env.setTimeout || function (fn, ms) { return root.setTimeout(fn, ms); };
    var doFetch = env.fetch || (root.fetch ? function (u, o) { return root.fetch(u, o); } : null);

    var state = { cache: null, order: [], inflight: {}, queue: [], active: 0, requests: 0, hits: 0, failures: 0, pausedUntil: 0, lastStart: 0, timer: false };

    function store(kind) { try { return env[kind] || null; } catch (e) { return null; } }
    function read(kind, key) { try { var s = store(kind); return s ? s.getItem(key) : null; } catch (e) { return null; } }
    function write(kind, key, value) { try { var s = store(kind); if (s) s.setItem(key, value); } catch (e) { /* storage full or blocked: keep working in memory */ } }

    function isEnabled() { return read("storage", KEY_ENABLED) === "1"; }
    function setEnabled(on) { write("storage", KEY_ENABLED, on ? "1" : "0"); }
    function dismissed() { return read("session", KEY_DISMISSED) === "1"; }
    function dismiss() { write("session", KEY_DISMISSED, "1"); }
    function paused() { return state.pausedUntil > now(); }

    // ---- the cache: remembered translations, bounded, persisted -------------------------------------------------

    function cacheKey(lang, text) { return lang + "\u0001" + text; }

    function loadCache() {
      if (state.cache) return;
      state.cache = {};
      state.order = [];
      try {
        var saved = JSON.parse(read("storage", KEY_CACHE) || "null");
        if (saved && Array.isArray(saved.order) && saved.map && typeof saved.map === "object") {
          saved.order.forEach(function (k) {
            if (typeof saved.map[k] === "string") { state.cache[k] = saved.map[k]; state.order.push(k); }
          });
        }
      } catch (e) { /* a damaged cache is simply ignored */ }
    }

    function remember(k, value) {
      loadCache();
      if (!(k in state.cache)) state.order.push(k);
      state.cache[k] = value;
      while (state.order.length > limits.cacheEntries) delete state.cache[state.order.shift()];
      write("storage", KEY_CACHE, JSON.stringify({ order: state.order, map: state.cache }));
    }

    function recall(k) { loadCache(); return Object.prototype.hasOwnProperty.call(state.cache, k) ? state.cache[k] : null; }

    // ---- the request queue ---------------------------------------------------------------------------------------

    function start(job) {
      state.active++;
      state.requests++;
      state.lastStart = now();
      var url = ENDPOINT + "?client=gtx&sl=auto&tl=" + encodeURIComponent(job.lang) + "&dt=t&q=" + encodeURIComponent(job.text);
      var done = function (value) { job.resolve(value); state.active--; pump(); };
      var request;
      try { request = doFetch(url, { method: "GET", credentials: "omit", referrerPolicy: "no-referrer" }); } catch (e) { request = Promise.reject(e); }
      Promise.resolve(request).then(function (r) {
        if (!r || !r.ok) throw new Error("http");
        return r.json();
      }).then(function (res) {
        var out = parse(res);
        if (!out) throw new Error("shape");
        state.failures = 0;
        remember(job.k, out);
        done(out);
      }).catch(function () {
        state.failures++;
        if (state.failures >= limits.failuresBeforePause) state.pausedUntil = now() + limits.pauseMs;
        done(null);
      });
    }

    function pump() {
      while (state.active < limits.concurrent && state.queue.length) {
        if (!isEnabled() || paused()) {   // switched off (or paused) while waiting: drop the queue, show originals
          state.queue.splice(0).forEach(function (j) { j.resolve(null); });
          return;
        }
        var gap = limits.gapMs - (now() - state.lastStart);
        if (gap > 0) {
          if (!state.timer) { state.timer = true; wait(function () { state.timer = false; pump(); }, gap); }
          return;
        }
        start(state.queue.shift());
      }
    }

    /** Translate text into lang. Resolves to the translation, or null when it is off, paused, failed or not needed. */
    function translate(text, lang) {
      if (!isEnabled() || !doFetch || !needs(text, lang, limits.maxChars)) return Promise.resolve(null);
      var s = String(text).replace(/\s+/g, " ").trim();
      var k = cacheKey(lang, s);
      var hit = recall(k);
      if (hit !== null) { state.hits++; return Promise.resolve(hit); }
      if (paused() || state.requests + state.queue.length >= limits.sessionRequests) return Promise.resolve(null);
      if (state.inflight[k]) return state.inflight[k];
      var p = new Promise(function (resolve) { state.queue.push({ k: k, text: s, lang: lang, resolve: resolve }); });
      state.inflight[k] = p;
      var clear = function () { delete state.inflight[k]; };
      p.then(clear, clear);
      pump();
      return p;
    }

    /** A translation already remembered (no request), or null. Used to fill the screen at once. */
    function peek(text, lang) {
      if (!isEnabled() || !needs(text, lang, limits.maxChars)) return null;
      return recall(cacheKey(lang, String(text).replace(/\s+/g, " ").trim()));
    }

    function stats() {
      return { requests: state.requests, cacheHits: state.hits, failures: state.failures, paused: paused(), active: state.active, queued: state.queue.length };
    }

    return {
      needs: function (text, lang) { return needs(text, lang, limits.maxChars); },
      translate: translate, peek: peek, stats: stats, lang: langOf,
      enabled: isEnabled, setEnabled: setEnabled, dismissed: dismissed, dismiss: dismiss, paused: paused
    };
  }

  // ------------------------------------------------------------------------------------------------------------------
  // The page: marked elements, the banner and the Settings switch
  // ------------------------------------------------------------------------------------------------------------------

  function wire(engine) {
    var doc = root.document;
    var sawCandidates = false;
    var tt = function (k) { return root.I18N ? root.I18N.t(k) : k; };

    /** The nearest non-inline element around node: the notes go after it, never inside a heading's <bdi>. */
    function blockOf(node) {
      var el = node;
      while (el.parentNode && /^(BDI|SPAN|B|I|EM|STRONG)$/.test(el.tagName || "")) el = el.parentNode;
      return el;
    }

    function removeNote(node) {
      if (node._trNote && node._trNote.parentNode) node._trNote.parentNode.removeChild(node._trNote);
      node._trNote = null;
    }

    /** Put the original text back and drop everything this module added to the element. */
    function restore(node) {
      if (node._trSrc === undefined || (node._trShown !== "tr" && !node._trNote)) return;
      if (node._trMode !== "below") node.textContent = node._trSrc;
      if (node._trTitleSet) { node.removeAttribute("title"); node._trTitleSet = false; }
      node.removeAttribute("data-tr-state");
      removeNote(node);
      node._trOut = null;
      node._trShown = "src";
    }

    function makeNote(node, mode, out) {
      var note = doc.createElement("div");
      note._trFor = node;
      var badge = doc.createElement("span");
      badge.className = "tr-badge";
      badge.textContent = tt("tr.badge");
      if (mode === "below") {
        note.className = "tr-below";
        note.setAttribute("dir", "auto");
        var text = doc.createElement("span");
        text.textContent = out;
        note.appendChild(badge);
        note.appendChild(doc.createTextNode(" "));
        note.appendChild(text);
      } else {
        note.className = "tr-note";
        var btn = doc.createElement("button");
        btn.type = "button";
        btn.className = "tr-toggle";
        btn.setAttribute("data-tr-act", "toggle");
        btn.textContent = tt("tr.showOriginal");
        note.appendChild(badge);
        note.appendChild(btn);
      }
      var anchor = blockOf(node);
      if (anchor.parentNode) anchor.parentNode.insertBefore(note, anchor.nextSibling);
      return note;
    }

    function show(node, mode, src, out) {
      if (out === src) return;   // the service found nothing to change
      node._trOut = out;
      node._trShown = "tr";
      node.setAttribute("data-tr-state", "on");
      if (mode === "below") { removeNote(node); node._trNote = makeNote(node, mode, out); return; }
      node.textContent = out;
      if (mode === "row") { node.setAttribute("title", tt("tr.badge") + " — " + tt("tr.original") + ": " + src); node._trTitleSet = true; }
      else { removeNote(node); node._trNote = makeNote(node, mode, out); }
    }

    /** Translate everything marked data-tr under el (or restore the originals when translation is off). */
    function apply(el) {
      if (!doc || !el || !el.querySelectorAll) return;
      var lang = engine.lang();
      var on = engine.enabled();
      var nodes = el.querySelectorAll("[data-tr]");
      var found = false;
      Array.prototype.forEach.call(nodes, function (node) {
        var mode = node.getAttribute("data-tr");
        if (node._trSrc === undefined) { node._trSrc = node.textContent; node._trMode = mode; }
        var src = node._trSrc;
        if (!engine.needs(src, lang)) { restore(node); return; }
        found = true;
        if (!on) { restore(node); return; }
        if (node._trLang === lang && node._trOut) return;   // already translated into this language
        node._trLang = lang;
        var hit = engine.peek(src, lang);
        if (hit !== null) { show(node, mode, src, hit); return; }
        engine.translate(src, lang).then(function (out) {
          if (out === null || node._trSrc !== src || node._trLang !== lang || !engine.enabled() || engine.lang() !== lang) return;
          if (node.isConnected === false) return;
          show(node, mode, src, out);
        });
      });
      if (found) sawCandidates = true;
      renderBanner();
    }

    // ---- the banner that offers the translation once per session ----

    function renderBanner() {
      var el = doc && doc.getElementById ? doc.getElementById("trBanner") : null;
      if (!el) return;
      var visible = sawCandidates && !engine.enabled() && !engine.dismissed();
      el.hidden = !visible;
      while (el.firstChild) el.removeChild(el.firstChild);
      if (!visible) return;
      var text = doc.createElement("span");
      text.className = "tr-banner-text";
      text.textContent = tt("tr.banner");
      el.appendChild(text);
      [["enable", "btn-primary", "tr.banner.enable"], ["dismiss", "btn-outline", "tr.banner.dismiss"]].forEach(function (b) {
        var btn = doc.createElement("button");
        btn.type = "button";
        btn.className = b[1];
        btn.setAttribute("data-tr-act", b[0]);
        btn.textContent = tt(b[2]);
        el.appendChild(btn);
      });
    }

    function setEnabled(on) {
      engine.setEnabled(on);
      var box = doc && doc.getElementById ? doc.getElementById("trEnable") : null;
      if (box) box.checked = Boolean(on);
      apply(doc.body);
    }

    /** The language changed: re-evaluate everything on screen. */
    function refresh() {
      sawCandidates = false;
      Array.prototype.forEach.call(doc.body.querySelectorAll ? doc.body.querySelectorAll("[data-tr]") : [], function (n) { n._trLang = null; });
      apply(doc.body);
    }

    function onClick(ev) {
      var t = ev.target && ev.target.closest ? ev.target.closest("[data-tr-act]") : null;
      if (!t) return;
      var act = t.getAttribute("data-tr-act");
      if (act === "enable") setEnabled(true);
      else if (act === "dismiss") { engine.dismiss(); renderBanner(); }
      else if (act === "toggle") {
        var node = t.parentNode && t.parentNode._trFor;
        if (!node) return;
        if (node._trShown === "tr") { node.textContent = node._trSrc; node._trShown = "src"; t.textContent = tt("tr.showTranslation"); }
        else { node.textContent = node._trOut; node._trShown = "tr"; t.textContent = tt("tr.showOriginal"); }
      }
    }

    /** The Settings card: what this does, and the switch. */
    function settingsHtml(esc) {
      return "<h3 style=\"margin:0 0 6px 0\">" + esc(tt("tr.title")) + "</h3>" +
        "<div class=\"dim-note\">" + esc(tt("tr.intro")) + "</div>" +
        "<label class=\"src-toggle\"><input type=\"checkbox\" id=\"trEnable\"" + (engine.enabled() ? " checked" : "") +
        " onchange=\"RadarTranslate.setEnabled(this.checked)\" /> <b>" + esc(tt("tr.enable")) + "</b></label>" +
        (engine.paused() ? "<div class=\"dim-note\">" + esc(tt("tr.paused")) + "</div>" : "");
    }

    if (doc && doc.addEventListener) doc.addEventListener("click", onClick);

    return {
      apply: apply, refresh: refresh, setEnabled: setEnabled, enabled: engine.enabled,
      settingsHtml: settingsHtml, renderBanner: renderBanner, engine: engine
    };
  }

  var storage = null, session = null;
  try { storage = root.localStorage || null; } catch (e) { storage = null; }
  try { session = root.sessionStorage || null; } catch (e) { session = null; }
  var engine = create({ storage: storage, session: session });
  var page = root.document ? wire(engine) : { apply: function () {}, refresh: function () {}, setEnabled: engine.setEnabled, enabled: engine.enabled, settingsHtml: function () { return ""; }, renderBanner: function () {}, engine: engine };

  root.RadarTranslate = {
    create: create, needs: needs, parse: parse, wire: wire,
    apply: page.apply, refresh: page.refresh, setEnabled: page.setEnabled, enabled: page.enabled,
    settingsHtml: page.settingsHtml, renderBanner: page.renderBanner, translate: engine.translate, stats: engine.stats
  };
})(typeof window !== "undefined" ? window : this);
