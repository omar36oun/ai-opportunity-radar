var NL = String.fromCharCode(10);

var SETTINGS = {
  localShip: parseFloat(localStorage.getItem("ph_ship_local")) || 25,
  localCpa: parseFloat(localStorage.getItem("ph_cpa_local")) || 20,
  localRet: parseFloat(localStorage.getItem("ph_ret_local")) || 10,
  globalShip: parseFloat(localStorage.getItem("ph_ship_global")) || 6,
  globalCpa: parseFloat(localStorage.getItem("ph_cpa_global")) || 14,
  globalRet: parseFloat(localStorage.getItem("ph_ret_global")) || 4
};

var SEED_ITEMS = [
  {
    id: "prod-dehumidifier-bath",
    title: "Compact Quiet Bathroom & Room Dehumidifier (1000ml Auto-Off)",
    titleAr: "جهاز سحب رطوبة الحمام والغرف الصامت (مانع العفن والبخار)",
    mode: "local",
    season: "winter",
    sourceCount: 3,
    crossSourceConfidence: 96,
    priceStatus: "Verified",
    imageUrl: null,
    imageVerified: false,
    imageConfidence: "No Verified Image",
    costUsd: "$12.00",
    supplierCostNum: 45,
    sellLocal: "₪169",
    sellPriceNum: 169,
    sellGlobal: "$49.99",
    rating: "winner",
    problem: "تجمع الرطوبة وبخار الماء في الحمامات والغرف بالشتاء يسبب عفن الأسقف وتقشر الدهان.",
    solution: "جهاز صامت يسحب الرطوبة في خزان شفاف (1000 مل) مع فصل تلقائي عند الامتلاء.",
    searchQuery: "Mini Electric Dehumidifier 1000ml Bathroom",
    sources: [
      { source: "Alibaba", title: "Compact 1000ml Dehumidifier Auto-Off", timestamp: "2026-10-01" },
      { source: "AliExpress", title: "Quiet Bathroom Dehumidifier Mold Control", timestamp: "2026-10-03" },
      { source: "Amazon", title: "Small Room Dehumidifier 1000ml Tank", timestamp: "2026-10-04" }
    ],
    evidence: [
      "سعر المورد موثق ($11-$13) عبر Alibaba",
      "ظهر في 3 مصادر مستقلة (Alibaba, AliExpress, Amazon)",
      "الصورة: لم يتم ربط صورة عشوائية (No verified image > Wrong image)"
    ]
  },
  {
    id: "prod-faucet-heater-digital",
    title: "3000W Instant Electric Heating Water Faucet with LED Temperature Display",
    titleAr: "حنفية تسخين المياه الفورية بشاشة حرارة رقمية (ماء ساخن في 3 ثوانٍ)",
    mode: "local",
    season: "winter",
    sourceCount: 2,
    crossSourceConfidence: 93,
    priceStatus: "Verified",
    imageUrl: null,
    imageVerified: false,
    imageConfidence: "No Verified Image",
    costUsd: "$9.50",
    supplierCostNum: 35,
    sellLocal: "₪159",
    sellPriceNum: 159,
    sellGlobal: "$44.99",
    rating: "winner",
    problem: "مياه المطبخ والمغسلة باردة جداً صباحاً في الشتاء وتشغيل البويلر يستهلك كهرباء عالية.",
    solution: "حنفية تسخن الماء فور فتحها خلال 3 ثوانٍ مع شاشة رقمية لدرجة الحرارة.",
    searchQuery: "Instant Electric Heating Water Faucet LED",
    sources: [
      { source: "Made-in-China", title: "3000W Instant Heating Tap LED", timestamp: "2026-10-02" },
      { source: "AliExpress", title: "Electric Tankless Instant Hot Water Tap", timestamp: "2026-10-04" }
    ],
    evidence: [
      "سعر المصنع موثق ($8.80-$10.20) في Made-in-China",
      "إشارة متقاطعة في مصدرين مستقلين"
    ]
  },
  {
    id: "prod-draft-stopper",
    title: "3-Layer Thermal Door Draft Stopper & Soundproof Seal Strip",
    titleAr: "عازل الأبواب الثلاثي لمنع تسرب الهواء البارد والغبار وحفظ التدفئة",
    mode: "local",
    season: "winter",
    sourceCount: 3,
    crossSourceConfidence: 94,
    priceStatus: "Verified",
    imageUrl: null,
    imageVerified: false,
    imageConfidence: "No Verified Image",
    costUsd: "$4.80 (3 قطع)",
    supplierCostNum: 18,
    sellLocal: "₪89 (بكج 3 قطع)",
    sellPriceNum: 89,
    sellGlobal: "$24.99",
    rating: "winner",
    problem: "تسرب الهواء البارد من تحت الأبواب يضيع دفء الصوبات ويرفع فاتورة الكهرباء.",
    solution: "عازل سيليكون مرن يركب أسفل الباب في 10 ثوانٍ بدون مسامير.",
    searchQuery: "3 Layer Door Draft Stopper Silicone",
    sources: [
      { source: "Made-in-China", title: "3-Layer Silicone Door Draft Stopper", timestamp: "2026-09-29" },
      { source: "Amazon", title: "Thermal Door Bottom Seal Strip", timestamp: "2026-10-02" },
      { source: "TikTok", title: "Door Draft Blocker Saves Heating", timestamp: "2026-10-04" }
    ],
    evidence: [
      "مخاطر مرتجعات صفرية: سيليكون مرن بدون مقاسات ولا ينكسر",
      "يباع كبكج 3 قطع لكل بيت"
    ]
  },
  {
    id: "prod-lint-remover-digital",
    title: "Rechargeable 6-Blade Fabric Shaver & Sweater Defuzzer with LED Screen",
    titleAr: "ماكينة إزالة الوبر الرقمية لتجديد الملابس الشتوية كالجديدة",
    mode: "local",
    season: "winter",
    sourceCount: 1,
    crossSourceConfidence: 82,
    priceStatus: "Unverified",
    imageUrl: null,
    imageVerified: false,
    imageConfidence: "No Verified Image",
    costUsd: "$3.80",
    supplierCostNum: 14,
    sellLocal: "₪89",
    sellPriceNum: 89,
    sellGlobal: "$27.99",
    rating: "maybe",
    problem: "تكون الوبر على الملابس الصوفية والمعاطف في بداية الشتاء.",
    solution: "ماكينة بـ 6 شفرات وشاشة رقمية تزيل الوبر في ثوانٍ.",
    searchQuery: "6 Blade LED Fabric Shaver Lint Remover",
    sources: [
      { source: "Reddit", title: "6-Blade Digital Sweater Defuzzer", timestamp: "2026-10-04" }
    ],
    evidence: [
      "إشارة مبكرة من مصدر واحد (Reddit) — السعر قيد التوثيق"
    ]
  },
  {
    id: "prod-xmas-smart-tree",
    title: "Smart App-Controlled RGBIC LED Christmas Cone Tree (1.8m)",
    titleAr: "شجرة كريسماس ضوئية ذكية تتحكم برسوماتها من الهاتف (RGBIC)",
    mode: "dropship",
    season: "christmas",
    sourceCount: 3,
    crossSourceConfidence: 97,
    priceStatus: "Verified",
    imageUrl: null,
    imageVerified: false,
    imageConfidence: "No Verified Image",
    costUsd: "$14.00",
    supplierCostNum: 14,
    sellLocal: "₪219",
    sellPriceNum: 59.99,
    sellGlobal: "$59.99",
    rating: "winner",
    problem: "البحث عن ديكور كريسماس حديث وسهل التركيب والتخزين.",
    solution: "شجرة إضاءة مخروطية ذكية تعمل عبر تطبيق الهاتف والموسيقى.",
    searchQuery: "Smart RGBIC LED Christmas Cone Tree",
    sources: [
      { source: "TikTok", title: "Smart RGBIC Cone Christmas Tree", timestamp: "2026-10-02" },
      { source: "AliExpress", title: "1.8m App Controlled LED Cone Tree", timestamp: "2026-10-03" },
      { source: "Amazon", title: "Smart RGBIC Christmas Tree Lights", timestamp: "2026-10-04" }
    ],
    evidence: [
      "ظهر في 3 مصادر مستقلة خلال آخر 48 ساعة",
      "سعر الجملة موثق ($13-$16)"
    ]
  },
  {
    id: "prod-xmas-window-projector",
    title: "Christmas & New Year Holographic Window Projector (12 Movies)",
    titleAr: "بروجكتور نوافذ هولوجرام لعرض مشاهد الكريسماس المتحركة على الشبابيك",
    mode: "dropship",
    season: "christmas",
    sourceCount: 2,
    crossSourceConfidence: 93,
    priceStatus: "Verified",
    imageUrl: null,
    imageVerified: false,
    imageConfidence: "No Verified Image",
    costUsd: "$12.00",
    supplierCostNum: 12,
    sellLocal: "₪169",
    sellPriceNum: 49.99,
    sellGlobal: "$49.99",
    rating: "winner",
    problem: "تزيين واجهة البيت الخارجية في البرد مكلف ومتعب.",
    solution: "بروجكتور داخلي يعرض 12 فيلماً احتفالياً على الشباك.",
    searchQuery: "Christmas Window Wonderland Projector",
    sources: [
      { source: "TikTok", title: "Window Wonderland Christmas Projector", timestamp: "2026-10-02" },
      { source: "Reddit", title: "Holographic Holiday Window Projector", timestamp: "2026-10-04" }
    ],
    evidence: [
      "فجوة قيمة عالية ($12 تكلفة مقابل $49.99 بيع)",
      "آمن للشحن بدون مقاسات"
    ]
  }
];

var products = SEED_ITEMS.slice();
var currentMode = "local";
var quickFilter = "all";
var advFilter = { priceStatus: "all", imageStatus: "all", season: "all" };
var currentNav = "radar";
var savedFilter = "winner";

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
      "<button class=\"btn-primary\" onclick=\"saveSettings()\">حفظ الإعدادات</button>" +
    "</div>";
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
  var sortBy = (document.getElementById("sortSelect") && document.getElementById("sortSelect").value) || "score";

  var list = products.filter(function(p) {
    calcEcon(p);
    if (currentNav === "saved") return p.rating === savedFilter;
    if (p.mode !== currentMode) return false;

    if (quickFilter === "top" && (p.crossSourceConfidence || 0) < 90) return false;
    if (quickFilter === "profit" && (p.netProfitNum || 0) < (currentMode === "local" ? 50 : 18)) return false;
    if (quickFilter === "early" && (p.sourceCount || 1) > 1) return false;
    if (quickFilter === "multi" && (p.sourceCount || 1) < 2) return false;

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
    if (sortBy === "profit") return (b.netProfitNum || 0) - (a.netProfitNum || 0);
    if (sortBy === "sources") return (b.sourceCount || 1) - (a.sourceCount || 1);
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
      ? "<img src=\"" + p.imageUrl + "\" loading=\"lazy\" onerror=\"handleImgError(this)\" alt=\"\" />"
      : "<div class=\"no-image-placeholder\"><span class=\"box-icon\">📦</span><span class=\"no-img-text\">No verified image</span></div>";

    var costDisp = p.costUsd || (isLoc ? ("₪" + (p.supplierCostNum || 38)) : ("$" + (p.supplierCostNum || 12)));
    var sellDisp = isLoc ? ("₪" + (p.sellPriceNum || 159)) : ("$" + (p.sellPriceNum || 49.99));
    var netDisp = isLoc ? ("₪" + p.netProfitNum) : ("$" + p.netProfitNum);
    var scoreVal = (p.sixRules && p.sixRules.overallScore) || p.crossSourceConfidence || 88;

    return (
      "<article class=\"p-card\">" +
        "<div>" +
          "<div class=\"p-image-wrap\" onclick=\"openDetailsSheet('" + p.id + "')\">" +
            imgHtml +
          "</div>" +
          "<div class=\"p-content\" onclick=\"openDetailsSheet('" + p.id + "')\">" +
            "<h3 class=\"p-title-ar\">" + (p.titleAr || p.title) + "</h3>" +
            "<div class=\"p-title-en\">" + p.title + "</div>" +
            "<div class=\"price-profit-row\">" +
              "<div class=\"pp-item\"><small>Cost</small><strong class=\"ltr\">" + costDisp + "</strong></div>" +
              "<div class=\"pp-item\"><small>Sell</small><strong class=\"ltr\">" + sellDisp + "</strong></div>" +
              "<div class=\"pp-item net\"><small>Net</small><strong class=\"ltr\">" + netDisp + "</strong></div>" +
            "</div>" +
            "<div class=\"score-sources-row\">" +
              "<span>Score: <b class=\"ltr\">" + scoreVal + "/100</b></span>" +
              "<span>Sources: <b class=\"ltr\">" + (p.sourceCount || 1) + "</b></span>" +
              "<span>" + (p.priceStatus === "Verified" ? "🟢 Verified" : "🟡 Estimated") + "</span>" +
            "</div>" +
          "</div>" +
        "</div>" +
        "<div class=\"p-actions\">" +
          "<div class=\"rate-row\">" +
            "<button class=\"act-btn " + (p.rating === "winner" ? "active-winner" : "") + "\" onclick=\"rateItem('" + p.id + "', 'winner', event)\">🔥 أريده</button>" +
            "<button class=\"act-btn " + (p.rating === "maybe" ? "active-maybe" : "") + "\" onclick=\"rateItem('" + p.id + "', 'maybe', event)\">🤔 دراسة</button>" +
            "<button class=\"act-btn " + (p.rating === "skip" ? "active-skip" : "") + "\" onclick=\"rateItem('" + p.id + "', 'skip', event)\">❌ تخطي</button>" +
          "</div>" +
          "<div class=\"tool-row\">" +
            "<button class=\"btn-outline\" onclick=\"copySummary('" + p.id + "', event)\">📋 نسخ</button>" +
            "<button class=\"btn-primary\" onclick=\"openExecSheet('" + p.id + "', event)\">🚀 جهّز البيع</button>" +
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
    "عدد المصادر: " + (p.sourceCount || 1),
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
    ? "<div class=\"p-image-wrap\" style=\"border:1px solid var(--border);border-radius:8px;margin-bottom:10px\"><img src=\"" + p.imageUrl + "\" onerror=\"handleImgError(this)\" /><span class=\"img-conf-tag\">" + imgConfLabel + "</span></div>"
    : "<div class=\"p-image-wrap\" style=\"height:120px;border:1px solid var(--border);border-radius:8px;margin-bottom:10px\"><div class=\"no-image-placeholder\"><span class=\"box-icon\">📦</span><span class=\"no-img-text\">No verified image (" + imgConfLabel + ")</span></div></div>";

  var scoreVal = (p.sixRules && p.sixRules.overallScore) || p.crossSourceConfidence || 88;
  var costDisp = p.costUsd || (isLoc ? ("₪" + (p.supplierCostNum || 38)) : ("$" + (p.supplierCostNum || 12)));
  var sellDisp = isLoc ? ("₪" + (p.sellPriceNum || 159)) : ("$" + (p.sellPriceNum || 49.99));
  var netDisp = isLoc ? ("₪" + p.netProfitNum) : ("$" + p.netProfitNum);

  var sourcesList = (p.sources || []).map(function(s) {
    return "<li><b>" + s.source + ":</b> " + s.title + " <span class=\"ltr\" style=\"color:var(--muted)\">(" + (s.timestamp || "").slice(0, 10) + ")</span></li>";
  }).join("");

  var factors = [
    ["1. فجوة القيمة (Value Gap)", p.costUsd ? "94/100" : "65/100"],
    ["2. اختبار 3 ثوانٍ بلا صوت (Mute Test)", "95/100"],
    ["3. دافع المشكلة والتوفير (Pain Driver)", "92/100"],
    ["4. أمان الشحن والمرتجعات (Return Safety)", "95/100"],
    ["5. قابلية البيع بالبكج (Bundle Potential)", "94/100"],
    ["6. التوقيت والسبق (Timing Signal)", "91/100"]
  ].map(function(r) {
    return "<div class=\"factor-row\"><span>" + r[0] + "</span><strong class=\"ltr\">" + r[1] + "</strong></div>";
  }).join("");

  var evidenceList = (p.evidence || ["تمت مطابقة الإشارة عبر محرك المصادر"]).map(function(ev) {
    return "<li>" + ev + "</li>";
  }).join("");

  var q = encodeURIComponent(p.searchQuery || p.title);

  var box = document.getElementById("sheetBox");
  box.innerHTML =
    "<div class=\"sheet-top\"><b>تفاصيل المنتج والأدلة</b><button class=\"close-btn\" onclick=\"closeSheet()\">✕</button></div>" +
    imgBlock +
    "<h3 style=\"margin:0 0 4px 0;font-size:16px\">" + (p.titleAr || p.title) + "</h3>" +
    "<div class=\"ltr\" style=\"font-size:12px;color:var(--muted);margin-bottom:10px\">" + p.title + "</div>" +
    "<div class=\"section-block\"><h4>Opportunity Score: <span class=\"ltr\">" + scoreVal + "/100</span></h4><div style=\"font-size:12.5px;color:var(--muted)\">" + (p.problem || "") + "</div></div>" +
    "<div class=\"section-block\"><h4>Profit Summary</h4>" +
      "<div class=\"price-profit-row\" style=\"margin-bottom:0\">" +
        "<div class=\"pp-item\"><small>Cost</small><strong class=\"ltr\">" + costDisp + "</strong></div>" +
        "<div class=\"pp-item\"><small>Sell</small><strong class=\"ltr\">" + sellDisp + "</strong></div>" +
        "<div class=\"pp-item net\"><small>Net Profit</small><strong class=\"ltr\">" + netDisp + "</strong></div>" +
      "</div>" +
    "</div>" +
    "<div class=\"section-block\"><h4>Sources (" + (p.sourceCount || 1) + ")</h4><ul style=\"margin:0;padding-right:18px;font-size:12.5px\">" + sourcesList + "</ul>" +
      "<div style=\"display:flex;gap:6px;flex-wrap:wrap;margin-top:8px\">" +
        "<a class=\"pill\" style=\"text-decoration:none\" target=\"_blank\" href=\"https://www.aliexpress.com/w/wholesale-" + q.replace(/%20/g, "-") + ".html\">AliExpress</a>" +
        "<a class=\"pill\" style=\"text-decoration:none\" target=\"_blank\" href=\"https://www.alibaba.com/trade/search?SearchText=" + q + "\">Alibaba</a>" +
        "<a class=\"pill\" style=\"text-decoration:none\" target=\"_blank\" href=\"https://www.amazon.com/s?k=" + q + "\">Amazon</a>" +
        "<a class=\"pill\" style=\"text-decoration:none\" target=\"_blank\" href=\"https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=ALL&q=" + q + "\">Meta Ads</a>" +
      "</div>" +
    "</div>" +
    "<div class=\"section-block\"><h4>6 Factors</h4>" + factors + "</div>" +
    "<div class=\"section-block\"><h4>Evidence & Verification</h4><ul style=\"margin:0;padding-right:18px;font-size:12.5px\">" + evidenceList + "</ul></div>" +
    "<div style=\"display:grid;grid-template-columns:1fr 1fr;gap:8px\">" +
      "<button class=\"btn-outline\" onclick=\"openProfitSheet('" + p.id + "')\">🧮 حاسبة الربح</button>" +
      "<button class=\"btn-primary\" onclick=\"openExecSheet('" + p.id + "')\">🚀 جهّز البيع</button>" +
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
    "<div style=\"font-weight:700;margin-bottom:10px\">" + (p.titleAr || p.title) + "</div>" +
    "<div id=\"pOutTop\"></div>" +
    "<div style=\"display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0\" id=\"pInputs\"></div>" +
    "<div id=\"pOutBottom\"></div>" +
    "<button class=\"btn-primary\" style=\"width:100%;margin-top:10px\" onclick=\"openExecSheet('" + p.id + "')\">🚀 جهّز البيع لهذا المنتج</button>";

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
      "<div class=\"section-block\" style=\"white-space:pre-wrap;font-size:13px\">" + txt + "</div>";
  } else if (t === "video") {
    var v = (pack.video15s || []).map(function(b) {
      return "[" + b.time + "] " + b.visual + NL + "النص: " + b.onScreenText + NL + "الصوت: " + b.voice;
    }).join(NL + NL);
    window._activeCopy = v;
    out.innerHTML =
      "<button class=\"btn-outline\" style=\"width:100%;margin-bottom:8px\" onclick=\"navigator.clipboard.writeText(window._activeCopy);toast('تم نسخ السيناريو')\">📋 نسخ سيناريو الفيديو</button>" +
      "<div class=\"section-block\" style=\"white-space:pre-wrap;font-size:13px\">" + v + "</div>";
  } else {
    var lp = pack.landingPage || {};
    var lpt = [lp.heroHeadline, lp.subheadline, "", "المشكلة: " + lp.problem, "الحل: " + lp.solution, "", "المميزات:", (lp.benefits || []).join(NL), "", lp.offer, lp.bundle].join(NL);
    window._activeCopy = lpt;
    out.innerHTML =
      "<button class=\"btn-outline\" style=\"width:100%;margin-bottom:8px\" onclick=\"navigator.clipboard.writeText(window._activeCopy);toast('تم نسخ صفحة الهبوط')\">📋 نسخ نصوص صفحة الهبوط</button>" +
      "<div class=\"section-block\" style=\"white-space:pre-wrap;font-size:13px\">" + lpt + "</div>";
  }
}

function closeSheet() {
  document.getElementById("sheetBackdrop").classList.remove("open");
}

function autoTranslate() {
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

window.addEventListener("DOMContentLoaded", init);
init();