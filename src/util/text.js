'use strict';

/**
 * Reduce untrusted external text (RSS titles, API titles) to plain text:
 * decode the few common entities, drop markup and control characters,
 * collapse whitespace and cap the length.
 */
function sanitizeText(value, maxLen) {
  if (value == null) return '';
  let s = String(value)
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&lt;|&gt;/gi, ' ');
  s = s.replace(/<[^>]*>/g, ' ');
  s = s.replace(/[<>]/g, ' ');
  // eslint-disable-next-line no-control-regex
  s = s.replace(/[\u0000-\u001f\u007f]/g, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  return s.slice(0, maxLen || 300);
}

/** Return the URL string only if it is an absolute http(s) URL, else ''. */
function safeHttpUrl(value) {
  try {
    const u = new URL(String(value || '').trim());
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : '';
  } catch (e) {
    return '';
  }
}

module.exports = { sanitizeText, safeHttpUrl };
