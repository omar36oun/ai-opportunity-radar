var NL = String.fromCharCode(10);

// All product text can originate from external feeds: escape before inserting into HTML.
function esc(v) {
  return String(v == null ? "" : v).replace(/[&<>"']/g, function(c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
  });
}


var SETTINGS = {
  localShip: parseFloat(localStorage.getItem("ph_ship_local")) || 25,
  localCpa: parseFloat(localStorage.getItem("ph_cpa_local")) || 20,
  localRet: parseFloat(localStorage.getItem("ph_ret_local")) || 10,
  globalShip: parseFloat(localStorage.getItem("ph_ship_global")) || 6,
  globalCpa: parseFloat(localStorage.getItem("ph_cpa_global")) || 14,
  globalRet: parseFloat(localStorage.getItem("ph_ret_global")) || 4
};

var products = [];
var currentMode = "local";
var quickFilter = "all";
var advFilter = { priceStatus: "all", imageStatus: "all", season: "all" };
var currentNav = "radar";
var savedFilter = "winner";

// Cost / sell / net figures fall back to configurable default assumptions when a
// signal carries no price data; the chip makes that visible instead of implying a measured price.
function priceChipLabel(p) {
  if (p.priceStatus === "Verified") return t("lg.price.verified");
  if (p.priceStatus === "Estimated") return t("lg.price.estimated");
  return t("lg.price.default");
}

function priceChipHint(p) {
  if (p.priceStatus === "Verified") return t("lg.price.hint.verified");
  if (p.priceStatus === "Estimated") return t("lg.price.hint.estimated");
  return t("lg.price.hint.default");
}

function sampleBadge(p) {
  return p && p.sample ? " <span class=\"pill\" style=\"font-size:10px;padding:1px 6px;cursor:default\" title=\"" + esc(t("lg.sample.hint")) + "\">" + esc(t("lg.sample")) + "</span>" : "";
}


// ---- Evidence assessment (product.v2) ----------------------------------------
// The assessment is derived by the server on every read. The browser only displays it.
// Every string that originates in feeds or in server-side explanations goes through esc().
/** The scorers write their explanations in English; on the Arabic screen the known ones are shown in Arabic (i18n-reasons.js). */
function whyText(list) {
  return window.RadarReasons ? window.RadarReasons.explainAll(list) : [].concat(list || []).filter(Boolean).join(" ");
}

/** An evidence record's claim: the scorers write it in English; an Arabic screen shows the Arabic wording (i18n-reasons.js). */
function claimText(text) {
  return window.RadarReasons ? window.RadarReasons.claim(text) : String(text == null ? "" : text);
}

/** The legacy engine writes fixed sentences in Arabic (and one in English); show them in the interface language (i18n-products.js). */
function legacyText(text) {
  return window.RadarLegacy ? window.RadarLegacy.explain(text) : String(text == null ? "" : text);
}

function statusHint(a) {
  var key = "status.hint." + a.status;
  var base = t(key);
  var reasons = whyText(a.statusReasons);
  return (base === key ? "" : base + " ") + reasons;
}

function statusChip(a) {
  if (!a || !a.status) return "";
  return "<span class=\"chip st-" + esc(a.status) + "\" title=\"" + esc(statusHint(a)) + "\">" + esc(t("status." + a.status)) + "</span>";
}

function assessRow(p) {
  var a = p.assessment;
  if (!a) return "";
  var html = statusChip(a);
  if (a.rankScore != null) html += "<span>" + esc(t("card.evidenceRank")) + ": <b class=\"ltr\">" + esc(a.rankScore) + "</b></span>";
  if (a.confidence != null) html += "<span>" + esc(t("card.confidence")) + ": <b class=\"ltr\">" + esc(a.confidence) + "</b></span>";
  return "<div class=\"assess-row\">" + html + "</div>";
}

function dimLabel(key, d) {
  var k = "dim." + key;
  var v = t(k);
  return v === k ? d.label : v;
}

function assessmentBlock(p) {
  var a = p.assessment;
  if (!a) return "";
  var dims = Object.keys(a.dimensions || {}).map(function(k) {
    var d = a.dimensions[k];
    var val = d.score == null
      ? "<span class=\"dim-unknown\">" + esc(t("details.unknown")) + "</span>"
      : "<strong class=\"ltr\">" + esc(d.score) + "/100</strong>";
    var note = d.score == null ? d.missingReason : d.explanation;
    return "<div class=\"dim-row\"><span>" + esc(dimLabel(k, d)) + " <small class=\"ltr\" style=\"color:var(--muted)\">(" + Math.round(d.weight * 100) + "%)</small></span>" + val + "</div>" +
      (note ? "<div class=\"dim-note\" dir=\"auto\">" + esc(whyText(note)) + "</div>" : "");
  }).join("");
  var scoreLine;
  if (a.score != null) scoreLine = esc(t("details.score")) + ": <b class=\"ltr\">" + esc(a.score) + "/100</b> · " + esc(t("card.evidenceRank")) + ": <b class=\"ltr\">" + esc(a.rankScore) + "</b>";
  else if (a.partialScore != null) scoreLine = esc(t("details.noScore")) + " · " + esc(t("details.partial")) + ": <b class=\"ltr\">" + esc(a.partialScore) + "</b>";
  else scoreLine = esc(t("details.noScore"));
  var meta = esc(t("card.coverage")) + ": <b class=\"ltr\">" + Math.round((a.coverage || 0) * 100) + "%</b>" +
    (a.confidence != null ? " · " + esc(t("card.confidence")) + ": <b class=\"ltr\">" + esc(a.confidence) + "/100</b>" : "") +
    " · " + esc(t("details.methodology")) + ": <span class=\"ltr\">" + esc(a.methodology || "—") + "</span>";
  // Built from the unknown dimensions (not from the server's English "label: reason" strings) so the label is translated too.
  var verify = (a.missing || []).map(function(m) { return "<li dir=\"auto\"><b>" + esc(dimLabel(m.dimension, m)) + "</b>: " + esc(whyText(m.reason)) + "</li>"; }).join("");
  return "<div class=\"section-block\"><h4>" + esc(t("details.assessment")) + "</h4>" +
    "<div style=\"margin-bottom:6px\">" + statusChip(a) + "</div>" +
    "<div class=\"dim-note\" dir=\"auto\">" + esc(whyText(a.statusReasons)) + "</div>" +
    "<div style=\"font-size:12.5px;margin-bottom:8px\">" + scoreLine + "</div>" +
    "<div style=\"font-size:12px;color:var(--muted);margin-bottom:8px\">" + meta + "</div>" +
    "<div style=\"font-weight:600;font-size:12.5px;margin:6px 0\">" + esc(t("details.dimensions")) + "</div>" + dims +
    (verify ? "<div style=\"font-weight:600;font-size:12.5px;margin:10px 0 4px\">" + esc(t("details.verifyNext")) + "</div><ul style=\"margin:0;padding-inline-start:18px;font-size:12px\">" + verify + "</ul>" : "") +
    "<div id=\"evidencePane\" data-id=\"" + esc(p.id) + "\" style=\"margin-top:10px\"><div class=\"dim-note\">" + esc(t("details.loading")) + "</div></div>" +
  "</div>";
}

function evidenceItem(e) {
  var isAssumption = e.class === "assumption";
  var url = e.provenance && e.provenance.url;
  var link = url && /^https?:\/\//i.test(url)
    ? " · <a href=\"" + esc(url) + "\" target=\"_blank\" rel=\"noopener noreferrer\" class=\"ltr\">" + esc(t("ev.link")) + "</a>" : "";
  var day = function(v) { return v ? esc(String(v).slice(0, 10)) : esc(t("ev.unknownDate")); };
  return "<div class=\"ev-item" + (isAssumption ? " assumption" : "") + "\">" +
    "<span class=\"ev-class" + (isAssumption ? " assumption" : "") + "\">" + esc(t("ev.class." + e.class)) + "</span>" +
    "<span dir=\"auto\">" + esc(claimText(e.claim)) + "</span>" +
    "<div class=\"ev-meta\">" + esc(t("ev.family")) + ": <span class=\"ltr\">" + esc(e.provenance && e.provenance.family) + "</span> · " +
      esc(t("ev.observedAt")) + ": <span class=\"ltr\">" + day(e.observedAt) + "</span> · " +
      esc(t("ev.retrievedAt")) + ": <span class=\"ltr\">" + day(e.retrievedAt) + "</span>" + link + "</div>" +
    ((e.limitations && e.limitations.length) ? "<div class=\"ev-meta\">" + esc(t("ev.limitations")) + ": <span dir=\"auto\">" + esc(whyText(e.limitations)) + "</span></div>" : "") +
    (isAssumption ? "<div class=\"ev-meta\">" + esc(t("ev.assumptionNote")) + "</div>" : "") +
  "</div>";
}

function loadEvidencePane(id) {
  fetch("/api/v2/opportunities/" + encodeURIComponent(id))
    .then(function(r) { return r.json(); })
    .then(function(d) {
      var pane = document.getElementById("evidencePane");
      if (!pane || pane.getAttribute("data-id") !== id) return; // the sheet was closed or replaced
      var list = (d && d.assessment && d.assessment.evidence) || [];
      var observed = list.filter(function(e) { return e.class === "fact" || e.class === "measurement"; });
      var inferred = list.filter(function(e) { return e.class !== "fact" && e.class !== "measurement"; });
      var group = function(title, items) {
        return "<div style=\"font-weight:600;font-size:12.5px;margin:8px 0 4px\">" + esc(title) + " (" + items.length + ")</div>" +
          (items.length ? items.map(evidenceItem).join("") : "<div class=\"dim-note\">" + esc(t("details.noEvidence")) + "</div>");
      };
      pane.innerHTML = "<div style=\"font-weight:700;font-size:13px\">" + esc(t("details.evidence")) + "</div>" +
        group(t("details.observed"), observed) + group(t("details.inferred"), inferred);
    })
    .catch(function() {
      var pane = document.getElementById("evidencePane");
      if (pane) pane.innerHTML = "<div class=\"dim-note\">" + esc(t("details.loadFailed")) + "</div>";
    });
}

function toggleLang() {
  I18N.setLang(I18N.getLang() === "ar" ? "en" : "ar");
}

window.onLangChange = function() {
  closeSheet();
  if (currentNav === "settings") renderSettings();
  var notice = document.getElementById("viewNotice");
  if (notice && currentNav === "saved") notice.innerHTML = savedHeaderHtml();
  if (window.RadarUI) { RadarUI.rerender(); if (currentNav === "settings") RadarUI.appendSettings(); }
  else if (currentNav !== "settings") renderList();
  if (window.RadarTranslate) window.RadarTranslate.refresh();
};

// Data sources and methodologies, shown in Settings. Read-only: this is what the server reports.
function loadSettingsExtras() {
  var src = document.getElementById("collectorsBlock");
  var met = document.getElementById("methodsBlock");
  fetch("/api/v2/collectors").then(function(r) { return r.json(); }).then(function(d) {
    if (!src) return;
    var rows = (d.collectors || []).map(function(c) {
      var terms = c.license && c.license.termsUrl && /^https?:\/\//i.test(c.license.termsUrl)
        ? " · <a href=\"" + esc(c.license.termsUrl) + "\" target=\"_blank\" rel=\"noopener noreferrer\">" + esc(t("settings.terms")) + "</a>" : "";
      return "<div class=\"src-row\"><b>" + esc(RadarLabels.source(c.sourceLabel)) + "</b> " +
        (c.personalUseOnly ? "<span class=\"badge-personal\">" + esc(t("settings.personalOnly")) + "</span> " : "") +
        "<div class=\"ev-meta\">" + esc(t("settings.status")) + ": " + esc(RadarLabels.status(c.status)) + " · " + esc(t("settings.family")) + ": <span class=\"ltr\">" + esc(c.family) + "</span> · " +
        esc(t("settings.commercial")) + ": " + esc(RadarLabels.commercial(c.license && c.license.commercialUse)) + " · " + esc(t("settings.regions")) + ": " + esc((c.regions || []).map(function(r) { return RadarLabels.region(r); }).join(", ")) + terms + "</div></div>";
    }).join("");
    src.innerHTML = "<h3 style=\"margin:0 0 6px 0\">" + esc(t("settings.sources")) + "</h3>" +
      "<div class=\"dim-note\">" + esc(t("settings.sources.intro")) + (d.commercialMode ? " " + esc(t("settings.commercialMode")) : "") + "</div>" + rows;
  }).catch(function() { if (src) src.innerHTML = esc(t("settings.loadFailed")); });
  fetch("/api/v2/scorers").then(function(r) { return r.json(); }).then(function(d) {
    if (!met) return;
    var rows = (d.scorers || []).map(function(s) {
      return "<div class=\"src-row\"><b class=\"ltr\">" + esc(s.id) + "@" + esc(s.version) + "</b> — " +
        esc(s.active ? t("settings.methods.active") : t("settings.methods.legacy")) + "</div>";
    }).join("");
    met.innerHTML = "<h3 style=\"margin:0 0 6px 0\">" + esc(t("settings.methods")) + "</h3>" + rows;
  }).catch(function() { if (met) met.innerHTML = esc(t("settings.loadFailed")); });
}

function toast(msg) {
  var el = document.getElementById("toastBox");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  setTimeout(function() { el.classList.remove("show"); }, 1800);
}

// Strict Frontend Image Guard: never display stock/avatar/logo URLs
function isVerifiedSafeImageUrl(p) {
  if (!p || !p.imageUrl || p.imageConfidence === "No Verified Image") return false;
  if (!p || !p.imageUrl || typeof p.imageUrl !== "string") return false;
  var u = p.imageUrl.toLowerCase();
  var blocked = ["unsplash.com", "pexels.com", "pixabay.com", "picsum.photos", "placehold", "avatar", "logo", "icon", "favicon", "banner", "redditstatic", "styles.redditmedia", "ycombinator.com"];
  for (var i = 0; i < blocked.length; i++) {
    if (u.indexOf(blocked[i]) !== -1) return false;
  }
  if (p.imageConfidence === "No Verified Image") return false;
  return u.indexOf("http://") === 0 || u.indexOf("https://") === 0;
}

function getImageConfidenceLabel(p) {
  if (!isVerifiedSafeImageUrl(p)) return t("lg.img.label.none");
  if (p.imageVerified || p.imageConfidence === "Verified Product Image") return t("lg.img.label.verified");
  return t("lg.img.label.source");
}

function calcEcon(p) {
  var isLoc = p.mode === "local";
  var supp = p.supplierCostNum || (isLoc ? 38 : 12);
  var sell = p.sellPriceNum || (isLoc ? 159 : 49.99);
  if (!isLoc && sell > 100) sell = 49.99;
  if (!isLoc && supp > 25) supp = 12;
  var res = window.ProfitCalc.calculateProfit({
    supplierCost: supp,
    sellingPrice: sell,
    shippingCost: isLoc ? SETTINGS.localShip : SETTINGS.globalShip,
    adCpa: isLoc ? SETTINGS.localCpa : SETTINGS.globalCpa,
    paymentFee: 0,
    returnRate: isLoc ? SETTINGS.localRet : SETTINGS.globalRet,
    returnLoss: isLoc ? Math.round(SETTINGS.localShip * 1.4) : 8,
    otherCost: 0,
    bundleQuantity: 1
  });
  p.netProfitNum = res.netProfitPerOrder;
  return res;
}

function setMode(m) {
  currentMode = m;
  document.getElementById("modeLocalBtn").className = "mode-btn" + (m === "local" ? " active" : "");
  document.getElementById("modeDropBtn").className = "mode-btn" + (m === "dropship" ? " active" : "");
  renderList();
}

function setQuickFilter(qf, btn) {
  quickFilter = qf;
  var pills = document.querySelectorAll("#quickPills .pill");
  for (var i = 0; i < pills.length; i++) pills[i].classList.remove("active");
  if (btn) btn.classList.add("active");
  renderList();
}

function setNav(tab) {
  currentNav = tab;
  var map = { radar: "navRadar", saved: "navSaved", profit: "navProfit", settings: "navSettings" };
  ["navRadar", "navSaved", "navProfit", "navSettings"].forEach(function(id) {
    var el = document.getElementById(id);
    if (el) el.className = "nav-btn" + (map[tab] === id ? " active" : "");
  });

  if (tab === "profit") {
    var first = products.find(function(x) { return x.mode === currentMode; }) || products[0];
    if (first) openProfitSheet(first.id);
    return;
  }

  var fb = document.getElementById("filterBar");
  var vn = document.getElementById("viewNotice");

  if (tab === "radar") {
    fb.style.display = "block";
    vn.style.display = "none";
    renderList();
  } else if (tab === "saved") {
    fb.style.display = "none";
    vn.style.display = "block";
    vn.innerHTML = savedHeaderHtml();
  } else if (tab === "settings") {
    fb.style.display = "none";
    vn.style.display = "none";
    renderSettings();
  }
  // The radar screens (radar-core.js) decide what else is visible for this tab.
  if (window.RadarUI) RadarUI.afterNav(tab);
}

/** The header of the saved view: the title and the three rating filters. */
function savedHeaderHtml() {
  var btn = function(key, cls, icon, label) {
    return "<button class=\"act-btn " + (savedFilter === key ? cls : "") + "\" onclick=\"setSavedFilter('" + key + "')\">" + icon + " " + esc(label) + "</button>";
  };
  return "<div class=\"filter-bar\">" +
    "<div style=\"font-weight:700;margin-bottom:8px\">" + esc(t("lg.saved.title")) + "</div>" +
    "<div class=\"rate-row\">" +
      btn("winner", "active-winner", "🔥", t("rating.winner")) +
      btn("maybe", "active-maybe", "🤔", t("rating.maybe")) +
      btn("skip", "active-skip", "❌", t("rating.skip")) +
    "</div>" +
  "</div>";
}

function setSavedFilter(sf) {
  savedFilter = sf;
  setNav("saved");
}

function renderSettings() {
  var grid = document.getElementById("productsGrid");
  var field = function(label, id, value) {
    return "<label style=\"font-size:12px\">" + esc(label) + "<input type=\"number\" class=\"input-box\" id=\"" + id + "\" value=\"" + value + "\" /></label>";
  };
  var row = "display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-bottom:14px";
  grid.innerHTML =
    "<div class=\"p-card settings-card\">" +
      "<h3 style=\"margin:0 0 12px 0\">⚙️ " + esc(t("lg.set.title")) + "</h3>" +
      "<div style=\"font-weight:600;margin-bottom:6px\">" + esc(t("lg.set.local")) + "</div>" +
      "<div style=\"" + row + "\">" +
        field(t("lg.set.delivery"), "sLocShip", SETTINGS.localShip) +
        field(t("lg.set.cpa.local"), "sLocCpa", SETTINGS.localCpa) +
        field(t("lg.set.return"), "sLocRet", SETTINGS.localRet) +
      "</div>" +
      "<div style=\"font-weight:600;margin-bottom:6px\">" + esc(t("lg.set.global")) + "</div>" +
      "<div style=\"" + row + "\">" +
        field(t("lg.set.shipping"), "sGlbShip", SETTINGS.globalShip) +
        field(t("lg.set.cpa.global"), "sGlbCpa", SETTINGS.globalCpa) +
        field(t("lg.set.return"), "sGlbRet", SETTINGS.globalRet) +
      "</div>" +
      "<button class=\"btn-primary\" onclick=\"saveSettings()\">" + esc(t("lg.set.save")) + "</button>" +
    "</div>" +
    "<div class=\"p-card settings-card\" id=\"collectorsBlock\"></div>" +
    "<div class=\"p-card settings-card\" id=\"methodsBlock\"></div>";
  loadSettingsExtras();
}

function saveSettings() {
  SETTINGS.localShip = parseFloat(document.getElementById("sLocShip").value) || 25;
  SETTINGS.localCpa = parseFloat(document.getElementById("sLocCpa").value) || 20;
  SETTINGS.localRet = parseFloat(document.getElementById("sLocRet").value) || 10;
  SETTINGS.globalShip = parseFloat(document.getElementById("sGlbShip").value) || 6;
  SETTINGS.globalCpa = parseFloat(document.getElementById("sGlbCpa").value) || 14;
  SETTINGS.globalRet = parseFloat(document.getElementById("sGlbRet").value) || 4;
  localStorage.setItem("ph_ship_local", SETTINGS.localShip);
  localStorage.setItem("ph_cpa_local", SETTINGS.localCpa);
  localStorage.setItem("ph_ret_local", SETTINGS.localRet);
  localStorage.setItem("ph_ship_global", SETTINGS.globalShip);
  localStorage.setItem("ph_cpa_global", SETTINGS.globalCpa);
  localStorage.setItem("ph_ret_global", SETTINGS.globalRet);
  toast(t("lg.set.saved"));
  setNav("radar");
}

function openAdvancedFilters() {
  var box = document.getElementById("sheetBox");
  var opt = function(value, key) { return "<option value=\"" + value + "\">" + esc(t(key)) + "</option>"; };
  var select = function(id, label, options) {
    return "<label>" + esc(label) + ":<select class=\"input-box\" id=\"" + id + "\">" + options + "</select></label>";
  };
  box.innerHTML =
    "<div class=\"sheet-top\"><b>" + esc(t("lg.af.title")) + "</b>" + closeBtn() + "</div>" +
    "<div style=\"display:grid;gap:10px\">" +
      select("afPrice", t("lg.af.price"), opt("all", "filter.all") + opt("Verified", "lg.af.price.verified") + opt("Unverified", "lg.af.price.unverified")) +
      select("afImg", t("lg.af.image"), opt("all", "filter.all") + opt("verified", "lg.af.image.verified") + opt("none", "lg.af.image.none")) +
      select("afSeason", t("lg.af.season"), opt("all", "filter.all") + opt("winter", "lg.af.season.winter") + opt("christmas", "lg.af.season.christmas")) +
      "<button class=\"btn-primary\" onclick=\"applyAdvFilters()\">" + esc(t("lg.af.apply")) + "</button>" +
    "</div>";
  document.getElementById("afPrice").value = advFilter.priceStatus;
  document.getElementById("afImg").value = advFilter.imageStatus;
  document.getElementById("afSeason").value = advFilter.season;
  document.getElementById("sheetBackdrop").classList.add("open");
}

function applyAdvFilters() {
  advFilter.priceStatus = document.getElementById("afPrice").value;
  advFilter.imageStatus = document.getElementById("afImg").value;
  advFilter.season = document.getElementById("afSeason").value;
  closeSheet();
  renderList();
}

function handleImgError(imgEl) {
  var parent = imgEl.parentNode;
  if (!parent) return;
  parent.innerHTML = "<div class=\"no-image-placeholder\"><span class=\"box-icon\">📦</span><span class=\"no-img-text\">" + esc(t("lg.img.none")) + "</span></div>";
}

/**
 * The products the current filters and sort show. Pure: it draws nothing, so the product list, the
 * saved view and the tests all ask the same question. In the saved view it returns the products you rated.
 */
function visibleProducts() {
  var q = ((document.getElementById("searchInput") && document.getElementById("searchInput").value) || "").trim().toLowerCase();
  var sortBy = (document.getElementById("sortSelect") && document.getElementById("sortSelect").value) || "rank";

  var list = products.filter(function(p) {
    calcEcon(p);
    if (currentNav === "saved") return p.rating === savedFilter;
    if (p.mode !== currentMode) return false;

    if (quickFilter === "top" && (p.crossSourceConfidence || 0) < 90) return false;
    if (quickFilter === "profit" && (p.netProfitNum || 0) < (currentMode === "local" ? 50 : 18)) return false;
    if (quickFilter === "supported" && !(p.assessment && (p.assessment.status === "early_signal" || p.assessment.status === "corroborated"))) return false;
    if (quickFilter === "early" && (p.familyCount || 1) > 1) return false;
    if (quickFilter === "multi" && (p.familyCount || 1) < 2) return false;

    if (advFilter.priceStatus !== "all") {
      if (advFilter.priceStatus === "Verified" && p.priceStatus !== "Verified") return false;
      if (advFilter.priceStatus === "Unverified" && p.priceStatus === "Verified") return false;
    }
    if (advFilter.imageStatus !== "all") {
      var hasImg = isVerifiedSafeImageUrl(p);
      if (advFilter.imageStatus === "verified" && !hasImg) return false;
      if (advFilter.imageStatus === "none" && hasImg) return false;
    }
    if (advFilter.season !== "all" && p.season !== advFilter.season) return false;

    if (q) {
      var hay = ((p.titleAr || "") + " " + (p.title || "") + " " + (p.problem || "")).toLowerCase();
      if (hay.indexOf(q) === -1) return false;
    }
    return true;
  });

  list.sort(function(a, b) {
    if (sortBy === "rank") {
      var ra = a.assessment && a.assessment.rankScore != null ? a.assessment.rankScore : -1;
      var rb = b.assessment && b.assessment.rankScore != null ? b.assessment.rankScore : -1;
      return (rb - ra) || String(b.lastSeen || "").localeCompare(String(a.lastSeen || ""));
    }
    if (sortBy === "profit") return (b.netProfitNum || 0) - (a.netProfitNum || 0);
    if (sortBy === "sources") return (b.familyCount || 1) - (a.familyCount || 1);
    if (sortBy === "newest") return String(b.lastSeen || "").localeCompare(String(a.lastSeen || ""));
    return (b.crossSourceConfidence || 0) - (a.crossSourceConfidence || 0);
  });

  return list;
}

/**
 * Draw the products. The rows, the reading pane and the decision column are the radar workspace
 * (radar-view.js); this only decides WHICH products to hand to it.
 */
function renderList() {
  if (currentNav === "settings" || !window.RadarUI) return;
  if (currentNav === "saved") { RadarUI.showSaved(); return; }
  RadarUI.renderProducts(visibleProducts());
}

function resetAllFilters() {
  quickFilter = "all";
  advFilter = { priceStatus: "all", imageStatus: "all", season: "all" };
  var s = document.getElementById("searchInput");
  if (s) s.value = "";
  renderList();
}

function rateItem(id, val, e) {
  if (e) e.stopPropagation();
  var item = products.find(function(x) { return x.id === id; });
  if (!item) return;
  item.rating = (item.rating === val) ? "none" : val;
  fetch("/api/rate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: id, rating: item.rating })
  }).catch(function() {});
  toast(t("lg.toast.rated"));
  renderList();
}

function copySummary(id, e) {
  if (e) e.stopPropagation();
  var p = products.find(function(x) { return x.id === id; });
  if (!p) return;
  calcEcon(p);
  var isLoc = p.mode === "local";
  var txt = [
    t("lg.cp.product") + ": " + (p.titleAr || p.title),
    t("lg.cp.original") + ": " + p.title,
    t("lg.cp.cost") + ": " + (p.costUsd || t("lg.cp.unverified")) + " | " + t("lg.cp.sell") + ": " + (isLoc ? p.sellLocal : p.sellGlobal) + " | " + t("lg.cp.net") + ": " + (isLoc ? ("₪" + p.netProfitNum) : ("$" + p.netProfitNum)),
    t("lg.cp.families") + ": " + (p.familyCount || 1) + " (" + t("lg.cp.hits") + ": " + (p.sourceCount || 1) + ")",
    t("lg.cp.problem") + ": " + (p.problem || ""),
    t("lg.cp.solution") + ": " + (p.solution || "")
  ].join(NL);
  navigator.clipboard.writeText(txt).then(function() { toast(t("lg.cp.copied")); });
}

/**
 * The product sections shared by the details sheet and the reading pane: the evidence assessment, the
 * legacy heuristic (labelled as unvalidated), the price figures (labelled as measured or assumed), the
 * sources with search links, the legacy factors, and the free-text evidence.
 */
function productSections(p) {
  calcEcon(p);
  var isLoc = p.mode === "local";
  var scoreVal = (p.sixRules && p.sixRules.overallScore != null) ? p.sixRules.overallScore : null;
  var costDisp = p.costUsd || (isLoc ? ("₪" + (p.supplierCostNum || 38)) : ("$" + (p.supplierCostNum || 12)));
  var sellDisp = isLoc ? ("₪" + (p.sellPriceNum || 159)) : ("$" + (p.sellPriceNum || 49.99));
  var netDisp = isLoc ? ("₪" + p.netProfitNum) : ("$" + p.netProfitNum);

  var sourcesList = (p.sources || []).map(function(s) {
    return "<li dir=\"auto\"><b>" + esc(RadarLabels.source(s.source)) + ":</b> <span dir=\"auto\" data-source-text>" + esc(s.title) + "</span> <span class=\"ltr\" style=\"color:var(--muted)\">(" + esc((s.observedAt || s.timestamp || "").slice(0, 10)) + (s.family ? ", " + esc(s.family) : "") + ")</span></li>";
  }).join("");

  var factorMap = (p.sixRules && p.sixRules.factors) || {};
  var factors = Object.keys(factorMap).map(function(k, idx) {
    var f = factorMap[k];
    var label = window.RadarLegacy ? window.RadarLegacy.factorLabel(k, idx, f.label) : f.label;
    var why = legacyText(f.explanation);
    return "<div class=\"factor-row\" title=\"" + esc(why) + "\"><span>" + esc(label) + "</span><strong class=\"ltr\">" + esc(f.score) + "/100</strong></div>" +
      "<div style=\"font-size:11.5px;color:var(--muted);margin:0 0 8px 0\" dir=\"auto\">" + esc(why) + "</div>";
  }).join("");

  var evidenceList = (p.evidence || [t("lg.ev.default")]).map(function(ev) {
    return "<li dir=\"auto\">" + esc(legacyText(ev)) + "</li>";
  }).join("");

  var q = encodeURIComponent(p.searchQuery || p.title);

  return assessmentBlock(p) +
    "<div class=\"section-block\"><h4>" + esc(t("lg.sec.legacy")) + ": <span class=\"ltr\">" + (scoreVal == null ? "—" : scoreVal + "/100") + "</span></h4><div style=\"font-size:12.5px;color:var(--muted)\">" + esc(p.problem || "") + "</div></div>" +
    "<div class=\"section-block\"><h4>" + esc(t("lg.sec.profit")) + "</h4>" +
      "<div class=\"dim-note\" title=\"" + esc(priceChipHint(p)) + "\">" + esc(priceChipLabel(p)) + " — " + esc(priceChipHint(p)) + "</div>" +
      "<div class=\"price-profit-row\" style=\"margin-bottom:0\">" +
        "<div class=\"pp-item\"><small>" + esc(t("lg.pp.cost")) + "</small><strong class=\"ltr\">" + costDisp + "</strong></div>" +
        "<div class=\"pp-item\"><small>" + esc(t("lg.pp.sell")) + "</small><strong class=\"ltr\">" + sellDisp + "</strong></div>" +
        "<div class=\"pp-item net\"><small>" + esc(t("lg.pp.net")) + "</small><strong class=\"ltr\">" + netDisp + "</strong></div>" +
      "</div>" +
    "</div>" +
    "<div class=\"section-block\"><h4>" + esc(t("lg.sec.sources", { families: p.familyCount || 1, hits: p.sourceCount || 1 })) + "</h4><ul style=\"margin:0;padding-inline-start:18px;font-size:12.5px\">" + sourcesList + "</ul>" +
      "<div style=\"display:flex;gap:6px;flex-wrap:wrap;margin-top:8px\">" +
        "<a class=\"pill\" style=\"text-decoration:none\" target=\"_blank\" rel=\"noopener noreferrer\" href=\"https://www.aliexpress.com/w/wholesale-" + q.replace(/%20/g, "-") + ".html\">AliExpress</a>" +
        "<a class=\"pill\" style=\"text-decoration:none\" target=\"_blank\" rel=\"noopener noreferrer\" href=\"https://www.alibaba.com/trade/search?SearchText=" + q + "\">Alibaba</a>" +
        "<a class=\"pill\" style=\"text-decoration:none\" target=\"_blank\" rel=\"noopener noreferrer\" href=\"https://www.amazon.com/s?k=" + q + "\">Amazon</a>" +
        "<a class=\"pill\" style=\"text-decoration:none\" target=\"_blank\" rel=\"noopener noreferrer\" href=\"https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=ALL&q=" + q + "\">" + esc(t("lg.link.metaAds")) + "</a>" +
      "</div>" +
    "</div>" +
    "<div class=\"section-block\"><h4>" + esc(t("lg.sec.factors")) + "</h4>" + factors + "</div>" +
    "<div class=\"section-block\"><h4>" + esc(t("lg.sec.evidence")) + "</h4><ul style=\"margin:0;padding-inline-start:18px;font-size:12.5px\">" + evidenceList + "</ul></div>";
}

// Product details as a bottom sheet (the Saved view and older links still use it):
// Product Image -> Name -> the sections above -> Actions.
function openDetailsSheet(id) {
  var p = products.find(function(x) { return x.id === id; });
  if (!p) return;
  var hasImg = isVerifiedSafeImageUrl(p);
  var imgConfLabel = getImageConfidenceLabel(p);

  var imgBlock = hasImg
    ? "<div class=\"p-image-wrap\" style=\"border:1px solid var(--border);border-radius:8px;margin-bottom:10px\"><img src=\"" + esc(p.imageUrl) + "\" onerror=\"handleImgError(this)\" /><span class=\"img-conf-tag\">" + esc(imgConfLabel) + "</span></div>"
    : "<div class=\"p-image-wrap\" style=\"height:120px;border:1px solid var(--border);border-radius:8px;margin-bottom:10px\"><div class=\"no-image-placeholder\"><span class=\"box-icon\">📦</span><span class=\"no-img-text\">" + esc(t("lg.img.none")) + "</span></div></div>";

  var body = productSections(p);
  setTimeout(function() { loadEvidencePane(p.id); }, 0);
  var box = document.getElementById("sheetBox");
  box.innerHTML =
    "<div class=\"sheet-top\"><b>" + esc(t("lg.d.title")) + "</b>" + closeBtn() + "</div>" +
    imgBlock +
    "<h3 dir=\"auto\" data-tr=\"block\" style=\"margin:0 0 " + (p.titleAr ? "4px" : "10px") + " 0;font-size:16px\">" + esc(p.titleAr || p.title) + "</h3>" + sampleBadge(p) +
    // The English original is shown under a curated Arabic name; without one the heading already is the original.
    (p.titleAr ? "<div class=\"ltr\" style=\"font-size:12px;color:var(--muted);margin-bottom:10px\">" + esc(p.title) + "</div>" : "") +
    body +
    "<div style=\"display:grid;grid-template-columns:1fr 1fr;gap:8px\">" +
      "<button class=\"btn-outline\" onclick=\"openProfitSheet('" + esc(p.id) + "')\">🧮 " + esc(t("decide.profit")) + "</button>" +
      "<button class=\"btn-primary\" onclick=\"openExecSheet('" + esc(p.id) + "')\">🚀 " + esc(t("decide.exec")) + "</button>" +
    "</div>";

  if (window.RadarTranslate) RadarTranslate.apply(box);
  document.getElementById("sheetBackdrop").classList.add("open");
}

function openProfitSheet(id) {
  var p = products.find(function(x) { return x.id === id; }) || products[0];
  if (!p) return;
  var isLoc = currentMode === "local";
  var cur = isLoc ? "₪" : "$";

  window._pState = {
    supplierCost: p.supplierCostNum || (isLoc ? 40 : 12),
    sellingPrice: p.sellPriceNum || (isLoc ? 159 : 49.99),
    shippingCost: isLoc ? SETTINGS.localShip : SETTINGS.globalShip,
    adCpa: isLoc ? SETTINGS.localCpa : SETTINGS.globalCpa,
    returnRate: isLoc ? SETTINGS.localRet : SETTINGS.globalRet,
    returnLoss: isLoc ? Math.round(SETTINGS.localShip * 1.4) : 8,
    paymentFee: 0,
    otherCost: 0,
    bundleQuantity: 1
  };

  var box = document.getElementById("sheetBox");
  box.innerHTML =
    "<div class=\"sheet-top\"><b>🧮 " + esc(t("lg.ps.title", { cur: cur })) + "</b>" + closeBtn() + "</div>" +
    "<div dir=\"auto\" data-tr=\"row\" style=\"font-weight:700;margin-bottom:10px\">" + esc(p.titleAr || p.title) + "</div>" +
    "<div id=\"pOutTop\"></div>" +
    "<div style=\"display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0\" id=\"pInputs\"></div>" +
    "<div id=\"pOutBottom\"></div>" +
    "<button class=\"btn-primary\" style=\"width:100%;margin-top:10px\" onclick=\"openExecSheet('" + esc(p.id) + "')\">🚀 " + esc(t("lg.ps.exec")) + "</button>";

  var fields = [
    ["supplierCost", t("lg.ps.cost", { cur: cur })],
    ["sellingPrice", t("lg.ps.price", { cur: cur })],
    ["shippingCost", t("lg.ps.shipping", { cur: cur })],
    ["adCpa", t("lg.ps.cpa", { cur: cur })],
    ["returnRate", t("lg.ps.return")],
    ["bundleQuantity", t("lg.ps.bundle")]
  ];
  var inpWrap = document.getElementById("pInputs");
  fields.forEach(function(f) {
    var k = f[0], lbl = f[1];
    var l = document.createElement("label");
    l.style.fontSize = "12px";
    l.innerHTML = esc(lbl) + "<input type=\"number\" step=\"any\" dir=\"ltr\" class=\"input-box\" value=\"" + window._pState[k] + "\" />";
    l.querySelector("input").oninput = function(ev) {
      window._pState[k] = parseFloat(ev.target.value) || 0;
      drawProfit(cur);
    };
    inpWrap.appendChild(l);
  });

  drawProfit(cur);
  if (window.RadarTranslate) RadarTranslate.apply(box);
  document.getElementById("sheetBackdrop").classList.add("open");
}

function drawProfit(cur) {
  var r = window.ProfitCalc.calculateProfit(window._pState);
  document.getElementById("pOutTop").innerHTML =
    "<div class=\"price-profit-row\">" +
      "<div class=\"pp-item\"><small>" + esc(t("lg.ps.revenue")) + "</small><strong class=\"ltr\">" + cur + r.grossRevenue + "</strong></div>" +
      "<div class=\"pp-item\"><small>" + esc(t("lg.ps.costs")) + "</small><strong class=\"ltr\">" + cur + r.totalExpectedCosts + "</strong></div>" +
      "<div class=\"pp-item net\"><small>" + esc(t("lg.ps.net")) + "</small><strong class=\"ltr\">" + cur + r.netProfitPerOrder + "</strong></div>" +
    "</div>";
  document.getElementById("pOutBottom").innerHTML =
    "<div class=\"section-block\" style=\"margin-bottom:0;font-size:12.5px\">" +
      esc(t("lg.ps.breakeven")) + ": <b class=\"ltr\">" + cur + r.breakEvenPrice + "</b> | " + esc(t("lg.ps.maxCpa")) + ": <b class=\"ltr\">" + cur + r.maxAllowableCpa + "</b> | " + esc(t("lg.ps.margin")) + ": <b class=\"ltr\">" + r.netMargin + "%</b>" +
    "</div>";
}

function openExecSheet(id, e) {
  if (e) e.stopPropagation();
  var p = products.find(function(x) { return x.id === id; }) || products[0];
  if (!p) return;

  var box = document.getElementById("sheetBox");
  box.innerHTML =
    "<div class=\"sheet-top\"><b>🚀 " + esc(t("lg.ex.title")) + "</b>" + closeBtn() + "</div>" +
    "<div style=\"display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-bottom:10px\">" +
      "<button class=\"pill active\" id=\"tabAdBtn\" onclick=\"showExecTab('ad')\">" + esc(t("lg.ex.tab.ad")) + "</button>" +
      "<button class=\"pill\" id=\"tabVidBtn\" onclick=\"showExecTab('video')\">" + esc(t("lg.ex.tab.video")) + "</button>" +
      "<button class=\"pill\" id=\"tabLpBtn\" onclick=\"showExecTab('landing')\">" + esc(t("lg.ex.tab.landing")) + "</button>" +
    "</div>" +
    "<div id=\"execOut\" style=\"padding:16px;text-align:center;color:var(--muted)\">" + esc(t("lg.ex.loading")) + "</div>";

  document.getElementById("sheetBackdrop").classList.add("open");

  fetch("/api/execution-pack", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: p.title,
      nameAr: p.titleAr,
      mode: currentMode,
      costUsd: p.supplierCostNum,
      sellPrice: p.sellPriceNum,
      problem: p.problem,
      solution: p.solution
    })
  })
  .then(function(r) { return r.json(); })
  .then(function(pack) {
    window._execPack = pack;
    showExecTab("ad");
  })
  .catch(function() {
    document.getElementById("execOut").textContent = t("lg.ex.failed");
  });
}

/** The "copy" button of a sales-pack tab; kind is ad, video or landing. */
function copyButton(kind) {
  return "<button class=\"btn-outline\" style=\"width:100%;margin-bottom:8px\" onclick=\"copyActive('" + kind + "')\">📋 " + esc(t("lg.ex.copy." + kind)) + "</button>";
}

/** Copy the text of the open sales-pack tab, then confirm (or fail) in the interface language. */
function copyActive(kind) {
  navigator.clipboard.writeText(window._activeCopy || "").then(
    function() { toast(t("lg.ex.copied." + kind)); },
    function() { toast(t("lg.cp.failed")); }
  );
}

function showExecTab(tab) {
  var pack = window._execPack;
  if (!pack) return;
  document.getElementById("tabAdBtn").className = "pill" + (tab === "ad" ? " active" : "");
  document.getElementById("tabVidBtn").className = "pill" + (tab === "video" ? " active" : "");
  document.getElementById("tabLpBtn").className = "pill" + (tab === "landing" ? " active" : "");

  var out = document.getElementById("execOut");
  out.style.textAlign = "start";
  out.style.color = "var(--text)";
  out.style.padding = "0";

  // The texts themselves are generated content (the server's sales pack): shown as received, never translated here.
  if (tab === "ad") {
    var ad = pack.ad || {};
    var txt = t("lg.ex.hooks") + ":" + NL + (ad.hooks || []).join(NL) + NL + NL + (ad.primaryText || "") + NL + NL + (ad.headline || "") + " | " + (ad.cta || "");
    window._activeCopy = txt;
    out.innerHTML = copyButton("ad") + "<div class=\"section-block\" dir=\"auto\" style=\"white-space:pre-wrap;font-size:13px\">" + esc(txt) + "</div>";
  } else if (tab === "video") {
    var v = (pack.video15s || []).map(function(b) {
      return "[" + b.time + "] " + b.visual + NL + t("lg.ex.onScreen") + ": " + b.onScreenText + NL + t("lg.ex.voice") + ": " + b.voice;
    }).join(NL + NL);
    window._activeCopy = v;
    out.innerHTML = copyButton("video") + "<div class=\"section-block\" dir=\"auto\" style=\"white-space:pre-wrap;font-size:13px\">" + esc(v) + "</div>";
  } else {
    var lp = pack.landingPage || {};
    var lpt = [lp.heroHeadline, lp.subheadline, "", t("lg.ex.problem") + ": " + lp.problem, t("lg.ex.solution") + ": " + lp.solution, "", t("lg.ex.benefits") + ":", (lp.benefits || []).join(NL), "", lp.offer, lp.bundle].join(NL);
    window._activeCopy = lpt;
    out.innerHTML = copyButton("landing") + "<div class=\"section-block\" dir=\"auto\" style=\"white-space:pre-wrap;font-size:13px\">" + esc(lpt) + "</div>";
  }
}

/** The close button of every sheet, with an accessible name and a hover text in the interface language. */
function closeBtn() {
  return "<button class=\"close-btn\" onclick=\"closeSheet()\" aria-label=\"" + esc(t("lg.close")) + "\" title=\"" + esc(t("lg.close")) + "\">✕</button>";
}

function closeSheet() {
  document.getElementById("sheetBackdrop").classList.remove("open");
}

function runScan() {
  // With the radar loaded, one click refreshes products AND every radar source (radar-core.js). A click is a request for fresh data, so it skips the short result cache (the per-minute request budgets still protect the sources).
  if (window.RadarUI) { RadarUI.refreshAll(true); return; }
  var btn = document.getElementById("scanBtn");
  var st = document.getElementById("scanStatusText");
  btn.disabled = true;
  btn.textContent = t("lg.scan.running");
  st.textContent = t("lg.scan.checking");

  fetch("/api/refresh", { method: "POST" })
    .then(function(r) { return r.json(); })
    .then(function(d) {
      if (d && Array.isArray(d.products) && d.products.length > 0) products = d.products;
      renderList();
      btn.disabled = false;
      btn.textContent = t("lg.scan.refresh");
      st.textContent = t("lg.scan.done", { n: products.length });
      toast(t("lg.scan.ok"));
    })
    .catch(function() {
      btn.disabled = false;
      btn.textContent = t("lg.scan.refresh");
      st.textContent = t("lg.scan.partial");
    });
}

function init() {
  renderList();
  fetch("/api/products")
    .then(function(r) { return r.json(); })
    .then(function(d) {
      if (d && Array.isArray(d.products) && d.products.length > 0) {
        products = d.products;
        renderList();
      }
    })
    .catch(function() { renderList(); });
}

if (document.readyState === "loading") {
  window.addEventListener("DOMContentLoaded", init);
} else {
  init();
}