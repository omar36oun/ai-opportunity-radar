'use strict';
/**
 * Small text helpers shared by the "In a nutshell" modules.
 *
 * Everything here is pure and works on plain strings. The one rule behind it: text that came from a
 * source (or from a model) is data. It is flattened to plain text before anybody reads it, and it is
 * never trusted to be well-formed.
 */

// Zero-width, bidirectional-control, soft-hyphen, BOM and other invisible format characters. They can hide
// an instruction from a human reader or reorder what the reader sees, and a model reads them all the same.
const INVISIBLE = /[\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/g;
// C0 and C1 control characters (tab and newline are turned into spaces first).
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/g;

/** Cut at the last whole word that fits and add an ellipsis. Never leaves half of a surrogate pair behind. */
function cut(text, max) {
  const s = String(text == null ? '' : text);
  if (s.length <= max) return s;
  let head = s.slice(0, Math.max(0, max - 1));
  head = head.replace(/[\ud800-\udbff]$/, '');
  const word = head.replace(/\s+\S*$/, '');
  return (word.length >= max * 0.5 ? word : head).replace(/[\s,;:.\-–—]+$/, '') + '…';
}

/**
 * Plain, single-line text that is safe to show or to put in a prompt: markup, angle brackets, backticks,
 * control and invisible characters are gone, and whitespace is collapsed.
 */
function clean(value, max) {
  let s = String(value == null ? '' : value);
  s = s.replace(/<[^>]*>/g, ' ').replace(/[<>]/g, ' ');
  s = s.replace(/[\t\r\n]+/g, ' ').replace(CONTROL, ' ').replace(INVISIBLE, '');
  s = s.replace(/`+/g, "'");
  s = s.replace(/\s+/g, ' ').trim();
  return max ? cut(s, max) : s;
}

/** Words of a text: runs of letters or digits. Apostrophes, hyphens and the dots of a version or a decimal (v1.2.3, 3.5) stay inside a word. */
function wordsOf(text) {
  return String(text == null ? '' : text).match(/[\p{L}\p{N}](?:[\p{L}\p{N}'’-]|\.(?=\p{N}))*/gu) || [];
}

/** How many letters of each script a text has. Digits, punctuation and spaces are not letters. */
function scripts(text) {
  const out = { arabic: 0, latin: 0, other: 0, letters: 0 };
  for (const ch of String(text == null ? '' : text)) {
    if (!/\p{L}/u.test(ch)) continue;
    out.letters++;
    if (/\p{Script=Arabic}/u.test(ch)) out.arabic++;
    else if (/\p{Script=Latin}/u.test(ch)) out.latin++;
    else out.other++;
  }
  return out;
}

/** 'ar' when the text is mostly Arabic script, 'latin' when it is mostly Latin script, else 'other' ('none' without letters). */
function dominantScript(text) {
  const s = scripts(text);
  if (s.letters === 0) return 'none';
  if (s.arabic >= s.letters * 0.5) return 'ar';
  if (s.latin >= s.letters * 0.5) return 'latin';
  return 'other';
}

/** Sentences, split after . ! ? ؟ ۔ … when a space follows (so "v1.2.3" and "3.5 million" stay whole). */
function sentences(text) {
  return String(text == null ? '' : text).split(/(?<=[.!?؟۔…])\s+/).map(function (x) { return x.trim(); }).filter(Boolean);
}

/** At most `n` whole sentences that fit in `max` characters (the first sentence alone is cut when it is longer). */
function firstSentences(text, n, max) {
  const list = sentences(text);
  let out = '';
  for (let i = 0; i < list.length && i < n; i++) {
    const next = out ? out + ' ' + list[i] : list[i];
    if (next.length > max) { if (!out) out = cut(list[i], max); break; }
    out = next;
  }
  return out;
}

module.exports = { clean, cut, wordsOf, scripts, dominantScript, sentences, firstSentences, INVISIBLE };
