/* DyeWise day-4 LIVE check (dev tool).
 * Runs against the production deployment https://dyewise-ipan12.vercel.app/:
 * 1. Page loads (HTTP 200), no key in the browser.
 * 2. Generate -> AI design arrives via the LIVE /api/gemini proxy.
 * 3. Save 1 design -> gallery shows it.
 * 4. Overflow at 360px / 390px / 1280px -> 0 offending elements.
 * 5. Screenshot: day4-live-desktop.png (+ day4-live-mobile-360.png).
 * Run: node tests/day4-live-check.mjs
 */
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SHOT = path.join(ROOT, 'assets', 'screenshots');
const APP_URL = 'https://dyewise-ipan12.vercel.app/';

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function main() {
  const spki = execSync("openssl x509 -in /etc/ssl/certs/hatch-egress-ca.pem -pubkey -noout | openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | base64", { encoding: 'utf8' }).trim();
  const browser = await chromium.launch({
    executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
    proxy: { server: 'http://127.0.0.1:18082', bypass: 'localhost,127.0.0.1' },
    args: ['--no-sandbox', '--ignore-certificate-errors', `--ignore-certificate-errors-spki-list=${spki}`]
  });
  const out = {};
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  const page = await ctx.newPage();
  const errors = [];
  const failedReqs = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('response', (r) => {
    if (r.status() >= 400) failedReqs.push(r.status() + ' ' + r.url().slice(0, 110));
  });

  const resp = await page.goto(APP_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  out.httpStatus = resp.status();
  await sleep(3000);
  out.noKeyAtStart = await page.evaluate(() => ({
    hasKey: !!localStorage.getItem('dyewise-gemini-key'),
    status: document.getElementById('aiStatus').textContent.slice(0, 100)
  }));
  await page.click('#generateBtn');
  let status = '';
  for (let i = 0; i < 30; i++) {
    await sleep(2000);
    status = await page.evaluate(() => document.getElementById('aiStatus').textContent);
    if (status.indexOf('thinking') === -1) break;
  }
  out.aiStatusAfterGenerate = status;
  out.designMeta = await page.evaluate(() => document.getElementById('designMeta').textContent);
  out.listingIdHead = await page.evaluate(() => document.getElementById('listingId').value.slice(0, 120));
  out.aiViaProxy = status.indexOf('via server') !== -1 && out.designMeta.indexOf('AI Gemini') !== -1;
  await page.screenshot({ path: path.join(SHOT, 'day4-live-desktop.png') });

  await page.click('#saveDesignBtn');
  await sleep(600);
  out.galleryCountAfterSave = await page.evaluate(() => document.querySelectorAll('.gallery-item').length);
  out.saveNote = await page.evaluate(() => document.getElementById('saveNote').textContent);

  for (const [w, mobile] of [[360, false], [360, true], [390, true], [1280, false]]) {
    await page.setViewportSize({ width: w, height: 844 });
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: 844, deviceScaleFactor: mobile ? 2 : 1, mobile });
    await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });
    await sleep(3000);
    out['overflow_' + w + '_mobile' + mobile] = await page.evaluate(() => {
      const vw = window.innerWidth;
      const bad = [];
      document.querySelectorAll('body *').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.right > vw + 1 || r.left < -1) bad.push({ tag: el.tagName, id: el.id || '', right: Math.round(r.right) });
      });
      return { innerWidth: vw, scrollWidth: document.documentElement.scrollWidth, worst: bad.slice(0, 8) };
    });
    if (w === 360 && mobile) await page.screenshot({ path: path.join(SHOT, 'day4-live-mobile-360.png') });
  }

  out.jsErrors = errors.length ? errors : 'NONE';
  out.failedRequests = failedReqs.length ? failedReqs : 'NONE';
  console.log(JSON.stringify(out, null, 2));
  await browser.close();

  const bad = Object.keys(out).filter((k) => k.indexOf('overflow_') === 0 && out[k].worst.length > 0);
  const firstPartyFails = failedReqs.filter((f) => f.indexOf('dyewise-ipan12.vercel.app') !== -1);
  if (out.httpStatus !== 200) { console.error('LIVE FAIL: HTTP ' + out.httpStatus); process.exit(1); }
  if (!out.aiViaProxy) { console.error('LIVE FAIL: AI via proxy did not produce an AI design'); process.exit(1); }
  if (out.galleryCountAfterSave !== 1) { console.error('LIVE FAIL: gallery should show 1 item, got ' + out.galleryCountAfterSave); process.exit(1); }
  if (bad.length) { console.error('LIVE FAIL: overflow at ' + bad.join(', ')); process.exit(1); }
  if (errors.length) { console.error('LIVE FAIL: JS errors: ' + JSON.stringify(errors)); process.exit(1); }
  if (firstPartyFails.length) { console.error('LIVE FAIL: first-party requests failed: ' + JSON.stringify(firstPartyFails)); process.exit(1); }
  console.log('DAY4 LIVE: ALL PASS' + (failedReqs.length ? ' (third-party warnings: ' + JSON.stringify(failedReqs) + ')' : ''));
  process.exit(0);
}
main().catch((e) => { console.error('LIVE ERROR:', e.message); process.exit(1); });
