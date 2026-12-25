/* Radar UI, part 2 of 7: local icons.
 *
 * Every icon is a small inline SVG drawn here, so the screen needs no image files, no icon font and no
 * request to anyone. They stand in for the product photos the radar cannot honestly have:
 *   - a "tile" icon says WHAT KIND of thing a row is (repository, model, package, launch, discussion,
 *     problem, topic, demo app, product). After a day of use the shape alone tells the kind;
 *   - UI icons (warning, back, sun, moon, ...) are for buttons and notices.
 * Icons are drawn with currentColor, so the surrounding text colour decides their colour. They never
 * carry evidence colour: only the status stripe and chips do.
 *
 * Use:  RadarUI.icon("repo", 18)   ->  "<svg ...>...</svg>"  (a string, safe to put in innerHTML)
 *       RadarUI.tile("repo")       ->  the rounded tile with the icon inside
 */
(function (root) {
  "use strict";
  var R = root.RadarUI;

  // 24x24 grid, 1.7 stroke. Each value is the inside of the <svg>.
  var PATHS = {
    // --- what a row is
    repo: "<circle cx=\"6\" cy=\"5.5\" r=\"2.2\"/><circle cx=\"6\" cy=\"18.5\" r=\"2.2\"/><circle cx=\"18\" cy=\"9\" r=\"2.2\"/><path d=\"M6 7.7v8.6M18 11.2c0 4-8 3.2-12 5.6\"/>",
    model: "<rect x=\"6\" y=\"6\" width=\"12\" height=\"12\" rx=\"2\"/><path d=\"M9 2.5V6M15 2.5V6M9 18v3.5M15 18v3.5M2.5 9H6M2.5 15H6M18 9h3.5M18 15h3.5\"/><path d=\"M10 10h4v4h-4z\"/>",
    space: "<rect x=\"3\" y=\"4.5\" width=\"18\" height=\"15\" rx=\"2\"/><path d=\"M3 9h18M6.5 6.8h.01M9.5 6.8h.01\"/>",
    package: "<path d=\"M21 8 12 3 3 8l9 5 9-5z\"/><path d=\"M3 8v8l9 5 9-5V8M12 13v8\"/>",
    launch: "<path d=\"M12 3c3.2 2.2 5 5.2 5 9l-2 3.2H9L7 12c0-3.8 1.8-6.8 5-9z\"/><circle cx=\"12\" cy=\"10\" r=\"1.7\"/><path d=\"M9 15.5 7.2 19.5M15 15.5l1.8 4\"/>",
    story: "<path d=\"M4 5h16v11H9.5L4 20.2V5z\"/><path d=\"M8 9h8M8 12.2h5\"/>",
    "pain-point": "<path d=\"M4 5h16v11H9.5L4 20.2V5z\"/><path d=\"M12 8.4v3.4M12 13.9v.1\"/>",
    "topic-series": "<path d=\"M3 17.5 8.5 12l4 3.2L21 6.5\"/><path d=\"M15 6.5h6v6\"/>",
    product: "<path d=\"M3 12.5V4h8.5L21 13.5 13.5 21 3 12.5z\"/><circle cx=\"7.6\" cy=\"8.6\" r=\"1.4\"/>",
    other: "<circle cx=\"12\" cy=\"12\" r=\"8.2\"/><circle cx=\"12\" cy=\"12\" r=\"2.2\"/>",

    // --- the user's own marks
    watch: "<path d=\"M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7S2 12 2 12z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>",
    emerging: "<path d=\"M12 21v-9\"/><path d=\"M12 12.5c0-4.2-3-6.5-7.5-6.5 0 4.2 3 6.5 7.5 6.5zM12 14.5c0-3.2 2.2-5.2 6.5-5.2 0 3.2-2.2 5.2-6.5 5.2z\"/>",
    validated: "<path d=\"M5 12.5l4.8 4.8L19.2 7\"/>",
    dismissed: "<path d=\"M6 6l12 12M18 6 6 18\"/>",

    // --- bottom navigation
    "nav-radar": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><circle cx=\"12\" cy=\"12\" r=\"4.5\"/><path d=\"M12 12 18.4 5.6M12 12h.01\"/>",
    "nav-saved": "<path d=\"M6.5 3.5h11v17L12 16.6 6.5 20.5v-17z\"/>",
    "nav-profit": "<rect x=\"5\" y=\"3\" width=\"14\" height=\"18\" rx=\"2\"/><path d=\"M8.5 7.5h7M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16h.01M12 16h.01M15.5 16h.01\"/>",
    "nav-settings": "<path d=\"M4 7h9M17 7h3M4 17h3M11 17h9\"/><circle cx=\"15\" cy=\"7\" r=\"2\"/><circle cx=\"9\" cy=\"17\" r=\"2\"/>",

    // --- interface
    warn: "<path d=\"M12 3.8 21.5 20h-19L12 3.8z\"/><path d=\"M12 10v4.2M12 17v.1\"/>",
    info: "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 11v5M12 8v.1\"/>",
    back: "<path d=\"M9 5l7 7-7 7\"/>",
    chevron: "<path d=\"M6 9l6 6 6-6\"/>",
    external: "<path d=\"M14 4h6v6M20 4l-9 9M18 14v5H5V6h5\"/>",
    refresh: "<path d=\"M20 11a8 8 0 1 0-2.3 5.7M20 4.5V11h-6.5\"/>",
    sun: "<circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6\"/>",
    moon: "<path d=\"M20 14.2A8.2 8.2 0 0 1 9.8 4 8.2 8.2 0 1 0 20 14.2z\"/>",
    filter: "<path d=\"M3 5h18l-7 8.5V20l-4-2v-4.5L3 5z\"/>",
    lock: "<rect x=\"5\" y=\"10.5\" width=\"14\" height=\"10\" rx=\"2\"/><path d=\"M8 10.5V8a4 4 0 0 1 8 0v2.5\"/>",
    spark: "<path d=\"M11 3l1.9 5.1L18 10l-5.1 1.9L11 17l-1.9-5.1L4 10l5.1-1.9L11 3z\"/><path d=\"M19 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8z\"/>",
    quote: "<path d=\"M9.5 7H6a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h2.5c0 2-1 3.2-3 3.5M19 7h-3.5a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1H18c0 2-1 3.2-3 3.5\"/>"
  };

  // Icons that point somewhere must mirror with the text direction (back arrow, chevrons).
  var DIRECTIONAL = { back: true };

  /**
   * An inline SVG icon. Unknown names fall back to a neutral radar-like mark, never to an empty box.
   * @param {string} name  a key of PATHS
   * @param {number} [size] pixel size, default 18
   */
  function icon(name, size) {
    var body = PATHS[name] || PATHS.other;
    var px = Number(size) > 0 ? Math.round(Number(size)) : 18;
    return "<svg class=\"rx-icon" + (DIRECTIONAL[name] ? " rx-icon-dir" : "") + "\" width=\"" + px + "\" height=\"" + px + "\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\">" + body + "</svg>";
  }

  /** The entity kinds that have a tile icon of their own. */
  function tileName(kind) {
    return kind && PATHS[kind] && ["repo", "model", "space", "package", "launch", "story", "pain-point", "topic-series", "product"].indexOf(kind) !== -1 ? kind : "other";
  }

  /** The rounded tile that stands where a product photo would be. */
  function tile(kind, size) {
    var big = size === "lg";
    return "<span class=\"rx-tile" + (big ? " rx-tile--lg" : "") + "\" aria-hidden=\"true\">" + icon(tileName(kind), big ? 26 : 20) + "</span>";
  }

  R.icon = icon;
  R.tile = tile;
  R.iconNames = Object.keys(PATHS);
})(typeof window !== "undefined" ? window : this);
