'use strict';
/**
 * "In a nutshell": the HTTP route.
 *
 *   GET /api/v2/opportunities/:id/nutshell?lang=ar|en[&quick=1][&retry=1]
 *   (retry=1: the reader pressed "Try again": forget remembered failures and, if needed, start the local model again)
 *
 * Read-only and cheap to call: with quick=1 it answers at once (a remembered summary, or the source's own
 * excerpt, plus `next: "wait-for-ai"` when a model is about to be asked); without it, it waits for the model.
 * The response is never cached by the browser, because what it says depends on whether a model is running.
 *
 * Because opening an item may start real work on this machine (a model run), requests that a browser marks as
 * coming from another site are refused up front: a page on some other origin must not be able to make the radar
 * burn CPU. The radar's own page sends "same-origin"; scripts and curl send nothing, and are allowed.
 */
const express = require('express');

const ID = /^[A-Za-z0-9_.:-]{1,120}$/;

function createRouter(service, options) {
  const log = (options && options.log) || function (m) { console.error(m); };
  const router = express.Router();

  router.get('/api/v2/opportunities/:id/nutshell', async function (req, res) {
    res.setHeader('Cache-Control', 'no-store');
    const id = String(req.params.id || '');
    if (!ID.test(id)) return res.status(400).json({ ok: false, error: 'invalid id' });
    const lang = req.query.lang;
    if (lang !== 'ar' && lang !== 'en') return res.status(400).json({ ok: false, error: 'lang must be "ar" or "en"' });
    const site = req.get('sec-fetch-site');
    if (site === 'cross-site' || site === 'same-site') return res.status(403).json({ ok: false, error: 'cross-site requests are not allowed' });

    // The reader may leave (another item, another language) before the model is done: then stop working for them.
    const ctrl = new AbortController();
    res.on('close', function () { if (!res.writableFinished) ctrl.abort(); });
    try {
      const out = await service.get({ id: id, lang: lang, quick: req.query.quick === '1', retry: req.query.retry === '1', signal: ctrl.signal });
      if (ctrl.signal.aborted) return;   // the reader left: nobody is listening
      if (out.aborted) return res.status(503).json({ ok: false, error: 'Summary unavailable' });
      if (out.notFound) return res.status(404).json({ ok: false, error: 'Opportunity not found' });
      res.json(out);
    } catch (err) {
      log('[nutshell] unexpected error: ' + (err && err.name || 'Error'));
      if (!res.headersSent) res.status(500).json({ ok: false, error: 'Summary unavailable' });
    }
  });

  return router;
}

module.exports = { createRouter };
