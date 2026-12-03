'use strict';
/* DyeWise — Vercel serverless proxy for Gemini 3 Flash (day 4).
 *
 * Why: judges (and users) should be able to use the AI features without
 * pasting their own Gemini API key. The key lives ONLY in the Vercel env
 * var GEMINI_API_KEY (production + preview targets) — it is never committed,
 * never logged, and never sent to the client.
 *
 * Contract: POST /api/gemini
 *   Request JSON:  { contents: [{ parts: [...] }], generationConfig?: {...} }
 *   Response:      Gemini's generateContent JSON verbatim (status forwarded).
 * Only the generateContent shape is accepted (contents must be a non-empty
 * array); anything else is rejected with 400. Request body is capped at
 * 4 MB (phone photos arrive as base64 data URLs — a typical 1-2 MB photo
 * is ~1.4-2.7 MB base64, inside the cap; Vercel itself caps at 4.5 MB).
 * Best-effort rate limit: 30 requests / 60 s per client IP (in-memory,
 * per warm instance). No key, no user data, and no request body is logged.
 */

var GEMINI_MODEL = 'gemini-3-flash-preview';
var GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/' +
  GEMINI_MODEL + ':generateContent';
var MAX_BODY_BYTES = 4 * 1024 * 1024;
var RATE_WINDOW_MS = 60 * 1000;
var RATE_MAX = 30;
var UPSTREAM_TIMEOUT_MS = 25000;

var hits = new Map(); /* ip -> array of epoch-ms timestamps */

function clientIp(req) {
  var fwd = req.headers && req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd) return fwd.split(',')[0].trim();
  if (req.socket && req.socket.remoteAddress) return req.socket.remoteAddress;
  return 'unknown';
}

function rateLimited(ip) {
  var now = Date.now();
  var list = hits.get(ip) || [];
  list = list.filter(function (t) { return now - t < RATE_WINDOW_MS; });
  if (list.length >= RATE_MAX) {
    hits.set(ip, list);
    return true;
  }
  list.push(now);
  hits.set(ip, list);
  return false;
}

function readJsonBody(req) {
  return new Promise(function (resolve, reject) {
    /* Vercel's Node runtime already parses JSON bodies into req.body.
     * Use it when present; otherwise read the raw stream (local harness). */
    if (req.body !== undefined && req.body !== null) {
      if (typeof req.body === 'object') return resolve(req.body);
      if (typeof req.body === 'string') {
        try { return resolve(JSON.parse(req.body)); }
        catch (e) { return reject(new Error('Body bukan JSON yang valid.')); }
      }
    }
    var chunks = [];
    var size = 0;
    var tooBig = false;
    req.on('data', function (chunk) {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) { tooBig = true; return; }
      chunks.push(chunk);
    });
    req.on('end', function () {
      if (tooBig) return reject(new Error('Body terlalu besar (maks 4 MB).'));
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (e) {
        reject(new Error('Body bukan JSON yang valid.'));
      }
    });
    req.on('error', function (err) { reject(err); });
  });
}

function validGenerateBody(body) {
  if (!body || typeof body !== 'object') return false;
  if (!Array.isArray(body.contents) || body.contents.length === 0) return false;
  return body.contents.every(function (c) {
    return c && Array.isArray(c.parts) && c.parts.length > 0;
  });
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method tidak diizinkan — pakai POST.' });
    return;
  }
  var key = process.env.GEMINI_API_KEY;
  if (!key) {
    res.status(503).json({ error: 'AI proxy belum dikonfigurasi (GEMINI_API_KEY tidak ada di server).' });
    return;
  }
  if (rateLimited(clientIp(req))) {
    res.status(429).json({ error: 'Terlalu banyak permintaan — coba lagi sebentar lagi.' });
    return;
  }
  var body;
  try {
    body = await readJsonBody(req);
  } catch (e) {
    res.status(400).json({ error: e && e.message ? e.message : 'Body tidak bisa dibaca.' });
    return;
  }
  if (!validGenerateBody(body)) {
    res.status(400).json({ error: 'Body harus berisi contents (array generateContent Gemini).' });
    return;
  }
  /* Only forward the fields Gemini needs — never forward anything else
   * the client may have smuggled in. */
  var upstreamBody = {
    contents: body.contents,
    generationConfig: body.generationConfig || {
      temperature: 0.7,
      maxOutputTokens: 4096,
      thinkingConfig: { thinkingBudget: 256 }
    }
  };
  var controller = new AbortController();
  var timer = setTimeout(function () { controller.abort(); }, UPSTREAM_TIMEOUT_MS);
  try {
    var upstream = await fetch(GEMINI_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(upstreamBody),
      signal: controller.signal
    });
    var data = await upstream.json().catch(function () { return null; });
    if (!upstream.ok) {
      var msg = (data && data.error && data.error.message)
        ? data.error.message : ('HTTP ' + upstream.status);
      res.status(upstream.status).json({ error: 'Gemini error ' + upstream.status + ': ' + msg });
      return;
    }
    res.status(200).json(data);
  } catch (e) {
    if (e && e.name === 'AbortError') {
      res.status(504).json({ error: 'Gemini timeout (' + UPSTREAM_TIMEOUT_MS + ' ms).' });
    } else {
      res.status(502).json({ error: 'Gagal menghubungi Gemini: ' + (e && e.message ? e.message : 'error') });
    }
  } finally {
    clearTimeout(timer);
  }
};

/* Exported for Node tests (same module.exports-guard pattern as the rest). */
module.exports.GEMINI_MODEL = GEMINI_MODEL;
module.exports.MAX_BODY_BYTES = MAX_BODY_BYTES;
module.exports.RATE_MAX = RATE_MAX;
module.exports.validGenerateBody = validGenerateBody;
