/* Radar UI, part 3 of 3: the Settings section for the radar.
 *
 * What can be changed here, all validated again on the server:
 *   - refresh on start: collect as soon as the program starts;
 *   - which radar sources run (a switched-off source makes no request at all);
 *   - the Wikipedia topics tracked on the Trends tab (English and Arabic articles);
 *   - exports of what the radar holds.
 * API keys are NOT entered here. They are optional, free, and set as environment variables
 * (see docs/DATA_SOURCES.md), so a key can never end up in the browser or in the database.
 */
(function (root) {
  "use strict";
  var R = root.RadarUI;
  var esc = R.esc;
  var draft = null;   // { trendTopics, disabledCollectors, refreshOnStart } being edited
  var meta = null;    // { collectors: described radar sources, maxTopics, languages }

  function topicRow(tp, i) {
    return "<span class=\"topic\"><bdi dir=\"auto\">" + esc(tp.title) + "</bdi> <small class=\"ltr\">" + esc(tp.lang) + "</small>" +
      "<button class=\"x\" aria-label=\"" + esc(t("rs.remove")) + "\" onclick=\"RadarUI.removeTopic(" + i + ")\">✕</button></span>";
  }

  function sourceRow(c) {
    var off = draft.disabledCollectors.indexOf(c.id) !== -1;
    var terms = c.license && R.safeUrl(c.license.termsUrl) ? " · " + R.link(c.license.termsUrl, t("settings.terms")) : "";
    var key = c.optionalKeyEnv ? " · " + esc(t("rs.optionalKey")) + " <span class=\"ltr\">" + esc(c.optionalKeyEnv) + "</span>: " + esc(t(c.keyConfigured ? "rs.keySet" : "rs.keyNotSet")) : "";
    return "<label class=\"src-toggle\"><input type=\"checkbox\" " + (off ? "" : "checked") + " onchange=\"RadarUI.toggleSource('" + esc(c.id) + "', this.checked)\" /> " +
      "<b title=\"" + esc(c.sourceLabel) + "\">" + esc(root.RadarLabels.source(c.sourceLabel)) + "</b> " + (c.personalUseOnly ? "<span class=\"badge-personal\">" + esc(t("settings.personalOnly")) + "</span>" : "") +
      "<div class=\"ev-meta\"><span class=\"ltr\">" + esc(c.id) + "</span> · " + esc(t("settings.family")) + ": <span class=\"ltr\">" + esc(c.family) + "</span> · " +
      esc(t("settings.commercial")) + ": " + esc(root.RadarLabels.commercial(c.license && c.license.commercialUse)) + key + terms + "</div></label>";
  }

  function render() {
    var box = R.el("radarSettings");
    if (!box || !draft || !meta) return;
    var langs = (meta.languages || ["en", "ar"]).map(function (l) { return "<option value=\"" + esc(l) + "\">" + esc(l) + "</option>"; }).join("");
    box.innerHTML =
      "<h3 style=\"margin:0 0 6px 0\">📡 " + esc(t("rs.title")) + "</h3>" +
      "<label class=\"src-toggle\"><input type=\"checkbox\" id=\"rsRefreshOnStart\" " + (draft.refreshOnStart ? "checked" : "") + " onchange=\"RadarUI.setRefreshOnStart(this.checked)\" /> " + esc(t("rs.refreshOnStart")) + "</label>" +
      "<h4 style=\"margin:12px 0 4px\">" + esc(t("rs.topics")) + " (" + draft.trendTopics.length + "/" + meta.maxTopics + ")</h4>" +
      "<div class=\"dim-note\">" + esc(t("rs.topics.intro")) + "</div>" +
      "<div class=\"topics\">" + draft.trendTopics.map(topicRow).join("") + "</div>" +
      "<div class=\"search-row\"><input class=\"input-box\" id=\"rsTopic\" maxlength=\"80\" placeholder=\"" + esc(t("rs.topics.placeholder")) + "\" />" +
        "<select class=\"input-box\" id=\"rsLang\" style=\"max-width:80px\">" + langs + "</select>" +
        "<button class=\"btn-outline\" onclick=\"RadarUI.addTopic()\">" + esc(t("rs.add")) + "</button></div>" +
      "<h4 style=\"margin:12px 0 4px\">" + esc(t("rs.sources")) + "</h4>" +
      "<div class=\"dim-note\">" + esc(t("rs.sources.intro")) + "</div>" +
      meta.collectors.map(sourceRow).join("") +
      "<div class=\"r-actions\" style=\"margin-top:12px\"><button class=\"btn-primary\" onclick=\"RadarUI.saveRadarSettings()\">" + esc(t("rs.save")) + "</button>" +
        "<a class=\"btn-outline\" href=\"/api/v2/export?format=csv\" download>⬇ CSV</a>" +
        "<a class=\"btn-outline\" href=\"/api/v2/export?format=md\" download>⬇ Markdown</a>" +
        "<a class=\"btn-outline\" href=\"/api/v2/export?format=json\" download>⬇ JSON</a>" +
        "<a class=\"btn-outline\" href=\"/api/v2/export?format=csv&saved=1\" download>⬇ " + esc(t("rs.exportSaved")) + "</a></div>";
  }

  /** Called after app.js has drawn the product settings: add the radar card underneath. */
  function appendSettings() {
    var grid = R.el("productsGrid");
    if (!grid) return;
    var card = document.createElement("div");
    card.className = "p-card";
    card.id = "radarSettings";
    card.style.cssText = "grid-column:1/-1;max-width:560px;padding:16px";
    card.textContent = t("details.loading");
    grid.insertBefore(card, grid.firstChild.nextSibling || null);
    if (root.RadarTranslate) {   // the opt-in switch for machine translation of source text
      var tcard = document.createElement("div");
      tcard.className = "p-card";
      tcard.id = "translateSettings";
      tcard.style.cssText = "grid-column:1/-1;max-width:560px;padding:16px";
      tcard.innerHTML = root.RadarTranslate.settingsHtml(esc);
      grid.insertBefore(tcard, card.nextSibling);
    }
    Promise.all([R.api("/api/v2/settings"), R.api("/api/v2/collectors")]).then(function (res) {
      var s = res[0];
      draft = { trendTopics: s.settings.trendTopics.slice(), disabledCollectors: s.settings.disabledCollectors.slice(), refreshOnStart: s.settings.refreshOnStart };
      meta = { maxTopics: s.maxTopics, languages: s.languages, collectors: (res[1].collectors || []).filter(function (c) { return c.pipeline === "radar"; }) };
      render();
    }).catch(function () { card.textContent = t("settings.loadFailed"); });
  }

  function addTopic() {
    var input = R.el("rsTopic");
    var lang = R.el("rsLang");
    var title = input ? input.value.replace(/\s+/g, " ").trim() : "";
    if (title.length < 2 || !draft) return;
    var dup = draft.trendTopics.some(function (x) { return x.lang === lang.value && x.title.toLowerCase() === title.toLowerCase(); });
    if (!dup && draft.trendTopics.length < meta.maxTopics) draft.trendTopics.push({ title: title, lang: lang.value });
    render();
  }
  function removeTopic(i) { draft.trendTopics.splice(i, 1); render(); }
  function toggleSource(id, on) {
    var i = draft.disabledCollectors.indexOf(id);
    if (on && i !== -1) draft.disabledCollectors.splice(i, 1);
    if (!on && i === -1) draft.disabledCollectors.push(id);
  }
  function setRefreshOnStart(on) { draft.refreshOnStart = Boolean(on); }

  function saveRadarSettings() {
    return R.api("/api/v2/settings", { method: "PUT", body: draft }).then(function (d) {
      draft.trendTopics = d.settings.trendTopics.slice();
      toast(t("rs.saved"));
      render();
    }).catch(function () { toast(t("rs.saveFailed")); });
  }

  R.appendSettings = appendSettings;
  R.addTopic = addTopic;
  R.removeTopic = removeTopic;
  R.toggleSource = toggleSource;
  R.setRefreshOnStart = setRefreshOnStart;
  R.saveRadarSettings = saveRadarSettings;
})(typeof window !== "undefined" ? window : this);
