/* Interface text for the product screens and everything the older code draws: the header and brand,
 * the product toolbar, the details sheet, the profit calculator, the sales pack, the default-assumption
 * settings, the toasts, and the opt-in machine translation of source text.
 *
 * It extends the dictionary in i18n.js, so the same rules apply as for i18n-radar.js:
 * Arabic is the default, English is complete, and both lists must have exactly the same keys
 * (a test enforces it). No Arabic or English interface text may be written in app.js or in the
 * markup; it goes through t(key) or a data-i18n attribute.
 *
 * Second part: RadarLegacy. The frozen legacy engine (src/engine/scoring.js) writes its factor
 * explanations as fixed Arabic sentences with a few English words inside, and one English
 * evidence line. They cannot be changed on the server (golden tests pin them), so the browser
 * recognises each fixed sentence and shows it in the interface language. A sentence it does not
 * recognise (for example one built from a product's own text) is shown exactly as received.
 */
(function (root) {
  "use strict";
  if (!root.I18N || !root.I18N.dictionary) return;

  var AR = {
    // Shell: header, tabs, product toolbar
    "theme.label": "المظهر",
    "cat.aria": "فئات الفرص",
    "lg.ready": "جاهز — اضغط «تحديث الكل» ليجمع الرادار الإشارات من المصادر",
    "lg.mode.local": "تجارة محلية (₪ دفع عند الاستلام)",
    "lg.mode.dropship": "دروب شيبينغ عالمي ($)",
    "lg.search.placeholder": "ابحث عن منتج (مثال: رطوبة، حنفية، كريسماس، سيارة)...",
    "lg.sort.score": "الترتيب: الأعلى (مؤشر قديم)",
    "lg.sort.profit": "الترتيب: الأعلى ربحاً",
    "lg.sort.sources": "الترتيب: الأكثر مصادر مستقلة",
    "lg.sort.newest": "الترتيب: الأحدث",
    "lg.filters.advanced": "فلاتر متقدمة",
    "lg.pill.top": "الأعلى (مؤشر قديم)",
    "lg.pill.top.hint": "قديم: ثلاث رصدات أو أكثر من المحوّلات. ليس ترتيباً مُتحقَّقاً منه.",
    "lg.pill.profit": "ربح مرتفع",
    "lg.pill.early": "مبكر",
    "lg.pill.multi": "عدة عائلات مصادر",
    "lg.pill.multi.hint": "عائلتا مصادر مستقلتان على الأقل",

    // Saved products
    "lg.saved.title": "المنتجات المحفوظة",

    // Default calculation settings
    "lg.set.title": "إعدادات الحساب الافتراضية",
    "lg.set.local": "التجارة المحلية (₪ دفع عند الاستلام)",
    "lg.set.delivery": "التوصيل (₪)",
    "lg.set.cpa.local": "تكلفة الإعلان لكل طلب (₪)",
    "lg.set.return": "نسبة المرتجعات (%)",
    "lg.set.global": "الدروب شيبينغ العالمي ($)",
    "lg.set.shipping": "الشحن ($)",
    "lg.set.cpa.global": "تكلفة الإعلان لكل طلب ($)",
    "lg.set.save": "حفظ الإعدادات",
    "lg.set.saved": "تم حفظ الإعدادات",

    // Advanced filters
    "lg.af.title": "فلاتر متقدمة",
    "lg.af.price": "حالة السعر",
    "lg.af.price.verified": "سعر مؤكد",
    "lg.af.price.unverified": "غير مؤكد",
    "lg.af.image": "حالة الصورة",
    "lg.af.image.verified": "بصورة مؤكدة فقط",
    "lg.af.image.none": "بدون صورة مؤكدة",
    "lg.af.season": "الموسم",
    "lg.af.season.winter": "الشتاء",
    "lg.af.season.christmas": "الكريسماس والهدايا",
    "lg.af.apply": "تطبيق الفلاتر",

    // Product details sheet and the sections shared with the reading pane
    "lg.d.title": "تفاصيل المنتج والأدلة",
    "lg.img.none": "لا توجد صورة موثّقة",
    "lg.img.label.none": "⚪ بلا صورة موثّقة",
    "lg.img.label.verified": "🟢 صورة منتج موثّقة",
    "lg.img.label.source": "🟡 صورة من المصدر",
    "lg.sample": "عيّنة توضيحية",
    "lg.sample.hint": "مثال توضيحي: الأرقام غير مُتحقَّق منها",
    "lg.price.verified": "🟢 مؤكد",
    "lg.price.estimated": "🟡 تقديري",
    "lg.price.default": "⚪ افتراضات",
    "lg.price.hint.verified": "سعر مأخوذ من صفحة المصدر",
    "lg.price.hint.estimated": "سعر تقديري لم يُطابَق مع إعلان حي",
    "lg.price.hint.default": "لا يوجد سعر في الإشارة: التكلفة وسعر البيع والصافي مبنية على افتراضات قابلة للتعديل",
    "lg.sec.legacy": "المؤشر القديم (غير مُتحقَّق منه)",
    "lg.sec.profit": "ملخص الربح",
    "lg.pp.cost": "التكلفة",
    "lg.pp.sell": "البيع",
    "lg.pp.net": "صافي الربح",
    "lg.sec.sources": "المصادر — عائلات مستقلة: {families} · مرات الرصد: {hits}",
    "lg.sec.factors": "العوامل الستة (قواعد product.v1 القديمة)",
    "lg.sec.evidence": "الأدلة والتحقق",
    "lg.ev.default": "تمت مطابقة الإشارة عبر محرك المصادر",
    "lg.close": "إغلاق",
    "lg.link.metaAds": "إعلانات ميتا",
    "ev.link": "رابط",
    "lg.factor.valueGap": "فجوة القيمة المُدركة",
    "lg.factor.muteTest": "اختبار الثواني الثلاث بلا صوت",
    "lg.factor.painDriver": "دافع الألم والتوفير",
    "lg.factor.returnRisk": "أمان الشحن والمرتجعات",
    "lg.factor.bundlePotential": "قابلية البيع بالباقة",
    "lg.factor.timingSignal": "التوقيت والسبق",

    // Profit calculator
    "lg.ps.title": "حاسبة الربح والتعادل ({cur})",
    "lg.ps.cost": "تكلفة المنتج ({cur})",
    "lg.ps.price": "سعر البيع ({cur})",
    "lg.ps.shipping": "تكلفة التوصيل ({cur})",
    "lg.ps.cpa": "تكلفة الإعلان لكل طلب ({cur})",
    "lg.ps.return": "نسبة المرتجعات (%)",
    "lg.ps.bundle": "عدد القطع بالطلب",
    "lg.ps.revenue": "الإيراد",
    "lg.ps.costs": "التكاليف",
    "lg.ps.net": "صافي الربح لكل طلب",
    "lg.ps.breakeven": "سعر التعادل",
    "lg.ps.maxCpa": "أقصى تكلفة إعلان مسموحة",
    "lg.ps.margin": "الهامش الصافي",
    "lg.ps.exec": "جهّز البيع لهذا المنتج",

    // Sales pack
    "lg.ex.title": "تجهيز البيع (إعلان / فيديو / صفحة هبوط)",
    "lg.ex.tab.ad": "الإعلان",
    "lg.ex.tab.video": "فيديو 15 ثانية",
    "lg.ex.tab.landing": "صفحة الهبوط",
    "lg.ex.loading": "جارٍ تجهيز النصوص...",
    "lg.ex.failed": "تعذّر تحميل الحقيبة، حاول مرة أخرى.",
    "lg.ex.hooks": "جمل الجذب",
    "lg.ex.onScreen": "النص",
    "lg.ex.voice": "الصوت",
    "lg.ex.problem": "المشكلة",
    "lg.ex.solution": "الحل",
    "lg.ex.benefits": "المميزات",
    "lg.ex.copy.ad": "نسخ الإعلان بالكامل",
    "lg.ex.copy.video": "نسخ سيناريو الفيديو",
    "lg.ex.copy.landing": "نسخ نصوص صفحة الهبوط",
    "lg.ex.copied.ad": "تم نسخ الإعلان",
    "lg.ex.copied.video": "تم نسخ السيناريو",
    "lg.ex.copied.landing": "تم نسخ صفحة الهبوط",
    "lg.cp.failed": "تعذّر النسخ",

    // Copy summary and toasts
    "lg.cp.product": "المنتج",
    "lg.cp.original": "الاسم الأصلي",
    "lg.cp.cost": "التكلفة",
    "lg.cp.unverified": "غير مؤكد",
    "lg.cp.sell": "البيع",
    "lg.cp.net": "الصافي",
    "lg.cp.families": "عائلات المصادر المستقلة",
    "lg.cp.hits": "مرات الرصد",
    "lg.cp.problem": "المشكلة",
    "lg.cp.solution": "الحل",
    "lg.cp.copied": "تم نسخ ملخص المنتج",
    "lg.toast.rated": "تم تحديث التقييم",

    // Refresh fallback (used only when the radar scripts are missing)
    "lg.scan.refresh": "تحديث المصادر",
    "lg.scan.running": "جارٍ الفحص...",
    "lg.scan.checking": "جارٍ فحص المصادر والتحقق من الأدلة...",
    "lg.scan.done": "اكتمل الفحص — {n} منتج في الرادار",
    "lg.scan.ok": "تم تحديث المصادر بنجاح",
    "lg.scan.partial": "تعذّر الوصول لبعض المصادر — عُرضت البيانات المحفوظة",

    // Opt-in machine translation of source text (radar-translate.js)
    "tr.title": "ترجمة النصوص القادمة من المصادر",
    "tr.intro": "عناوين الفرص وأوصافها تأتي من المصادر بلغتها الأصلية (غالباً الإنجليزية). الترجمة الآلية اختيارية ومجانية: تُرسل النص (وهو بيانات عامة من المصادر وليس بياناتك) إلى خدمة Google Translate المجانية غير الرسمية، وقد تتوقف أو تبطؤ. النتيجة تُعرض فقط ولا تُحفظ في البيانات، والأصل متاح دائماً، والتصدير يحمل النص الأصلي. أسماء المستودعات والحزم لا تُترجم.",
    "tr.enable": "ترجمة العناوين والأوصاف آلياً",
    "tr.badge": "ترجمة آلية",
    "tr.showOriginal": "عرض النص الأصلي",
    "tr.showTranslation": "عرض الترجمة",
    "tr.original": "الأصل",
    "tr.paused": "أُوقفت الترجمة مؤقتاً بعد إخفاقات متكررة، وسيُعاد المحاولة لاحقاً.",
    "tr.banner": "العناوين والأوصاف القادمة من المصادر بلغتها الأصلية. هل تريد ترجمتها آلياً؟ (يُرسل النص إلى Google Translate المجاني، والأصل يبقى متاحاً دائماً)",
    "tr.banner.enable": "تفعيل الترجمة",
    "tr.banner.dismiss": "ليس الآن"
  };

  var EN = {
    "theme.label": "Theme",
    "cat.aria": "Opportunity categories",
    "lg.ready": "Ready — press “Update all” and the radar collects signals from the sources",
    "lg.mode.local": "Local trade (₪ cash on delivery)",
    "lg.mode.dropship": "Global dropshipping ($)",
    "lg.search.placeholder": "Search for a product (for example: humidity, faucet, christmas, car)...",
    "lg.sort.score": "Sort: highest (legacy score)",
    "lg.sort.profit": "Sort: highest profit",
    "lg.sort.sources": "Sort: most independent sources",
    "lg.sort.newest": "Sort: newest",
    "lg.filters.advanced": "Advanced filters",
    "lg.pill.top": "Top (legacy)",
    "lg.pill.top.hint": "Legacy: 3 or more adapter hits. Not a validated ranking.",
    "lg.pill.profit": "High profit",
    "lg.pill.early": "Early",
    "lg.pill.multi": "Multi-family",
    "lg.pill.multi.hint": "At least 2 independent source families",

    "lg.saved.title": "Saved products",

    "lg.set.title": "Default calculation settings",
    "lg.set.local": "Local trade (₪ cash on delivery)",
    "lg.set.delivery": "Delivery (₪)",
    "lg.set.cpa.local": "Ad cost per order, CPA (₪)",
    "lg.set.return": "Return rate (%)",
    "lg.set.global": "Global dropshipping ($)",
    "lg.set.shipping": "Shipping ($)",
    "lg.set.cpa.global": "Ad cost per order, CPA ($)",
    "lg.set.save": "Save settings",
    "lg.set.saved": "Settings saved",

    "lg.af.title": "Advanced filters",
    "lg.af.price": "Price status",
    "lg.af.price.verified": "Verified price",
    "lg.af.price.unverified": "Unverified",
    "lg.af.image": "Image status",
    "lg.af.image.verified": "Verified image only",
    "lg.af.image.none": "No verified image",
    "lg.af.season": "Season",
    "lg.af.season.winter": "Winter",
    "lg.af.season.christmas": "Christmas and gifts",
    "lg.af.apply": "Apply filters",

    "lg.d.title": "Product details and evidence",
    "lg.img.none": "No verified image",
    "lg.img.label.none": "⚪ No verified image",
    "lg.img.label.verified": "🟢 Verified product image",
    "lg.img.label.source": "🟡 Source image",
    "lg.sample": "Sample",
    "lg.sample.hint": "Illustrative sample entry: figures are not verified",
    "lg.price.verified": "🟢 Verified",
    "lg.price.estimated": "🟡 Estimated",
    "lg.price.default": "⚪ Default assumptions",
    "lg.price.hint.verified": "Price detected from a source page",
    "lg.price.hint.estimated": "Estimated price; not verified against a live listing",
    "lg.price.hint.default": "No price found in the signal: cost, sell price and net use default assumptions",
    "lg.sec.legacy": "Legacy heuristic score (not validated)",
    "lg.sec.profit": "Profit summary",
    "lg.pp.cost": "Cost",
    "lg.pp.sell": "Sell",
    "lg.pp.net": "Net profit",
    "lg.sec.sources": "Sources ({families} independent families, {hits} adapter hits)",
    "lg.sec.factors": "6 factors (legacy product.v1 heuristics)",
    "lg.sec.evidence": "Evidence and verification",
    "lg.ev.default": "The signal was matched by the source engine",
    "lg.close": "Close",
    "lg.link.metaAds": "Meta Ads",
    "ev.link": "link",
    "lg.factor.valueGap": "Perceived value gap",
    "lg.factor.muteTest": "3-second mute test",
    "lg.factor.painDriver": "Pain / financial driver",
    "lg.factor.returnRisk": "Return / shipping risk",
    "lg.factor.bundlePotential": "Bundle potential",
    "lg.factor.timingSignal": "Timing / early signal",

    "lg.ps.title": "Profit and break-even calculator ({cur})",
    "lg.ps.cost": "Product cost ({cur})",
    "lg.ps.price": "Selling price ({cur})",
    "lg.ps.shipping": "Delivery cost ({cur})",
    "lg.ps.cpa": "Ad cost per order ({cur})",
    "lg.ps.return": "Return rate (%)",
    "lg.ps.bundle": "Pieces per order",
    "lg.ps.revenue": "Revenue",
    "lg.ps.costs": "Costs",
    "lg.ps.net": "Net profit per order",
    "lg.ps.breakeven": "Break-even price",
    "lg.ps.maxCpa": "Maximum allowed ad cost",
    "lg.ps.margin": "Net margin",
    "lg.ps.exec": "Prepare to sell this product",

    "lg.ex.title": "Prepare to sell (ad / video / landing page)",
    "lg.ex.tab.ad": "Ad",
    "lg.ex.tab.video": "15-second video",
    "lg.ex.tab.landing": "Landing page",
    "lg.ex.loading": "Preparing the texts...",
    "lg.ex.failed": "Could not load the pack, try again.",
    "lg.ex.hooks": "Hooks",
    "lg.ex.onScreen": "On-screen text",
    "lg.ex.voice": "Voice",
    "lg.ex.problem": "Problem",
    "lg.ex.solution": "Solution",
    "lg.ex.benefits": "Benefits",
    "lg.ex.copy.ad": "Copy the whole ad",
    "lg.ex.copy.video": "Copy the video script",
    "lg.ex.copy.landing": "Copy the landing page text",
    "lg.ex.copied.ad": "Ad copied",
    "lg.ex.copied.video": "Script copied",
    "lg.ex.copied.landing": "Landing page copied",
    "lg.cp.failed": "Could not copy",

    "lg.cp.product": "Product",
    "lg.cp.original": "Original name",
    "lg.cp.cost": "Cost",
    "lg.cp.unverified": "unverified",
    "lg.cp.sell": "Sell",
    "lg.cp.net": "Net",
    "lg.cp.families": "Independent source families",
    "lg.cp.hits": "Adapter hits",
    "lg.cp.problem": "Problem",
    "lg.cp.solution": "Solution",
    "lg.cp.copied": "Product summary copied",
    "lg.toast.rated": "Rating updated",

    "lg.scan.refresh": "Update sources",
    "lg.scan.running": "Scanning...",
    "lg.scan.checking": "Scanning the sources and checking the evidence...",
    "lg.scan.done": "Scan finished — {n} products in the radar",
    "lg.scan.ok": "Sources updated",
    "lg.scan.partial": "Some sources could not be reached — showing the saved data",

    "tr.title": "Translate text from the sources",
    "tr.intro": "Titles and descriptions come from the sources in their original language (mostly English). Machine translation is optional and free: it sends the text (public source data, not your own) to the free, unofficial Google Translate endpoint, which may slow down or stop working. The result is only displayed and never stored in the data; the original is always available, and exports contain the original text. Repository and package names are not translated.",
    "tr.enable": "Machine-translate titles and descriptions",
    "tr.badge": "Machine translation",
    "tr.showOriginal": "Show original",
    "tr.showTranslation": "Show translation",
    "tr.original": "Original",
    "tr.paused": "Translation is paused after repeated failures and will retry later.",
    "tr.banner": "Titles and descriptions from the sources are in their original language. Translate them automatically? (The text is sent to the free Google Translate; the original is always available)",
    "tr.banner.enable": "Turn on translation",
    "tr.banner.dismiss": "Not now"
  };

  Object.keys(AR).forEach(function (k) { root.I18N.dictionary.ar[k] = AR[k]; });
  Object.keys(EN).forEach(function (k) { root.I18N.dictionary.en[k] = EN[k]; });

  // ------------------------------------------------------------------------------------------
  // The legacy engine's fixed sentences
  // ------------------------------------------------------------------------------------------

  /** "Verified" / "Estimated" as the engine writes them inside an Arabic sentence. */
  var KIND = { Verified: { ar: "مؤكد", en: "verified" }, Estimated: { ar: "تقديري", en: "estimated" } };

  /** "N sources" in correct Arabic: one, two, 3-10 plural, 11+ singular accusative. */
  function arSources(n) {
    var k = Number(n);
    if (k === 1) return "مصدر واحد";
    if (k === 2) return "مصدرين";
    if (k >= 3 && k <= 10) return k + " مصادر";
    return k + " مصدراً";
  }

  /**
   * One entry per sentence the legacy engine can write (src/engine/scoring.js, entity-resolution.js).
   * re matches the sentence exactly as the server sends it; ar and en give what to show in each interface
   * language, as a string or as a function of the regular-expression match.
   */
  var PAIRS = [
    { re: /^السعر غير مؤكد بعد \(Price not verified\) — يلزم تأكيد سعر المورد لحساب الفجوة بدقة\.$/,
      ar: "السعر غير مؤكد بعد — يلزم تأكيد سعر المورد لحساب الفجوة بدقة.",
      en: "Price not verified yet: the supplier price must be confirmed to calculate the gap accurately." },
    { re: /^فجوة قيمة مدعومة \((Verified|Estimated)\): التكلفة (.+) مقابل سعر بيع (.+)$/,
      ar: function (m) { return "فجوة قيمة مدعومة (" + KIND[m[1]].ar + "): التكلفة " + m[2] + " مقابل سعر بيع " + m[3]; },
      en: function (m) { return "Supported value gap (" + KIND[m[1]].en + "): cost " + m[2] + " versus a selling price of " + m[3]; } },
    { re: /^يحتاج تجربة عملية واضحة في أول 3 ثوانٍ لإيقاف التمرير\.$/,
      ar: "يحتاج تجربة عملية واضحة في أول 3 ثوانٍ لإيقاف التمرير.",
      en: "Needs a clear hands-on demonstration in the first 3 seconds to stop the scroll." },
    { re: /^يمتلك تحولاً بصرياً فورياً \(Before\/After أو إضاءة\/حركة\) يفهمه المشاهد بدون صوت\.$/,
      ar: "يمتلك تحولاً بصرياً فورياً (قبل/بعد أو إضاءة/حركة) يفهمه المشاهد بدون صوت.",
      en: "Has an immediate visual change (before/after, or light/motion) that a viewer understands without sound." },
    { re: /^يعالج مشكلة يومية أو موسمية مباشرة\.$/,
      ar: "يعالج مشكلة يومية أو موسمية مباشرة.",
      en: "Directly addresses an everyday or seasonal problem." },
    { re: /^آمن للشحن والتوصيل \(Idiot-Proof\) بدون مقاسات معقدة\.$/,
      ar: "آمن للشحن والتوصيل (سهل الاستخدام) بدون مقاسات معقدة.",
      en: "Safe to ship and deliver (foolproof), with no complicated sizing." },
    { re: /^تنبيه: قد يحتوي على مقاسات أو قابلية كسر — افحص المواصفات\.$/,
      ar: "تنبيه: قد يحتوي على مقاسات أو قابلية كسر — افحص المواصفات.",
      en: "Warning: may involve sizing or fragility — check the specifications." },
    { re: /^يمكن طرح خصم 10% عند شراء قطعتين لرفع قيمة السلة\.$/,
      ar: "يمكن طرح خصم 10% عند شراء قطعتين لرفع قيمة السلة.",
      en: "A 10% discount can be offered when two pieces are bought, to raise the basket value." },
    { re: /^قابلية عالية لبيع 2 أو 3 قطع في نفس الطلب \(لعدة غرف\/أبواب\/هدايا\)\.$/,
      ar: "قابلية عالية لبيع 2 أو 3 قطع في نفس الطلب (لعدة غرف/أبواب/هدايا).",
      en: "High potential to sell 2 or 3 pieces in the same order (for several rooms, doors or gifts)." },
    { re: /^رُصد في (\d+) مصدر بتاريخ (.+)$/,
      ar: function (m) { return "رُصد في " + arSources(m[1]) + " بتاريخ " + m[2]; },
      en: function (m) { return "Seen in " + m[1] + (m[1] === "1" ? " source" : " sources") + ", date: " + (m[2] === "غير معروف" ? "unknown" : m[2]); } },
    // The one English sentence: the default evidence line written when a signal carries none.
    { re: /^Captured from (.+) on (\d{4}-\d{2}-\d{2})$/,
      ar: function (m) { return "التُقطت الإشارة من " + sourceName(m[1], "ar") + " بتاريخ " + m[2]; },
      en: function (m) { return "Captured from " + m[1] + " on " + m[2]; } }
  ];

  /** A source label in the interface language (the registry's English label when the table does not know it). */
  function sourceName(label, lang) { return root.RadarLabels ? root.RadarLabels.source(label, lang) : label; }

  function currentLang() { return root.I18N && root.I18N.getLang ? root.I18N.getLang() : "ar"; }

  /** Show a legacy-engine sentence in the interface language. Anything not recognised comes back unchanged. */
  function explain(text, forceLang) {
    var s = text == null ? "" : String(text);
    var lang = forceLang || currentLang();
    var trimmed = s.trim();
    for (var i = 0; i < PAIRS.length; i++) {
      var m = PAIRS[i].re.exec(trimmed);
      if (m) {
        var out = PAIRS[i][lang];
        return typeof out === "function" ? out(m) : out;
      }
    }
    return s;
  }

  /** "2. Mute test" for the factor the engine calls key at position index (0-based); the server's bilingual label when the key is unknown. */
  function factorLabel(key, index, serverLabel) {
    var k = "lg.factor." + key;
    var v = root.I18N.t(k);
    return v === k ? serverLabel : (index + 1) + ". " + v;
  }

  root.RadarLegacy = { explain: explain, factorLabel: factorLabel, PAIRS: PAIRS };
  if (root.I18N.apply) root.I18N.apply();
})(typeof window !== "undefined" ? window : this);
