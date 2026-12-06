'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');

const { isPublicIp, safeFetch } = require('../src/util/safe-fetch');
const { sanitizeText, safeHttpUrl } = require('../src/util/text');
const { enrichUrlSafe } = require('../src/engine/enrich');

test('isPublicIp blocks private, loopback, link-local and mapped addresses', () => {
  const blocked = [
    '127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254',
    '0.0.0.0', '100.64.0.1', '224.0.0.1', '255.255.255.255',
    '::1', '::', 'fc00::1', 'fd12:3456::1', 'fe80::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1',
    'not-an-ip', '', null
  ];
  blocked.forEach((ip) => assert.strictEqual(isPublicIp(ip), false, String(ip)));
});

test('isPublicIp allows ordinary public addresses', () => {
  ['8.8.8.8', '1.1.1.1', '172.15.0.1', '172.32.0.1', '2606:4700:4700::1111'].forEach((ip) => {
    assert.strictEqual(isPublicIp(ip), true, ip);
  });
});

test('safeFetch refuses loopback servers, literal private IPs and bad protocols', async () => {
  let hits = 0;
  const srv = http.createServer((req, res) => { hits++; res.end('secret'); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  try {
    await assert.rejects(safeFetch('http://127.0.0.1:' + port + '/'), /blocked/);
    await assert.rejects(safeFetch('http://localhost:' + port + '/'), /blocked/);
    await assert.rejects(safeFetch('http://[::1]:' + port + '/'), /blocked/);
    await assert.rejects(safeFetch('http://169.254.169.254/latest/meta-data/'), /blocked/);
    await assert.rejects(safeFetch('file:///etc/passwd'), /blocked/);
    await assert.rejects(safeFetch('http://user:pw@example.com/'), /blocked/);
    assert.strictEqual(hits, 0, 'the local server must never receive a request');
  } finally {
    srv.close();
  }
});

test('enrichUrlSafe returns an error result instead of fetching internal URLs', async () => {
  const out = await enrichUrlSafe('http://127.0.0.1:1/');
  assert.strictEqual(out.image, null);
  assert.ok(out.error);
});

test('sanitizeText removes markup, control characters and caps length', () => {
  assert.strictEqual(sanitizeText('<script>alert(1)</script>Hello &amp; <b>world</b>'), 'alert(1) Hello & world');
  assert.strictEqual(sanitizeText('a\u0000b\n\tc'), 'a b c');
  assert.strictEqual(sanitizeText('x'.repeat(500), 10).length, 10);
  assert.strictEqual(sanitizeText(null), '');
  assert.ok(!sanitizeText('&lt;img src=x onerror=alert(1)&gt;').includes('<'));
});

test('safeHttpUrl only accepts absolute http(s) URLs', () => {
  assert.strictEqual(safeHttpUrl('https://example.com/a?b=1'), 'https://example.com/a?b=1');
  assert.strictEqual(safeHttpUrl('javascript:alert(1)'), '');
  assert.strictEqual(safeHttpUrl('data:text/html,hi'), '');
  assert.strictEqual(safeHttpUrl('/relative'), '');
  assert.strictEqual(safeHttpUrl(undefined), '');
});
