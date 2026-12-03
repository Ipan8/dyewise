/* DyeWise overflow probe (dev tool): measures horizontal overflow at 360px
 * (Redmi 10C CSS width) and 390px, mobile:true and mobile:false, names the
 * offending elements, screenshots the footer region. No API key needed.
 * Requires: headless Chrome with --remote-debugging-port=9223 and the app
 * served at http://127.0.0.1:8123 (python3 -m http.server 8123).
 * Run: node tests/overflow-probe.mjs
 */
import fs from 'node:fs';

const DEBUG_PORT = 9223;
const APP_URL = 'http://127.0.0.1:8123/index.html';
const SHOT_DIR = process.env.HOME + '/workspace/slay-hacks-2026/assets/screenshots';

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function getWsUrl() {
  const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
  const targets = await res.json();
  const page = targets.find(t => t.type === 'page');
  if (!page) throw new Error('no page target');
  return page.webSocketDebuggerUrl;
}

async function main() {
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
  for (const width of [360, 390]) {
    for (const mobile of [true, false]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 2, mobile });
      await send('Page.navigate', { url: APP_URL });
      await sleep(3500);
      const m = await evaljs(`(function(){
        var vw = window.innerWidth;
        var bad = [];
        document.querySelectorAll('body *').forEach(function(el){
          var r = el.getBoundingClientRect();
          if (r.right > vw + 1 || r.left < -1) {
            bad.push({tag: el.tagName, cls: String(el.className && el.className.baseVal === undefined ? el.className : ''), id: el.id || '', left: Math.round(r.left), right: Math.round(r.right)});
          }
        });
        bad.sort(function(a,b){ return b.right - a.right; });
        var f = document.querySelector('footer');
        var fr = f ? f.getBoundingClientRect() : null;
        return {innerWidth: vw, scrollWidth: document.documentElement.scrollWidth, scrollX: window.scrollX, footerTop: fr ? Math.round(fr.top + window.scrollY) : null, footerH: fr ? Math.round(fr.height) : null, worst: bad.slice(0, 8)};
      })()`);
      out[width + 'px-mobile' + mobile] = m;
      if (mobile && width === 360) {
        const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
        fs.writeFileSync(SHOT_DIR + '/fix-notes-mobile-360.png', Buffer.from(shot.result.data, 'base64'));
      }
    }
  }
  console.log(JSON.stringify(out, null, 2));
  ws.close();
  process.exit(0);
}
main().catch(e => { console.error('PROBE ERROR:', e.message); process.exit(1); });
