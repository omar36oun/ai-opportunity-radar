/* Radar UI, part 4 of 7: list items, sorting, filtering and the list row.
 *
 * An "item" is what the list and the reading pane work with. Radar rows (AI & Tech, Business, Trends)
 * and products are both turned into the same shape, so one row design serves all four categories:
 *
 *   { src: "radar" | "product", id, category, kind, title, summary, url, a (the assessment), flags,
 *     diff, series, highlights: [{label, text, title?}], sources, user, seenIso, raw }
 *
 * What a row shows, left to right in English (mirrored in Arabic), and why:
 *   - a 4px stripe in the colour of the EVIDENCE level, so a column of rows can be scanned for strength;
 *   - a tile icon for the kind of thing (never a picture: the radar has no honest product photos);
 *   - the title, then status chip, kind, how long ago it was seen and which source families saw it;
 *   - the evidence signature: one small square per dimension of the method, filled when the dimension is
 *     supported and hollow when it is unknown, with "k/n" beside it;
 *   - a tiny history line when two or more days of readings exist, else five faint dots;
 *   - a plain-text warning when the score is high but the evidence is thin (colour is never the only cue);
 *   - on the other side: the score (in the plain text colour, never green or red), a confidence word and
 *     the coverage bar. An unknown value is written "unknown", never 0.
 */
(function (root) {
  "use strict";
  var R = root.RadarUI;
  var esc = R.esc;

  // Lower is stronger. Matches STATUS_RANK on the server.
  var STATUS_RANK = { corroborated: 0, early_signal: 1, no_signal: 2, insufficient_evidence: 3, irrelevant: 4 };

  // Which statuses each filter chip shows. "no_signal" is its own chip: it means the evidence is sufficient
  // and shows nothing rising, which is not the same as having too little evidence.
  var BUCKETS = {
    evidence: ["early_signal", "corroborated"],
    corroborated: ["corroborated"],
    weak: ["insufficient_evidence", "irrelevant"],
    flat: ["no_signal"],
    all: null
  };

  var SAVED = ["watch", "emerging", "validated"];

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function num(v, fallback) { return isNum(v) ? v : fallback; }

  /** Translated kind ("repo" -> "Repository"); an unknown kind is shown as received. */
  function kindLabel(k) {
    var key = "kind." + k;
    var v = t(key);
    return v === key ? String(k) : v;
  }

  /** Translated metric name ("github.repo.stars" -> "GitHub stars"); falls back to the server's English label. */
  function metricLabel(key, fallback) {
    var k = "metric." + key;
    var v = t(k);
    return v === k ? (fallback || key) : v;
  }

  // ------------------------------------------------------------------ items --

  function fromRadar(row) {
    return {
      src: "radar", id: row.id, category: row.category, kind: row.kind, title: row.title || "", summary: row.summary || "", url: row.url || null,
      a: row.assessment || {}, flags: row.flags || {}, diff: row.diff || null, series: row.series || null,
      highlights: (row.highlights || []).map(function (h) { return { label: metricLabel(h.key, h.label), text: R.fmtNum(h.value) }; }),
      sources: row.sources || [], user: row.user || { state: "none", note: "" }, seenIso: row.lastSeen || row.firstSeen || null, raw: row,
      quality: row.quality || null, blurb: row.blurb || null, sourceLink: row.sourceLink || null, reasonFound: row.reasonFound || null
    };
  }

  /** A product, in the same shape. Its net profit is an assumption-based estimate and is labelled that way. */
  function fromProduct(p) {
    var cur = p.mode === "local" ? "₪" : "$";
    var hl = typeof p.netProfitNum === "number" ? [{ label: t("row.net"), text: cur + p.netProfitNum, title: t("row.netHint") }] : [];
    return {
      src: "product", id: p.id, category: "product", kind: "product", title: p.titleAr || p.title || "", latin: p.titleAr ? (p.title || "") : "",
      summary: p.problem || "", url: null, a: p.assessment || {}, flags: p.flags || {}, diff: null, series: null, highlights: hl,
      sources: p.sources || [], user: { state: "none", note: "" }, rating: p.rating || "none", seenIso: p.lastSeen || p.firstSeen || null, raw: p,
      quality: p.quality || null, blurb: p.blurb || null, sourceLink: p.sourceLink || null, reasonFound: null
    };
  }

  /** Which list an item belongs to: the main view unless the quality gate held it back. */
  function tierOf(i) { return i.quality && i.quality.tier === "review" ? "review" : "main"; }

  /** The item's own words about itself, if the source wrote any: never made up here. */
  function blurbHtml(item) {
    if (!item.blurb || !item.blurb.text) return "";
    return "<div class=\"rx-blurb\" dir=\"auto\">" + esc(item.blurb.text) + "</div>";
  }

  /** Why the radar surfaced it, as one short line built from what was measured. */
  function foundHtml(item) {
    var r = item.reasonFound;
    if (!r) return "";
    var parts = [t(r.families > 1 ? "found.many" : "found.one", { n: r.families })];
    (r.measured || []).forEach(function (m) { parts.push(esc(m)); });
    return "<div class=\"rx-found\">" + R.icon("spark", 12) + " <span>" + parts.join(" · ") + "</span></div>";
  }

  /** In the review list, say why the item is there. */
  function reviewHtml(item) {
    if (tierOf(item) !== "review") return "";
    var reasons = (item.quality.reasons || []).map(function (c) { var k = "q." + c; var v = t(k); return v === k ? c : v; });
    return "<div class=\"rx-review\">" + R.icon("warn", 12) + " <span>" + esc(reasons.join(" · ")) + "</span></div>";
  }

  /** The score a row shows: the real one, else the partial one (flagged as partial), else nothing. */
  function shownScore(a) {
    if (isNum(a.score)) return { value: a.score, partial: false };
    if (isNum(a.partialScore)) return { value: a.partialScore, partial: true };
    return { value: null, partial: false };
  }

  function isSaved(item) { return SAVED.indexOf(item.user && item.user.state) !== -1; }

  // ----------------------------------------------------------- sort and filter --

  function rank(i) { var r = STATUS_RANK[i.a.status]; return r === undefined ? 9 : r; }
  function cov(i) { return num(i.a.coverage, -1); }
  function sc(i) { var s = shownScore(i.a); return s.value === null ? -1 : s.value; }
  function seen(i) { var ms = Date.parse(i.seenIso); return isFinite(ms) ? ms : 0; }
  function flagged(i) { return i.flags && i.flags.highScoreLowCoverage ? 1 : 0; }
  function changeKey(i) { return !i.diff ? -1 : i.diff.isNew ? 3 : i.diff.evidenceChanged ? 2 : i.diff.changed ? 1 : 0; }
  function byId(a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; }

  var SORTS = {
    // Default. The strength and breadth of the evidence first, the score last: a high score never
    // lifts an item above one that is better supported.
    honesty: function (a, b) { return rank(a) - rank(b) || cov(b) - cov(a) || sc(b) - sc(a) || byId(a, b); },
    // The server's ranking: score discounted by confidence.
    strength: function (a, b) { return num(b.a.rankScore, -1) - num(a.a.rankScore, -1) || sc(b) - sc(a) || byId(a, b); },
    // Exaggeration first: high scores on thin evidence.
    suspicious: function (a, b) { return flagged(b) - flagged(a) || sc(b) - sc(a) || byId(a, b); },
    changed: function (a, b) { return changeKey(b) - changeKey(a) || seen(b) - seen(a) || byId(a, b); },
    newest: function (a, b) { return seen(b) - seen(a) || byId(a, b); }
  };

  /** A sorted copy. Ties break on id so the order never jumps between renders. */
  function sortItems(items, mode) {
    return items.slice().sort(SORTS[mode] || SORTS.honesty);
  }

  // The strip's counters and these filters use the same definitions.
  var FOCUS = {
    "new": function (i) { return Boolean(i.diff && i.diff.isNew); },
    upgraded: function (i) { return Boolean(i.diff && i.diff.direction === "up"); },
    downgraded: function (i) { return Boolean(i.diff && i.diff.direction === "down"); },
    suspicious: function (i) { return flagged(i) === 1; },
    watched: function (i) { return isSaved(i) && Boolean(i.diff && i.diff.changed); }
  };

  function hay(i) {
    if (i.hay === undefined) i.hay = (i.title + " " + (i.latin || "") + " " + i.summary + " " + ((i.raw && i.raw.tags) || []).join(" ")).toLowerCase();
    return i.hay;
  }

  /**
   * @param {object[]} items
   * @param {{bucket?:string, q?:string, minCov?:number, focus?:string}} f
   */
  function filterItems(items, f) {
    var q = String(f.q || "").trim().toLowerCase();
    var allowed = f.bucket ? BUCKETS[f.bucket] : null;
    return items.filter(function (i) {
      if (allowed && allowed.indexOf(i.a.status) === -1) return false;
      if (f.minCov > 0 && !(isNum(i.a.coverage) && i.a.coverage >= f.minCov)) return false;
      if (q && hay(i).indexOf(q) === -1) return false;
      if (f.focus && FOCUS[f.focus] && !FOCUS[f.focus](i)) return false;
      if (f.tier && tierOf(i) !== f.tier) return false;
      return true;
    });
  }

  function bucketCount(items, key) {
    var allowed = BUCKETS[key];
    return allowed ? items.filter(function (i) { return allowed.indexOf(i.a.status) !== -1; }).length : items.length;
  }

  // ----------------------------------------------------------- evidence signature --

  /** One cell per dimension of the method: supported (a score exists) or unknown. */
  function signature(a) {
    var dims = a.dimensions || {};
    var cells = Object.keys(dims).map(function (k) {
      var d = dims[k] || {};
      return { key: k, label: typeof dimLabel === "function" ? dimLabel(k, d) : (d.label || k), known: isNum(d.score) };
    });
    return { cells: cells, known: cells.filter(function (c) { return c.known; }).length, total: cells.length };
  }

  function signatureHtml(a) {
    var s = signature(a);
    if (!s.total) return "";
    var tip = s.cells.map(function (c) { return c.label + ": " + t(c.known ? "sig.known" : "sig.unknown"); }).join("\n");
    return "<span class=\"rx-sig\" title=\"" + esc(tip) + "\" aria-label=\"" + esc(t("sig.label", { k: s.known, n: s.total })) + "\">" +
      s.cells.map(function (c) { return "<i class=\"" + (c.known ? "on" : "off") + "\"></i>"; }).join("") +
      "<b class=\"ltr\">" + s.known + "/" + s.total + "</b></span>";
  }

  function coverageHtml(a) {
    if (!isNum(a.coverage)) return "<span class=\"rx-unknown\">" + esc(t("details.unknown")) + "</span>";
    var pct = Math.max(0, Math.min(100, Math.round(a.coverage * 100)));
    return "<span class=\"rx-cov\" title=\"" + esc(t("tip.coverage")) + "\"><i style=\"inline-size:" + pct + "%\"></i></span><b class=\"ltr\">" + pct + "%</b>";
  }

  /** The score block. Never prints 0 for something unknown; a partial score is faded and says so. */
  function scoreHtml(item) {
    var a = item.a;
    if (a.status === "irrelevant") return "<div class=\"rx-score rx-score--na\" title=\"" + esc(t("tip.irrelevant")) + "\">" + esc(t("score.na")) + "</div>";
    var s = shownScore(a);
    if (s.value === null) return "<div class=\"rx-score rx-score--unknown\">" + esc(t("details.unknown")) + "</div>";
    return "<div class=\"rx-score" + (s.partial ? " rx-score--partial" : "") + "\" title=\"" + esc(t(s.partial ? "tip.partial" : "tip.score")) + "\"><span class=\"ltr\">" + esc(R.fmtNum(s.value)) + "</span>" +
      (s.partial ? "<small>" + esc(t("card.partial")) + "</small>" : "") + "</div>";
  }

  function confHtml(a) {
    var w = R.confWord(a.confidence);
    if (!w) return "";
    return "<div class=\"rx-conf\" title=\"" + esc(t("tip.confidence")) + "\">" + esc(t("conf." + w)) + " <b class=\"ltr\">" + esc(Math.round(a.confidence)) + "</b></div>";
  }

  /** The small badge for what changed since the last update, and the user's own mark. */
  function badgesHtml(item) {
    var out = "";
    var d = item.diff;
    if (d && d.isNew) out += "<span class=\"rx-badge rx-badge--new\">" + esc(t("badge.new")) + "</span>";
    else if (d && d.direction === "up") out += "<span class=\"rx-badge rx-badge--up\">" + esc(t("badge.up")) + "</span>";
    else if (d && d.direction === "down") out += "<span class=\"rx-badge rx-badge--down\">" + esc(t("badge.down")) + "</span>";
    var st = item.user && item.user.state;
    if (st && st !== "none") out += "<span class=\"rx-mark rx-mark--" + esc(st) + "\" title=\"" + esc(t("user." + st)) + "\">" + R.icon(st, 13) + "</span>";
    if (item.src === "product" && item.rating && item.rating !== "none") {
      out += "<span class=\"rx-mark\" title=\"" + esc(t("rating." + item.rating)) + "\">" + { winner: "🔥", maybe: "🤔", skip: "❌" }[item.rating] + "</span>";
    }
    return out;
  }

  /** "github +1": the first source family and how many more saw it. Only families that were counted. */
  function familiesHtml(a) {
    var f = a.families || [];
    if (!f.length) return "";
    return "<span class=\"rx-fam ltr\" title=\"" + esc(f.join(", ")) + "\">" + esc(f[0]) + (f.length > 1 ? "<b>+" + (f.length - 1) + "</b>" : "") + "</span>";
  }

  /**
   * What stands where a picture would be. A product with a VERIFIED image shows it; everything else shows
   * the icon of its kind. There is no logo, no generated avatar and no stock picture: nothing that could be
   * mistaken for the thing itself.
   */
  function tileFor(item, size) {
    if (item.src === "product" && typeof isVerifiedSafeImageUrl === "function" && item.raw && isVerifiedSafeImageUrl(item.raw)) {
      return "<span class=\"rx-tile rx-tile--img" + (size === "lg" ? " rx-tile--lg" : "") + "\"><img src=\"" + esc(item.raw.imageUrl) + "\" alt=\"\" loading=\"lazy\" referrerpolicy=\"no-referrer\" /></span>";
    }
    return R.tile(item.kind, size);
  }

  // ------------------------------------------------------------------- the row --

  /**
   * One list row. Selecting it is handled by the delegated click listener through data-act / data-id.
   * @param {object} item
   * @param {string|null} selectedId
   */
  function rowHtml(item, selectedId) {
    var a = item.a || {};
    var warn = item.flags && item.flags.highScoreLowCoverage;
    var ago = R.timeAgo(item.seenIso);
    var hl = item.highlights && item.highlights[0];
    return "<div class=\"rx-row\" role=\"button\" tabindex=\"0\" data-act=\"select\" data-id=\"" + esc(item.id) + "\" data-status=\"" + esc(a.status || "unknown") + "\"" +
        (warn ? " data-flag=\"1\"" : "") + (item.id === selectedId ? " aria-current=\"true\"" : "") + ">" +
      "<span class=\"rx-stripe\" aria-hidden=\"true\"></span>" +
      tileFor(item) +
      "<div class=\"rx-main\">" +
        "<div class=\"rx-title\" dir=\"auto\" data-tr=\"row\">" + esc(item.title) + "</div>" +
        blurbHtml(item) + foundHtml(item) + reviewHtml(item) +
        "<div class=\"rx-meta\">" + statusChip(a) + badgesHtml(item) +
          "<span class=\"rx-kind\">" + esc(kindLabel(item.kind)) + "</span>" +
          (ago ? "<span class=\"rx-ago\">" + esc(ago) + "</span>" : "") + familiesHtml(a) + "</div>" +
        "<div class=\"rx-sub\">" + signatureHtml(a) + R.chartSpark(item.series) +
          (hl ? "<span class=\"rx-hl\"" + (hl.title ? " title=\"" + esc(hl.title) + "\"" : "") + ">" + esc(hl.label) + " <b class=\"ltr\">" + esc(hl.text) + "</b></span>" : "") + "</div>" +
        (warn ? "<div class=\"rx-warn\">" + R.icon("warn", 14) + "<span>" + esc(t("flag.short")) + "</span></div>" : "") +
      "</div>" +
      "<div class=\"rx-side\">" + scoreHtml(item) + confHtml(a) + "<div class=\"rx-covrow\">" + coverageHtml(a) + "</div></div>" +
    "</div>";
  }

  R.STATUS_RANK = STATUS_RANK;
  R.BUCKETS = BUCKETS;
  R.kindLabel = kindLabel;
  R.metricLabel = metricLabel;
  R.fromRadar = fromRadar;
  R.fromProduct = fromProduct;
  R.shownScore = shownScore;
  R.isSaved = isSaved;
  R.sortItems = sortItems;
  R.filterItems = filterItems;
  R.bucketCount = bucketCount;
  R.signature = signature;
  R.signatureHtml = signatureHtml;
  R.coverageHtml = coverageHtml;
  R.scoreHtml = scoreHtml;
  R.confHtml = confHtml;
  R.rowHtml = rowHtml;
  R.tierOf = tierOf;
  R.tileFor = tileFor;
})(typeof window !== "undefined" ? window : this);
