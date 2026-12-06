'use strict';
/**
 * SSRF-safe HTTP(S) client used for every request whose URL comes from
 * untrusted data (RSS links, product pages, image URLs).
 *
 * - Only http/https.
 * - Every resolved address is checked inside the socket's own `lookup`, so the
 *   address that is validated is the address that is connected to (no
 *   check-then-fetch DNS rebinding window).
 * - Redirects are followed manually and each hop is validated again.
 * - Response size and total time are capped.
 */
const dns = require('dns');
const http = require('http');
const https = require('https');
const net = require('net');

function ipv4ToInt(ip) {
  return ip.split('.').reduce(function (acc, part) { return (acc * 256) + Number(part); }, 0);
}

function inV4(ip, base, bits) {
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return ((ipv4ToInt(ip) & mask) >>> 0) === ((ipv4ToInt(base) & mask) >>> 0);
}

const BLOCKED_V4 = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
  ['224.0.0.0', 4], ['240.0.0.0', 4]
];

/** True only for globally routable unicast addresses. */
function isPublicIp(ip) {
  if (typeof ip !== 'string') return false;
  if (net.isIPv4(ip)) {
    return !BLOCKED_V4.some(function (b) { return inV4(ip, b[0], b[1]); });
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPublicIp(mapped[1]);
    if (lower === '::' || lower === '::1') return false;
    const first = parseInt(lower.split(':')[0] || '0', 16);
    if ((first & 0xfe00) === 0xfc00) return false; // fc00::/7 unique local
    if ((first & 0xffc0) === 0xfe80) return false; // fe80::/10 link local
    if ((first & 0xff00) === 0xff00) return false; // ff00::/8 multicast
    if (lower.startsWith('::ffff:')) return false; // other mapped forms (hex)
    return true;
  }
  return false;
}

function publicOnlyLookup(hostname, options, callback) {
  if (typeof options === 'function') { callback = options; options = {}; }
  dns.lookup(hostname, { all: true }, function (err, addresses) {
    if (err) return callback(err);
    if (!addresses || addresses.length === 0 || !addresses.every(function (a) { return isPublicIp(a.address); })) {
      return callback(new Error('blocked: ' + hostname + ' resolves to a non-public address'));
    }
    if (options && options.all) return callback(null, addresses);
    return callback(null, addresses[0].address, addresses[0].family);
  });
}

function requestOnce(urlObj, opts) {
  return new Promise(function (resolve, reject) {
    const lib = urlObj.protocol === 'https:' ? https : http;
    const req = lib.request(urlObj, {
      method: opts.method,
      headers: Object.assign({ 'user-agent': 'ai-opportunity-radar/1.0', 'accept-encoding': 'identity' }, opts.headers),
      lookup: publicOnlyLookup,
      timeout: opts.timeoutMs
    }, function (res) {
      const chunks = [];
      let size = 0;
      res.on('data', function (c) {
        if (opts.method === 'HEAD') return;
        size += c.length;
        if (size > opts.maxBytes) {
          chunks.push(c.slice(0, Math.max(0, c.length - (size - opts.maxBytes))));
          res.destroy(); // truncated on purpose
          return;
        }
        chunks.push(c);
      });
      const finish = function () {
        resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') });
      };
      res.on('end', finish);
      res.on('close', finish);
      res.on('error', reject);
    });
    req.on('timeout', function () { req.destroy(new Error('timeout')); });
    req.on('error', reject);
    req.end();
  });
}

/**
 * @param {string} rawUrl
 * @param {{method?:string,maxBytes?:number,timeoutMs?:number,maxRedirects?:number,headers?:object}} [options]
 * @returns {Promise<{status:number,headers:object,body:string,finalUrl:string}>}
 */
async function safeFetch(rawUrl, options) {
  const opts = Object.assign({ method: 'GET', maxBytes: 300000, timeoutMs: 5000, maxRedirects: 4, headers: {} }, options || {});
  let current = new URL(rawUrl);
  for (let hop = 0; hop <= opts.maxRedirects; hop++) {
    if (current.protocol !== 'http:' && current.protocol !== 'https:') throw new Error('blocked: unsupported protocol');
    if (current.username || current.password) throw new Error('blocked: credentials in URL');
    const host = current.hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(host) && !isPublicIp(host)) throw new Error('blocked: non-public address');
    const res = await requestOnce(current, opts);
    if (res.status >= 300 && res.status < 400 && res.headers.location) {
      current = new URL(res.headers.location, current);
      continue;
    }
    res.finalUrl = current.href;
    return res;
  }
  throw new Error('too many redirects');
}

module.exports = { safeFetch, isPublicIp, publicOnlyLookup };
