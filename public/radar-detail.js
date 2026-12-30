/* Radar UI, part 5 of 7: the reading pane and the decision column.
 *
 * The reading pane has one fixed top for every category, so the eye learns where things are:
 *   header (kind, title, link)  ->  the honesty matrix (status, score, confidence, coverage)
 *   ->  a plain warning when a high score rests on thin evidence
 * and then ONE middle block that depends on what the evidence is made of:
 *   AI & Tech   a growth chart of the main metric (or an honest "not enough history" box), the facts that
 *               matter (last update, licence, age, how many independent sources saw it)
 *   Business    the users' own words, quoted exactly as the source printed them, with their engagement
 *   Trends      the weekly readings with their usual level as a dashed line, and which other sources
 *               mention the topic (or "a single source so far")
 *   Products    what is known about selling it, with every price figure labelled as measured or assumed
 * and the same bottom for everyone: what changed, what is NOT known, the dimension table, every evidence
 * record with its limitations, and the sources.
 *
 * The decision column holds YOUR marks. "I validated it" sits apart, behind a checkbox, because it is a
 * statement about the world that only a person can make; the radar never sets it.
 *
 * All builders return HTML strings and escape everything that came from a source. They do not touch the DOM;
 * radar-view.js decides when to draw them.
 */
(function (root) {
  "use strict";
  var R = root.RadarUI;
  var esc = R.esc;

  function isNum(v) { return typeof v === "number" && isFinite(v); }

  /** The scorers explain themselves in English; on the Arabic screen the known sentences are shown in Arabic (i18n-reasons.js). */
  function whyText(list) {
    var RR = root.RadarReasons;
    return RR ? RR.explainAll(list) : [].concat(list || []).filter(Boolean).join(" ");
  }
  function statusName(s) { return t("status." + s); }
  function lbl(text, extra) { return "<span class=\"rx-lbl\"" + (extra ? " " + extra : "") + ">" + esc(text) + "</span>"; }

  /** First non-empty fact called `key` among the signals (detail only). */
  function factOf(signals, key) {
    for (var i = 0; i < (signals || []).length; i++) {
      var v = signals[i].facts && signals[i].facts[key];
      if (v !== undefined && v !== null && v !== "" && v !== false) return v;
    }
    return null;
  }

  /** A small badge standing for a source family: its initials, drawn locally. No site is contacted. */
  var FAMILY_BADGE = { github: "GH", huggingface: "HF", npm: "npm", "hacker-news": "HN", lobsters: "Lo", producthunt: "PH", stackexchange: "SE", wikipedia: "W" };
  function familyBadge(family) {
    var f = String(family || "");
    var text = FAMILY_BADGE[f] || (f ? f.charAt(0).toUpperCase() : "?");
    return "<span class=\"rx-src-badge\" aria-hidden=\"true\">" + esc(text) + "</span>";
  }

  // ------------------------------------------------------------ top of the pane --

  /** The four dates, kept apart. An unknown one says so; none is ever filled in. */
  function datesHtml(item) {
    var d = item.quality && item.quality.dates;
    if (!d) return "";
    var cell = function (label, iso, none) {
      return "<div class=\"rx-fact\"><dt>" + esc(label) + "</dt><dd>" + (iso ? "<bdi class=\"ltr\">" + esc(R.day(iso)) + "</bdi> <span class=\"rx-muted\">" + esc(R.timeAgo(iso)) + "</span>" : "<span class=\"rx-unknown\">" + esc(none || t("details.unknown")) + "</span>") + "</dd></div>";
    };
    return "<dl class=\"rx-facts rx-dates\" aria-label=\"" + esc(t("pane.dates")) + "\">" +
      cell(t("pane.published"), d.publishedAt) + cell(t("pane.firstSeen"), d.firstSeenAt) + cell(t("pane.lastSeen"), d.lastSeenAt) + cell(t("pane.lastChecked"), d.lastCheckedAt, t("pane.notChecked")) + "</dl>";
  }

  /** The button to the original page, and what the link really is. */
  function openSourceHtml(item) {
    var link = item.sourceLink;
    var href = R.safeUrl((link && link.url) || item.url);
    if (!href) return "<p class=\"rx-muted\">" + esc(t("pane.noLink")) + "</p>";
    return "<div class=\"rx-opensrc\"><a class=\"btn-primary rx-opensrc-btn\" href=\"" + esc(href) + "\" target=\"_blank\" rel=\"noopener noreferrer\">" + R.icon("external", 16) + " <span>" + esc(t("pane.openSource")) + "</span></a>" +
      "<span class=\"rx-muted ltr\">" + esc(R.hostOf(href)) + "</span>" +
      (link && link.aggregator ? "<p class=\"rx-muted rx-opensrc-note\">" + esc(t("pane.viaAggregator", { name: link.aggregator })) + "</p>" : "") + "</div>";
  }

  function reviewBannerHtml(item) {
    if (!item.quality || item.quality.tier !== "review") return "";
    var reasons = (item.quality.reasons || []).map(function (c) { var k = "q." + c; var v = t(k); return "<li>" + esc(v === k ? c : v) + "</li>"; }).join("");
    return "<div class=\"rx-flagbox rx-reviewbox\" role=\"note\">" + R.icon("warn", 20) + "<div><b>" + esc(t("review.title")) + "</b><span>" + esc(t("review.long")) + "</span><ul>" + reasons + "</ul></div></div>";
  }

  function headerHtml(item) {
    var href = R.safeUrl(item.url);
    var first = item.raw && item.raw.firstSeen;
    return "<header class=\"rx-ph\">" + R.tileFor(item, "lg") +
      "<div class=\"rx-ph-text\">" +
        "<div class=\"rx-ph-kind\">" + esc(R.kindLabel(item.kind)) + (item.src === "product" && item.raw && item.raw.sample ? " <span class=\"badge-personal\">" + esc(t("pane.sample")) + "</span>" : "") + "</div>" +
        "<h2 class=\"rx-ph-title\"><bdi dir=\"auto\" data-tr=\"block\">" + esc(item.title) + "</bdi></h2>" +
        (item.latin ? "<div class=\"rx-ph-latin ltr\">" + esc(item.latin) + "</div>" : "") +
        openSourceHtml(item) +
      "</div></header>" + datesHtml(item) + reviewBannerHtml(item);
  }

  /** Status, score, confidence and coverage side by side, each answering a different question. */
  function matrixHtml(item) {
    var a = item.a || {};
    var s = R.shownScore(a);
    var w = R.confWord(a.confidence);
    var reason = whyText((a.statusReasons || [])[0] || "");
    var score;
    if (a.status === "irrelevant") score = "<div class=\"rx-val rx-val--na\">" + esc(t("score.na")) + "</div><p class=\"rx-cellnote\">" + esc(t("tip.irrelevant")) + "</p>";
    else if (s.value === null) score = "<div class=\"rx-val rx-val--unknown\">" + esc(t("details.unknown")) + "</div>";
    else score = "<div class=\"rx-val" + (s.partial ? " rx-val--partial" : "") + "\"><span class=\"ltr\">" + esc(R.fmtNum(s.value)) + "</span><small class=\"ltr\">/100</small></div>" +
      "<p class=\"rx-cellnote\">" + esc(t(s.partial ? "pane.scorePartial" : "pane.scoreNote")) + "</p>";
    var conf = !isNum(a.confidence)
      ? "<div class=\"rx-val rx-val--unknown\">" + esc(t("details.unknown")) + "</div>"
      : "<div class=\"rx-val\"><span class=\"ltr\">" + esc(Math.round(a.confidence)) + "</span><small>" + esc(t("conf." + w)) + "</small></div><p class=\"rx-cellnote\">" + esc(t("pane.confNote")) + "</p>";
    return "<section class=\"rx-matrix\" aria-label=\"" + esc(t("pane.matrix")) + "\">" +
      "<div class=\"rx-cell\">" + lbl(t("pane.status")) + "<div class=\"rx-val rx-val--chip\">" + statusChip(a) + "</div></div>" +
      "<div class=\"rx-cell\">" + lbl(t("card.score")) + score + "</div>" +
      "<div class=\"rx-cell\">" + lbl(t("card.confidence")) + conf + "</div>" +
      "<div class=\"rx-cell\">" + lbl(t("card.coverage")) + "<div class=\"rx-val\">" + R.coverageHtml(a) + "</div><div class=\"rx-cellsig\">" + R.signatureHtml(a) + "</div></div>" +
    "</section>" +
    // The reason is the server's own sentence (English), so it gets the full width and dir="auto".
    (reason ? "<p class=\"rx-why\"><b>" + esc(t("pane.why")) + "</b> <span dir=\"auto\">" + esc(reason) + "</span></p>" : "");
  }

  function flagBannerHtml(item) {
    if (!(item.flags && item.flags.highScoreLowCoverage)) return "";
    return "<div class=\"rx-flagbox\" role=\"note\">" + R.icon("warn", 20) + "<div><b>" + esc(t("flag.title")) + "</b><span>" + esc(t("flag.long")) + "</span></div></div>";
  }

  // ----------------------------------------------------------- middle blocks --

  function factHtml(label, value) {
    return "<div class=\"rx-fact\"><dt>" + esc(label) + "</dt><dd>" + (value === null || value === "" ? "<span class=\"rx-unknown\">" + esc(t("details.unknown")) + "</span>" : value) + "</dd></div>";
  }

  function whenHtml(iso) {
    var ago = R.timeAgo(iso);
    return ago ? esc(ago) + " <span class=\"rx-muted ltr\">(" + esc(R.day(iso)) + ")</span>" : null;
  }

  function highlightChips(item) {
    return (item.highlights || []).length ? "<div class=\"rx-hls\">" + item.highlights.map(function (h) {
      return "<span class=\"rx-hl\"" + (h.title ? " title=\"" + esc(h.title) + "\"" : "") + ">" + esc(h.label) + " <b class=\"ltr\">" + esc(h.text) + "</b></span>";
    }).join("") + "</div>" : "";
  }

  /** AI & Tech: is it a flash or something people adopt? A chart when there is history, and the plain facts. */
  function techBlock(item, detail) {
    var signals = detail && detail.signals;
    var fams = (item.a.families || []);
    var gated = factOf(signals, "gated");
    var facts = signals
      ? "<dl class=\"rx-facts\">" +
          factHtml(t("fact.lastUpdate"), whenHtml(factOf(signals, "pushedAt") || factOf(signals, "lastModified") || factOf(signals, "publishedAt"))) +
          factHtml(t("fact.license"), factOf(signals, "license") ? "<bdi class=\"ltr\">" + esc(factOf(signals, "license")) + "</bdi>" : (gated ? esc(t("fact.gated")) : null)) +
          factHtml(t("fact.created"), whenHtml(factOf(signals, "createdAt"))) +
          factHtml(t("fact.sources"), fams.length ? "<b class=\"ltr\">" + fams.length + "</b> <span class=\"rx-muted ltr\">" + esc(fams.join(", ")) + "</span>" : "<b>0</b>") +
        "</dl>"
      : "<div class=\"rx-muted\">" + esc(t("details.loading")) + "</div>";
    return "<section class=\"rx-block\"><h3>" + esc(t("tech.growth")) + "</h3>" +
      R.chartLine(item.series, { label: item.series ? R.metricLabel(item.series.metric, item.series.label) : "" }) + facts + highlightChips(item) + "</section>";
  }

  /** What kind of pain it is, from the evidence the scorer recorded (never guessed here). */
  function painPatterns(evidence) {
    var out = [];
    (evidence || []).forEach(function (e) {
      if (e.kind === "unmet-need" && e.class === "fact" && e.provenance && e.provenance.family === "github") out.push(t("biz.pattern.openRequest"));
      else if (e.kind === "unmet-need" && e.class === "fact") out.push(t("biz.pattern.unanswered"));
      else if (e.kind === "unmet-need") out.push(t("biz.pattern.askTool") + (e.quote ? ": “" + e.quote + "”" : ""));
      else if (e.kind === "willingness-to-pay") out.push(t("biz.pattern.pay") + (e.quote ? ": “" + e.quote + "”" : ""));
    });
    return out.filter(function (x, i, l) { return l.indexOf(x) === i; });
  }

  /** The engagement numbers a source reported, labelled; missing ones are simply not listed. */
  function engagementHtml(s) {
    var m = s.metrics || {};
    var parts = Object.keys(m).filter(function (k) { return isNum(m[k]); }).map(function (k) {
      var key = "eng." + k;
      var label = t(key);
      return "<span>" + esc(label === key ? k : label) + " <b class=\"ltr\">" + esc(R.fmtNum(m[k])) + "</b></span>";
    });
    return parts.length ? parts.join("") : "<span class=\"rx-muted\">" + esc(t("biz.noEngagement")) + "</span>";
  }

  /** Business: the problem in the users' own words. Quotes are the source's text, never a rewrite. */
  function businessBlock(item, detail) {
    if (!detail) return "<section class=\"rx-block\"><h3>" + esc(t("biz.quotes")) + "</h3><div class=\"rx-muted\">" + esc(t("details.loading")) + "</div></section>";
    var pains = (detail.signals || []).filter(function (s) { return s.kind === "pain-point"; });
    var fams = pains.map(function (s) { return s.family; }).filter(function (f, i, l) { return l.indexOf(f) === i; });
    var quotes = pains.slice(0, 4).map(function (s) {
      // Only hacker-news puts the author's own text in `text`; the other sources' `text` is a line written by the collector.
      var more = s.family === "hacker-news" && s.text && s.text !== s.title ? "<p class=\"rx-quote-more\" dir=\"auto\" data-tr=\"below\">" + esc(s.text) + "</p>" : "";
      return "<blockquote class=\"rx-quote\"><p dir=\"auto\" data-tr=\"below\">" + esc(s.title) + "</p>" + more +
        "<footer><span class=\"rx-src\">" + familyBadge(s.family) + R.link(s.url, root.RadarLabels.source(s.source)) + "</span><span class=\"rx-muted ltr\">" + esc(R.day(s.observedAt)) + "</span>" +
        "<span class=\"rx-eng\">" + engagementHtml(s) + "</span></footer></blockquote>";
    }).join("");
    var patterns = painPatterns(detail.assessment && detail.assessment.evidence);
    return "<section class=\"rx-block\"><h3>" + esc(t("biz.quotes")) + "</h3>" +
      "<p class=\"rx-muted\">" + esc(t("biz.original")) + "</p>" + (quotes || "<div class=\"rx-muted\">" + esc(t("details.unknown")) + "</div>") +
      "<dl class=\"rx-facts\">" +
        factHtml(t("biz.pattern"), patterns.length ? patterns.map(function (p) { return "<span dir=\"auto\">" + esc(p) + "</span>"; }).join("<br>") : null) +
        factHtml(t("biz.mentions"), "<b class=\"ltr\">" + pains.length + "</b> <span class=\"rx-muted\">" + esc(t("biz.mentionsNote", { n: fams.length })) + "</span>") +
      "</dl></section>";
  }

  /** Trends: the weekly readings, and whether anyone else is talking about the topic. */
  function trendBlock(item, detail) {
    var g = item.raw && item.raw.trend && item.raw.trend.growth;
    var corpus = detail ? ((detail.assessment && detail.assessment.evidence) || []).filter(function (e) { return e.kind === "trend-corpus"; }) : null;
    var cross;
    if (corpus === null) cross = "<div class=\"rx-muted\">" + esc(t("details.loading")) + "</div>";
    else if (!corpus.length) cross = "<span class=\"rx-badge rx-badge--plain\">" + esc(t("trend.single")) + "</span>";
    else cross = corpus.map(function (e) {
      return "<span class=\"rx-capsule\" title=\"" + esc(root.RadarReasons ? root.RadarReasons.claim(e.claim) : e.claim) + "\">" + familyBadge(e.provenance && e.provenance.family) + "<span class=\"ltr\">" + esc(e.provenance && e.provenance.family) + "</span>" +
        "<b class=\"ltr\">" + esc(e.value) + "</b><span class=\"rx-muted ltr\">" + esc(R.day(e.observedAt)) + "</span></span>";
    }).join("");
    return "<section class=\"rx-block\"><h3>" + esc(t("trend.weekly")) + "</h3>" +
      R.chartLine(item.series, { label: t("trend.weeklyLabel"), hint: t("trend.noSeries") }) +
      "<dl class=\"rx-facts\">" +
        factHtml(t("trend.growth"), isNum(g) ? "<b class=\"ltr\">" + (g > 0 ? "+" : "") + Math.round(g * 100) + "%</b> <span class=\"rx-muted\">" + esc(t("trend.growthNote")) + "</span>" : null) +
      "</dl>" +
      "<h4 class=\"rx-h4\">" + esc(t("trend.cross")) + "</h4><div class=\"rx-capsules\">" + cross + "</div></section>";
  }

  /** Products: the sections the old details sheet had, below the same top. Defined in app.js. */
  function productBlock(item) {
    return typeof productSections === "function" ? productSections(item.raw) : "";
  }

  // ----------------------------------------------------------- bottom of the pane --

  function diffTextOf(item) {
    var d = item.diff;
    if (!d) return t("diff.none");
    var since = R.timeAgo(d.since);
    // The signed number sits inside a directional isolate (U+2066 ... U+2069), so a minus sign stays in front of it in right-to-left text.
    var delta = isNum(d.scoreDelta) && d.scoreDelta !== 0 ? " (" + t("diff.scoreMoved", { delta: "\u2066" + (d.scoreDelta > 0 ? "+" : "") + d.scoreDelta + "\u2069" }) + ")" : "";
    if (d.isNew) return t("diff.new", { since: since });
    if (d.evidenceChanged) return t("diff.status", { from: statusName(d.previousStatus), to: statusName(item.a.status) }) + delta;
    return t("diff.same", { since: since }) + delta;
  }

  function diffHtml(item) {
    if (item.src !== "radar") return "";
    return "<section class=\"rx-block rx-block--thin\"><h3>" + esc(t("diff.title")) + "</h3><p dir=\"auto\">" + esc(diffTextOf(item)) + "</p></section>";
  }

  /** Everything the method could not measure, each with the reason. Nothing here was filled in with a default. */
  function unknownsHtml(a, detail) {
    var miss = a.missing || [];
    if (!miss.length) return "";
    var items = miss.map(function (m) {
      return "<li><b>" + esc(typeof dimLabel === "function" ? dimLabel(m.dimension, m) : m.label) + "</b> <span class=\"rx-muted ltr\">(" + Math.round(m.weight * 100) + "%)</span><div class=\"rx-muted\" dir=\"auto\">" + esc(whyText(m.reason)) + "</div></li>";
    }).join("");
    return "<section class=\"rx-block\"><h3>" + esc(t("pane.unknowns")) + "</h3><p class=\"rx-muted\">" + esc(t("pane.unknownsNote")) + "</p><ul class=\"rx-list\">" + items + "</ul></section>";
  }

  /** The dimension table: what each part of the method found, or why it is unknown. Folded by default. */
  function dimsHtml(a) {
    var keys = Object.keys(a.dimensions || {});
    if (!keys.length) return "";
    var rows = keys.map(function (k) {
      var d = a.dimensions[k];
      var known = isNum(d.score);
      var note = known ? d.explanation : d.missingReason;
      return "<div class=\"rx-dim\"><span>" + esc(typeof dimLabel === "function" ? dimLabel(k, d) : d.label) + " <small class=\"ltr rx-muted\">(" + Math.round(d.weight * 100) + "%)</small></span>" +
        (known ? "<b class=\"ltr\">" + esc(d.score) + "/100</b>" : "<span class=\"rx-unknown\">" + esc(t("details.unknown")) + "</span>") +
        (note ? "<div class=\"rx-dimnote rx-muted\" dir=\"auto\">" + esc(whyText(note)) + "</div>" : "") + "</div>";
    }).join("");
    var s = R.signature(a);
    return "<details class=\"rx-fold\"><summary>" + esc(t("pane.dims", { k: s.known, n: s.total })) + "</summary>" +
      "<div class=\"rx-muted\">" + esc(t("details.methodology")) + ": <span class=\"ltr\">" + esc(a.methodology || "—") + "</span></div>" + rows + "</details>";
  }

  /** Every evidence record, observed facts apart from inferences, each with its limitations (detail only). */
  function evidenceHtml(a, detail) {
    var list = detail && detail.assessment && detail.assessment.evidence;
    if (!list) return "<details class=\"rx-fold\"><summary>" + esc(t("details.evidence")) + "</summary><div class=\"rx-muted\">" + esc(t("details.loading")) + "</div></details>";
    var observed = list.filter(function (e) { return e.class === "fact" || e.class === "measurement"; });
    var inferred = list.filter(function (e) { return e.class !== "fact" && e.class !== "measurement"; });
    var group = function (title, items) {
      return "<h4 class=\"rx-h4\">" + esc(title) + " (" + items.length + ")</h4>" + (items.length ? items.map(evidenceItem).join("") : "<div class=\"rx-muted\">" + esc(t("details.noEvidence")) + "</div>");
    };
    return "<details class=\"rx-fold\"><summary>" + esc(t("details.evidence")) + " (" + list.length + ")</summary>" + group(t("details.observed"), observed) + group(t("details.inferred"), inferred) + "</details>";
  }

  function sourcesHtml(item) {
    var list = item.sources || [];
    if (!list.length) return "";
    return "<section class=\"rx-block\"><h3>" + esc(t("details.seenBy")) + "</h3><ul class=\"rx-list rx-sources\">" + list.map(function (s) {
      var when = s.observedAt || s.timestamp;
      return "<li>" + familyBadge(s.family) + R.link(s.url, root.RadarLabels.source(s.source)) + " <span class=\"rx-muted ltr\">(" + esc([s.kind, when ? R.day(when) : "", s.family].filter(Boolean).join(", ")) + ")</span></li>";
    }).join("") + "</ul></section>";
  }

  // ---------------------------------------------------------------- the pane --

  function emptyPaneHtml() {
    return "<div class=\"rx-pane-empty\">" + R.icon("info", 28) + "<b>" + esc(t("pane.pick")) + "</b><p>" + esc(t("pane.pickNote")) + "</p></div>";
  }

  /**
   * The whole reading pane for one item.
   * @param {object} item
   * @param {object|null} detail  the server's detail record (radar items), when it has arrived
   */
  function paneHtml(item, detail) {
    var a = (detail && detail.assessment) || item.a;
    var full = { a: a, flags: item.flags };
    var middle = item.src === "product" ? productBlock(item)
      : item.category === "business" ? businessBlock(item, detail)
      : item.category === "market-trend" ? trendBlock(item, detail)
      : techBlock(item, detail);
    return "<div class=\"rx-pane-inner\" data-status=\"" + esc(a.status || "") + "\">" +
      "<button class=\"rx-back\" data-act=\"back\">" + R.icon("back", 18) + "<span>" + esc(t("pane.back")) + "</span></button>" +
      headerHtml(item) + (R.nutshell ? R.nutshell.html(item) : "") +
      (item.summary && item.src === "radar" ? "<p class=\"rx-ph-sum\" dir=\"auto\" data-tr=\"block\"" + (R.nutshell && R.nutshell.coversSummary(item) ? " hidden" : "") + ">" + esc(root.RadarReasons ? root.RadarReasons.explain(item.summary) : item.summary) + "</p>" : "") +
      matrixHtml({ a: a, flags: item.flags }) + flagBannerHtml(full) +
      middle + diffHtml(item) + unknownsHtml(a, detail) + dimsHtml(a) +
      (item.src === "radar" ? evidenceHtml(a, detail) : "") + (item.src === "radar" ? sourcesHtml(item) : "") +
    "</div>";
  }

  // ------------------------------------------------------- the decision column --

  var STATES = [["watch", "user.watch"], ["emerging", "user.emerging"], ["dismissed", "user.dismissed"]];

  function stateButton(item, st, key, extra) {
    var on = item.user && item.user.state === st;
    return "<button class=\"rx-dbtn rx-dbtn--" + st + (on ? " on" : "") + "\" data-act=\"mark\" data-id=\"" + esc(item.id) + "\" data-state=\"" + st + "\" aria-pressed=\"" + (on ? "true" : "false") + "\" title=\"" + esc(t(key + ".hint")) + "\"" + (extra || "") + ">" +
      R.icon(st, 18) + "<span>" + esc(t(key)) + "</span></button>";
  }

  function historyHtml(item) {
    var raw = item.raw || {};
    var u = item.user || {};
    var rows = [];
    if (raw.firstSeen) rows.push([t("hist.first"), R.day(raw.firstSeen)]);
    if (raw.lastSeen) rows.push([t("hist.last"), R.day(raw.lastSeen)]);
    rows.push([t("hist.mark"), u.state && u.state !== "none" ? t("user." + u.state) + (u.updatedAt ? " · " + R.day(u.updatedAt) : "") : t("hist.noMark")]);
    return "<h4 class=\"rx-h4\">" + esc(t("hist.title")) + "</h4><dl class=\"rx-hist\">" + rows.map(function (r) {
      return "<div><dt>" + esc(r[0]) + "</dt><dd class=\"ltr\">" + esc(r[1]) + "</dd></div>";
    }).join("") + "</dl>";
  }

  /** Radar items: your marks, a note, and the separate, gated "I validated it". */
  function radarDecide(item) {
    var u = item.user || {};
    var verified = u.state === "validated";
    return "<div class=\"rx-decide-inner\"><h3>" + esc(t("user.title")) + "</h3><p class=\"rx-muted\">" + esc(t("decide.note")) + "</p>" +
      "<div class=\"rx-dbtns\">" + STATES.map(function (s) { return stateButton(item, s[0], s[1]); }).join("") + "</div>" +
      "<div class=\"rx-verify\"><h4 class=\"rx-h4\">" + R.icon("lock", 14) + " " + esc(t("decide.verifyTitle")) + "</h4><p class=\"rx-muted\">" + esc(t("user.validatedNote")) + "</p>" +
        (verified ? "" : "<label class=\"rx-check\"><input type=\"checkbox\" id=\"rxVerifyBox\" data-bind=\"verifyGate\" /> <span>" + esc(t("decide.verifyAck")) + "</span></label>") +
        stateButton(item, "validated", "user.validated", verified ? "" : " disabled id=\"rxVerifyBtn\"") + "</div>" +
      "<label class=\"rx-lbl\" for=\"rxNote\">" + esc(t("decide.noteLabel")) + "</label>" +
      "<textarea id=\"rxNote\" class=\"input-box\" maxlength=\"500\" rows=\"4\" dir=\"auto\" placeholder=\"" + esc(t("user.notePlaceholder")) + "\">" + esc(u.note || "") + "</textarea>" +
      "<button class=\"btn-outline rx-savenote\" data-act=\"save-note\" data-id=\"" + esc(item.id) + "\">" + esc(t("decide.saveNote")) + "</button>" +
      historyHtml(item) + "</div>";
  }

  /** Products keep their own marks (want / study / skip) and the two tools they always had. */
  function productDecide(item) {
    var r = item.rating;
    function rbtn(val, icon, key) {
      return "<button class=\"rx-dbtn" + (r === val ? " on" : "") + "\" data-act=\"rate\" data-id=\"" + esc(item.id) + "\" data-rating=\"" + val + "\" aria-pressed=\"" + (r === val ? "true" : "false") + "\"><span aria-hidden=\"true\">" + icon + "</span><span>" + esc(t(key)) + "</span></button>";
    }
    return "<div class=\"rx-decide-inner\"><h3>" + esc(t("user.title")) + "</h3>" +
      "<div class=\"rx-dbtns\">" + rbtn("winner", "🔥", "rating.winner") + rbtn("maybe", "🤔", "rating.maybe") + rbtn("skip", "❌", "rating.skip") + "</div>" +
      "<h4 class=\"rx-h4\">" + esc(t("decide.tools")) + "</h4>" +
      "<div class=\"rx-dbtns\"><button class=\"btn-outline\" data-act=\"profit\" data-id=\"" + esc(item.id) + "\">🧮 " + esc(t("decide.profit")) + "</button>" +
      "<button class=\"btn-primary\" data-act=\"exec\" data-id=\"" + esc(item.id) + "\">🚀 " + esc(t("decide.exec")) + "</button></div></div>";
  }

  function decideHtml(item) {
    return item.src === "product" ? productDecide(item) : radarDecide(item);
  }

  R.paneHtml = paneHtml;
  R.emptyPaneHtml = emptyPaneHtml;
  R.decideHtml = decideHtml;
  R.matrixHtml = matrixHtml;
  R.flagBannerHtml = flagBannerHtml;
  R.diffTextOf = diffTextOf;
  R.familyBadge = familyBadge;
})(typeof window !== "undefined" ? window : this);
