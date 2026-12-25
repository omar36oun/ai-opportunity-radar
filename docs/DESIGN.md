# Interface design and localisation

How the screen is built, why it looks the way it does, and how the two languages and two themes work. Read this before changing anything under `public/`. For the data flow behind the screens see [HANDOVER.md](HANDOVER.md); for scoring see [SCORING.md](SCORING.md).

The interface has one purpose: help one person decide **where a research hour is best spent**. It is not a shop window, so it shows evidence, not product photos, and it never calls anything "validated" on its own.

## 1. Rules the interface follows

Each rule is enforced by a test (file in brackets), so a later change cannot quietly break it.

| Rule | What it means on screen | Test |
| --- | --- | --- |
| Unknown stays unknown | A missing score, confidence or coverage is the word "unknown" (a dash in tight places). Never `0`, never an empty bar, never "now" for a missing time | `ui.test.js` (rows, pane, formatting) |
| Evidence before score | The default order is "strongest evidence first", then coverage, then score. Unknowns go last | `ui.test.js` (sort) |
| Colour carries evidence only | Green means "independent sources agree", not "profitable". Red is for errors and failed fetches and is never used to rank anything. Purple is reserved for *your* marks. Scores are drawn in the plain text colour | `ui.test.js` (css, row) |
| A warning is a sentence | "High score on thin evidence" is written out, never shown by colour alone. The thresholds (score ≥ 75 and coverage < 50%, `HIGH_SCORE` and `LOW_COVERAGE` in `src/radar/api.js`) only decide whether the sentence appears; they change no score and no order | `ui.test.js` (row, pane) |
| No invented imagery | A row shows a local icon for the *kind* of thing it is (repository, model, package, launch, discussion, problem, topic, demo app, product). A verified product image is shown only when one exists. Source logos and fake photos are not used | `ui.test.js` (row) |
| Charts do not guess | See section 2 | `ui.test.js` (chart) |
| Only you validate | "I validated it" stays locked until you tick the confirmation. The radar never sets it, and a refresh never clears it | `ui.test.js` (decisions) |
| Content is not rewritten | Titles, quotes, names and links from the sources are shown exactly as received (`dir="auto"`). Translation is a separate opt-in layer, see section 5 | `translate.test.js`, `i18n-products.test.js` |

## 2. Layout

### Workspace

One workspace serves all four categories (Products, AI & Tech, Business, Trends) and the Saved view: **list**, **reading pane**, **decision column**.

| Width | Layout |
| --- | --- |
| 1180 px and wider | Three columns. The list sits at the start edge: right in Arabic, left in English |
| 760 to 1179 px | Two columns: list and pane, with the decision column under the pane |
| under 760 px | One column. The `data-view` attribute of `#rx` (`list` or `detail`) switches between the list and the item; a back button returns to the list, and a sticky quick bar (watch, promising, dismiss) sits above the bottom navigation |

Above the workspace: the header (name, last update, theme and language buttons, **Update all**), the category tabs, the **what's-new strip**, and the collapsible per-source refresh result.

- **What's-new strip.** Counters for new signals, evidence that improved or weakened, high scores on thin evidence, and followed items that changed; each one filters the list. At each refresh (when the previous one is old enough) the server stores a compact snapshot of every item's status and score as the *baseline*. The strip compares the present with it. The very first run has nothing to compare with, so nothing is called new.
- **Toolbar** (radar categories): search, sort, minimum coverage, evidence chips (with counts), CSV export.
- **Reading pane.** The top is identical in every category so the eye learns where things are: kind, title and link, then the **"In a nutshell" block** (below), then the four-cell *honesty matrix* (status, score, confidence, coverage; unknown cells say so), then a plain warning when one applies. The middle block depends on what the evidence is made of:

  | Category | Middle block |
  | --- | --- |
  | AI & Tech | Growth chart of the main metric (stars, likes, downloads) or an honest "not enough history" box; facts: last update, licence, age, independent sources |
  | Business | The stated problem in the author's own words (never paraphrased), with votes, views and answers; what is missing |
  | Trends | Weekly Wikipedia readership chart with the topic's usual level as a dashed line; cross-source capsules, or "a single source so far" |
  | Products | The evidence assessment (`product.v2`): each dimension with its reason, and "what to verify next" |

- **"In a nutshell" block** (`public/radar-nutshell.js`, styles `.rx-nut*` in `radar.css`). A quiet panel directly under the title: a start-edge accent bar (the accent colour only when a model wrote the text), the heading «باختصار، ما الفكرة؟» / "In a nutshell", one to three sentences, and a small footer that says who wrote it and from what. It never competes with the honesty matrix: no score colours, no badge. The four states:

  | State | What the reader sees |
  | --- | --- |
  | Model-written | The text, a footer naming the model and the source field used, and the sentence that it can be wrong and never affects the score, the confidence or the status |
  | Excerpt | The source's own first sentences with the tag "excerpt from the source, not an AI summary", and a short reason (no model installed, the model did not answer, the answer was refused) |
  | Not enough information | A plain sentence saying the source gives too little, and the reason; no model is asked |
  | Working | The excerpt at once, replaced by the summary when it arrives (a quick request first, the model request second) |

  On an Arabic page with a model that cannot write Arabic the block shows the English summary, tagged «ملخص مكتوب بالإنجليزية» with a hint, the text marked `dir="ltr"` and offered to the opt-in translation (`data-tr="block"`). The block keeps one state per item and language, waits 250 ms before asking (fast arrow-key browsing asks nothing), cancels when you leave the item or change language, and escapes everything it receives.
- **Decision column.** Watch, promising, dismiss, the gated "I validated it", a note and a short history. Your marks are stored separately from the radar's output and survive every refresh. Products keep their own three ratings plus the profit calculator and the sales pack.

### Charts (`public/radar-charts.js`)

Hand-written SVG, no library. Six rules, each tested:

1. Fewer than two real readings draws **no line**: a dashed box explains why. A single point is not a trend.
2. A missing reading breaks the line. Nothing is interpolated or filled with zero.
3. The reference line is drawn only when it is a finite number above zero.
4. Time runs left to right in both languages and the SVG is never mirrored. Dates are spaced by their real distance.
5. The line is one neutral colour. Rising is not "good" and falling is not "bad".
6. The numbers are printed (lowest, highest, first and last date) and a table of every reading is one click away.

Day one has no history, so most AI & Tech items show the dashed box. Growth appears after a few days of refreshing. The screenshots in section 6 therefore use *synthetic* history, and say so.

## 3. Colour and themes

### Files and cascade

| File | Role |
| --- | --- |
| `public/index.html` (inline `<style>`) | The older components (sheets, filters, profit calculator) and the light `:root` tokens they were written against |
| `public/radar.css` | The workspace. Uses tokens only: a test fails on any hard-coded colour |
| `public/theme.css` | The two token sets (light, dark) and overrides that map the older hard-coded colours onto tokens. Loaded last; its selectors are one step more specific than `:root` |

The theme is chosen by `data-theme` on `<html>`. A small script in `<head>` sets it **before first paint** (saved choice in `localStorage["ph_theme"]`, otherwise the system preference), so there is no flash. The header button toggles it, and the choice is remembered.

### Dark theme

Near-black and dark grey, an off-white text colour, one calm accent, and colour only where it means something.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--bg` | `#F8FAFC` | `#0E0E10` | Screen |
| `--card` | `#FFFFFF` | `#19191C` | Rows, panels |
| `--surface-2` | `#EEF2F7` | `#232327` | Hover, inputs, quiet blocks |
| `--border` / `--border-strong` | `#E2E8F0` / `#CBD5E1` | `#35353B` / `#4C4C55` | Dividers / control outlines |
| `--text` | `#0F172A` | `#E8E6E1` | Off-white, not pure white |
| `--muted` | `#5B6B80` | `#A3A3AB` | Secondary text, unknowns |
| `--primary` | `#0F766E` | `#4FB7A2` | Main button, active tab, links |
| `--ev-corroborated` | `#047857` | `#6CCAB6` | Independent sources agree |
| `--ev-early` | `#1D4ED8` | `#8FB2EA` | Early signal, one source family |
| `--ev-insufficient` | `#5B6B80` | `#A3A3AB` | Not enough evidence |
| `--ev-warn` | `#9A4308` | `#E5AE78` | Warnings (high score, thin evidence) |
| `--ev-verified` | `#5B3E96` | `#B9AFE6` | Your own "validated" mark |

The dark identity follows the WUJUD website's dark mode: its off-white text and soft teal, blue, amber, lavender and rose, moved onto neutral surfaces because the owner asked for black and grey rather than navy. There are no gradients, glows or shadows beyond a hairline.

**Contrast is tested, not asserted** (`ui.test.js`, both themes): text and muted text reach 4.5:1 on the screen, card and soft surfaces; every evidence colour reaches 4.5:1 as chip text on its tint (11% for status chips, 16% for your mark) and 3:1 as a stripe or chart mark; the button text reaches 4.5:1 on the primary colour; and the dark surfaces stay greys (HSL saturation under 8%, where a navy such as `#111827` is about 39%).
Control outlines (`--border-strong`) are intentionally subtle, roughly 2:1 in the dark theme; every control is also identified by its own text, icon or placeholder.

### Fonts

No web font is downloaded. The stack is `"Segoe UI", Tahoma, "Noto Sans Arabic", system-ui, ...`: faces already on the machine, with Arabic support first. This keeps the page free of third-party requests. If a font file is ever added it must be self-hosted and its licence recorded.

## 4. Localisation (Arabic RTL and English LTR)

The product name is **«رادار فرص الذكاء الاصطناعي»** in Arabic and **AI Opportunity Radar** in English, in the header and in the browser tab title (`app.title`). Arabic is the default. Switching language applies at once, with no reload, and is remembered (`localStorage["ph_lang"]`).

### Where the text lives

| File | Contents |
| --- | --- |
| `public/i18n.js` | The engine: `t(key, params)`, `I18N.setLang / getLang / apply`, direction and tab title; shared strings |
| `public/i18n-radar.js` | The radar screens, plus `RadarLabels` (source, status, licence and region names) |
| `public/i18n-products.js` | Product screens, sheets, toasts, the translation switch; `RadarLegacy` (the frozen legacy engine's fixed sentences) |
| `public/i18n-reasons.js` | `RadarReasons`: the scorers' English explanations, evidence claims and source diagnostics, shown in Arabic when the wording is known |

Markup opts in with `data-i18n` (text), `data-i18n-title`, `data-i18n-placeholder`, `data-i18n-aria`, `data-i18n-content`. Scripts call `t("key")`. No interface text is written anywhere else.

### Three kinds of text

1. **Interface text** is in the dictionaries, in both languages, with identical keys and placeholders.
2. **Sentences the server writes** (scorer explanations, evidence claims, collector descriptions, source errors) arrive in English. The UI maps each known sentence to Arabic with `RadarReasons`; the server's wording is not changed (the legacy engine is frozen by golden tests). A sentence nobody has translated is shown as received, never dropped and never invented. Template syntax in `i18n-reasons.js`: `#` a number, `@` an identifier (`[\w./-]+`), `*` localisable text (a source or metric label, or an embedded claim), `~` text carried through verbatim.
3. **Content from the sources** (titles, quotes, repository names, links) is shown exactly as received. Official names are never translated. See section 5 for the optional machine translation.

### Direction

`<html lang dir>` follows the language. Text of unknown direction uses `dir="auto"`; identifiers, numbers with units and dates use `.ltr` or `<bdi>` so a repository name inside an Arabic sentence stays readable. Charts stay left-to-right in both languages. The only mirrored element is the back-arrow icon, and only in English.

### Adding or changing text

| Task | Do this |
| --- | --- |
| New interface text | Add the key to **both** lists of the right dictionary and use `t("key")`. A test fails if the key sets differ or a script writes Arabic outside a dictionary |
| New source in the registry | Add its label to `SOURCE_KEYS` in `i18n-radar.js` and a `src.*` name in both languages. The test compares against the real registry |
| New sentence from a scorer, collector or diagnostic | Add the English sentence and its Arabic to `PAIRS` or `CLAIM_PAIRS` in `i18n-reasons.js`. Drift tests read the server files and fail if a server sentence has no entry, or an entry no longer matches the server |
| New status, licence or region value | Add `val.status.*`, `val.commercial.*` or `val.region.*` in both languages |

Guards: `i18n-products.test.js` (key parity, wrong-language entries, brand name and tab title, switching, persistence, no Arabic outside dictionaries, registry coverage), `reasons.test.js` (every mapped sentence, numbers and names carried, drift against the server), `ui.test.js` (key parity, escaping of source text, the refresh panel in both languages).

## 5. Machine translation of content (opt-in)

`public/radar-translate.js` can show titles, summaries and quotes in the other language. It is **off by default** and changes nothing stored.

- **Consent.** One switch in Settings, or a banner that offers it once per session ("not now" hides it for the session). The choice is stored in `ph_autotranslate`.
- **Display only.** A translation is labelled "machine translation", the original is one click away, and exports and the database keep the original. Repository and package names (a single token) and text already in the interface language are left alone. If the service fails, the original stays.
- **Service.** Google Translate's free web endpoint (`translate.googleapis.com`, `client=gtx`). It needs no key or account, but it is **not an official API**: it can slow down, change or stop, and while it is on the text of public source data (never your own notes or marks) is sent to Google. Requests carry no cookies and no referrer. No paid service is used or needed.
- **Limits.** Text over 600 characters is left alone; 3 requests at a time; at most 500 requests per page load; three failures in a row pause it for ten minutes; answers are cached in `localStorage` (`ph_tr_cache_v1`, at most 400 entries). Translated text is not searchable; search works on the original.
- **Checked on 2026-12-25** from a real browser page: the endpoint answered HTTP 200 with CORS allowed and the response shape the parser expects (one request, with a neutral public sentence). The terms of that endpoint have not been reviewed: treat it as personal use, like every radar source ([DATA_SOURCES.md](DATA_SOURCES.md)).

## 6. Screenshots

All images are in [`../screenshots/`](../screenshots/). They show **live data collected on 2026-12-25 plus synthetic history** (invented earlier readings and a "yesterday" baseline) added only so the growth charts and the what's-new strip have something to show. Nothing in them is a measurement of a real trend, and the product rows come from public headlines, not from a supplier. See [DEVELOPMENT.md](DEVELOPMENT.md#regenerating-screenshots).

| File | Shows |
| --- | --- |
| `ai-tech-ar-light.png`, `ai-tech-ar-dark.png` | AI & Tech workspace in Arabic, both themes |
| `ai-tech-en-dark.png` | The same screen in English (left-to-right) |
| `products-en-light.png`, `business-en-light.png`, `trends-en-light.png` | The other three tabs in English, light theme |
| `business-ar-dark.png` | Business: a stated problem quoted as written; on the Arabic page the model's English summary is tagged as such |
| `trends-ar-dark.png` | Trends: weekly readership chart with the topic's usual level, and the Wikipedia-based summary |
| `products-ar-dark.png` | Products: the original product engine, rows instead of shop cards |
| `nutshell-ai-en-light.png`, `mobile-nutshell-en-light.png` | "In a nutshell" written by the local model, on desktop and on a phone |
| `nutshell-excerpt-en-dark.png` | The summary with no model installed: the source's own words, labelled as an excerpt |
| `nutshell-insufficient-ar-light.png` | The summary when the source says too little |
| `social-preview.png` | The 1280×640 card for the repository's social preview: a real screenshot plus text, built by `scripts/make-social-preview.ps1` (Windows PowerShell). GitHub accepts it only through Settings, not through an API |
| `profit-calculator-ar-dark.png`, `execution-pack-ar-dark.png` | The profit calculator and the sales pack (rule-based fallback; no model was running) |
| `settings-ar-dark.png` | Settings: default costs, tracked topics, source switches with their licence status |
| `mobile-list-ar-dark.png`, `mobile-detail-ar-dark.png` | Phone: the list, and one item |

## 7. Known limits

- Thresholds and weights are uncalibrated suggestions; the percentages describe an item relative to the other candidates the radar holds, not the market.
- The interface is one set of plain scripts (no build step) that share the `RadarUI` namespace. Splitting into modules is possible but was not needed.
- `openDetailsSheet` in `public/app.js` (the old product details popup) is no longer opened from anywhere: the reading pane replaced it. It is kept until a cleanup removes it together with its styles.
- Server-written text with no entry in `i18n-reasons.js` is shown in English even in the Arabic interface. That is deliberate (honest over fluent), and the drift tests list what is missing.
