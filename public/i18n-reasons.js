/*
 * Arabic wording for the scorers' explanations.
 *
 * The scoring layer writes its explanations in English: why an item has its status, why a dimension is
 * unknown, which limitation applies to a piece of evidence. They are part of the audit trail and stay
 * English in the data, the API and the exports. This file only changes what the Arabic screen shows.
 *
 * How it works
 *   - PAIRS maps an English sentence to its Arabic sentence. In the English side "#" stands for a number
 *     and "*" for free text (a repository name, a product noun). The Arabic side refers to them as {1}, {2}
 *     in order of appearance, so the word order can differ between the languages.
 *   - explain(text) returns the Arabic sentence when the screen is Arabic and the sentence is known.
 *     Anything unknown comes back unchanged, so a new English sentence is displayed (in English) rather
 *     than hidden or mistranslated. test/reasons.test.js fails when a sentence the scorers can produce
 *     has no entry here, which is how new sentences get noticed.
 *
 * Nothing here decides anything: it never alters a score, a status, a ranking or what is stored.
 */
(function (root) {
  "use strict";

  var PAIRS = [
    // ---- why an item has its status -------------------------------------------------------------
    ["Evidence from # source family. Not independently corroborated; the missing dimensions are unverified.",
      "عدد عائلات المصادر: {1}. الأدلة غير مؤكَّدة بشكل مستقل، والأبعاد الناقصة لم يُتحقَّق منها."],
    ["A relevant signal from # source family. Not independently corroborated; demand and margin are unverified.",
      "إشارة ذات صلة، وعدد عائلات المصادر: {1}. غير مؤكَّدة بشكل مستقل، والطلب والهامش لم يُتحقَّق منهما."],
    ["# independent source families agree and #% of the methodology is evidenced. The missing dimensions are still unverified. This is not a validated opportunity.",
      "تتفق {1} من عائلات المصادر المستقلة، و{2}% من المنهجية مدعومة بأدلة. الأبعاد الناقصة لم يُتحقَّق منها بعد. هذه ليست فرصة مُتحقَّقاً منها."],
    ["At least # independent source families agree and #% of the methodology is evidenced. Demand and margin are still unverified.",
      "تتفق {1} من عائلات المصادر المستقلة على الأقل، و{2}% من المنهجية مدعومة بأدلة. الطلب والهامش لم يُتحقَّق منهما بعد."],
    ["Only #% of the methodology is supported by evidence (relevance: *).",
      "{1}% فقط من المنهجية مدعومة بأدلة (الصلة: {2})."],
    ["Only #% of the methodology is supported by evidence.",
      "{1}% فقط من المنهجية مدعومة بأدلة."],
    ["Seen via *, but nothing that source reports (growth, adoption, discussion, votes) can be measured by this methodology, so there is nothing to score.",
      "رُصد عبر {1}، لكن لا شيء مما يبلّغ عنه ذلك المصدر (نمو أو اعتماد أو نقاش أو أصوات) تستطيع هذه المنهجية قياسه، فلا شيء يُقيَّم."],
    ["No current evidence from any source family (everything seen is stale or missing).",
      "لا توجد أدلة حالية من أي عائلة مصادر (كل ما رُصد قديم أو ناقص)."],
    ["Every observed signal is stale (older than # half-lives), so none counts as current evidence.",
      "كل إشارة مرصودة قديمة (أقدم من {1} من فترات نصف العمر)، فلا تُحتسب أي منها دليلاً حالياً."],
    ["Nothing was observed by any collector (shipped sample data is illustrative, not an observation).",
      "لم يرصد أي جامع شيئاً (بيانات العيّنة المرفقة توضيحية وليست رصداً)."],
    ["An anecdote: nothing measures how many people share this problem (no reactions, votes, views or points could be ranked).",
      "حكاية فردية: لا شيء يقيس عدد من يشاركون هذه المشكلة (لا ردود فعل ولا أصوات ولا مشاهدات ولا نقاط يمكن ترتيبها)."],
    ["Measured: the latest week did not grow against the previous three weeks, so there is no rising signal.",
      "مقيس: لم ينمُ آخر أسبوع قياساً بالأسابيع الثلاثة السابقة، فلا توجد إشارة صاعدة."],

    // ---- why a dimension is unknown --------------------------------------------------------------
    ["No competitor or alternatives data is collected, so a crowded space and an empty one look the same to this radar.",
      "لا يجمع الرادار أي بيانات عن المنافسين أو البدائل، فيبدو له السوق المزدحم والسوق الفارغ متماثلين."],
    ["No current observed signal from any source family.",
      "لا توجد إشارة حالية مرصودة من أي عائلة مصادر."],
    ["No current statement of this problem from any source family.",
      "لا يوجد حالياً من أي عائلة مصادر كلام عن هذه المشكلة."],
    ["No current source shows this topic.",
      "لا يوجد حالياً مصدر يُظهر هذا الموضوع."],
    ["No dated sign of maintenance (last push, update or release) was reported.",
      "لم يُبلَّغ عن أي علامة مؤرَّخة على الصيانة (آخر دفع أو تحديث أو إصدار)."],
    ["No demand measurement is collected yet (no search-volume or marketplace-rank source is integrated).",
      "لا يُجمع أي قياس للطلب بعد (لا يوجد مصدر مدمج لحجم البحث أو لترتيب الأسواق)."],
    ["No forum discussion (Hacker News, Lobsters) was found for this item.",
      "لم يُعثر على أي نقاش في المنتديات (Hacker News وLobsters) حول هذا العنصر."],
    ["No market-size data source is integrated, so the size of the audience is unknown.",
      "لا يوجد مصدر مدمج لحجم السوق، فحجم الجمهور غير معروف."],
    ["No measured intensity (reactions, votes, views, points) could be ranked. A percentile needs at least # comparable candidates.",
      "لا يتوفر قياس للتفاعل (ردود فعل أو أصوات أو مشاهدات أو نقاط) يمكن ترتيبه. تحتاج النسبة المئوية إلى {1} مرشَّحين متشابهين على الأقل."],
    ["No growth measure could be ranked. A percentile needs at least # comparable candidates and a reported growth figure.",
      "لا يتوفر مقياس نمو يمكن ترتيبه. تحتاج النسبة المئوية إلى {1} مرشَّحين متشابهين على الأقل ورقم نمو مُبلَّغ عنه."],
    ["No adoption figure (stars, likes, downloads) could be ranked against enough comparable candidates.",
      "لا يتوفر رقم اعتماد (نجوم أو إعجابات أو تنزيلات) يمكن ترتيبه مقابل عدد كافٍ من المرشَّحين المتشابهين."],
    ["No problem/cost-driver wording found. Absence of a keyword is not treated as evidence either way.",
      "لم تُوجد صياغة تدل على مشكلة أو تكلفة. غياب الكلمة المفتاحية لا يُعدّ دليلاً في أي اتجاه."],
    ["No risk wording found. That does not mean the product is safe to ship, only that nothing was detected.",
      "لم تُوجد صياغة تدل على مخاطر. هذا لا يعني أن شحن المنتج آمن، بل أن شيئاً لم يُرصد فقط."],
    ["No visual wording found. Absence of a keyword is not treated as evidence either way.",
      "لم تُوجد صياغة بصرية. غياب الكلمة المفتاحية لا يُعدّ دليلاً في أي اتجاه."],
    ["No wording about paying was found. Absence of a phrase is not evidence either way.",
      "لم تُوجد صياغة تتعلق بالدفع. غياب العبارة ليس دليلاً في أي اتجاه."],
    ["No signal carries a publication date, so recency is unknown.",
      "لا تحمل أي إشارة تاريخ نشر، فالحداثة غير معروفة."],
    ["No dated activity was reported, so recency is unknown.",
      "لم يُبلَّغ عن أي نشاط مؤرَّخ، فالحداثة غير معروفة."],
    ["No verified price. Cost and selling price are placeholders, so margin is unknown.",
      "لا يوجد سعر موثَّق من مصدر. التكلفة وسعر البيع قيم افتراضية، فهامش الربح غير معروف."],
    ["A price was observed, but a verified supplier cost is also required to estimate margin.",
      "رُصد سعر، لكن لتقدير الهامش يلزم أيضاً سعر تكلفة موثَّق من المورّد."],
    ["Nothing indicates the problem is unsolved: no open feature request, unanswered question or \"is there a tool\" wording was found.",
      "لا شيء يدل على أن المشكلة بلا حل: لم يُعثر على طلب ميزة مفتوح ولا سؤال بلا جواب ولا صياغة من نوع «هل توجد أداة»."],
    ["Too few pageviews (under # in # days) or no series: a growth ratio on so little traffic is noise.",
      "مشاهدات قليلة جداً (أقل من {1} خلال {2} يوماً) أو لا توجد سلسلة: نسبة النمو على زيارات بهذه القلة مجرد ضجيج."],
    ["Fewer than # tracked topics have data, so a size ranking is not possible.",
      "أقل من {1} مواضيع متابَعة لديها بيانات، فلا يمكن ترتيب الحجم."],
    ["No weekly series was available.",
      "لا تتوفر سلسلة أسبوعية."],
    ["No pageview series was available.",
      "لا تتوفر سلسلة مشاهدات."],
    ["Relevance could not be assessed.",
      "تعذّر تقييم الصلة."],
    ["No evidence was cited for this dimension.",
      "لم يُستشهد بأي دليل لهذا البعد."],
    ["Only assumptions were available for this dimension.",
      "لم تتوفر لهذا البعد سوى افتراضات."],
    ["Not enough evidence.",
      "لا توجد أدلة كافية."],

    // ---- what kind of item it is (relevance) -----------------------------------------------------
    ["A repository, model, package or launched product was identified.",
      "رُصد مستودع أو نموذج أو حزمة أو منتج أُطلق."],
    ["A curated list, course or learning resource rather than a tool or product.",
      "قائمة منتقاة أو دورة أو مورد تعليمي، لا أداة ولا منتج."],
    ["Only discussion of a link was seen; no repository, model, package or launch was identified.",
      "رُصد نقاش حول رابط فقط؛ ولم يُحدَّد مستودع ولا نموذج ولا حزمة ولا إطلاق."],
    ["A problem or feature request stated by real users was identified.",
      "رُصد كلام عن مشكلة أو طلب ميزة صادر عن مستخدمين حقيقيين."],
    ["No problem statement was identified.",
      "لم يُرصد أي كلام عن مشكلة."],
    ["A Wikipedia article chosen as a topic to track.",
      "مقال في ويكيبيديا اختير موضوعاً للمتابعة."],
    ["Looks like a guide, ranking or listicle about products, not one specific product. It can be market context but is not a product candidate.",
      "يبدو دليلاً أو ترتيباً أو قائمة عن منتجات لا منتجاً بعينه. قد يفيد كسياق للسوق لكنه ليس مرشَّحاً كمنتج."],
    ["Names a concrete product type: *.",
      "يسمّي نوع منتج محدداً: {1}."],
    ["Shows commerce or product-style wording (or an ambiguous noun) but names no concrete product type.",
      "فيه صياغة تجارية أو بأسلوب المنتجات (أو اسم ملتبس) لكنه لا يسمّي نوع منتج محدداً."],
    ["No product noun, product attribute or commerce cue found.",
      "لم يُعثر على اسم منتج ولا صفة منتج ولا إشارة تجارية."],
    ["Reads as an AI/technology topic, not a physical product. It is not scored by a product methodology.",
      "يبدو موضوعاً في الذكاء الاصطناعي أو التقنية لا منتجاً مادياً، فلا تُقيّمه منهجية المنتجات."],
    ["Reads as a business topic, not a physical product. It is not scored by a product methodology.",
      "يبدو موضوعاً في الأعمال لا منتجاً مادياً، فلا تُقيّمه منهجية المنتجات."],
    ["Text too short to judge relevance.",
      "النص أقصر من أن يُحكم على صلته."],
    ["Relevance is only assessed for English text; this text is not mostly Latin script.",
      "تُقيَّم الصلة للنص الإنجليزي فقط؛ وهذا النص ليس في معظمه بحروف لاتينية."],
    ["No relevance lexicon exists for category \"*\" yet.",
      "لا يوجد قاموس صلة للفئة «{1}» بعد."],
    ["No evidence-based scorer exists for category \"*\" yet.",
      "لا يوجد مُقيِّم قائم على الأدلة للفئة «{1}» بعد."],
    ["Unsupported category.",
      "فئة غير مدعومة."],

    // ---- how far a piece of evidence can be trusted (limitations) --------------------------------
    ["Google News is one search index: several matching items are still one source family.",
      "أخبار Google فهرس بحث واحد: تعدد العناصر المطابقة يبقى عائلة مصادر واحدة."],
    ["A developer-community audience: not representative of general consumers.",
      "جمهور مجتمع المطورين: لا يمثّل عامة المستهلكين."],
    ["Autocomplete suggestions show query phrasing, not search volume.",
      "اقتراحات الإكمال التلقائي تُظهر صياغة البحث، لا حجمه."],
    ["Self-selected community; posts are not purchases.",
      "مجتمع انضم إليه أعضاؤه باختيارهم؛ والمنشورات ليست مشتريات."],
    ["The source could not be classified, so it counts as a single shared family.",
      "تعذّر تصنيف المصدر، فيُحتسب عائلة مشتركة واحدة."],
    ["Illustrative sample entry shipped with the app; no collector observed it.",
      "عنصر عيّنة توضيحي مرفق بالتطبيق؛ لم يرصده أي جامع."],
    ["Written by the project authors as an example. It says nothing about current demand.",
      "كتبه مؤلفو المشروع كمثال. ولا يقول شيئاً عن الطلب الحالي."],
    ["A mention of the topic, not proof of demand or of a buyer.",
      "ذِكر للموضوع، وليس دليلاً على الطلب ولا على وجود مشترٍ."],
    ["Only the headline text was read; the linked page was not.",
      "قُرئ نص العنوان فقط، ولم تُقرأ الصفحة المرتبطة به."],
    ["The source did not give a publication time, so freshness is unknown.",
      "لم يذكر المصدر وقت النشر، فالحداثة غير معروفة."],
    ["The source gave no date, so recency is unknown.",
      "لم يذكر المصدر تاريخاً، فالحداثة غير معروفة."],
    ["English word-list classification of the headline text. It can be wrong in both directions.",
      "تصنيف بقائمة كلمات إنجليزية لنص العنوان. قد يخطئ في الاتجاهين."],
    ["English keyword rules; text in other languages is not judged.",
      "قواعد كلمات مفتاحية إنجليزية؛ ولا يُحكم على النصوص بلغات أخرى."],
    ["Keyword match on the headline. It does not verify the claim.",
      "مطابقة كلمات مفتاحية على العنوان. لا تتحقق من صحة الادعاء."],
    ["Keyword match on titles and descriptions; may include unrelated items.",
      "مطابقة كلمات مفتاحية على العناوين والأوصاف؛ وقد تشمل عناصر غير ذات صلة."],
    ["Keyword rule over the text; it can match a rhetorical or unrelated sentence.",
      "قاعدة كلمات مفتاحية على النص؛ وقد تطابق جملة بلاغية أو غير ذات صلة."],
    ["Keyword rule over the text; mentioning payment is not a commitment to pay.",
      "قاعدة كلمات مفتاحية على النص؛ وذكر الدفع ليس التزاماً به."],
    ["Listing price at one moment; excludes shipping, tax and discounts.",
      "سعر العرض في لحظة واحدة؛ لا يشمل الشحن ولا الضريبة ولا الخصومات."],
    ["The profit calculator uses default shipping, ad cost and return rates that are not measured for this product.",
      "تستخدم حاسبة الربح قيماً افتراضية للشحن وتكلفة الإعلان ونسب الإرجاع لم تُقَس لهذا المنتج."],
    ["Reported by the source; its own claims are not independently checked.",
      "مُبلَّغ عنه من المصدر؛ ولا تُفحص ادعاءاته بشكل مستقل."],
    ["Percentile among the candidates this radar holds. A search already filtered them for traction, so this says \"strong among candidates\", not \"strong in the market\".",
      "نسبة مئوية بين المرشَّحين الذين يحتفظ بهم الرادار. فُلترت نتائج البحث أصلاً بحسب الزخم، فهذا يعني «قوي بين المرشَّحين» لا «قوي في السوق»."],
    ["Assumes stars accumulated evenly since the repository was created.",
      "يفترض أن النجوم تراكمت بانتظام منذ إنشاء المستودع."],
    ["Compares the last # days with the average week of the last #, which overlap.",
      "يقارن آخر {1} أيام بمتوسط الأسبوع خلال آخر {2} يوماً، وهما فترتان متداخلتان."],
    ["Index = 35 x log10(1 + points + comments), capped at 100. Attention on a forum is not purchasing demand.",
      "المؤشر = 35 × log10(1 + النقاط + التعليقات)، بحد أقصى 100. الانتباه في منتدى ليس طلباً شرائياً."],
    ["Pageviews measure reader interest in an article, not market demand.",
      "مشاهدات الصفحة تقيس اهتمام القرّاء بمقال، لا طلب السوق."],
    ["Exact arithmetic on four reported weekly sums; one news event can cause a spike.",
      "حساب دقيق على أربعة مجاميع أسبوعية مُبلَّغ عنها؛ وقد يسبب حدث إخباري واحد قفزة."],
    ["Four weeks is a short history; it separates a sustained rise from a one-week spike, nothing more.",
      "أربعة أسابيع تاريخ قصير؛ يفرّق بين الارتفاع المستمر وقفزة أسبوع واحد فقط."],

    // ---- what the methodologies are (shown with the methodology name) ---------------------------
    ["Evidence-based early-signal assessment for physical products. Not a validation of commercial viability.",
      "تقييم إشارة مبكرة قائم على الأدلة للمنتجات المادية. وليس تحققاً من الجدوى التجارية."],
    ["Evidence-based early-signal assessment for AI and technology items. Not a validation of commercial viability.",
      "تقييم إشارة مبكرة قائم على الأدلة لعناصر الذكاء الاصطناعي والتقنية. وليس تحققاً من الجدوى التجارية."],
    ["Evidence-based assessment of a stated problem or unmet need. Not a validation of a business opportunity.",
      "تقييم قائم على الأدلة لمشكلة مذكورة أو حاجة غير ملبّاة. وليس تحققاً من فرصة تجارية."],
    ["Evidence-based assessment of a tracked topic's attention curve. Reader interest is not market demand.",
      "تقييم قائم على الأدلة لمنحنى الاهتمام بموضوع متابَع. اهتمام القرّاء ليس طلباً في السوق."],

    // ---- sentences that carry a piece of the evidence itself ------------------------------------
    ["Newest dated signal is # day(s) old.",
      "أحدث إشارة مؤرَّخة عمرها {1} يوماً."],
    ["Newest dated activity is # day(s) old (*).",
      "أحدث نشاط مؤرَّخ عمره {1} يوماً ({2})."],
    ["# independent source family (*). Several items from one family count once.",
      "عدد عائلات المصادر المستقلة: {1} ({2}). وتُحتسب العناصر المتعددة من عائلة واحدة مرة واحدة."],
    ["# independent source families (*). Several items from one family count once.",
      "عدد عائلات المصادر المستقلة: {1} ({2}). وتُحتسب العناصر المتعددة من عائلة واحدة مرة واحدة."],
    ["Risk wording detected, which lowers this dimension. *",
      "رُصدت صياغة تدل على مخاطر، وهذا يخفّض هذا البعد. {1}"],
    ["Keyword inference only: *",
      "استنتاج بكلمات مفتاحية فقط: {1}"],
    ["*. Mapping: 0% growth = 50, +50% = 100, -50% = 0.",
      "{1}. التحويل: نمو 0% = 50، و+50% = 100، و−50% = 0."]
  ];

  var EXACT = {};      // English sentence without wildcards -> Arabic sentence
  var TEMPLATES = [];  // sentences with "#" or "*": [RegExp, Arabic template]

  /** Turn an English template into an anchored regular expression ("#" = a number, "*" = any text). */
  function compile(english) {
    var source = english
      .replace(/[.+?^$()|[\]\\{}]/g, "\\$&")
      .replace(/#|\*/g, function (m) { return m === "#" ? "(\\d+(?:[.,]\\d+)*)" : "(.+?)"; });
    return new RegExp("^" + source + "$");
  }

  PAIRS.forEach(function (pair) {
    if (/[#*]/.test(pair[0])) TEMPLATES.push([compile(pair[0]), pair[1]]);
    else EXACT[pair[0]] = pair[1];
  });

  function isArabic() {
    return Boolean(root.I18N && typeof root.I18N.getLang === "function" && root.I18N.getLang() === "ar");
  }

  /** The Arabic sentence for one English explanation, or the sentence itself when there is none. */
  function explain(text, forceArabic) {
    if (typeof text !== "string" || !text) return text;
    if (!forceArabic && !isArabic()) return text;
    var s = text.trim();
    if (Object.prototype.hasOwnProperty.call(EXACT, s)) return EXACT[s];
    for (var i = 0; i < TEMPLATES.length; i++) {
      var m = TEMPLATES[i][0].exec(s);
      if (m) return TEMPLATES[i][1].replace(/\{(\d)\}/g, function (_, n) { return m[Number(n)] === undefined ? "" : m[Number(n)]; });
    }
    return text;
  }

  /** Several explanations shown as one paragraph, each translated on its own. */
  function explainAll(list, forceArabic) {
    return (Array.isArray(list) ? list : [list]).filter(Boolean).map(function (x) { return explain(x, forceArabic); }).join(" ");
  }

  root.RadarReasons = { explain: explain, explainAll: explainAll, PAIRS: PAIRS };
})(typeof window !== "undefined" ? window : globalThis);
