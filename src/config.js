'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

function resolveDataDir() {
  const dir = process.env.RADAR_DATA_DIR
    ? path.resolve(process.env.RADAR_DATA_DIR)
    : path.join(ROOT, 'data');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function parsePort(value, fallback) {
  const n = Number.parseInt(value, 10);
  return Number.isInteger(n) && n >= 0 && n <= 65535 ? n : fallback;
}

const DATA_DIR = resolveDataDir();

module.exports = {
  ROOT,
  DATA_DIR,
  DB_FILE: path.join(DATA_DIR, 'hunter-db.json'),
  IMAGE_CACHE_FILE: path.join(DATA_DIR, 'image-cache.json'),
  PACK_CACHE_FILE: path.join(DATA_DIR, 'execution-pack-cache.json'),
  // Bind to loopback by default: the API has unauthenticated write endpoints.
  HOST: process.env.HOST || '127.0.0.1',
  PORT: parsePort(process.env.PORT, 5050),
  OLLAMA_BASE_URL: (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/$/, ''),
  OLLAMA_MODEL: process.env.OLLAMA_MODEL || ''
};
