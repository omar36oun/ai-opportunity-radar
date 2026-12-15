/* Localisation scaffold.
 *
 * Arabic (RTL) remains the default and the existing interface text is still written in place.
 * New interface text goes through t(key) so that English can be switched on without touching
 * markup: strings in the evidence panel, status chips and the data-source settings are
 * localised; migrating the older hard-coded Arabic strings is incremental work.
 * Text that comes from the server (evidence claims, limitations, reasons) is English and is
 * shown as received, with dir="auto" so mixed-direction text stays readable.
 */
(function (root) {
  "use strict";

  var DICT = {
    ar: {
      "lang.toggle": "English",
      "status.irrelevant": "ليست إشارة منتج",
      "status.insufficient_evidence": "أدلة غير كافية",
      "status.early_signal": "إشارة مبكرة (غير مؤكدة)",
      "status.corroborated": "إشارة مدعومة بمصادر مستقلة",
      "status.unsupported_category": "فئة بلا منهجية بعد",
      "status.hint.corroborated": "مصدران مستقلان أو أكثر يتفقان. الطلب والهامش ما زالا غير متحقَّق منهما، وهذا ليس تأكيداً لفرصة تجارية.",
      "status.hint.early_signal": "إشارة ذات صلة من عائلة مصادر واحدة. لم يُتحقق من الطلب أو الهامش.",
      "card.evidenceRank": "ترتيب الأدلة",
      "card.confidence": "الثقة",
      "card.coverage": "التغطية",
      "sort.rank": "الترتيب: الأقوى دليلاً",
      "pill.supported": "مدعوم بأدلة",
      "pill.supported.hint": "إشارة مبكرة أو مدعومة بمصادر مستقلة. ليست فرصة مؤكدة.",
      "details.assessment": "تقييم الأدلة (غير مُتحقَّق منه)",
      "details.methodology": "المنهجية",
      "details.score": "الدرجة",
      "details.partial": "درجة جزئية (على الأبعاد المعروفة فقط)",
      "details.noScore": "لا توجد درجة: الأدلة غير كافية",
      "details.dimensions": "الأبعاد",
      "details.unknown": "غير معروف",
      "details.verifyNext": "ما يجب التحقق منه لاحقاً",
      "details.evidence": "سجل الأدلة",
      "details.observed": "ملاحظات مرصودة (وقائع وقياسات)",
      "details.inferred": "استنتاجات وتقديرات وافتراضات",
      "details.loading": "جارٍ تحميل الأدلة...",
      "details.loadFailed": "تعذر تحميل الأدلة.",
      "details.noEvidence": "لا توجد أدلة من هذا النوع.",
      "ev.class.fact": "واقعة",
      "ev.class.measurement": "قياس",
      "ev.class.estimate": "تقدير",
      "ev.class.inference": "استنتاج",
      "ev.class.assumption": "افتراض",
      "ev.family": "عائلة المصدر",
      "ev.observedAt": "تاريخ الملاحظة",
      "ev.retrievedAt": "تاريخ الجلب",
      "ev.unknownDate": "غير معروف",
      "ev.limitations": "القيود",
      "ev.assumptionNote": "افتراض: لا يدخل في الدرجة ولا في الثقة.",
      "dim.relevance": "الصلة بالمنتجات المادية",
      "dim.breadth": "اتساع الإشارة (عائلات مصادر مستقلة)",
      "dim.freshness": "حداثة أحدث إشارة",
      "dim.painDriver": "مشكلة أو تكلفة واضحة",
      "dim.visualDemo": "سهولة العرض بالفيديو",
      "dim.returnRisk": "مخاطر الإرجاع والشحن",
      "dim.demand": "طلب مقيس",
      "dim.margin": "هامش ربح متحقَّق منه",
      "settings.sources": "مصادر البيانات والترخيص",
      "settings.sources.intro": "كل مصدر أدناه للاستخدام الشخصي حتى تُراجَع شروطه. التفعيل لا يعني أن الاستخدام التجاري مسموح.",
      "settings.personalOnly": "استخدام شخصي فقط",
      "settings.commercial": "الاستخدام التجاري",
      "settings.status": "الحالة",
      "settings.terms": "الشروط",
      "settings.family": "العائلة",
      "settings.regions": "المناطق",
      "settings.methods": "منهجيات التقييم",
      "settings.methods.legacy": "قديمة، للمقارنة فقط، غير مُتحقَّق منها",
      "settings.methods.active": "الفعّالة (أولية، غير مُتحقَّق منها)",
      "settings.loadFailed": "تعذر تحميل البيانات.",
      "settings.commercialMode": "الوضع التجاري مفعّل: المصادر غير المعتمدة مستبعدة."
    },
    en: {
      "lang.toggle": "العربية",
      "status.irrelevant": "Not a product signal",
      "status.insufficient_evidence": "Insufficient evidence",
      "status.early_signal": "Early signal (unverified)",
      "status.corroborated": "Corroborated by independent sources",
      "status.unsupported_category": "No methodology for this category yet",
      "status.hint.corroborated": "Two or more independent source families agree. Demand and margin are still unverified. This is not a validated commercial opportunity.",
      "status.hint.early_signal": "A relevant signal from one source family. Demand and margin are unverified.",
      "card.evidenceRank": "Evidence rank",
      "card.confidence": "Confidence",
      "card.coverage": "Coverage",
      "sort.rank": "Strongest evidence",
      "pill.supported": "Evidence-supported",
      "pill.supported.hint": "Early signal or corroborated by independent sources. Not a validated opportunity.",
      "details.assessment": "Evidence assessment (not validated)",
      "details.methodology": "Methodology",
      "details.score": "Score",
      "details.partial": "Partial score (known dimensions only)",
      "details.noScore": "No score: evidence is insufficient",
      "details.dimensions": "Dimensions",
      "details.unknown": "Unknown",
      "details.verifyNext": "What to verify next",
      "details.evidence": "Evidence record",
      "details.observed": "Observed (facts and measurements)",
      "details.inferred": "Inferred, estimated and assumed",
      "details.loading": "Loading evidence...",
      "details.loadFailed": "Could not load the evidence.",
      "details.noEvidence": "No evidence of this kind.",
      "ev.class.fact": "Fact",
      "ev.class.measurement": "Measurement",
      "ev.class.estimate": "Estimate",
      "ev.class.inference": "Inference",
      "ev.class.assumption": "Assumption",
      "ev.family": "Source family",
      "ev.observedAt": "Observed",
      "ev.retrievedAt": "Retrieved",
      "ev.unknownDate": "unknown",
      "ev.limitations": "Limitations",
      "ev.assumptionNote": "Assumption: it does not enter the score or the confidence.",
      "dim.relevance": "Relevance to physical products",
      "dim.breadth": "Signal breadth (independent source families)",
      "dim.freshness": "Recency of the newest signal",
      "dim.painDriver": "Recognisable problem or cost driver",
      "dim.visualDemo": "Easy to show on video",
      "dim.returnRisk": "Return and shipping risk",
      "dim.demand": "Measured demand",
      "dim.margin": "Verified margin",
      "settings.sources": "Data sources and licensing",
      "settings.sources.intro": "Every source below is personal-use only until its terms are reviewed. Being enabled does not mean commercial use is allowed.",
      "settings.personalOnly": "Personal use only",
      "settings.commercial": "Commercial use",
      "settings.status": "Status",
      "settings.terms": "Terms",
      "settings.family": "Family",
      "settings.regions": "Regions",
      "settings.methods": "Scoring methodologies",
      "settings.methods.legacy": "legacy, comparison only, not validated",
      "settings.methods.active": "active (initial, not validated)",
      "settings.loadFailed": "Could not load the data.",
      "settings.commercialMode": "Commercial mode is on: sources that are not cleared are excluded."
    }
  };

  var SUPPORTED = ["ar", "en"];
  var lang = "ar";
  try {
    var saved = root.localStorage && root.localStorage.getItem("ph_lang");
    if (SUPPORTED.indexOf(saved) !== -1) lang = saved;
  } catch (e) { /* storage unavailable: keep the default */ }

  function t(key, params) {
    var s = (DICT[lang] && DICT[lang][key]);
    if (s === undefined) s = DICT.en[key];
    if (s === undefined) s = key;
    if (params) {
      Object.keys(params).forEach(function (k) { s = s.split("{" + k + "}").join(String(params[k])); });
    }
    return s;
  }

  function applyDirection() {
    var doc = root.document;
    if (!doc || !doc.documentElement) return;
    doc.documentElement.lang = lang;
    doc.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    var nodes = doc.querySelectorAll("[data-i18n]");
    for (var i = 0; i < nodes.length; i++) nodes[i].textContent = t(nodes[i].getAttribute("data-i18n"));
    var titled = doc.querySelectorAll("[data-i18n-title]");
    for (var j = 0; j < titled.length; j++) titled[j].setAttribute("title", t(titled[j].getAttribute("data-i18n-title")));
  }

  function setLang(next) {
    if (SUPPORTED.indexOf(next) === -1) return;
    lang = next;
    try { root.localStorage.setItem("ph_lang", lang); } catch (e) { /* ignore */ }
    applyDirection();
    if (typeof root.onLangChange === "function") root.onLangChange(lang);
  }

  root.I18N = { t: t, setLang: setLang, getLang: function () { return lang; }, supported: SUPPORTED, dictionary: DICT, apply: applyDirection };
  root.t = t;
  if (root.document) {
    if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", applyDirection);
    else applyDirection();
  }
})(typeof window !== "undefined" ? window : this);
