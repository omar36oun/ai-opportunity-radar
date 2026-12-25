/* Localisation core: the central dictionary and the language switch.
 *
 * Every piece of interface text lives in a dictionary, never in the markup or in the drawing code:
 *   i18n.js           this file: the engine (t, setLang, applyDirection) and the shared strings
 *   i18n-radar.js     the radar screens (AI & Tech, Business, Trends, Saved, radar settings)
 *   i18n-products.js  the product screens, the sheets (filters, profit, sales pack), the toasts,
 *                     the machine-translation switch, and the legacy engine's fixed sentences
 *   i18n-reasons.js   the scorers' English explanations, shown in Arabic when the wording is known
 * Arabic (RTL) is the default and English (LTR) is complete; a test checks that both languages
 * have exactly the same keys, and another that no interface text is written outside the dictionaries.
 *
 * In markup, an element opts in with one of:
 *   data-i18n              its text            data-i18n-title        its hover text
 *   data-i18n-placeholder  an input hint       data-i18n-aria         its accessible name
 *   data-i18n-content      a <meta> content
 * The browser tab title comes from the key app.title. A change of language applies at once, without
 * a reload, and is remembered (localStorage "ph_lang").
 *
 * Text that comes from the data sources (titles, quotes, claims, repository names) is NOT translated
 * here: it is shown exactly as received, with dir="auto" so mixed-direction text stays readable.
 * Optional machine translation of that text is a separate, opt-in module (radar-translate.js).
 */
(function (root) {
  "use strict";

  var DICT = {
    ar: {
      "lang.toggle": "English",
      "app.name": "رادار فرص الذكاء الاصطناعي",
      "app.title": "رادار فرص الذكاء الاصطناعي",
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
      "app.name": "AI Opportunity Radar",
      "app.title": "AI Opportunity Radar",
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
      "sort.rank": "Sort: strongest evidence",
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

  /** For every element carrying the data-* attribute attr, hand it to put() together with its translated text. */
  function eachMarked(doc, attr, put) {
    var nodes = doc.querySelectorAll("[" + attr + "]");
    for (var i = 0; i < nodes.length; i++) put(nodes[i], t(nodes[i].getAttribute(attr)));
  }

  /** Apply the current language to the whole document: direction, tab title and every marked element. */
  function applyDirection() {
    var doc = root.document;
    if (!doc || !doc.documentElement) return;
    doc.documentElement.lang = lang;
    doc.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    var title = t("app.title");
    if (title !== "app.title") doc.title = title;
    eachMarked(doc, "data-i18n", function (el, text) { el.textContent = text; });
    eachMarked(doc, "data-i18n-title", function (el, text) { el.setAttribute("title", text); });
    eachMarked(doc, "data-i18n-placeholder", function (el, text) { el.setAttribute("placeholder", text); });
    eachMarked(doc, "data-i18n-aria", function (el, text) { el.setAttribute("aria-label", text); });
    eachMarked(doc, "data-i18n-content", function (el, text) { el.setAttribute("content", text); });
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
