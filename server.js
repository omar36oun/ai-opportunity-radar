'use strict';
const { createApp } = require('./src/app');
const { HOST, PORT, DB_FILE } = require('./src/config');

const app = createApp();
const server = app.listen(PORT, HOST, function () {
  const addr = server.address();
  console.log('AI Opportunity Radar listening on http://' + (HOST === '0.0.0.0' ? 'localhost' : HOST) + ':' + addr.port);
  console.log('Data file: ' + DB_FILE);
  if (HOST !== '127.0.0.1' && HOST !== 'localhost') {
    console.warn('WARNING: bound to ' + HOST + '. The API has no authentication; do not expose it to untrusted networks.');
  }
});
