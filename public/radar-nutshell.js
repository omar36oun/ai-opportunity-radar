/* Radar UI: "In a nutshell" ("باختصار، ما الفكرة؟"), the plain-language block under an item's title.
 *
 * What the reader sees, in the interface language:
 *   - while it loads        a quiet placeholder (never a blank gap that then jumps);
 *   - a summary             one to three plain sentences written by the LOCAL model from the source's own text,
 *                           labelled as such, with what it was based on and who wrote it;
 *   - no model available    the source's own first sentences, labelled "an excerpt, not an AI summary", and the
 *                           reason there is no summary (so it is not mistaken for one);
 *   - too little to go on   an explicit "not enough information" and why, never a guess.
 *
 * How it is fetched: only for the item that is OPEN, after a short pause (so scrolling through the list asks
 * for nothing), in two steps. Step one is instant (a remembered summary, or the excerpt). If a model is about to
 * be asked, step two waits for it and replaces the excerpt. Opening another item or switching language
 * cancels the request, and the server stops the model for a reader who left.
 *
 * What it never does: change the score, the confidence, the evidence status or anything stored. The summary is
 * display text only; it is not saved with the item and no other part of the screen reads it.
 *
 * All builders return HTML strings and escape everything that came from a source or from the model.
 */
(function (root) {
  "use strict";
  var R = root.RadarUI;
  var esc = R.esc;

  var DEBOUNCE_MS = 250;
  var MAX_STATES = 200;
  // Reasons that may go away by themselves (Ollama started, the model finished other work): worth a "try again".
  var TRANSIENT = { "ollama-unreachable": true, "ollama-start-failed": true, "no-model-installed": true, "model-timeout": true, "model-error": true, "recent-failure": true, busy: true };

  var states = {};       // "id|lang" -> { phase: "quick" | "full" | "ready" | "failed", data, retry }
  var order = [];        // keys, oldest first, to keep the memory small
  var pending = null;    // { key, timer }: waiting out the pause
  var running = null;    // { key, ctrl }: a request is in flight

  function lang() { return root.I18N.getLang(); }
  function keyOf(item) { return item.id + "|" + lang(); }
  function has(obj, k) { return Object.prototype.hasOwnProperty.call(obj, k); }
  function norm(s) { return String(s || "").replace(/\s+/g, " ").trim().toLowerCase(); }

  function remember(key) {
    var i = order.indexOf(key);
    if (i !== -1) order.splice(i, 1);
    order.push(key);
    while (order.length > MAX_STATES) delete states[order.shift()];
  }

  // ------------------------------------------------------------------ drawing --

  /** A translated text, or the key's own fallback when a reason code is one this screen does not know yet. */
  function say(key, fallbackKey, params) {
    var s = t(key, params);
    return s === key && fallbackKey ? t(fallbackKey, params) : s;
  }

  function roleName(role) { return say("nut.role." + role, "nut.role.other"); }

  /** "description (GitHub new repositories), headline" for the footer; at most three. */
  function basisText(basis) {
    var seen = [];
    (basis || []).forEach(function (b) {
      if (!b || typeof b.role !== "string") return;
      var label = roleName(b.role) + (b.from ? " (" + root.RadarLabels.source(b.from) + ")" : "");
      if (seen.indexOf(label) === -1) seen.push(label);
    });
    return seen.slice(0, 3).join(lang() === "ar" ? "\u060c " : ", ");
  }

  function retryButton(item) {
    return "<button type=\"button\" class=\"rx-nut-retry\" data-act=\"nut-retry\" data-id=\"" + esc(item.id) + "\">" + R.icon("refresh", 14) + "<span>" + esc(t("nut.retry")) + "</span></button>";
  }

  function hintHtml(reason, item, withRetry) {
    if (!reason) return "";
    var text = say("nut.m." + reason, null);
    if (text === "nut.m." + reason) return "";
    return "<p class=\"rx-nut-hint\">" + esc(text) + "</p>" + (withRetry && TRANSIENT[reason] ? "<p class=\"rx-nut-actions\">" + retryButton(item) + "</p>" : "");
  }

  function placeholderHtml(text) {
    return "<div class=\"rx-nut-skel\" aria-hidden=\"true\"><i></i><i></i></div><p class=\"rx-nut-wait\">" + esc(text) + "</p>";
  }

  /** The source's own words, labelled so they cannot be mistaken for a summary. */
  function excerptHtml(d, withNote) {
    var from = d.from ? root.RadarLabels.source(d.from) : "";
    var mismatch = (lang() === "ar" && d.textScript && d.textScript !== "ar") || (lang() === "en" && d.textScript === "ar");
    var link = R.safeUrl(d.sourceUrl) ? " " + R.link(d.sourceUrl, t("nut.wikiLink")) : "";
    return "<p class=\"rx-nut-tag\">" + esc(from ? t("nut.excerptFrom", { source: from }) : t("nut.excerptTag")) + " · " + esc(t("nut.notAi")) + (mismatch ? " · " + esc(t("nut.origLang")) : "") + link + "</p>" +
      "<p class=\"rx-nut-text\" dir=\"auto\" data-tr=\"block\">" + esc(d.text) + "</p>" + (withNote || "");
  }

  /** A model-written summary. In Arabic with an English text (the installed model does not write Arabic), it says so and can be translated on demand. */
  function aiHtml(d) {
    var list = basisText(d.basis);
    var english = lang() === "ar" && d.textScript && d.textScript !== "ar";
    return (english ? "<p class=\"rx-nut-tag\">" + esc(t("nut.aiEnglish")) + "</p>" : "") +
      "<p class=\"rx-nut-text\" dir=\"auto\"" + (english ? " data-tr=\"block\"" : "") + ">" + esc(d.text) + "</p>" +
      (english ? hintHtml(d.modelReason, null, false) : "") +
      "<p class=\"rx-nut-foot\">" + R.icon("spark", 14) + "<span>" + esc(t(/quickmt-en-ar/.test(d.model || "") ? "nut.aiNoteMt" : "nut.aiNote", { model: "\u2066" + (d.model || t("details.unknown")) + "\u2069" })) + (list ? " " + esc(t("nut.basis", { list: list })) : "") + "</span></p>";
  }

  function noneHtml(d, item) {
    var msg = say("nut.i." + d.reason, "nut.i.generic");
    return "<p class=\"rx-nut-none\">" + R.icon("info", 16) + "<span>" + esc(msg) + "</span></p>" + hintHtml(d.modelReason, item, true) +
      (d.reason === "intro-unavailable" ? "<p class=\"rx-nut-actions\">" + retryButton(item) + "</p>" : "");
  }

  /** What the block is showing, as a word the stylesheet and the tests can use. */
  function modeOf(st) {
    if (!st) return "loading";
    if (st.phase === "failed") return "failed";
    var d = st.data;
    if (!d) return "loading";
    if (d.mode === "pending") return "loading";
    return d.mode === "ai" || d.mode === "excerpt" || d.mode === "insufficient" ? d.mode : "failed";
  }

  function bodyHtml(item, st) {
    var mode = modeOf(st);
    if (mode === "loading") return placeholderHtml(st && st.phase === "full" ? t("nut.writing") : t("nut.loading"));
    if (mode === "failed") return "<p class=\"rx-nut-none\">" + R.icon("warn", 16) + "<span>" + esc(t("nut.failed")) + "</span></p><p class=\"rx-nut-actions\">" + retryButton(item) + "</p>";
    var d = st.data;
    if (mode === "ai") return aiHtml(d);
    if (mode === "insufficient") return noneHtml(d, item);
    // an excerpt: either waiting for the summary (step two is running), or final with the reason there is none
    if (st.phase === "full") return excerptHtml(d, "<p class=\"rx-nut-wait\"><span class=\"rx-nut-dot\" aria-hidden=\"true\"></span>" + esc(t("nut.writing")) + "</p>");
    return excerptHtml(d, hintHtml(d.modelReason, item, true) + (st.retry ? "<p class=\"rx-nut-hint\">" + esc(t("nut.failed")) + "</p><p class=\"rx-nut-actions\">" + retryButton(item) + "</p>" : ""));
  }

  /** The whole block for an item, from what is known right now. Always present, so it can be patched in place. */
  function html(item) {
    var st = states[keyOf(item)];
    var mode = modeOf(st);
    return "<section class=\"rx-nut\" id=\"rxNut\" data-mode=\"" + esc(mode) + "\" aria-labelledby=\"rxNutH\"" + (mode === "loading" ? " aria-busy=\"true\"" : "") + ">" +
      "<h3 class=\"rx-nut-h\" id=\"rxNutH\">" + R.icon(mode === "ai" ? "spark" : "quote", 16) + "<span>" + esc(t("nut.title")) + "</span></h3>" +
      bodyHtml(item, st) + "</section>";
  }

  /**
   * True when the block already shows the same words as the item's own summary line, so the pane does not
   * print the same sentence twice. (A summary the block does not repeat is still shown below it.)
   */
  function coversSummary(item) {
    var st = states[keyOf(item)];
    if (!st || !st.data || st.data.mode !== "excerpt" || !st.data.text || !item.summary) return false;
    var a = norm(st.data.text);
    var b = norm(item.summary);
    return Boolean(a) && Boolean(b) && (b.indexOf(a) === 0 || a.indexOf(b) === 0);
  }

  // ----------------------------------------------------------------- fetching --

  function cancel() {
    if (pending) { if (typeof clearTimeout === "function") clearTimeout(pending.timer); pending = null; }
    if (running) {
      var r = running;
      running = null;
      if (r.ctrl) { try { r.ctrl.abort(); } catch (e) { /* already finished */ } }
      var st = states[r.key];
      if (st && st.phase !== "ready" && st.phase !== "failed") delete states[r.key];   // half-done: start again next time
    }
  }

  function call(item, query, ctrl) {
    return R.api("/api/v2/opportunities/" + encodeURIComponent(item.id) + "/nutshell?lang=" + lang() + query, { signal: ctrl ? ctrl.signal : undefined });
  }

  function start(item, key, onUpdate, isRetry) {
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    var me = { key: key, ctrl: ctrl };
    running = me;
    var st = { phase: "quick", data: null, retry: false };
    states[key] = st;
    remember(key);
    var live = function () { return running === me; };
    var done = function (phase) { if (!live()) return; running = null; st.phase = phase; onUpdate(item.id); };

    call(item, "&quick=1", ctrl).then(function (d) {
      if (!live()) return null;
      st.data = d;
      if (d.next !== "wait-for-ai") { done("ready"); return null; }
      st.phase = "full";
      onUpdate(item.id);                                   // show the excerpt (or placeholder) at once
      return call(item, isRetry ? "&retry=1" : "", ctrl).then(function (full) {
        if (!live()) return;
        st.data = full;
        done("ready");
      }, function () {
        if (!live()) return;
        if (st.data && st.data.mode === "excerpt") st.retry = true; else st.data = null;
        done(st.data ? "ready" : "failed");
      });
    }, function () {
      if (live()) done("failed");
    });
  }

  /**
   * Make sure the open item's block is being fetched (or is already known). Called after every redraw of the
   * pane; cheap when nothing is needed. `onUpdate(id)` is called whenever the block's content changes.
   */
  function ensure(item, onUpdate) {
    if (!item || !item.id) return;
    var key = keyOf(item);
    var st = states[key];
    if (st && (st.phase === "ready" || st.phase === "failed")) return;
    if ((running && running.key === key) || (pending && pending.key === key)) return;
    cancel();
    pending = { key: key, timer: setTimeout(function () { pending = null; start(item, key, onUpdate); }, DEBOUNCE_MS) };
  }

  /** "Try again": forget what was learned for this item and language, and ask straight away. */
  function retry(item, onUpdate) {
    if (!item) return;
    cancel();
    delete states[keyOf(item)];
    onUpdate(item.id);
    start(item, keyOf(item), onUpdate, true);
  }

  /** Forget everything (the items were reloaded, so what was written may be out of date). */
  function reset() {
    cancel();
    states = {};
    order = [];
  }

  R.nutshell = {
    html: html, coversSummary: coversSummary, ensure: ensure, retry: retry, reset: reset, cancel: cancel,
    stateOf: function (item) { return states[keyOf(item)] || null; },
    DEBOUNCE_MS: DEBOUNCE_MS
  };
})(typeof window !== "undefined" ? window : this);
