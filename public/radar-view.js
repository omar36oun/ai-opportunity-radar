/* Radar UI, part 2 of 3: opportunity cards, filters, the details sheet and your own state.
 *
 * What a card shows, and why:
 *   - a status chip: how much EVIDENCE there is (never a verdict; "validated" is only ever your own mark);
 *   - score, confidence and coverage side by side, because a high score on thin evidence is the
 *     exact mistake this radar exists to prevent;
 *   - the numbers the sources reported (stars, votes, views...), with their labels;
 *   - which independent source families saw it.
 * The details sheet adds every dimension (or why it is unknown), every evidence record with its
 * class and limitations, and what to verify next.
 */
(function (root) {
  "use strict";
  var R = root.RadarUI;
  var esc = R.esc;
  var PAGE = 60;

  // Which statuses each filter chip shows.
  var BUCKETS = {
    evidence: ["early_signal", "corroborated"],
    corroborated: ["corroborated"],
    weak: ["insufficient_evidence", "irrelevant", "no_signal"],
    all: null
  };

  function filterOf(cat) {
    return R.state.filter[cat] || (cat === "market-trend" ? "all" : "evidence");
  }

  /** Translated kind ("repo" -> "Repository"); an unknown kind is shown as received. */
  function kindLabel(k) {
    var key = "kind." + k;
    var v = t(key);
    return v === key ? String(k) : v;
  }

  function pct(n) { return Math.max(0, Math.min(100, Number(n) || 0)); }

  function num(v) {
    var n = Number(v);
    return isFinite(n) ? n.toLocaleString(I18N.getLang() === "ar" ? "ar-EG-u-nu-latn" : "en-US", { maximumFractionDigits: 2 }) : "—";
  }

  function meter(label, value, cls) {
    return "<div class=\"meter-row\"><span>" + esc(label) + "</span><b class=\"ltr\">" + (value == null ? "—" : esc(value)) + "</b>" +
      "<div class=\"meter " + (cls || "") + "\"><i style=\"width:" + (value == null ? 0 : pct(value)) + "%\"></i></div></div>";
  }

  function sparkline(trend) {
    if (!trend || !trend.weekly || !trend.weekly.length) return "";
    var max = Math.max.apply(null, trend.weekly) || 1;
    var bars = trend.weekly.map(function (v) { return "<i style=\"height:" + Math.max(6, Math.round(v / max * 100)) + "%\" title=\"" + esc(num(v)) + "\"></i>"; }).join("");
    var g = trend.growth == null ? "" : "<b class=\"ltr " + (trend.growth > 0 ? "up" : "flat") + "\">" + (trend.growth > 0 ? "+" : "") + Math.round(trend.growth * 100) + "%</b>";
    return "<div class=\"spark-wrap\"><span class=\"spark\" aria-label=\"" + esc(t("trend.weekly")) + "\">" + bars + "</span>" + g + "</div>";
  }

  function cardHtml(r) {
    var a = r.assessment;
    var title = R.safeUrl(r.url)
      ? "<a href=\"" + esc(R.safeUrl(r.url)) + "\" target=\"_blank\" rel=\"noopener noreferrer\" dir=\"auto\">" + esc(r.title) + "</a>"
      : "<span dir=\"auto\">" + esc(r.title) + "</span>";
    var shown = a.score != null ? a.score : null;
    var metrics = (r.highlights || []).slice(0, 4).map(function (h) { return "<span class=\"hl\">" + esc(h.label) + " <b class=\"ltr\">" + esc(num(h.value)) + "</b></span>"; }).join("");
    var fams = (a.families || []).map(function (f) { return "<span class=\"fam ltr\">" + esc(f) + "</span>"; }).join("");
    var seen = (r.sources || []).map(function (s) { return s.family; }).filter(function (f, i, l) { return l.indexOf(f) === i && (a.families || []).indexOf(f) === -1; })
      .map(function (f) { return "<span class=\"fam dim ltr\" title=\"" + esc(t("card.seenNotCounted")) + "\">" + esc(f) + "</span>"; }).join("");
    var st = r.user && r.user.state;
    function btn(state, icon, key) {
      return "<button class=\"act-btn" + (st === state ? " on-" + state : "") + "\" onclick=\"RadarUI.setUserState('" + esc(r.id) + "','" + state + "')\" title=\"" + esc(t(key + ".hint")) + "\">" + icon + " " + esc(t(key)) + "</button>";
    }
    return "<article class=\"r-card\" data-id=\"" + esc(r.id) + "\">" +
      "<div class=\"r-head\"><span class=\"r-kind\">" + esc(kindLabel(r.kind)) + "</span>" + statusChip(a) + (st === "validated" ? "<span class=\"mine\">✅ " + esc(t("user.validated")) + "</span>" : "") + "</div>" +
      "<h3 class=\"r-title\">" + title + "</h3>" +
      (r.summary ? "<p class=\"r-sum\" dir=\"auto\">" + esc(r.summary) + "</p>" : "") +
      (r.trend ? sparkline(r.trend) : "") +
      (metrics ? "<div class=\"r-hl\">" + metrics + "</div>" : "") +
      "<div class=\"r-meters\">" +
        meter(t(a.score != null ? "card.score" : "card.partial"), a.score != null ? a.score : a.partialScore, a.score != null ? "" : "faded") +
        meter(t("card.confidence"), a.confidence) +
        meter(t("card.coverage"), Math.round((a.coverage || 0) * 100)) +
      "</div>" +
      "<div class=\"r-fams\"><span class=\"lbl\">" + esc(t("card.families")) + "</span>" + (fams || "<span class=\"dim\">0</span>") + seen + "</div>" +
      "<div class=\"r-note\" dir=\"auto\">" + esc((a.statusReasons || [])[0] || "") + "</div>" +
      "<div class=\"r-actions\">" +
        btn("watch", "👁", "user.watch") + btn("emerging", "🌱", "user.emerging") + btn("dismissed", "✖", "user.dismissed") +
        "<button class=\"act-btn\" onclick=\"RadarUI.openDetails('" + esc(r.id) + "')\">🔎 " + esc(t("card.details")) + "</button>" +
      "</div>" +
    "</article>";
  }

  // --------------------------------------------------------------- the list --

  function visibleRows(cat, rows) {
    var allowed = BUCKETS[filterOf(cat)];
    var q = R.state.query.trim().toLowerCase();
    var out = rows.filter(function (r) {
      if (allowed && allowed.indexOf(r.assessment.status) === -1) return false;
      if (q && (r.title + " " + (r.summary || "") + " " + (r.tags || []).join(" ")).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    if (cat === "market-trend") {
      // Trends: the biggest weekly rise first, flat topics after.
      out.sort(function (a, b) { return ((b.trend && b.trend.growth) || -9) - ((a.trend && a.trend.growth) || -9); });
    }
    return out;
  }

  function bucketCount(rows, key) {
    var allowed = BUCKETS[key];
    return allowed ? rows.filter(function (r) { return allowed.indexOf(r.assessment.status) !== -1; }).length : rows.length;
  }

  function renderListOnly(cat) {
    var box = R.el("radarList");
    if (!box) return;
    var rows = R.state.rows[cat] || [];
    var list = visibleRows(cat, rows);
    if (!rows.length) {
      var o = R.state.overview;
      box.innerHTML = "<div class=\"r-empty\"><div class=\"big\">🛰️</div><b>" + esc(t(o && o.lastRefresh ? "empty.afterRun" : "empty.firstRun")) + "</b><p>" + esc(t("empty.hint")) + "</p></div>";
      return;
    }
    if (!list.length) { box.innerHTML = "<div class=\"r-empty\">" + esc(t("empty.filtered")) + "</div>"; return; }
    var more = list.length > R.state.shown;
    box.innerHTML = list.slice(0, R.state.shown).map(cardHtml).join("") +
      (more ? "<button class=\"btn-outline r-more\" onclick=\"RadarUI.showMore()\">" + esc(t("list.more", { n: list.length - R.state.shown })) + "</button>" : "");
  }

  function renderHead(cat) {
    var head = R.el("radarHead");
    if (!head) return;
    var rows = R.state.rows[cat] || [];
    var meta = R.categoryMeta(cat);
    var chips = ["evidence", "corroborated", "weak", "all"].map(function (k) {
      return "<button class=\"pill" + (filterOf(cat) === k ? " active" : "") + "\" onclick=\"RadarUI.setFilter('" + k + "')\">" + esc(t("filter." + k)) + " <small class=\"ltr\">" + bucketCount(rows, k) + "</small></button>";
    }).join("");
    head.innerHTML =
      "<div class=\"r-intro\"><b>" + meta.icon + " " + esc(t(meta.key)) + "</b><p>" + esc(t("intro." + cat)) + "</p></div>" +
      "<div class=\"search-row\"><input type=\"search\" class=\"input-box\" id=\"radarSearch\" maxlength=\"80\" placeholder=\"" + esc(t("search.placeholder")) + "\" value=\"" + esc(R.state.query) + "\" oninput=\"RadarUI.setQuery(this.value)\" />" +
      "<a class=\"btn-outline\" href=\"/api/v2/export?format=csv&category=" + encodeURIComponent(cat) + "\" download>⬇ CSV</a></div>" +
      "<div class=\"quick-pills\">" + chips + "</div>" +
      "<div class=\"r-caveat\">" + esc(t("caveat.notVerdict")) + "</div>";
  }

  function load(cat) {
    return R.api("/api/v2/opportunities?category=" + encodeURIComponent(cat) + "&limit=500").then(function (d) {
      R.state.rows[cat] = d.opportunities || [];
      R.state.totals[cat] = d.count || 0;
    });
  }

  function showCategory(cat) {
    var view = R.el("radarView");
    if (!view) return Promise.resolve();
    view.innerHTML = "<div id=\"radarHead\"></div><div id=\"radarList\" class=\"r-list\"><div class=\"r-empty\">" + esc(t("list.loading")) + "</div></div>";
    renderHead(cat);
    return load(cat).then(function () { renderHead(cat); renderListOnly(cat); }).catch(function () {
      var box = R.el("radarList");
      if (box) box.innerHTML = "<div class=\"r-empty\">" + esc(t("settings.loadFailed")) + "</div>";
    });
  }

  function showSaved() {
    var view = R.el("radarView");
    if (!view) return Promise.resolve();
    view.innerHTML = "<div class=\"r-intro\"><b>🔖 " + esc(t("saved.title")) + "</b><p>" + esc(t("saved.intro")) + "</p></div><div id=\"radarList\" class=\"r-list\"></div>";
    return R.api("/api/v2/opportunities?state=saved&limit=500").then(function (d) {
      R.state.rows.saved = d.opportunities || [];
      var box = R.el("radarList");
      if (!box) return;
      box.innerHTML = R.state.rows.saved.length ? R.state.rows.saved.map(cardHtml).join("") : "<div class=\"r-empty\">" + esc(t("saved.empty")) + "</div>";
    }).catch(function () { /* the product part of the saved view still works */ });
  }

  /** Re-fetch whatever is on screen (after a refresh or a state change). */
  function reload() {
    if (root.currentNav === "saved") return showSaved();
    if (root.currentNav === "radar" && R.state.category !== "product") return showCategory(R.state.category);
    return Promise.resolve();
  }

  function rerender() {
    R.renderTabs();
    R.renderRefreshPanel();
    var scan = R.el("scanBtn");
    if (scan && !scan.disabled) scan.textContent = t("scan.button");
    if (root.currentNav === "radar" && R.state.category !== "product") { renderHead(R.state.category); renderListOnly(R.state.category); }
    else if (root.currentNav === "saved") showSaved();
  }

  // ------------------------------------------------------- user interaction --

  function setFilter(k) { R.state.filter[R.state.category] = k; R.state.shown = PAGE; renderHead(R.state.category); renderListOnly(R.state.category); }
  function setQuery(v) { R.state.query = String(v || "").slice(0, 80); R.state.shown = PAGE; renderListOnly(R.state.category); }
  function showMore() { R.state.shown += PAGE; renderListOnly(R.state.category); }

  /** Set (or clear, when it is already set) your own state on an opportunity. */
  function setUserState(id, st, note) {
    var rows = [].concat.apply([], Object.keys(R.state.rows).map(function (k) { return R.state.rows[k] || []; }));
    var row = rows.filter(function (r) { return r.id === id; })[0];
    var next = row && row.user && row.user.state === st && note === undefined ? "none" : st;
    return R.api("/api/v2/opportunities/" + encodeURIComponent(id) + "/state", { method: "POST", body: { state: next, note: note !== undefined ? note : (row && row.user && row.user.note) || "" } })
      .then(function () { toast(t("user.saved")); return R.refreshOverview(); })
      .then(function () { return reload(); })
      .catch(function () { toast(t("user.failed")); });
  }

  // ------------------------------------------------------------ details sheet --

  function evidenceGroups(list) {
    var observed = list.filter(function (e) { return e.class === "fact" || e.class === "measurement"; });
    var inferred = list.filter(function (e) { return e.class !== "fact" && e.class !== "measurement"; });
    var group = function (title, items) {
      return "<div style=\"font-weight:600;font-size:12.5px;margin:8px 0 4px\">" + esc(title) + " (" + items.length + ")</div>" +
        (items.length ? items.map(evidenceItem).join("") : "<div class=\"dim-note\">" + esc(t("details.noEvidence")) + "</div>");
    };
    return "<div style=\"font-weight:700;font-size:13px\">" + esc(t("details.evidence")) + "</div>" + group(t("details.observed"), observed) + group(t("details.inferred"), inferred);
  }

  function openDetails(id) {
    var box = R.el("sheetBox");
    var backdrop = R.el("sheetBackdrop");
    if (!box || !backdrop) return;
    box.innerHTML = "<div class=\"sheet-top\"><b>" + esc(t("card.details")) + "</b><button class=\"close-btn\" onclick=\"closeSheet()\">✕</button></div><div class=\"dim-note\">" + esc(t("details.loading")) + "</div>";
    backdrop.classList.add("open");
    R.api("/api/v2/opportunities/" + encodeURIComponent(id)).then(function (d) {
      var r = d.opportunity;
      var a = r.assessment;
      var srcs = (r.sources || []).map(function (s) {
        return "<li>" + R.link(s.url, s.source) + " <span class=\"ltr\" style=\"color:var(--muted)\">(" + esc(s.kind) + ", " + esc(R.day(s.observedAt)) + ", " + esc(s.family) + ")</span></li>";
      }).join("");
      var st = (r.user && r.user.state) || "none";
      var states = ["watch", "emerging", "validated", "dismissed"].map(function (s) {
        return "<button class=\"act-btn" + (st === s ? " on-" + s : "") + "\" onclick=\"RadarUI.saveNote('" + esc(r.id) + "','" + s + "')\">" + esc(t("user." + s)) + "</button>";
      }).join("");
      box.innerHTML =
        "<div class=\"sheet-top\"><b>" + esc(t("card.details")) + "</b><button class=\"close-btn\" onclick=\"closeSheet()\">✕</button></div>" +
        "<h3 style=\"margin:0 0 4px 0;font-size:16px\" dir=\"auto\">" + R.link(r.url, r.title) + "</h3>" +
        (r.summary ? "<p class=\"r-sum open\" dir=\"auto\">" + esc(r.summary) + "</p>" : "") +
        (r.trend ? sparkline(r.trend) : "") +
        assessmentBlock({ id: r.id, assessment: a }) +
        "<div class=\"section-block\"><h4>" + esc(t("details.seenBy")) + "</h4><ul style=\"margin:0;padding-inline-start:18px;font-size:12.5px\">" + srcs + "</ul></div>" +
        "<div class=\"section-block\"><h4>" + esc(t("user.title")) + "</h4>" +
          "<div class=\"dim-note\">" + esc(t("user.validatedNote")) + "</div>" +
          "<textarea id=\"userNote\" class=\"input-box\" maxlength=\"500\" rows=\"3\" placeholder=\"" + esc(t("user.notePlaceholder")) + "\">" + esc((r.user && r.user.note) || "") + "</textarea>" +
          "<div class=\"r-actions\">" + states + "</div></div>";
      var pane = R.el("evidencePane");
      if (pane) pane.innerHTML = evidenceGroups(a.evidence || []);
    }).catch(function () {
      box.innerHTML = "<div class=\"sheet-top\"><b>" + esc(t("card.details")) + "</b><button class=\"close-btn\" onclick=\"closeSheet()\">✕</button></div><div class=\"dim-note\">" + esc(t("details.loadFailed")) + "</div>";
    });
  }

  function saveNote(id, st) {
    var n = R.el("userNote");
    return setUserState(id, st, n ? n.value : "").then(function () { closeSheet(); });
  }

  R.showCategory = showCategory;
  R.showSaved = showSaved;
  R.reload = reload;
  R.rerender = rerender;
  R.setFilter = setFilter;
  R.setQuery = setQuery;
  R.showMore = showMore;
  R.setUserState = setUserState;
  R.saveNote = saveNote;
  R.openDetails = openDetails;
  R.cardHtml = cardHtml;
})(typeof window !== "undefined" ? window : this);
