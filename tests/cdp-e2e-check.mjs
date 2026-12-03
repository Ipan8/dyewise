/* DyeWise day-3 CDP end-to-end check (dev tool, NOT committed by default).
 * 1. Measures horizontal overflow at 390px and names the offending elements.
 * 2. Seeds the Gemini key into the test browser's localStorage (read from
 *    ~/workspace/gemini-api/.env at runtime, NEVER printed or saved),
 *    clicks Generate, waits for the AI result, and reports status/meta/
 *    listing + Pollinations preview state, then screenshots.
 * Requires: a headless Chrome with --remote-debugging-port=9223 and the app
 * served at http://127.0.0.1:8123 (python3 -m http.server 8123).
 * Run: node tests/cdp-e2e-check.mjs
 */
import fs from 'node:fs';

const DEBUG_PORT = 9223;
const APP_URL = 'http://127.0.0.1:8123/index.html';

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function getWsUrl() {
  const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
  const targets = await res.json();
  const page = targets.find(t => t.type === 'page');
  if (!page) throw new Error('no page target');
  return page.webSocketDebuggerUrl;
}

async function main() {
  const key = /^GEMINI_API_KEY=(.+)$/m.exec(
    fs.readFileSync(process.env.HOME + '/workspace/gemini-api/.env', 'utf8'))[1].trim();
  const ws = new WebSocket(await getWsUrl());
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
  };
  function send(method, params) {
    return new Promise((resolve) => {
      const mid = ++id;
      pending.set(mid, resolve);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
  }
  async function evaljs(expression) {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result && r.result.exceptionDetails) throw new Error('eval failed: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 300));
    return r.result && r.result.result ? r.result.result.value : undefined;
  }
  const out = {};

  await send('Page.enable');
  await send('Runtime.enable');
  // --- 1. overflow check at 390px ---
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: APP_URL });
  await sleep(4000);
  out.overflow390 = await evaljs(`(function(){
    var vw = window.innerWidth;
    var bad = [];
    document.querySelectorAll('*').forEach(function(el){
      var r = el.getBoundingClientRect();
      if (r.right > vw + 1 || r.left < -1) {
        bad.push({tag: el.tagName, cls: (el.className && el.className.baseVal === undefined ? String(el.className) : ''), id: el.id || '', left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width)});
      }
    });
    bad.sort(function(a,b){ return b.right - a.right; });
    return {innerWidth: vw, scrollWidth: document.documentElement.scrollWidth, worst: bad.slice(0, 8)};
  })()`);

  // --- 2. AI end-to-end at 1280px ---
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false });
  await evaljs(`localStorage.setItem('dyewise-gemini-key', ${JSON.stringify(key)})`);
  await send('Page.navigate', { url: APP_URL });
  await sleep(3000);
  out.keySeededStatus = await evaljs(`document.getElementById('aiStatus').textContent`);
  await evaljs(`document.getElementById('generateBtn').click()`);
  let status = '';
  for (let i = 0; i < 30; i++) {
    await sleep(2000);
    status = await evaljs(`document.getElementById('aiStatus').textContent`);
    if (status.indexOf('berpikir') === -1) break;
  }
  out.aiStatusAfterGenerate = status;
  out.designMeta = await evaljs(`document.getElementById('designMeta').textContent`);
  out.listingIdHead = await evaljs(`document.getElementById('listingId').value.slice(0, 160)`);
  out.listingEnHead = await evaljs(`document.getElementById('listingEn').value.slice(0, 160)`);
  // Pollinations preview loads async after generate; give it time.
  for (let i = 0; i < 15; i++) {
    await sleep(2000);
    const st = await evaljs(`(function(){ var im = document.getElementById('aiPreviewImg'); return {src: !!im.src, done: im.complete, nw: im.naturalWidth, note: document.getElementById('aiPreviewNote').textContent}; })()`);
    if (st.done && st.nw > 0) { out.pollinations = st; break; }
    out.pollinations = st;
  }
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(process.env.HOME + '/workspace/slay-hacks-2026/assets/screenshots/day3-ai-desktop.png', Buffer.from(shot.result.data, 'base64'));
  // Clean up: remove the test key from the throwaway profile.
  await evaljs(`localStorage.removeItem('dyewise-gemini-key')`);
  console.log(JSON.stringify(out, null, 2));
  ws.close();
  process.exit(0);
}
main().catch(e => { console.error('E2E ERROR:', e.message); process.exit(1); });
