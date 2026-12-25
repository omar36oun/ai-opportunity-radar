/* Radar UI, part 3 of 7: honest charts.
 *
 * Two small SVG charts, drawn by hand with no library:
 *   RadarUI.chartLine(series, opts)   the detail chart: line, readings as dots, optional reference line, numbers
 *   RadarUI.chartSpark(series, opts)  the tiny version for a list row
 * Both take the `series` the server sends: { metric, label, points: [{ date, value }], baseline? }.
 *
 * The rules that make them honest (a test enforces each one):
 *   1. Fewer than two real readings draws NO line. A dashed box says the data is not enough, and (for
 *      the detail chart) why. A single point is not a trend.
 *   2. A missing reading breaks the line (a new "M", never an "L"): nothing is interpolated or filled with 0.
 *   3. The reference line (the usual level, for a tracked topic) is drawn only when it is a finite number
 *      above zero. A baseline of 0 or unknown is simply absent, never a line along the floor.
 *   4. Time runs left to right in every language: the chart box is dir="ltr", and the SVG is never
 *      mirrored (a mirrored growth curve would read backwards). Dates are placed by their real spacing
 *      when they all parse, so a gap of three days looks like a gap of three days.
 *   5. The line is one neutral colour. A rising line is not "good" and a falling one not "bad": the chart
 *      shows what was measured and the colour of evidence stays in the chips and stripes.
 *   6. The numbers are printed (lowest, highest, first and last date) and a table of every reading is one
 *      click away, so the picture is never the only way to read the data.
 *
 * Every string that came from the server goes through esc(). Hovering (or tabbing to) a point shows its
 * date and value through the browser's own tooltip, and a faint vertical guide.
 */
(function (root) {
  "use strict";
  var R = root.RadarUI;
  var esc = R.esc;

  var W = 480;                 // viewBox size of the detail chart
  var H = 132;
  var PAD = { top: 12, right: 12, bottom: 12, left: 12 };

  function isNum(v) { return typeof v === "number" && isFinite(v); }

  /** The readings that are real numbers, with a numeric time when every date parses. */
  function readings(series) {
    var pts = series && Array.isArray(series.points) ? series.points : [];
    var valid = [];
    pts.forEach(function (p, i) {
      if (p && isNum(p.value)) valid.push({ i: i, date: p.date || null, value: p.value, ms: p.date ? Date.parse(p.date) : NaN });
    });
    return { all: pts, valid: valid, timed: valid.length > 0 && valid.every(function (p) { return isFinite(p.ms); }) };
  }

  /** Vertical range: the readings plus the reference line when it is real, padded; a flat series gets room. */
  function yRange(valid, baseline) {
    var vals = valid.map(function (p) { return p.value; });
    if (isNum(baseline) && baseline > 0) vals.push(baseline);
    var min = Math.min.apply(null, vals);
    var max = Math.max.apply(null, vals);
    if (min === max) { var room = Math.abs(min) * 0.1 || 1; min -= room; max += room; }
    var pad = (max - min) * 0.08;
    return { min: min - pad, max: max + pad, rawMin: Math.min.apply(null, valid.map(function (p) { return p.value; })), rawMax: Math.max.apply(null, valid.map(function (p) { return p.value; })) };
  }

  /** x and y mappers for a chart of the given size. */
  function scales(rd, range, w, h, pad) {
    var iw = w - pad.left - pad.right;
    var ih = h - pad.top - pad.bottom;
    var t0 = rd.timed ? rd.valid[0].ms : 0;
    var t1 = rd.timed ? rd.valid[rd.valid.length - 1].ms : 0;
    var n = rd.all.length;
    function x(p) {
      var f = rd.timed ? (t1 === t0 ? 0.5 : (p.ms - t0) / (t1 - t0)) : (n <= 1 ? 0.5 : p.i / (n - 1));
      return pad.left + f * iw;
    }
    function y(v) { return pad.top + (1 - (v - range.min) / (range.max - range.min)) * ih; }
    return { x: x, y: y, iw: iw, ih: ih };
  }

  /**
   * The path of the line. A missing reading starts a new sub-path (M) instead of joining across the gap.
   * Exposed for tests.
   */
  function pathOf(rd, sc) {
    var d = "";
    var open = false;
    rd.all.forEach(function (raw, i) {
      var p = rd.valid.filter(function (v) { return v.i === i; })[0];
      if (!p) { open = false; return; }
      d += (open ? " L " : (d ? " M " : "M ")) + sc.x(p).toFixed(1) + " " + sc.y(p.value).toFixed(1);
      open = true;
    });
    return d;
  }

  function emptyBox(text, hint, cls) {
    return "<figure class=\"rx-chart rx-chart--empty" + (cls ? " " + cls : "") + "\" dir=\"auto\" role=\"img\" aria-label=\"" + esc(text) + "\">" +
      "<div class=\"rx-chart-none\">" + R.icon("info", 16) + "<span>" + esc(text) + "</span></div>" +
      (hint ? "<figcaption class=\"rx-chart-hint\">" + esc(hint) + "</figcaption>" : "") + "</figure>";
  }

  /**
   * The detail chart.
   * @param {object|null} series
   * @param {{label?:string, hint?:string, unit?:string}} [opts]
   * @returns {string} HTML
   */
  function chartLine(series, opts) {
    var o = opts || {};
    var rd = readings(series);
    var label = o.label || (series && series.label) || "";
    if (rd.valid.length < 2) return emptyBox(t("chart.notEnough"), o.hint === undefined ? t("chart.needsTwoDays") : o.hint);

    var baseline = series && isNum(series.baseline) && series.baseline > 0 ? series.baseline : null;
    var range = yRange(rd.valid, baseline);
    var sc = scales(rd, range, W, H, PAD);
    var first = rd.valid[0];
    var last = rd.valid[rd.valid.length - 1];

    var grid = [range.rawMin, range.rawMax].map(function (v) {
      var gy = sc.y(v).toFixed(1);
      return "<line class=\"rx-grid\" x1=\"" + PAD.left + "\" x2=\"" + (W - PAD.right) + "\" y1=\"" + gy + "\" y2=\"" + gy + "\" vector-effect=\"non-scaling-stroke\"/>";
    }).join("");
    var base = baseline === null ? "" :
      "<line class=\"rx-baseline\" x1=\"" + PAD.left + "\" x2=\"" + (W - PAD.right) + "\" y1=\"" + sc.y(baseline).toFixed(1) + "\" y2=\"" + sc.y(baseline).toFixed(1) + "\" vector-effect=\"non-scaling-stroke\"/>";
    var showDots = rd.valid.length <= 16;
    var step = rd.valid.length > 1 ? sc.iw / (rd.valid.length - 1) : sc.iw;
    var marks = rd.valid.map(function (p, k) {
      var px = sc.x(p).toFixed(1);
      var py = sc.y(p.value).toFixed(1);
      var isLast = p === last;
      return "<g class=\"rx-pt\" tabindex=\"0\"><title>" + esc((p.date ? p.date + ": " : "") + R.fmtNum(p.value)) + "</title>" +
        "<rect class=\"rx-hit\" x=\"" + (sc.x(p) - step / 2).toFixed(1) + "\" y=\"0\" width=\"" + step.toFixed(1) + "\" height=\"" + H + "\"/>" +
        "<line class=\"rx-cross\" x1=\"" + px + "\" x2=\"" + px + "\" y1=\"" + PAD.top + "\" y2=\"" + (H - PAD.bottom) + "\" vector-effect=\"non-scaling-stroke\"/>" +
        (showDots || isLast ? "<circle class=\"rx-dot\" cx=\"" + px + "\" cy=\"" + py + "\" r=\"" + (isLast ? 3.4 : 2.6) + "\"/>" : "") + "</g>";
    }).join("");

    var rows = rd.all.map(function (p) {
      return "<tr><td class=\"ltr\">" + esc(p && p.date ? p.date : "—") + "</td><td class=\"ltr\">" + (p && isNum(p.value) ? esc(R.fmtNum(p.value)) : "<span class=\"rx-unknown\">" + esc(t("details.unknown")) + "</span>") + "</td></tr>";
    }).join("");

    return "<figure class=\"rx-chart\" dir=\"ltr\">" +
      "<div class=\"rx-chart-head\"><b dir=\"auto\">" + esc(label) + "</b>" +
        "<span class=\"rx-chart-range\" dir=\"auto\">" + esc(t("chart.low")) + " <bdi>" + esc(R.fmtNum(range.rawMin)) + "</bdi> · " + esc(t("chart.high")) + " <bdi>" + esc(R.fmtNum(range.rawMax)) + "</bdi></span></div>" +
      "<svg class=\"rx-chart-svg\" viewBox=\"0 0 " + W + " " + H + "\" role=\"img\" aria-label=\"" + esc(label + ": " + R.fmtNum(first.value) + " → " + R.fmtNum(last.value)) + "\">" +
        grid + base +
        "<path class=\"rx-line\" d=\"" + pathOf(rd, sc) + "\" fill=\"none\" vector-effect=\"non-scaling-stroke\"/>" + marks + "</svg>" +
      "<div class=\"rx-chart-foot\"><bdi>" + esc(first.date || "") + "</bdi><bdi>" + esc(last.date || "") + "</bdi></div>" +
      (baseline === null ? "" : "<div class=\"rx-chart-key\" dir=\"auto\"><i class=\"rx-key-line\"></i>" + esc(t("chart.baseline")) + " <bdi>" + esc(R.fmtNum(baseline)) + "</bdi></div>") +
      "<details class=\"rx-chart-data\"><summary dir=\"auto\">" + esc(t("chart.showData")) + "</summary>" +
        "<table><thead><tr><th>" + esc(t("chart.date")) + "</th><th>" + esc(label || t("chart.value")) + "</th></tr></thead><tbody>" + rows + "</tbody></table></details>" +
      "</figure>";
  }

  /**
   * The tiny chart for a list row: just the line and its last reading. With fewer than two readings it is
   * five faint dots, which reads as "nothing to draw yet" and cannot be mistaken for a flat line.
   * @param {object|null} series
   * @returns {string} HTML
   */
  function chartSpark(series) {
    var rd = readings(series);
    if (rd.valid.length < 2) {
      return "<span class=\"rx-spark rx-spark--none\" title=\"" + esc(t("chart.notEnough")) + "\" aria-label=\"" + esc(t("chart.notEnough")) + "\"><i></i><i></i><i></i><i></i><i></i></span>";
    }
    var w = 72;
    var h = 24;
    var pad = { top: 4, right: 4, bottom: 4, left: 4 };
    var sc = scales(rd, yRange(rd.valid, null), w, h, pad);
    var last = rd.valid[rd.valid.length - 1];
    var first = rd.valid[0];
    // The server sends an English label; the dictionary has the display name for every metric it can send.
    var name = typeof R.metricLabel === "function" ? R.metricLabel(series.metric, series.label) : series.label;
    var tip = (name ? name + ": " : "") + R.fmtNum(first.value) + " → " + R.fmtNum(last.value);
    return "<span class=\"rx-spark\" dir=\"ltr\" title=\"" + esc(tip) + "\">" +
      "<svg viewBox=\"0 0 " + w + " " + h + "\" width=\"" + w + "\" height=\"" + h + "\" aria-hidden=\"true\" focusable=\"false\">" +
      "<path class=\"rx-line\" d=\"" + pathOf(rd, sc) + "\" fill=\"none\" vector-effect=\"non-scaling-stroke\"/>" +
      "<circle class=\"rx-dot\" cx=\"" + sc.x(last).toFixed(1) + "\" cy=\"" + sc.y(last.value).toFixed(1) + "\" r=\"2.2\"/></svg></span>";
  }

  R.chartLine = chartLine;
  R.chartSpark = chartSpark;
  R.chartPath = function (series) {
    var rd = readings(series);
    return rd.valid.length < 2 ? "" : pathOf(rd, scales(rd, yRange(rd.valid, null), W, H, PAD));
  };
})(typeof window !== "undefined" ? window : this);
