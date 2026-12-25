/* Radar UI, part 1 of 3: shared state, helpers, navigation and the refresh flow.
 *
 * The radar screens (AI & Tech, Business, Trends, Saved) live in three small files that share
 * one namespace, `RadarUI`:
 *   radar-core.js      this file: state, API calls, escaping, category tabs, "Update all", refresh panel
 *   radar-view.js      opportunity cards, filters, the details sheet, your own state (watch, validate...)
 *   radar-settings.js  Settings: tracked topics, switched-off sources, refresh on start, export
 *
 * It relies on a few helpers defined in app.js (loaded first): esc, toast, closeSheet, statusChip,
 * dimLabel, evidenceItem, setNav, renderList. Product screens are untouched and still live in app.js.
 *
 * Rules for every file here:
 *  - all text that came from a source goes through esc() before it reaches innerHTML;
 *  - links are only ever http(s) (safeUrl), opened with rel="noopener noreferrer";
 *  - nothing is described as "validated" unless the user marked it so themselves.
 */
(function (root) {
  "use strict";

  var CATEGORIES = [
    { id: "product", icon: "📦", key: "cat.product" },
    { id: "ai-tech", icon: "🤖", key: "cat.aiTech" },
    { id: "business", icon: "💼", key: "cat.business" },
    { id: "market-trend", icon: "📈", key: "cat.trend" }
  ];

  var state = {
    category: "product",   // which tab is open
    rows: {},              // category -> rows fetched from /api/v2/opportunities
    totals: {},            // category -> number of rows the server holds
    filter: {},            // category -> "evidence" | "corroborated" | "weak" | "all"
    query: "",
    shown: 60,             // cards rendered so far (the list grows with "show more")
    overview: null,        // last /api/v2/radar/overview
    refreshing: false,
    lastReport: null,      // per-collector report of the last refresh
    pollTimer: null
  };

  /** Escape text before it goes into innerHTML. Falls back to a local copy if app.js is absent. */
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }

  /** Only http(s) links are ever rendered as links. */
  function safeUrl(u) {
    return typeof u === "string" && /^https?:\/\//i.test(u) ? u : null;
  }

  function link(url, label) {
    var u = safeUrl(url);
    return u ? "<a href=\"" + esc(u) + "\" target=\"_blank\" rel=\"noopener noreferrer\">" + esc(label) + "</a>" : esc(label);
  }

  function el(id) { return document.getElementById(id); }

  /** JSON request. Rejects with a short message that never contains server internals. */
  function api(path, options) {
    var o = options || {};
    var init = { method: o.method || "GET", headers: {} };
    if (o.body !== undefined) { init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(o.body); }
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
    show("productsGrid", (onRadar && isProduct) || nav === "settings" || nav === "saved");
    show("radarView", (onRadar && !isProduct) || nav === "saved");
    var tabs = document.querySelectorAll("#catTabs .cat-tab");
    for (var i = 0; i < tabs.length; i++) tabs[i].classList.toggle("active", tabs[i].getAttribute("data-cat") === cat);
  }

  function renderTabs() {
    var box = el("catTabs");
    if (!box) return;
    var counts = (state.overview && state.overview.counts) || {};
    box.innerHTML = CATEGORIES.map(function (c) {
      var n = c.id === "product" ? "" : (counts[c.id] ? " <small class=\"cat-n\">" + counts[c.id].total + "</small>" : "");
      return "<button class=\"cat-tab\" data-cat=\"" + c.id + "\" onclick=\"RadarUI.setCategory('" + c.id + "')\">" +
        "<span aria-hidden=\"true\">" + c.icon + "</span> " + esc(t(c.key)) + n + "</button>";
    }).join("");
    applyLayout();
  }

  function setCategory(cat) {
    state.category = categoryMeta(cat).id;
    state.shown = 60;
    state.query = "";
    if (root.currentNav !== "radar") { setNav("radar"); return; }
    applyLayout();
    if (state.category !== "product") root.RadarUI.showCategory(state.category);
    else if (typeof renderList === "function") renderList();
  }

  /** Called by app.js at the end of setNav(), once it has drawn its own part. */
  function afterNav(tab) {
    applyLayout();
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
    st.textContent = t("status.lastRun", { when: String(o.lastRefresh.at).replace("T", " ").slice(0, 16) + " UTC", n: o.lastRefresh.total });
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
      return "<div class=\"rp-row\"><span>" + (STATUS_ICON[r.status] || "•") + " <b class=\"ltr\">" + esc(r.collectorId) + "</b></span>" +
        "<span class=\"rp-state\">" + esc(t("rp.status." + r.status)) + (r.count ? " · " + esc(r.count) : "") + (r.latencyMs ? " · <span class=\"ltr\">" + esc(r.latencyMs) + " ms</span>" : "") + "</span>" +
        ((r.error || (r.warnings && r.warnings.length)) ? "<div class=\"rp-detail ltr\" dir=\"ltr\">" + esc([r.error].concat(r.warnings || []).filter(Boolean).join(" · ")) + "</div>" : "") + "</div>";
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
        if (typeof renderList === "function") renderList();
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

  function init() {
    var btn = el("scanBtn");
    if (btn) btn.textContent = t("scan.button");
    renderTabs();
    refreshOverview().then(function (o) {
      renderRefreshPanel();
      if (o && o.refreshing) pollWhileRefreshing();
    });
  }

  root.RadarUI = {
    CATEGORIES: CATEGORIES, state: state, esc: esc, safeUrl: safeUrl, link: link, el: el, api: api, day: day,
    categoryMeta: categoryMeta, applyLayout: applyLayout, renderTabs: renderTabs, setCategory: setCategory, afterNav: afterNav,
    refreshOverview: refreshOverview, renderRefreshPanel: renderRefreshPanel, refreshAll: refreshAll, init: init,
    // filled in by radar-view.js and radar-settings.js
    showCategory: function () {}, showSaved: function () {}, appendSettings: function () {}, reload: function () { return Promise.resolve(); }, rerender: function () {}
  };
})(typeof window !== "undefined" ? window : this);
