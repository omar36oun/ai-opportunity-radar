/* Radar UI, part 6 of 7: the workspace.
 *
 * One screen for all four categories (and the saved view): a list, a reading pane and a decision
 * column, side by side on a desktop (the list sits at the start edge: right in Arabic, left in English),
 * two columns on a tablet, and one column on a phone that switches between the list and the item.
 *
 *   what's-new strip   what changed since the last update, as clickable counters
 *   toolbar            search, sort, minimum coverage, evidence chips (radar categories only)
 *   list               one row per item (radar-rows.js)
 *   reading pane       header, honesty matrix, the middle block of the category, unknowns (radar-detail.js)
 *   decision column    your marks, your note, and the separate "I validated it"
 *
 * The state lives in RadarUI.state. Re-drawing is split so typing in the search box never loses focus
 * and selecting a row never redraws the list: the toolbar, the list, the pane and the decision column
 * are four independent render functions.
 *
 * Nothing is "new" or "declining" because a source failed: the strip compares stored states only, says
 * when it has nothing to compare, and says when sources failed so a quiet strip is not read as a quiet world.
 */
(function (root) {
  "use strict";
  var R = root.RadarUI;
  var esc = R.esc;
  var S = R.state;

  // Default evidence chip per category: what was shown before the redesign.
  function bucketOf(cat) { return S.filter[cat] || (cat === "market-trend" ? "all" : "evidence"); }
  function narrow() { return Boolean(root.matchMedia) && !root.matchMedia("(min-width: 760px)").matches; }
  function rx() { return R.el("rx"); }
  function isRadarCategory() { return S.category !== "product"; }
  /** Machine translation of source text is opt-in and display-only; this does nothing while it is off (radar-translate.js). */
  function translated(el) { if (el && root.RadarTranslate) root.RadarTranslate.apply(el); }
  /** What the workspace is showing: "radar" (a server category), "product" (the product list) or "saved". */
  function mode() { return S.mode || "radar"; }

  function find(id) {
    for (var i = 0; i < S.allItems.length; i++) if (S.allItems[i].id === id) return S.allItems[i];
    return null;
  }

  // -------------------------------------------------------------------- shell --

  /** The three columns, built once; the render functions below fill them. */
  function ensureShell() {
    var host = R.el("radarView");
    if (!host || rx()) return;
    host.innerHTML =
      "<div class=\"rx\" id=\"rx\" data-view=\"list\">" +
        "<div class=\"rx-toolbar\" id=\"rxToolbar\"></div>" +
        "<div class=\"rx-workspace\">" +
          "<section class=\"rx-list\" id=\"rxList\" aria-label=\"" + esc(t("list.label")) + "\"></section>" +
          "<article class=\"rx-pane\" id=\"rxPane\" aria-live=\"polite\"></article>" +
          "<aside class=\"rx-decide\" id=\"rxDecide\"></aside>" +
        "</div>" +
      "</div>";
  }

  /** Phone: show either the list or the item. Remembers where the list was so "back" returns there. */
  function setMobileView(v) {
    var box = rx();
    if (!box) return;
    if (v === "detail" && box.getAttribute("data-view") !== "detail") S.listScroll = root.pageYOffset || 0;
    box.setAttribute("data-view", v);
    document.body.setAttribute("data-mview", v);
    R.measureHeader();
    if (root.scrollTo) {
      if (v === "detail") root.scrollTo(0, 0);
      else root.scrollTo(0, S.listScroll);
    }
  }

  // ----------------------------------------------------------- what's new strip --

  var STRIP = [
    ["new", "delta.new"], ["upgraded", "delta.upgraded"], ["suspicious", "delta.suspicious"], ["watchedChanged", "delta.watched"], ["downgraded", "delta.downgraded"]
  ];
  var FOCUS_OF = { watchedChanged: "watched" };

  function renderDelta() {
    var box = R.el("deltaStrip");
    if (!box) return;
    var o = S.overview;
    if (!o || !o.delta || !isRadarCategory() || root.currentNav !== "radar") { box.innerHTML = ""; return; }
    var d = o.delta.categories[S.category] || {};
    if (S.stripOpen === null || S.stripOpen === undefined) S.stripOpen = !narrow();
    var attention = (d.new || 0) + (d.upgraded || 0) + (d.suspicious || 0) + (d.watchedChanged || 0);
    var chips = STRIP.filter(function (s) { return s[0] !== "downgraded" || d.downgraded > 0; }).map(function (s) {
      var count = d[s[0]] || 0;
      var focus = FOCUS_OF[s[0]] || s[0];
      var noBaseline = !o.delta.hasBaseline && s[0] !== "suspicious";
      return "<button class=\"rx-dchip" + (S.focus === focus ? " on" : "") + "\" data-act=\"focus\" data-focus=\"" + focus + "\" aria-pressed=\"" + (S.focus === focus ? "true" : "false") + "\"" + (count === 0 || noBaseline ? " disabled" : "") + ">" +
        "<b class=\"ltr\">" + (noBaseline ? "—" : count) + "</b><span>" + esc(t(s[1])) + "</span></button>";
    }).join("");
    var notes = "";
    if (!o.delta.hasBaseline) notes += "<p class=\"rx-delta-note\">" + R.icon("info", 14) + "<span>" + esc(t("delta.noBaseline")) + "</span></p>";
    if (o.delta.failedSources > 0) notes += "<p class=\"rx-delta-note rx-delta-note--warn\">" + R.icon("warn", 14) + "<span>" + esc(t("delta.failed", { n: o.delta.failedSources })) + "</span></p>";
    if (S.refreshing) notes += "<p class=\"rx-delta-note\">" + R.icon("refresh", 14) + "<span>" + esc(t("status.collecting")) + "</span></p>";
    box.setAttribute("data-open", S.stripOpen ? "1" : "0");
    box.innerHTML =
      "<div class=\"rx-delta-head\"><b>" + esc(t("delta.title")) + "</b>" +
        (o.delta.since ? "<span class=\"rx-muted\">" + esc(t("delta.since", { when: R.timeAgo(o.delta.since) })) + "</span>" : "") +
        "<span class=\"rx-delta-sum\">" + esc(t("delta.attention", { n: attention })) + "</span>" +
        "<button class=\"rx-collapse\" data-act=\"strip-toggle\" aria-expanded=\"" + (S.stripOpen ? "true" : "false") + "\" aria-label=\"" + esc(t("delta.toggle")) + "\">" + R.icon("chevron", 18) + "</button></div>" +
      "<div class=\"rx-delta-chips\">" + chips + "</div>" + notes;
    R.measureHeader();
  }

  // ------------------------------------------------------------------ toolbar --

  var SORTS = ["honesty", "strength", "suspicious", "changed", "newest"];
  var COVERAGES = [0, 0.25, 0.5, 0.75];

  /** Main view / review list, with how many items each holds. */
  function tierChips() {
    var n = { main: 0, review: 0 };
    S.allItems.forEach(function (i) { n[R.tierOf(i)]++; });
    return ["main", "review"].map(function (k) {
      var on = S.tier === k;
      return "<button class=\"rx-chip rx-chip--tier" + (on ? " on" : "") + "\" data-act=\"tier\" data-tier=\"" + k + "\" aria-pressed=\"" + (on ? "true" : "false") + "\" title=\"" + esc(t("tier." + k + ".hint")) + "\">" +
        esc(t("tier." + k)) + " <small class=\"ltr\">" + n[k] + "</small></button>";
    }).join("");
  }

  function renderToolbar() {
    var bar = R.el("rxToolbar");
    if (!bar) return;
    var m = mode();
    if (m === "product") { bar.innerHTML = ""; bar.style.display = "none"; return; }
    bar.style.display = "";
    var cat = S.category;
    var meta = R.categoryMeta(cat);
    var search = "<input type=\"search\" class=\"input-box rx-search\" id=\"rxSearch\" data-bind=\"query\" maxlength=\"80\" placeholder=\"" + esc(t("search.placeholder")) + "\" value=\"" + esc(S.query) + "\" aria-label=\"" + esc(t("search.placeholder")) + "\" />";
    if (m === "saved") {
      bar.innerHTML = "<div class=\"rx-intro\"><b>" + R.icon("watch", 18) + " " + esc(t("saved.title")) + "</b><p>" + esc(t("saved.intro")) + "</p></div><div class=\"rx-controls\">" + search + "</div>";
      return;
    }
    var sortOpts = SORTS.map(function (k) { return "<option value=\"" + k + "\"" + (S.sort === k ? " selected" : "") + ">" + esc(t("sort." + k)) + "</option>"; }).join("");
    var covOpts = COVERAGES.map(function (c) { return "<option value=\"" + c + "\"" + (S.minCoverage === c ? " selected" : "") + ">" + esc(c === 0 ? t("cov.any") : t("cov.atLeast", { n: Math.round(c * 100) })) + "</option>"; }).join("");
    var chips = ["evidence", "corroborated", "flat", "weak", "all"].filter(function (k) {
      return k !== "flat" || R.bucketCount(S.allItems, "flat") > 0;
    }).map(function (k) {
      var on = bucketOf(cat) === k && !S.focus;
      return "<button class=\"rx-chip" + (on ? " on" : "") + "\" data-act=\"bucket\" data-bucket=\"" + k + "\" aria-pressed=\"" + (on ? "true" : "false") + "\">" + esc(t("filter." + k)) + " <small class=\"ltr\">" + R.bucketCount(S.allItems, k) + "</small></button>";
    }).join("");
    bar.innerHTML =
      "<div class=\"rx-intro\"><b>" + R.icon(meta.icon, 18) + " " + esc(t(meta.key)) + "</b><p>" + esc(t("intro." + cat)) + "</p></div>" +
      "<div class=\"rx-controls\">" + search +
        "<select class=\"input-box\" data-bind=\"sort\" aria-label=\"" + esc(t("sort.label")) + "\">" + sortOpts + "</select>" +
        "<select class=\"input-box\" data-bind=\"mincov\" aria-label=\"" + esc(t("cov.label")) + "\">" + covOpts + "</select>" +
        "<a class=\"btn-outline\" href=\"/api/v2/export?format=csv&category=" + encodeURIComponent(cat) + "\" download>⬇ CSV</a></div>" +
      "<div class=\"rx-tiers\" role=\"group\" aria-label=\"" + esc(t("tier.label")) + "\">" + tierChips() + "</div>" +
      "<div class=\"rx-chips\" role=\"group\" aria-label=\"" + esc(t("filter.label")) + "\">" + chips + "</div>" +
      "<p class=\"rx-caveat\">" + esc(t("caveat.notVerdict")) + "</p>";
  }

  // --------------------------------------------------------------------- list --

  function compute() {
    var m = mode();
    if (m === "product") { S.visible = S.allItems.filter(function (i) { return R.tierOf(i) === S.tier; }); return; }
    var f = { q: S.query, minCov: m === "saved" ? 0 : S.minCoverage, focus: S.focus, bucket: m === "saved" || S.focus ? null : bucketOf(S.category), tier: m === "saved" ? null : S.tier };
    var list = R.filterItems(S.allItems, f);
    S.visible = m === "saved" ? list : R.sortItems(list, S.sort);
  }

  function emptyHtml(kind) {
    var o = S.overview;
    if (kind === "none") {
      return "<div class=\"rx-empty\">" + R.icon("topic-series", 30) + "<b>" + esc(t(o && o.lastRefresh ? "empty.afterRun" : "empty.firstRun")) + "</b><p>" + esc(t("empty.hint")) + "</p></div>";
    }
    return "<div class=\"rx-empty\"><b>" + esc(t(kind === "saved" ? "saved.empty" : kind === "products" ? "empty.products" : "empty.filtered")) + "</b>" +
      (kind === "products" ? "<button class=\"btn-outline\" data-act=\"reset-products\">" + esc(t("empty.resetFilters")) + "</button>" : "") + "</div>";
  }

  function drawList() {
    var box = R.el("rxList");
    if (!box) return;
    compute();
    var m = mode();
    if (!S.allItems.length) { box.innerHTML = emptyHtml(m === "saved" ? "saved" : m === "product" ? "products" : "none"); return; }
    if (!S.visible.length) { box.innerHTML = listHead() + emptyHtml("filtered"); return; }
    var shown = S.visible.slice(0, S.shown);
    var html = listHead();
    var group = null;
    shown.forEach(function (item) {
      if (m === "saved" && item.src !== group) { group = item.src; html += "<div class=\"rx-group\">" + esc(t(group === "radar" ? "saved.groupRadar" : "saved.groupProducts")) + "</div>"; }
      html += R.rowHtml(item, S.selected);
    });
    if (S.visible.length > S.shown) html += "<button class=\"btn-outline rx-more\" data-act=\"more\">" + esc(t("list.more", { n: S.visible.length - S.shown })) + "</button>";
    box.innerHTML = html;
    translated(box);
  }

  function listHead() {
    var pill = S.focus ? "<button class=\"rx-filterpill\" data-act=\"focus-clear\">" + esc(t("delta.showing", { what: t("focus." + S.focus) })) + " " + R.icon("dismissed", 12) + "</button>" : "";
    var tiers = mode() === "product" ? "<div class=\"rx-tiers rx-tiers--list\" role=\"group\" aria-label=\"" + esc(t("tier.label")) + "\">" + tierChips() + "</div>" : "";
    return tiers + "<div class=\"rx-listhead\"><span>" + esc(t("list.count", { n: S.visible.length, total: S.allItems.length })) + "</span>" + pill + "</div>";
  }

  /** Update only which row is current: selecting must not redraw (and so rescroll) the list. */
  function markCurrent() {
    var rows = document.querySelectorAll("#rxList .rx-row");
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].getAttribute("data-id") === S.selected) rows[i].setAttribute("aria-current", "true");
      else rows[i].removeAttribute("aria-current");
    }
  }

  /** Swap one row after its item changed (a mark, a new detail) without touching the others. */
  function redrawRow(item) {
    var rows = document.querySelectorAll("#rxList .rx-row");
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].getAttribute("data-id") === item.id) { rows[i].outerHTML = R.rowHtml(item, S.selected); translated(R.el("rxList")); return; }
    }
  }

  // ----------------------------------------------------------- pane and decisions --

  function quickBar(item) {
    if (item.src === "product") return "";
    var u = item.user && item.user.state;
    return "<div class=\"rx-quick\">" + ["watch", "emerging", "dismissed"].map(function (st) {
      return "<button class=\"rx-dbtn rx-dbtn--" + st + (u === st ? " on" : "") + "\" data-act=\"mark\" data-id=\"" + esc(item.id) + "\" data-state=\"" + st + "\" aria-pressed=\"" + (u === st ? "true" : "false") + "\">" + R.icon(st, 18) + "<span>" + esc(t("user." + st)) + "</span></button>";
    }).join("") + "<a class=\"rx-more-link\" href=\"#rxDecide\">" + esc(t("decide.more")) + "</a></div>";
  }

  /**
   * The "In a nutshell" block changed (a request answered): redraw just that block, and only while its item is still
   * open. The item's own summary line comes back when the block no longer repeats it.
   */
  function patchNutshell(id) {
    var item = S.selected ? find(S.selected) : null;
    var box = R.el("rxNut");
    if (!item || item.id !== id || !box || !R.nutshell) return;
    box.outerHTML = R.nutshell.html(item);
    var fresh = R.el("rxNut");
    var next = fresh && fresh.nextElementSibling;
    if (next && next.className === "rx-ph-sum") next.hidden = R.nutshell.coversSummary(item);
    translated(fresh);
  }

  function renderPane() {
    var pane = R.el("rxPane");
    if (!pane) return;
    var item = S.selected ? find(S.selected) : null;
    if (!item) { if (R.nutshell) R.nutshell.cancel(); pane.innerHTML = R.emptyPaneHtml(); return; }
    var detail = S.details[item.id];
    pane.innerHTML = R.paneHtml(item, detail || null) + (detail === false ? "<div class=\"rx-muted\">" + esc(t("details.loadFailed")) + "</div>" : "") + quickBar(item);
    translated(pane);
    if (R.nutshell) R.nutshell.ensure(item, patchNutshell);   // the summary is fetched for the open item only, never for the whole list
    if (item.src === "product" && typeof loadEvidencePane === "function") loadEvidencePane(item.id);
  }

  function renderDecide() {
    var col = R.el("rxDecide");
    if (!col) return;
    var item = S.selected ? find(S.selected) : null;
    col.innerHTML = item ? R.decideHtml(item) : "";
  }

  function loadDetail(id) {
    return R.api("/api/v2/opportunities/" + encodeURIComponent(id)).then(function (d) {
      S.details[id] = d.opportunity;
    }).catch(function () {
      S.details[id] = false;
    }).then(function () {
      if (S.selected === id) renderPane();
    });
  }

  function select(id, o) {
    var item = find(id);
    if (!item) return;
    S.selected = id;
    markCurrent();
    renderPane();
    renderDecide();
    if (item.src === "radar" && S.details[id] === undefined) loadDetail(id);
    if (narrow()) setMobileView("detail");
    else if (!(o && o.quiet)) {
      var pane = R.el("rxPane");
      var top = pane ? pane.getBoundingClientRect().top : 0;
      var hdr = (document.querySelector(".top-header") || { offsetHeight: 0 }).offsetHeight;
      if (top < hdr && root.scrollTo) root.scrollTo(0, Math.max(0, (root.pageYOffset || 0) + top - hdr - 8));
    }
  }

  /** On a wide screen something should always be open; on a phone nothing opens until it is tapped. */
  function ensureSelection() {
    if (S.selected && find(S.selected) && S.visible.indexOf(find(S.selected)) !== -1) return;
    S.selected = null;
    if (!narrow() && S.visible.length) { select(S.visible[0].id, { quiet: true }); return; }
    if (narrow()) setMobileView("list");
    renderPane();
    renderDecide();
  }

  function renderAll() {
    ensureShell();
    renderToolbar();
    drawList();
    renderDelta();
    ensureSelection();
    markCurrent();
  }

  // ------------------------------------------------------------- loading data --

  function showCategory(cat) {
    ensureShell();
    S.mode = "radar";
    var box = R.el("rxList");
    if (box) box.innerHTML = "<div class=\"rx-empty\">" + esc(t("list.loading")) + "</div>";
    renderToolbar();
    return R.api("/api/v2/opportunities?category=" + encodeURIComponent(cat) + "&limit=500").then(function (d) {
      if (S.category !== cat || S.mode !== "radar") return;   // the user moved on while it loaded
      S.allItems = (d.opportunities || []).map(R.fromRadar);
      S.details = {};
      if (R.nutshell) R.nutshell.reset();
      renderAll();
    }).catch(function () {
      var b = R.el("rxList");
      if (b) b.innerHTML = "<div class=\"rx-empty\">" + esc(t("settings.loadFailed")) + "</div>";
    });
  }

  /** Called by renderList() in app.js: the product list, already filtered and sorted by the product toolbar. */
  function renderProducts(list) {
    if (!(root.currentNav === "radar" && S.category === "product")) return;
    ensureShell();
    S.mode = "product";
    S.allItems = list.map(R.fromProduct);
    renderAll();
  }

  function showSaved() {
    ensureShell();
    S.mode = "saved";
    var products = typeof visibleProducts === "function" ? visibleProducts() : [];
    return R.api("/api/v2/opportunities?state=saved&limit=500").then(function (d) {
      if (S.mode !== "saved") return;
      S.allItems = (d.opportunities || []).filter(function (r) { return r.category !== "product"; }).map(R.fromRadar).concat(products.map(R.fromProduct));
      renderAll();
    }).catch(function () {
      S.allItems = products.map(R.fromProduct);
      renderAll();
    });
  }

  /** Re-fetch whatever is on screen (after a refresh or a change of tab). */
  function reload() {
    if (root.currentNav === "saved") return showSaved();
    if (root.currentNav === "radar") {
      if (S.category !== "product") return showCategory(S.category);
      if (typeof window.renderList === "function") window.renderList();
    }
    return Promise.resolve();
  }

  /** The language or theme changed: rebuild what was translated into the items, then redraw everything. */
  function rerender() {
    R.renderTabs();
    R.renderRefreshPanel();
    R.renderThemeButton();
    R.renderStatusLine();
    var scan = R.el("scanBtn");
    if (scan && !scan.disabled) scan.textContent = t("scan.button");
    if (root.currentNav === "radar" || root.currentNav === "saved") {
      S.allItems = S.allItems.map(function (i) { return i.src === "radar" ? R.fromRadar(i.raw) : R.fromProduct(i.raw); });
      if (rx()) { renderToolbar(); drawList(); renderDelta(); renderPane(); renderDecide(); markCurrent(); }
    }
  }

  // ---------------------------------------------------------- your own state --

  function userNote(item) {
    var n = R.el("rxNote");
    return n && S.selected === item.id ? n.value : ((item.user && item.user.note) || "");
  }

  /**
   * Save your state (and note) for a radar item. Clicking the state it already has clears it.
   * Marks you made are never touched by an update.
   */
  function saveUser(item, state, note) {
    return R.api("/api/v2/opportunities/" + encodeURIComponent(item.id) + "/state", { method: "POST", body: { state: state, note: note } })
      .then(function (d) {
        item.user = d.user;
        item.raw.user = d.user;
        var gone = (state === "dismissed" && mode() !== "saved") || (mode() === "saved" && (state === "none" || state === "dismissed"));
        if (gone) {
          S.allItems = S.allItems.filter(function (i) { return i.id !== item.id; });
          if (S.selected === item.id) S.selected = null;
          renderToolbar(); drawList(); ensureSelection();
        } else {
          redrawRow(item); renderPane(); renderDecide();
        }
        toast(t("user.saved"));
        return R.refreshOverview();
      })
      .catch(function () { toast(t("user.failed")); });
  }

  // ------------------------------------------------------------------ actions --

  R.actions.select = function (n) { select(n.getAttribute("data-id")); };
  R.actions.back = function () { setMobileView("list"); };
  R.actions.more = function () { S.shown += R.PAGE; drawList(); };
  R.actions["strip-toggle"] = function () { S.stripOpen = !S.stripOpen; renderDelta(); };
  R.actions.tier = function (n) { S.tier = n.getAttribute("data-tier") === "review" ? "review" : "main"; S.shown = R.PAGE; renderToolbar(); drawList(); ensureSelection(); };
  R.actions.bucket = function (n) { S.filter[S.category] = n.getAttribute("data-bucket"); S.focus = null; S.shown = R.PAGE; renderToolbar(); drawList(); renderDelta(); ensureSelection(); };
  R.actions.focus = function (n) {
    var f = n.getAttribute("data-focus");
    S.focus = S.focus === f ? null : f;
    S.shown = R.PAGE;
    renderToolbar(); drawList(); renderDelta(); ensureSelection();
  };
  R.actions["focus-clear"] = function () { S.focus = null; S.shown = R.PAGE; renderToolbar(); drawList(); renderDelta(); ensureSelection(); };
  R.actions["reset-products"] = function () { if (typeof resetAllFilters === "function") resetAllFilters(); };
  R.actions.mark = function (n) {
    var item = find(n.getAttribute("data-id"));
    if (!item || item.src !== "radar") return;
    var st = n.getAttribute("data-state");
    saveUser(item, item.user && item.user.state === st ? "none" : st, userNote(item));
  };
  R.actions["save-note"] = function (n) {
    var item = find(n.getAttribute("data-id"));
    if (item && item.src === "radar") saveUser(item, (item.user && item.user.state) || "none", userNote(item));
  };
  R.actions["nut-retry"] = function (n) {
    var item = find(n.getAttribute("data-id"));
    if (item && R.nutshell) R.nutshell.retry(item, patchNutshell);
  };
  R.actions.rate = function (n) { if (typeof rateItem === "function") rateItem(n.getAttribute("data-id"), n.getAttribute("data-rating")); };
  R.actions.profit = function (n) { if (typeof openProfitSheet === "function") openProfitSheet(n.getAttribute("data-id")); };
  R.actions.exec = function (n, ev) { if (typeof openExecSheet === "function") openExecSheet(n.getAttribute("data-id"), ev); };

  R.bindings.query = function (n) { S.query = String(n.value || "").slice(0, 80); S.shown = R.PAGE; drawList(); renderDelta(); ensureSelection(); };
  R.bindings.sort = function (n) { S.sort = SORTS.indexOf(n.value) !== -1 ? n.value : "honesty"; drawList(); ensureSelection(); };
  R.bindings.mincov = function (n) { var v = Number(n.value); S.minCoverage = COVERAGES.indexOf(v) !== -1 ? v : 0; S.shown = R.PAGE; drawList(); ensureSelection(); };
  R.bindings.verifyGate = function (n) { var b = R.el("rxVerifyBtn"); if (b) b.disabled = !n.checked; };

  /** Arrow keys move through the list: the reading pane follows the focused row. */
  R.onKey = function (ev) {
    if (ev.key !== "ArrowDown" && ev.key !== "ArrowUp") return;
    var row = ev.target && ev.target.closest ? ev.target.closest(".rx-row") : null;
    if (!row) return;
    var next = ev.key === "ArrowDown" ? row.nextElementSibling : row.previousElementSibling;
    while (next && !(next.classList && next.classList.contains("rx-row"))) next = ev.key === "ArrowDown" ? next.nextElementSibling : next.previousElementSibling;
    if (!next) return;
    ev.preventDefault();
    next.focus();
    select(next.getAttribute("data-id"), { quiet: true });
  };

  R.showCategory = showCategory;
  R.showSaved = showSaved;
  R.renderProducts = renderProducts;
  R.renderDelta = renderDelta;
  R.reload = reload;
  R.rerender = rerender;
  R.select = select;
})(typeof window !== "undefined" ? window : this);
