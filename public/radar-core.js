/* Radar UI, part 1 of 7: shared state, helpers, theme, navigation and the refresh flow.
 *
 * The radar screens live in a few small files that share one namespace, `RadarUI`:
 *   radar-core.js      this file: state, API calls, escaping, formatting, theme, tabs, "Update all", refresh panel
 *   radar-icons.js     local SVG icons (the honest stand-in for product photos)
 *   radar-charts.js    the honest line chart and sparkline
 *   radar-rows.js      turning rows into list items: sorting, filtering, the evidence signature, the list row
 *   radar-detail.js    the reading pane and the decision column for one item
 *   radar-view.js      the workspace: what's-new strip, toolbar, list, selection, mobile list/detail switching
 *   radar-settings.js  Settings: tracked topics, switched-off sources, refresh on start, export
 *
 * It relies on a few helpers defined in app.js (loaded first): esc, toast, closeSheet, statusChip,
 * dimLabel, evidenceItem, assessmentBlock, setNav, renderList. Product data still lives in app.js.
 *
 * Rules for every file here:
 *  - all text that came from a source goes through esc() before it reaches innerHTML;
 *  - links are only ever http(s) (safeUrl), opened with rel="noopener noreferrer";
 *  - clicks are handled by ONE delegated listener that reads data-act / data-id attributes. No inline
 *    onclick="..." with an interpolated id: an escaped quote is decoded by the HTML parser before the
 *    script runs, so an inline handler is never as safe as an attribute that is only ever read;
 *  - nothing is described as "validated" unless the user marked it so themselves.
 */
(function (root) {
  "use strict";

  // `icon` is the name of a local SVG in radar-icons.js.
  var CATEGORIES = [
    { id: "product", icon: "product", key: "cat.product" },
    { id: "ai-tech", icon: "model", key: "cat.aiTech" },
    { id: "business", icon: "pain-point", key: "cat.business" },
    { id: "market-trend", icon: "topic-series", key: "cat.trend" }
  ];

  var PAGE = 30;   // rows drawn at first; "show more" adds this many (a short, readable list first)

  var state = {
    category: "product",   // which tab is open
    allItems: [],          // every item of the current view, before filtering
    visible: [],           // the items after filter and sort (what the list shows)
    selected: null,        // id of the item in the reading pane
    details: {},           // id -> detail record fetched for the pane
    filter: {},            // category -> "evidence" | "corroborated" | "weak" | "all"
    query: "",
    tier: "main",          // "main" = what the quality gate lets through, "review" = what it holds back
    sort: "honesty",
    minCoverage: 0,        // 0..1, hide items covered less than this
    focus: null,           // "new" | "upgraded" | "downgraded" | "suspicious" | "watched" | null (set by the strip)
    shown: PAGE,
    overview: null,        // last /api/v2/radar/overview
    refreshing: false,
    lastReport: null,      // per-collector report of the last refresh
    pollTimer: null,
    stripOpen: true,       // the what's-new strip is collapsible on a phone
    listScroll: 0          // remembered so "back" on a phone returns to the same place
  };

  /** Escape text before it goes into innerHTML. */
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }

  /** Only http(s) links are ever rendered as links. */
  function safeUrl(u) {
    return typeof u === "string" && /^https?:\/\//i.test(u) ? u : null;
  }

  function link(url, label, cls) {
    var u = safeUrl(url);
    return u ? "<a" + (cls ? " class=\"" + cls + "\"" : "") + " href=\"" + esc(u) + "\" target=\"_blank\" rel=\"noopener noreferrer\">" + esc(label) + "</a>" : esc(label);
  }

  /** "https://www.example.com/a?b" -> "example.com". Plain string work: no URL parsing of untrusted text. */
  function hostOf(u) {
    var s = safeUrl(u);
    return s ? s.replace(/^https?:\/\/(www\.)?/i, "").split(/[\/?#]/)[0] : "";
  }

  function el(id) { return document.getElementById(id); }

  /** JSON request. Rejects with a short message that never contains server internals. */
  function api(path, options) {
    var o = options || {};
    var init = { method: o.method || "GET", headers: {} };
    if (o.body !== undefined) { init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(o.body); }
    if (o.signal) init.signal = o.signal;
    return fetch(path, init).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok || d.ok === false) throw new Error(d.error || ("HTTP " + r.status));
        return d;
      });
    });
  }

  function day(iso) { return iso ? String(iso).slice(0, 10) : t("ev.unknownDate"); }

  function categoryMeta(id) {
    return CATEGORIES.filter(function (c) { return c.id === id; })[0] || CATEGORIES[0];
  }

  // ------------------------------------------------------------- formatting --

  /** Western digits in both languages: scores and counts read the same everywhere. */
  function locale() { return I18N.getLang() === "ar" ? "ar-EG-u-nu-latn" : "en-US"; }

  /** A number for people: separators, and K/M for the big ones. Unknown stays "—", never 0. */
  function fmtNum(v) {
    var n = Number(v);
    if (v === null || v === undefined || v === "" || !isFinite(n)) return "—";
    return n.toLocaleString(locale(), Math.abs(n) >= 10000 ? { notation: "compact", maximumFractionDigits: 1 } : { maximumFractionDigits: 2 });
  }

  /**
   * "3 hours ago" in the current language, from an ISO time. Empty when the time is unknown or invalid:
   * a missing date is never shown as "now".
   * @param {string} iso
   * @param {number} [nowMs] for tests; defaults to the clock
   */
  function timeAgo(iso, nowMs) {
    var ms = Date.parse(iso);
    if (!isFinite(ms)) return "";
    var diff = ms - (nowMs === undefined ? Date.now() : nowMs);
    var abs = Math.abs(diff);
    var steps = [["year", 31536000000], ["month", 2592000000], ["day", 86400000], ["hour", 3600000], ["minute", 60000]];
    var fmt = new Intl.RelativeTimeFormat(I18N.getLang() === "ar" ? "ar-u-nu-latn" : "en", { numeric: "auto", style: "short" });
    for (var i = 0; i < steps.length; i++) {
      if (abs >= steps[i][1]) return fmt.format(Math.round(diff / steps[i][1]), steps[i][0]);
    }
    return fmt.format(0, "minute");
  }

  /**
   * Words for a confidence number. Display thresholds only: they change how a number is spoken,
   * never the number, a status or a ranking.
   */
  function confWord(c) {
    if (typeof c !== "number" || !isFinite(c)) return null;
    return c >= 60 ? "high" : c >= 35 ? "medium" : "low";
  }

  // ----------------------------------------------------------------- theme --

  /** The theme in force: "light" or "dark" (the <head> script has already applied the saved or system one). */
  function theme() {
    return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  }

  function setTheme(mode) {
    var m = mode === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", m);
    try { localStorage.setItem("ph_theme", m); } catch (e) { /* private mode: the choice just is not remembered */ }
    renderThemeButton();
  }

  function renderThemeButton() {
    var b = el("themeBtn");
    if (!b) return;
    var dark = theme() === "dark";
    b.innerHTML = root.RadarUI.icon(dark ? "sun" : "moon", 18);
    b.setAttribute("aria-label", t(dark ? "theme.toLight" : "theme.toDark"));
    b.setAttribute("title", t(dark ? "theme.toLight" : "theme.toDark"));
  }

  /** The sticky header's height, as a CSS variable, so sticky panes below it know where to start. */
  function measureHeader() {
    var h = document.querySelector(".top-header");
    if (h) document.documentElement.style.setProperty("--hdr-h", h.offsetHeight + "px");
  }

  // ------------------------------------------------------------ navigation --

  /** Show or hide the pieces of the page that belong to the current tab and category. */
  function applyLayout() {
    var nav = root.currentNav || "radar";
    var cat = state.category;
    var onRadar = nav === "radar";
    var isProduct = cat === "product";
    function show(id, on) { var n = el(id); if (n) n.style.display = on ? "" : "none"; }
    show("catTabs", onRadar);
    show("modeSwitch", onRadar && isProduct);
    show("filterBar", onRadar && isProduct);
    show("deltaStrip", onRadar && !isProduct);
    show("productsGrid", nav === "settings");
    show("radarView", onRadar || nav === "saved");
    var tabs = document.querySelectorAll("#catTabs .cat-tab");
    for (var i = 0; i < tabs.length; i++) tabs[i].classList.toggle("active", tabs[i].getAttribute("data-cat") === cat);
    measureHeader();
  }

  function renderTabs() {
    var box = el("catTabs");
    if (!box) return;
    var counts = (state.overview && state.overview.counts) || {};
    box.innerHTML = CATEGORIES.map(function (c) {
      var n = c.id === "product" ? "" : (counts[c.id] ? " <small class=\"cat-n\">" + counts[c.id].total + "</small>" : "");
      return "<button class=\"cat-tab\" data-act=\"cat\" data-cat=\"" + c.id + "\">" + root.RadarUI.icon(c.icon, 16) + "<span>" + esc(t(c.key)) + "</span>" + n + "</button>";
    }).join("");
    applyLayout();
  }

  function setCategory(cat) {
    state.category = categoryMeta(cat).id;
    state.shown = PAGE;
    state.query = "";
    state.focus = null;
    state.selected = null;
    if (root.currentNav !== "radar") { setNav("radar"); return; }
    applyLayout();
    root.RadarUI.reload();
  }

  /** Called by app.js at the end of setNav(), once it has drawn its own part. */
  function afterNav(tab) {
    applyLayout();
    // app.js has already drawn the product list for the radar tab; only the server categories load here.
    if (tab === "radar" && state.category !== "product") root.RadarUI.showCategory(state.category);
    if (tab === "saved") root.RadarUI.showSaved();
    if (tab === "settings") root.RadarUI.appendSettings();
  }

  // ----------------------------------------------------------- overview/poll --

  function refreshOverview() {
    return api("/api/v2/radar/overview").then(function (o) {
      state.overview = o;
      state.refreshing = Boolean(o.refreshing);
      if (o.lastRefresh && o.lastRefresh.report) state.lastReport = o.lastRefresh.report;
      renderTabs();
      renderStatusLine();
      root.RadarUI.renderDelta();
      return o;
    }).catch(function () { return null; });
  }

  /** While the server is collecting (started by "refresh on start"), poll until it finishes. */
  function pollWhileRefreshing() {
    if (state.pollTimer) return;
    state.pollTimer = setInterval(function () {
      refreshOverview().then(function (o) {
        if (!o || !o.refreshing) {
          clearInterval(state.pollTimer);
          state.pollTimer = null;
          root.RadarUI.reload();
        }
      });
    }, 3000);
  }

  function renderStatusLine() {
    var st = el("scanStatusText");
    var o = state.overview;
    if (!st || !o) return;
    if (state.refreshing) { st.textContent = t("status.collecting"); return; }
    if (!o.enabled) { st.textContent = t("status.radarOff"); return; }
    if (!o.lastRefresh) { st.textContent = t("status.neverRun"); return; }
    // The date and the count are isolated, so the sentence keeps a readable order when it wraps on a narrow phone.
    var when = String(o.lastRefresh.at).replace("T", " ").slice(0, 16) + " UTC";
    st.innerHTML = t("status.lastRun", { when: "<bdi dir=\"ltr\">" + esc(when) + "</bdi>", n: "<bdi>" + esc(String(o.lastRefresh.total)) + "</bdi>" });
  }

  // ------------------------------------------------------------- refresh flow --

  var STATUS_ICON = { ok: "✅", cached: "🗂️", budget_exhausted: "⏳", isolated_failure: "⚠️", disabled_by_user: "⏸️", excluded_commercial_mode: "🚫", disabled: "⏸️", not_implemented: "🚧" };

  /** The panel that says, per source, exactly what happened in the last refresh. */
  function renderRefreshPanel() {
    var box = el("refreshPanel");
    if (!box) return;
    var rep = state.lastReport;
    if (!rep || !rep.length) { box.style.display = "none"; return; }
    var failed = rep.filter(function (r) { return r.status !== "ok" && r.status !== "cached"; }).length;
    var rows = rep.map(function (r) {
      // The source's display name first (the report carries the registry label), its technical id beside it.
      var who = r.adapter && root.RadarLabels
        ? "<b>" + esc(root.RadarLabels.source(r.adapter)) + "</b> <small class=\"ltr rx-muted\">" + esc(r.collectorId) + "</small>"
        : "<b class=\"ltr\">" + esc(r.collectorId) + "</b>";
      var notes = [r.error].concat(r.warnings || []).filter(Boolean).map(function (m) { return root.RadarReasons ? root.RadarReasons.diagnostic(m) : m; });
      return "<div class=\"rp-row\"><span>" + (STATUS_ICON[r.status] || "•") + " " + who + "</span>" +
        "<span class=\"rp-state\">" + esc(t("rp.status." + r.status)) + (r.count ? " · " + esc(r.count) : "") + (r.latencyMs ? " · <span class=\"ltr\">" + esc(r.latencyMs) + " ms</span>" : "") + "</span>" +
        (notes.length ? "<div class=\"rp-detail\" dir=\"auto\">" + esc(notes.join(" · ")) + "</div>" : "") + "</div>";
    }).join("");
    box.style.display = "";
    box.innerHTML = "<details" + (failed ? " open" : "") + "><summary>" + esc(t("rp.title", { ok: rep.length - failed, total: rep.length })) + "</summary>" + rows + "</details>";
  }

  /** The big button: product adapters and all radar collectors, in one click. */
  function refreshAll(force) {
    var btn = el("scanBtn");
    var st = el("scanStatusText");
    if (btn) { btn.disabled = true; btn.textContent = t("scan.running"); }
    if (st) st.textContent = t("status.collecting");
    return api("/api/refresh", { method: "POST", body: { scope: "all", force: force === true } })
      .then(function (d) {
        if (d && Array.isArray(d.products) && d.products.length > 0) { root.products = d.products; }
        state.lastReport = d.radar && d.radar.report && d.radar.report.length ? d.radar.report : state.lastReport;
        return refreshOverview().then(function () {
          renderRefreshPanel();
          return root.RadarUI.reload();
        }).then(function () {
          if (typeof toast === "function") toast(t("scan.done"));
        });
      })
      .catch(function () { if (typeof toast === "function") toast(t("scan.failed")); })
      .then(function () {
        if (btn) { btn.disabled = false; btn.textContent = t("scan.button"); }
        renderStatusLine();
      });
  }

  // ------------------------------------------------------------------ events --

  /** data-act handlers: name -> function(node, event). Other files add theirs. */
  var actions = {
    cat: function (n) { setCategory(n.getAttribute("data-cat")); },
    theme: function () { setTheme(theme() === "dark" ? "light" : "dark"); }
  };
  /** data-bind handlers for input / change events: name -> function(node, event). */
  var bindings = {};

  var eventsInstalled = false;
  function installEvents() {
    if (eventsInstalled || typeof document === "undefined" || !document.addEventListener) return;
    eventsInstalled = true;
    document.addEventListener("click", function (ev) {
      var n = ev.target && ev.target.closest ? ev.target.closest("[data-act]") : null;
      if (n && actions[n.getAttribute("data-act")]) actions[n.getAttribute("data-act")](n, ev);
    });
    document.addEventListener("keydown", function (ev) {
      // Rows and chips are role="button" elements, not <button>s: Enter and Space must work on them.
      var n = ev.target && ev.target.closest ? ev.target.closest("[role=button][data-act]") : null;
      if (n && ev.target === n && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); n.click(); return; }
      if (root.RadarUI.onKey) root.RadarUI.onKey(ev);
    });
    ["input", "change"].forEach(function (type) {
      document.addEventListener(type, function (ev) {
        var n = ev.target && ev.target.closest ? ev.target.closest("[data-bind]") : null;
        var b = n && bindings[n.getAttribute("data-bind")];
        if (b && (type === "change" || n.getAttribute("data-on") !== "change")) b(n, ev);
      });
    });
    // A product image that fails to load is replaced by the icon of its kind (image errors do not bubble: capture phase).
    document.addEventListener("error", function (ev) {
      var img = ev.target;
      var tile = img && img.tagName === "IMG" && img.closest ? img.closest(".rx-tile--img") : null;
      if (tile) { tile.classList.remove("rx-tile--img"); tile.innerHTML = root.RadarUI.icon("product", 20); }
    }, true);
    if (root.addEventListener) root.addEventListener("resize", measureHeader);
  }

  /** The bottom navigation uses the same local icons as the rest of the screen (no emoji, no images). */
  function renderNavIcons() {
    if (!root.document || !root.document.querySelectorAll) return;
    var nodes = root.document.querySelectorAll("[data-nav-icon]");
    for (var i = 0; i < nodes.length; i++) nodes[i].innerHTML = root.RadarUI.icon("nav-" + nodes[i].getAttribute("data-nav-icon"), 22);
  }

  function init() {
    installEvents();
    renderNavIcons();
    var btn = el("scanBtn");
    if (btn) btn.textContent = t("scan.button");
    renderThemeButton();
    renderTabs();
    measureHeader();
    refreshOverview().then(function (o) {
      renderRefreshPanel();
      if (o && o.refreshing) pollWhileRefreshing();
    });
    // The first screen (the product list) is drawn by app.js's own init(), which calls renderList().
  }

  root.RadarUI = {
    CATEGORIES: CATEGORIES, PAGE: PAGE, state: state, actions: actions, bindings: bindings,
    esc: esc, safeUrl: safeUrl, link: link, hostOf: hostOf, el: el, api: api, day: day,
    fmtNum: fmtNum, timeAgo: timeAgo, confWord: confWord, locale: locale,
    theme: theme, setTheme: setTheme, renderThemeButton: renderThemeButton, measureHeader: measureHeader,
    categoryMeta: categoryMeta, applyLayout: applyLayout, renderTabs: renderTabs, setCategory: setCategory, afterNav: afterNav,
    refreshOverview: refreshOverview, renderRefreshPanel: renderRefreshPanel, renderStatusLine: renderStatusLine, refreshAll: refreshAll, init: init,
    // filled in by the other radar files
    icon: function () { return ""; }, tile: function () { return ""; },
    showCategory: function () {}, showSaved: function () {}, appendSettings: function () {}, renderDelta: function () {},
    renderProducts: function () {}, reload: function () { return Promise.resolve(); }, rerender: function () {}
  };
})(typeof window !== "undefined" ? window : this);
