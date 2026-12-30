'use strict';
/**
 * Entry point: `npm start` or `node server.js`.
 *
 * Binds to loopback by default (the API has unauthenticated write endpoints). When "refresh on
 * start" is on (Settings screen, or RADAR_REFRESH_ON_START=1) the first collection begins as soon
 * as the server is listening, so the page already has fresh data when it opens.
 */
const { createApp } = require('./src/app');
const { HOST, PORT, DB_FILE } = require('./src/config');
const { readFull } = require('./src/db/store');

const app = createApp();
// A local model the radar started itself is stopped with the radar (one that was already running is left alone).
process.on('exit', function () { try { app.locals.stopLocalModel(); } catch (e) { /* nothing to stop */ } });
['SIGINT', 'SIGTERM', 'SIGBREAK'].forEach(function (sig) { process.on(sig, function () { process.exit(0); }); });
const server = app.listen(PORT, HOST, function () {
  const addr = server.address();
  console.log('AI Opportunity Radar listening on http://' + (HOST === '0.0.0.0' ? 'localhost' : HOST) + ':' + addr.port);
  console.log('Data file: ' + DB_FILE);
  if (HOST !== '127.0.0.1' && HOST !== 'localhost') {
    console.warn('WARNING: bound to ' + HOST + '. The API has no authentication; do not expose it to untrusted networks.');
  }
  const settings = readFull(DB_FILE).settings || {};
  if (process.env.RADAR_REFRESH_ON_START === '1' || settings.refreshOnStart === true) {
    console.log('Refresh on start is on: collecting now (this takes up to a minute).');
    app.locals.refresh({}).then(
      function (r) { console.log('Refresh finished: ' + (r.radar.total || 0) + ' radar opportunities, ' + r.total + ' products.'); },
      function (err) { console.error('Refresh on start failed: ' + (err && err.message)); }
    );
  }
});
