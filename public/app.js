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
  if (p.priceStatus === "Verified") return "🟢 Verified";
  if (p.priceStatus === "Estimated") return "🟡 Estimated";
  return "⚪ Default assumptions";
}

function priceChipHint(p) {
  if (p.priceStatus === "Verified") return "Price detected from a source page";
  if (p.priceStatus === "Estimated") return "Estimated price; not verified against a live listing";
  return "No price found in the signal: cost, sell price and net use default assumptions";
}

function sampleBadge(p) {
  return p && p.sample ? " <span class=\"pill\" style=\"font-size:10px;padding:1px 6px;cursor:default\" title=\"Illustrative sample entry: figures are not verified\">Sample</span>" : "";
}


// ---- Evidence assessment (product.v2) ----------------------------------------
// The assessment is derived by the server on every read. The browser only displays it.
// Every string that originates in feeds or in server-side explanations goes through esc().
function statusHint(a) {
  var key = "status.hint." + a.status;
  var base = t(key);
  var reasons = (a.statusReasons || []).join(" ");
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
      (note ? "<div class=\"dim-note\" dir=\"auto\">" + esc(note) + "</div>" : "");
  }).join("");
  var scoreLine;
  if (a.score != null) scoreLine = esc(t("details.score")) + ": <b class=\"ltr\">" + esc(a.score) + "/100</b> · " + esc(t("card.evidenceRank")) + ": <b class=\"ltr\">" + esc(a.rankScore) + "</b>";
  else if (a.partialScore != null) scoreLine = esc(t("details.noScore")) + " · " + esc(t("details.partial")) + ": <b class=\"ltr\">" + esc(a.partialScore) + "</b>";
  else scoreLine = esc(t("details.noScore"));
  var meta = esc(t("card.coverage")) + ": <b class=\"ltr\">" + Math.round((a.coverage || 0) * 100) + "%</b>" +
    (a.confidence != null ? " · " + esc(t("card.confidence")) + ": <b class=\"ltr\">" + esc(a.confidence) + "/100</b>" : "") +
    " · " + esc(t("details.methodology")) + ": <span class=\"ltr\">" + esc(a.methodology || "—") + "</span>";
  var verify = (a.verifyNext || []).map(function(v) { return "<li dir=\"auto\">" + esc(v) + "</li>"; }).join("");
  return "<div class=\"section-block\"><h4>" + esc(t("details.assessment")) + "</h4>" +
    "<div style=\"margin-bottom:6px\">" + statusChip(a) + "</div>" +
    "<div class=\"dim-note\" dir=\"auto\">" + esc((a.statusReasons || []).join(" ")) + "</div>" +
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
    ? " · <a href=\"" + esc(url) + "\" target=\"_blank\" rel=\"noopener noreferrer\" class=\"ltr\">link</a>" : "";
  var day = function(v) { return v ? esc(String(v).slice(0, 10)) : esc(t("ev.unknownDate")); };
  return "<div class=\"ev-item" + (isAssumption ? " assumption" : "") + "\">" +
    "<span class=\"ev-class" + (isAssumption ? " assumption" : "") + "\">" + esc(t("ev.class." + e.class)) + "</span>" +
    "<span dir=\"auto\">" + esc(e.claim) + "</span>" +
    "<div class=\"ev-meta\">" + esc(t("ev.family")) + ": <span class=\"ltr\">" + esc(e.provenance && e.provenance.family) + "</span> · " +
      esc(t("ev.observedAt")) + ": <span class=\"ltr\">" + day(e.observedAt) + "</span> · " +
      esc(t("ev.retrievedAt")) + ": <span class=\"ltr\">" + day(e.retrievedAt) + "</span>" + link + "</div>" +
    ((e.limitations && e.limitations.length) ? "<div class=\"ev-meta\">" + esc(t("ev.limitations")) + ": <span dir=\"auto\">" + esc(e.limitations.join(" ")) + "</span></div>" : "") +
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
  if (currentNav === "settings") renderSettings(); else renderList();
  if (window.RadarUI) { RadarUI.rerender(); if (currentNav === "settings") RadarUI.appendSettings(); }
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
      return "<div class=\"src-row\"><b>" + esc(c.sourceLabel) + "</b> " +
        (c.personalUseOnly ? "<span class=\"badge-personal\">" + esc(t("settings.personalOnly")) + "</span> " : "") +
        "<div class=\"ev-meta\">" + esc(t("settings.status")) + ": " + esc(c.status) + " · " + esc(t("settings.family")) + ": <span class=\"ltr\">" + esc(c.family) + "</span> · " +
        esc(t("settings.commercial")) + ": " + esc(c.license && c.license.commercialUse) + " · " + esc(t("settings.regions")) + ": " + esc((c.regions || []).join(", ")) + terms + "</div></div>";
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
  if (!isVerifiedSafeImageUrl(p)) return "⚪ No Verified Image";
  if (p.imageVerified || p.imageConfidence === "Verified Product Image") return "🟢 Verified Product Image";
  return "🟡 Source Image";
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
    vn.innerHTML =
      "<div class=\"filter-bar\">" +
        "<div style=\"font-weight:700;margin-bottom:8px\">المنتجات المحفوظة (Saved Products)</div>" +
        "<div class=\"rate-row\">" +
          "<button class=\"act-btn " + (savedFilter === "winner" ? "active-winner" : "") + "\" onclick=\"setSavedFilter('winner')\">🔥 أريده</button>" +
          "<button class=\"act-btn " + (savedFilter === "maybe" ? "active-maybe" : "") + "\" onclick=\"setSavedFilter('maybe')\">🤔 دراسة</button>" +
          "<button class=\"act-btn " + (savedFilter === "skip" ? "active-skip" : "") + "\" onclick=\"setSavedFilter('skip')\">❌ تخطي</button>" +
        "</div>" +
      "</div>";
    renderList();
  } else if (tab === "settings") {
    fb.style.display = "none";
    vn.style.display = "none";
    renderSettings();
  }
  // The radar screens (radar-core.js) decide what else is visible for this tab.
  if (window.RadarUI) RadarUI.afterNav(tab);
}

function setSavedFilter(sf) {
  savedFilter = sf;
  setNav("saved");
}

function renderSettings() {
  var grid = document.getElementById("productsGrid");
  grid.innerHTML =
    "<div class=\"p-card\" style=\"grid-column:1/-1;max-width:560px;padding:16px\">" +
      "<h3 style=\"margin:0 0 12px 0\">⚙️ إعدادات الحساب الافتراضية</h3>" +
      "<div style=\"font-weight:600;margin-bottom:6px\">التجارة المحلية (₪ COD)</div>" +
      "<div style=\"display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-bottom:14px\">" +
        "<label style=\"font-size:12px\">التوصيل (₪)<input type=\"number\" class=\"input-box\" id=\"sLocShip\" value=\"" + SETTINGS.localShip + "\" /></label>" +
        "<label style=\"font-size:12px\">إعلان CPA (₪)<input type=\"number\" class=\"input-box\" id=\"sLocCpa\" value=\"" + SETTINGS.localCpa + "\" /></label>" +
        "<label style=\"font-size:12px\">نسبة الراجع (%)<input type=\"number\" class=\"input-box\" id=\"sLocRet\" value=\"" + SETTINGS.localRet + "\" /></label>" +
      "</div>" +
      "<div style=\"font-weight:600;margin-bottom:6px\">الدروب شيبينغ العالمي ($)</div>" +
      "<div style=\"display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-bottom:14px\">" +
        "<label style=\"font-size:12px\">الشحن ($)<input type=\"number\" class=\"input-box\" id=\"sGlbShip\" value=\"" + SETTINGS.globalShip + "\" /></label>" +
        "<label style=\"font-size:12px\">إعلان CPA ($)<input type=\"number\" class=\"input-box\" id=\"sGlbCpa\" value=\"" + SETTINGS.globalCpa + "\" /></label>" +
        "<label style=\"font-size:12px\">نسبة الراجع (%)<input type=\"number\" class=\"input-box\" id=\"sGlbRet\" value=\"" + SETTINGS.globalRet + "\" /></label>" +
      "</div>" +
      "<label style=\"display:flex;gap:8px;align-items:center;font-size:12.5px;margin-bottom:14px\"><input type=\"checkbox\" id=\"sTranslate\"" + (localStorage.getItem("ph_autotranslate") === "1" ? " checked" : "") + " />ترجمة العناوين تلقائياً عبر Google Translate (يرسل العناوين إلى طرف ثالث)</label>" +
      "<button class=\"btn-primary\" onclick=\"saveSettings()\">حفظ الإعدادات</button>" +
    "</div>" +
    "<div class=\"p-card\" id=\"collectorsBlock\" style=\"grid-column:1/-1;max-width:560px;padding:16px\"></div>" +
    "<div class=\"p-card\" id=\"methodsBlock\" style=\"grid-column:1/-1;max-width:560px;padding:16px\"></div>";
  loadSettingsExtras();
}

function saveSettings() {
  var tr = document.getElementById("sTranslate");
  if (tr) localStorage.setItem("ph_autotranslate", tr.checked ? "1" : "0");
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
  toast("تم حفظ الإعدادات");
  setNav("radar");
}

function openAdvancedFilters() {
  var box = document.getElementById("sheetBox");
  box.innerHTML =
    "<div class=\"sheet-top\"><b>فلاتر متقدمة</b><button class=\"close-btn\" onclick=\"closeSheet()\">✕</button></div>" +
    "<div style=\"display:grid;gap:10px\">" +
      "<label>حالة السعر:<select class=\"input-box\" id=\"afPrice\"><option value=\"all\">الكل</option><option value=\"Verified\">سعر مؤكد (Verified)</option><option value=\"Unverified\">غير مؤكد (Unverified)</option></select></label>" +
      "<label>حالة الصورة:<select class=\"input-box\" id=\"afImg\"><option value=\"all\">الكل</option><option value=\"verified\">بصورة مؤكدة فقط</option><option value=\"none\">بدون صورة مؤكدة</option></select></label>" +
      "<label>الموسم:<select class=\"input-box\" id=\"afSeason\"><option value=\"all\">الكل</option><option value=\"winter\">الشتاء</option><option value=\"christmas\">الكريسماس والهدايا</option></select></label>" +
      "<button class=\"btn-primary\" onclick=\"applyAdvFilters()\">تطبيق الفلاتر</button>" +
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
  parent.innerHTML = "<div class=\"no-image-placeholder\"><span class=\"box-icon\">📦</span><span class=\"no-img-text\">No verified image</span></div>";
}

function renderList() {
  if (currentNav === "settings") return;
  var grid = document.getElementById("productsGrid");
  if (!grid) return;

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

  if (list.length === 0) {
    grid.innerHTML =
      "<div class=\"p-card\" style=\"grid-column:1/-1;padding:32px;text-align:center\">" +
        "<div style=\"font-size:24px;margin-bottom:6px\">📦</div>" +
        "<b>لا توجد منتجات مطابقة للفلتر الحالي</b>" +
        "<p style=\"color:var(--muted);font-size:13px;margin:6px 0 12px 0\">جرّب تغيير الفلتر أو اضغط تحديث المصادر.</p>" +
        "<button class=\"btn-outline\" onclick=\"resetAllFilters()\">إعادة ضبط الفلاتر</button>" +
      "</div>";
    return;
  }

  grid.innerHTML = list.map(function(p) {
    var isLoc = p.mode === "local";
    var hasValidImg = isVerifiedSafeImageUrl(p);
    var imgHtml = hasValidImg
      ? "<img src=\"" + esc(p.imageUrl) + "\" loading=\"lazy\" onerror=\"handleImgError(this)\" alt=\"\" />"
      : "<div class=\"no-image-placeholder\"><span class=\"box-icon\">📦</span><span class=\"no-img-text\">No verified image</span></div>";

    var costDisp = p.costUsd || (isLoc ? ("₪" + (p.supplierCostNum || 38)) : ("$" + (p.supplierCostNum || 12)));
    var sellDisp = isLoc ? ("₪" + (p.sellPriceNum || 159)) : ("$" + (p.sellPriceNum || 49.99));
    var netDisp = isLoc ? ("₪" + p.netProfitNum) : ("$" + p.netProfitNum);
    var scoreVal = (p.sixRules && p.sixRules.overallScore != null) ? p.sixRules.overallScore : null;

    return (
      "<article class=\"p-card\">" +
        "<div>" +
          "<div class=\"p-image-wrap\" onclick=\"openDetailsSheet('" + esc(p.id) + "')\">" +
            imgHtml +
          "</div>" +
          "<div class=\"p-content\" onclick=\"openDetailsSheet('" + esc(p.id) + "')\">" +
            "<h3 class=\"p-title-ar\">" + esc(p.titleAr || p.title) + "</h3>" +
            "<div class=\"p-title-en\">" + esc(p.title) + "</div>" + sampleBadge(p) +
            assessRow(p) +
            "<div class=\"price-profit-row\">" +
              "<div class=\"pp-item\"><small>Cost</small><strong class=\"ltr\">" + costDisp + "</strong></div>" +
              "<div class=\"pp-item\"><small>Sell</small><strong class=\"ltr\">" + sellDisp + "</strong></div>" +
              "<div class=\"pp-item net\"><small>Net</small><strong class=\"ltr\">" + netDisp + "</strong></div>" +
            "</div>" +
            "<div class=\"score-sources-row\">" +
              "<span title=\"product.v1: keyword heuristic kept for comparison. Not evidence-based and not a validated opportunity score.\">Legacy score: <b class=\"ltr\">" + (scoreVal == null ? "—" : scoreVal + "/100") + "</b></span>" +
              "<span title=\"Independent source families. Adapter hits: " + (p.sourceCount || 1) + ". Several adapters can read the same index (all Google News searches are one family).\">Source families: <b class=\"ltr\">" + (p.familyCount || 1) + "</b></span>" +
              "<span title=\"" + esc(priceChipHint(p)) + "\">" + priceChipLabel(p) + "</span>" +
            "</div>" +
          "</div>" +
        "</div>" +
        "<div class=\"p-actions\">" +
          "<div class=\"rate-row\">" +
            "<button class=\"act-btn " + (p.rating === "winner" ? "active-winner" : "") + "\" onclick=\"rateItem('" + esc(p.id) + "', 'winner', event)\">🔥 أريده</button>" +
            "<button class=\"act-btn " + (p.rating === "maybe" ? "active-maybe" : "") + "\" onclick=\"rateItem('" + esc(p.id) + "', 'maybe', event)\">🤔 دراسة</button>" +
            "<button class=\"act-btn " + (p.rating === "skip" ? "active-skip" : "") + "\" onclick=\"rateItem('" + esc(p.id) + "', 'skip', event)\">❌ تخطي</button>" +
          "</div>" +
          "<div class=\"tool-row\">" +
            "<button class=\"btn-outline\" onclick=\"copySummary('" + esc(p.id) + "', event)\">📋 نسخ</button>" +
            "<button class=\"btn-primary\" onclick=\"openExecSheet('" + esc(p.id) + "', event)\">🚀 جهّز البيع</button>" +
          "</div>" +
        "</div>" +
      "</article>"
    );
  }).join("");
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
  toast("تم تحديث التقييم");
  renderList();
}

function copySummary(id, e) {
  if (e) e.stopPropagation();
  var p = products.find(function(x) { return x.id === id; });
  if (!p) return;
  calcEcon(p);
  var isLoc = p.mode === "local";
  var txt = [
    "المنتج: " + (p.titleAr || p.title),
    "الاسم الإنجليزي: " + p.title,
    "التكلفة: " + (p.costUsd || "غير مؤكد") + " | البيع: " + (isLoc ? p.sellLocal : p.sellGlobal) + " | الصافي: " + (isLoc ? ("₪" + p.netProfitNum) : ("$" + p.netProfitNum)),
    "عائلات المصادر المستقلة: " + (p.familyCount || 1) + " (مرات الرصد: " + (p.sourceCount || 1) + ")",
    "المشكلة: " + (p.problem || ""),
    "الحل: " + (p.solution || "")
  ].join(NL);
  navigator.clipboard.writeText(txt).then(function() { toast("تم نسخ ملخص المنتج"); });
}

// Simplified Product Details Bottom Sheet:
// Order: Product Image -> Product Name -> Opportunity Score -> Profit -> Sources -> 6 Factors -> Evidence -> Actions
function openDetailsSheet(id) {
  var p = products.find(function(x) { return x.id === id; });
  if (!p) return;
  calcEcon(p);
  var isLoc = p.mode === "local";
  var hasImg = isVerifiedSafeImageUrl(p);
  var imgConfLabel = getImageConfidenceLabel(p);

  var imgBlock = hasImg
    ? "<div class=\"p-image-wrap\" style=\"border:1px solid var(--border);border-radius:8px;margin-bottom:10px\"><img src=\"" + esc(p.imageUrl) + "\" onerror=\"handleImgError(this)\" /><span class=\"img-conf-tag\">" + imgConfLabel + "</span></div>"
    : "<div class=\"p-image-wrap\" style=\"height:120px;border:1px solid var(--border);border-radius:8px;margin-bottom:10px\"><div class=\"no-image-placeholder\"><span class=\"box-icon\">📦</span><span class=\"no-img-text\">No verified image (" + imgConfLabel + ")</span></div></div>";

  var scoreVal = (p.sixRules && p.sixRules.overallScore != null) ? p.sixRules.overallScore : null;
  var costDisp = p.costUsd || (isLoc ? ("₪" + (p.supplierCostNum || 38)) : ("$" + (p.supplierCostNum || 12)));
  var sellDisp = isLoc ? ("₪" + (p.sellPriceNum || 159)) : ("$" + (p.sellPriceNum || 49.99));
  var netDisp = isLoc ? ("₪" + p.netProfitNum) : ("$" + p.netProfitNum);

  var sourcesList = (p.sources || []).map(function(s) {
    return "<li><b>" + esc(s.source) + ":</b> " + esc(s.title) + " <span class=\"ltr\" style=\"color:var(--muted)\">(" + esc((s.observedAt || s.timestamp || "").slice(0, 10)) + (s.family ? ", " + esc(s.family) : "") + ")</span></li>";
  }).join("");

  var factorMap = (p.sixRules && p.sixRules.factors) || {};
  var factors = Object.keys(factorMap).map(function(k) {
    var f = factorMap[k];
    return "<div class=\"factor-row\" title=\"" + esc(f.explanation) + "\"><span>" + esc(f.label) + "</span><strong class=\"ltr\">" + esc(f.score) + "/100</strong></div>" +
      "<div style=\"font-size:11.5px;color:var(--muted);margin:0 0 8px 0\">" + esc(f.explanation) + "</div>";
  }).join("");

  var evidenceList = (p.evidence || ["تمت مطابقة الإشارة عبر محرك المصادر"]).map(function(ev) {
    return "<li>" + esc(ev) + "</li>";
  }).join("");

  var q = encodeURIComponent(p.searchQuery || p.title);

  setTimeout(function() { loadEvidencePane(p.id); }, 0);
  var box = document.getElementById("sheetBox");
  box.innerHTML =
    "<div class=\"sheet-top\"><b>تفاصيل المنتج والأدلة</b><button class=\"close-btn\" onclick=\"closeSheet()\">✕</button></div>" +
    imgBlock +
    "<h3 style=\"margin:0 0 4px 0;font-size:16px\">" + esc(p.titleAr || p.title) + "</h3>" + sampleBadge(p) +
    "<div class=\"ltr\" style=\"font-size:12px;color:var(--muted);margin-bottom:10px\">" + esc(p.title) + "</div>" +
    assessmentBlock(p) +
    "<div class=\"section-block\"><h4>Legacy heuristic score (not validated): <span class=\"ltr\">" + (scoreVal == null ? "—" : scoreVal + "/100") + "</span></h4><div style=\"font-size:12.5px;color:var(--muted)\">" + esc(p.problem || "") + "</div></div>" +
    "<div class=\"section-block\"><h4>Profit Summary</h4>" +
      "<div class=\"price-profit-row\" style=\"margin-bottom:0\">" +
        "<div class=\"pp-item\"><small>Cost</small><strong class=\"ltr\">" + costDisp + "</strong></div>" +
        "<div class=\"pp-item\"><small>Sell</small><strong class=\"ltr\">" + sellDisp + "</strong></div>" +
        "<div class=\"pp-item net\"><small>Net Profit</small><strong class=\"ltr\">" + netDisp + "</strong></div>" +
      "</div>" +
    "</div>" +
    "<div class=\"section-block\"><h4>Sources (" + (p.familyCount || 1) + " independent families, " + (p.sourceCount || 1) + " adapter hits)</h4><ul style=\"margin:0;padding-right:18px;font-size:12.5px\">" + sourcesList + "</ul>" +
      "<div style=\"display:flex;gap:6px;flex-wrap:wrap;margin-top:8px\">" +
        "<a class=\"pill\" style=\"text-decoration:none\" target=\"_blank\" href=\"https://www.aliexpress.com/w/wholesale-" + q.replace(/%20/g, "-") + ".html\">AliExpress</a>" +
        "<a class=\"pill\" style=\"text-decoration:none\" target=\"_blank\" href=\"https://www.alibaba.com/trade/search?SearchText=" + q + "\">Alibaba</a>" +
        "<a class=\"pill\" style=\"text-decoration:none\" target=\"_blank\" href=\"https://www.amazon.com/s?k=" + q + "\">Amazon</a>" +
        "<a class=\"pill\" style=\"text-decoration:none\" target=\"_blank\" href=\"https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=ALL&q=" + q + "\">Meta Ads</a>" +
      "</div>" +
    "</div>" +
    "<div class=\"section-block\"><h4>6 Factors (legacy product.v1 heuristics)</h4>" + factors + "</div>" +
    "<div class=\"section-block\"><h4>Evidence & Verification</h4><ul style=\"margin:0;padding-right:18px;font-size:12.5px\">" + evidenceList + "</ul></div>" +
    "<div style=\"display:grid;grid-template-columns:1fr 1fr;gap:8px\">" +
      "<button class=\"btn-outline\" onclick=\"openProfitSheet('" + esc(p.id) + "')\">🧮 حاسبة الربح</button>" +
      "<button class=\"btn-primary\" onclick=\"openExecSheet('" + esc(p.id) + "')\">🚀 جهّز البيع</button>" +
    "</div>";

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
    "<div class=\"sheet-top\"><b>🧮 حاسبة الربح والتعادل (" + cur + ")</b><button class=\"close-btn\" onclick=\"closeSheet()\">✕</button></div>" +
    "<div style=\"font-weight:700;margin-bottom:10px\">" + esc(p.titleAr || p.title) + "</div>" +
    "<div id=\"pOutTop\"></div>" +
    "<div style=\"display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0\" id=\"pInputs\"></div>" +
    "<div id=\"pOutBottom\"></div>" +
    "<button class=\"btn-primary\" style=\"width:100%;margin-top:10px\" onclick=\"openExecSheet('" + esc(p.id) + "')\">🚀 جهّز البيع لهذا المنتج</button>";

  var fields = [
    ["supplierCost", "تكلفة المنتج (" + cur + ")"],
    ["sellingPrice", "سعر البيع (" + cur + ")"],
    ["shippingCost", "تكلفة التوصيل (" + cur + ")"],
    ["adCpa", "إعلان CPA (" + cur + ")"],
    ["returnRate", "نسبة الراجع (%)"],
    ["bundleQuantity", "عدد القطع بالطلب"]
  ];
  var inpWrap = document.getElementById("pInputs");
  fields.forEach(function(f) {
    var k = f[0], lbl = f[1];
    var l = document.createElement("label");
    l.style.fontSize = "12px";
    l.innerHTML = lbl + "<input type=\"number\" step=\"any\" dir=\"ltr\" class=\"input-box\" value=\"" + window._pState[k] + "\" />";
    l.querySelector("input").oninput = function(ev) {
      window._pState[k] = parseFloat(ev.target.value) || 0;
      drawProfit(cur);
    };
    inpWrap.appendChild(l);
  });

  drawProfit(cur);
  document.getElementById("sheetBackdrop").classList.add("open");
}

function drawProfit(cur) {
  var r = window.ProfitCalc.calculateProfit(window._pState);
  document.getElementById("pOutTop").innerHTML =
    "<div class=\"price-profit-row\">" +
      "<div class=\"pp-item\"><small>الإيراد</small><strong class=\"ltr\">" + cur + r.grossRevenue + "</strong></div>" +
      "<div class=\"pp-item\"><small>التكاليف</small><strong class=\"ltr\">" + cur + r.totalExpectedCosts + "</strong></div>" +
      "<div class=\"pp-item net\"><small>صافي الربح/طلب</small><strong class=\"ltr\">" + cur + r.netProfitPerOrder + "</strong></div>" +
    "</div>";
  document.getElementById("pOutBottom").innerHTML =
    "<div class=\"section-block\" style=\"margin-bottom:0;font-size:12.5px\">" +
      "سعر التعادل: <b class=\"ltr\">" + cur + r.breakEvenPrice + "</b> | أقصى CPA مسموح: <b class=\"ltr\">" + cur + r.maxAllowableCpa + "</b> | الهامش الصافي: <b class=\"ltr\">" + r.netMargin + "%</b>" +
    "</div>";
}

function openExecSheet(id, e) {
  if (e) e.stopPropagation();
  var p = products.find(function(x) { return x.id === id; }) || products[0];
  if (!p) return;

  var box = document.getElementById("sheetBox");
  box.innerHTML =
    "<div class=\"sheet-top\"><b>🚀 تجهيز البيع (إعلان / فيديو / صفحة هبوط)</b><button class=\"close-btn\" onclick=\"closeSheet()\">✕</button></div>" +
    "<div style=\"display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-bottom:10px\">" +
      "<button class=\"pill active\" id=\"tabAdBtn\" onclick=\"showExecTab('ad')\">الإعلان (AD)</button>" +
      "<button class=\"pill\" id=\"tabVidBtn\" onclick=\"showExecTab('video')\">فيديو 15 ثانية</button>" +
      "<button class=\"pill\" id=\"tabLpBtn\" onclick=\"showExecTab('landing')\">صفحة الهبوط</button>" +
    "</div>" +
    "<div id=\"execOut\" style=\"padding:16px;text-align:center;color:var(--muted)\">جاري تجهيز النصوص...</div>";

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
    document.getElementById("execOut").textContent = "تعذر تحميل الحقيبة، حاول مرة أخرى.";
  });
}

function showExecTab(t) {
  var pack = window._execPack;
  if (!pack) return;
  document.getElementById("tabAdBtn").className = "pill" + (t === "ad" ? " active" : "");
  document.getElementById("tabVidBtn").className = "pill" + (t === "video" ? " active" : "");
  document.getElementById("tabLpBtn").className = "pill" + (t === "landing" ? " active" : "");

  var out = document.getElementById("execOut");
  out.style.textAlign = "right";
  out.style.color = "var(--text)";
  out.style.padding = "0";

  if (t === "ad") {
    var ad = pack.ad || {};
    var txt = "الهوكات:" + NL + (ad.hooks || []).join(NL) + NL + NL + (ad.primaryText || "") + NL + NL + (ad.headline || "") + " | " + (ad.cta || "");
    window._activeCopy = txt;
    out.innerHTML =
      "<button class=\"btn-outline\" style=\"width:100%;margin-bottom:8px\" onclick=\"navigator.clipboard.writeText(window._activeCopy);toast('تم نسخ الإعلان')\">📋 نسخ الإعلان بالكامل</button>" +
      "<div class=\"section-block\" style=\"white-space:pre-wrap;font-size:13px\">" + esc(txt) + "</div>";
  } else if (t === "video") {
    var v = (pack.video15s || []).map(function(b) {
      return "[" + b.time + "] " + b.visual + NL + "النص: " + b.onScreenText + NL + "الصوت: " + b.voice;
    }).join(NL + NL);
    window._activeCopy = v;
    out.innerHTML =
      "<button class=\"btn-outline\" style=\"width:100%;margin-bottom:8px\" onclick=\"navigator.clipboard.writeText(window._activeCopy);toast('تم نسخ السيناريو')\">📋 نسخ سيناريو الفيديو</button>" +
      "<div class=\"section-block\" style=\"white-space:pre-wrap;font-size:13px\">" + esc(v) + "</div>";
  } else {
    var lp = pack.landingPage || {};
    var lpt = [lp.heroHeadline, lp.subheadline, "", "المشكلة: " + lp.problem, "الحل: " + lp.solution, "", "المميزات:", (lp.benefits || []).join(NL), "", lp.offer, lp.bundle].join(NL);
    window._activeCopy = lpt;
    out.innerHTML =
      "<button class=\"btn-outline\" style=\"width:100%;margin-bottom:8px\" onclick=\"navigator.clipboard.writeText(window._activeCopy);toast('تم نسخ صفحة الهبوط')\">📋 نسخ نصوص صفحة الهبوط</button>" +
      "<div class=\"section-block\" style=\"white-space:pre-wrap;font-size:13px\">" + esc(lpt) + "</div>";
  }
}

function closeSheet() {
  document.getElementById("sheetBackdrop").classList.remove("open");
}

// Opt-in only: titles are sent to translate.googleapis.com when enabled in Settings.
function autoTranslate() {
  if (localStorage.getItem("ph_autotranslate") !== "1") return;
  products.forEach(function(p) {
    if (!p.titleAr) {
      var u = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ar&dt=t&q=" + encodeURIComponent(p.title);
      fetch(u).then(function(r) { return r.json(); }).then(function(res) {
        if (res && res[0] && res[0][0] && res[0][0][0]) {
          p.titleAr = res[0][0][0];
          renderList();
        }
      }).catch(function() {});
    }
  });
}

function runScan() {
  // With the radar loaded, one click refreshes products AND every radar source (radar-core.js).
  if (window.RadarUI) { RadarUI.refreshAll(); return; }
  var btn = document.getElementById("scanBtn");
  var st = document.getElementById("scanStatusText");
  btn.disabled = true;
  btn.textContent = "جاري الفحص...";
  st.textContent = "جاري فحص المصادر والتحقق من الأدلة...";

  fetch("/api/refresh", { method: "POST" })
    .then(function(r) { return r.json(); })
    .then(function(d) {
      if (d && Array.isArray(d.products) && d.products.length > 0) {
        products = d.products;
        autoTranslate();
      }
      renderList();
      btn.disabled = false;
      btn.textContent = "تحديث المصادر";
      st.textContent = "اكتمل الفحص — " + products.length + " منتج في الرادار";
      toast("تم تحديث المصادر بنجاح");
    })
    .catch(function() {
      btn.disabled = false;
      btn.textContent = "تحديث المصادر";
      st.textContent = "تعذر الوصول لبعض المصادر — تم عرض البيانات المحفوظة";
    });
}

function init() {
  renderList();
  fetch("/api/products")
    .then(function(r) { return r.json(); })
    .then(function(d) {
      if (d && Array.isArray(d.products) && d.products.length > 0) {
        products = d.products;
        autoTranslate();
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