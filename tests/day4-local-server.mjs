/* DyeWise day-4 local harness (dev tool, NOT deployed).
 * Serves the project statically AND routes /api/gemini to the real
 * api/gemini.js handler, with GEMINI_API_KEY read at runtime from
 * ~/workspace/gemini-api/.env (never printed, never saved).
 * Lets the browser E2E test the proxy path end-to-end before deploy.
 * Run: node tests/day4-local-server.mjs [port]   (default 8124)
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = parseInt(process.argv[2] || '8124', 10);

const envRaw = fs.readFileSync(path.join(process.env.HOME, 'workspace', 'gemini-api', '.env'), 'utf8');
const key = /^GEMINI_API_KEY=(.+)$/m.exec(envRaw)[1].trim();
if (!key) { console.error('No GEMINI_API_KEY in ~/workspace/gemini-api/.env'); process.exit(1); }
process.env.GEMINI_API_KEY = key;
console.log('Key loaded (length ' + key.length + ', not shown).');

const require = createRequire(import.meta.url);
const geminiHandler = require(path.join(ROOT, 'api', 'gemini.js'));

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.mp4': 'video/mp4', '.md': 'text/plain; charset=utf-8'
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/favicon.ico') { res.statusCode = 204; res.end(); return; }
  if (url.pathname === '/api/gemini') {
    /* Minimal Express-like res shim for the handler (status().json()). */
    const shimRes = {
      status(code) { res.statusCode = code; return this; },
      json(obj) {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(obj));
      }
    };
    geminiHandler(req, shimRes).catch((e) => {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Proxy harness error: ' + (e && e.message ? e.message : 'error') }));
    });
    return;
  }
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  const fp = path.join(ROOT, rel);
  if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
    res.statusCode = 404; res.end('not found');
    return;
  }
  res.setHeader('Content-Type', MIME[path.extname(fp)] || 'application/octet-stream');
  fs.createReadStream(fp).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('DyeWise day-4 harness on http://127.0.0.1:' + PORT + '/ (proxy /api/gemini live)');
});
