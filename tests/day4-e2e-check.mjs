/* DyeWise day-4 E2E (dev tool).
 * 1. AI via server proxy WITHOUT any key: click Generate -> Gemini design
 *    arrives through /api/gemini (local harness) -> mockup + recipe + listing.
 * 2. Save/share/gallery: save 2 designs -> gallery shows 2 -> open one ->
 *    delete one -> 1 left. Share link round-trips via #d= hash.
 * 3. Horizontal overflow at 360px / 390px / 1280px (mobile:true AND
 *    mobile:false at the small widths — day-3 lesson: mobile:true can hide
 *    real overflow) -> 0 offending elements.
 * 4. Screenshots: day4-ai-desktop.png, day4-gallery-desktop.png,
 *    day4-mobile-360.png, day4-mobile-gallery.png, day4-ai-mobile.png.
 * Requires: tests/day4-local-server.mjs running on :8124 (it serves the
 * app + the real proxy handler with the real key from .env, never printed).
 * Run: node tests/day4-e2e-check.mjs
 */
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SHOT = path.join(ROOT, 'assets', 'screenshots');
const APP_URL = 'http://127.0.0.1:8124/index.html';

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function overflowProbe(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const bad = [];
    document.querySelectorAll('body *').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.right > vw + 1 || r.left < -1) {
        bad.push({ tag: el.tagName, id: el.id || '', cls: String(el.className && el.className.baseVal === undefined ? el.className : ''), left: Math.round(r.left), right: Math.round(r.right) });
      }
    });
    bad.sort((a, b) => b.right - a.right);
    return { innerWidth: vw, scrollWidth: document.documentElement.scrollWidth, worst: bad.slice(0, 8) };
  });
}

async function main() {
  const spki = execSync("openssl x509 -in /etc/ssl/certs/hatch-egress-ca.pem -pubkey -noout | openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | base64", { encoding: 'utf8' }).trim();
  console.log('SPKI (fresh):', spki.slice(0, 12) + '…');
  const browser = await chromium.launch({
    executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
    proxy: { server: 'http://127.0.0.1:18082', bypass: 'localhost,127.0.0.1' },
    args: ['--no-sandbox', '--ignore-certificate-errors', `--ignore-certificate-errors-spki-list=${spki}`]
  });
  const out = {};
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  const page = await ctx.newPage();
  const errors = [];      // real JS exceptions — fail the run
  const failedReqs = [];  // failed network loads — fail only for first-party
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('response', (r) => {
    if (r.status() >= 400) failedReqs.push(r.status() + ' ' + r.url().slice(0, 120));
  });

  // --- 1. AI via proxy, no key at all ---
  await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });
  await sleep(2500);
  out.noKeyAtStart = await page.evaluate(() => ({
    hasKey: !!localStorage.getItem('dyewise-gemini-key'),
    status: document.getElementById('aiStatus').textContent.slice(0, 120)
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
  out.listingIdHead = await page.evaluate(() => document.getElementById('listingId').value.slice(0, 160));
  out.listingEnHead = await page.evaluate(() => document.getElementById('listingEn').value.slice(0, 160));
  out.aiViaProxy = status.indexOf('via server') !== -1 && out.designMeta.indexOf('AI Gemini') !== -1;
  // Pollinations preview (best effort — network may be slow).
  for (let i = 0; i < 10; i++) {
    await sleep(2000);
    const st = await page.evaluate(() => {
      const im = document.getElementById('aiPreviewImg');
      return { done: im.complete, nw: im.naturalWidth, note: document.getElementById('aiPreviewNote').textContent };
    });
    if (st.done && st.nw > 0) { out.pollinations = st; break; }
    out.pollinations = st;
  }
  await page.screenshot({ path: path.join(SHOT, 'day4-ai-desktop.png') });

  // --- 2. Save 2 designs, gallery, open, share, delete ---
  await page.click('#saveDesignBtn');
  await sleep(500);
  out.saveNote1 = await page.evaluate(() => document.getElementById('saveNote').textContent);
  await page.evaluate(() => {
    document.getElementById('brief').value = 'senja di pantai, hangat';
  });
  await page.click('#generateBtn');
  for (let i = 0; i < 30; i++) {
    await sleep(2000);
    status = await page.evaluate(() => document.getElementById('aiStatus').textContent);
    if (status.indexOf('thinking') === -1) break;
  }
  out.aiStatusSecondGenerate = status;
  await page.click('#saveDesignBtn');
  await sleep(500);
  out.galleryCountAfter2Saves = await page.evaluate(() => document.querySelectorAll('.gallery-item').length);
  out.galleryNames = await page.evaluate(() => Array.from(document.querySelectorAll('.gallery-name')).map((e) => e.textContent));
  await page.evaluate(() => document.querySelector('.gallery-card').scrollIntoView());
  await sleep(800);
  await page.screenshot({ path: path.join(SHOT, 'day4-gallery-desktop.png') });
  // Share link round-trip: build the URL of the first gallery item and load it.
  const shareUrl = await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('.gallery-actions .btn'));
    return window.DyeWiseSave.encodeShareUrl(window.location.href,
      window.DyeWiseSave.loadSaved(window.localStorage)[0]);
  });
  out.shareUrlHasHash = typeof shareUrl === 'string' && shareUrl.indexOf('#d=') !== -1;
  /* Force a REAL reload: goto() to a URL that differs only by hash is a
   * same-document navigation (no reload, no init) — go via about:blank. */
  await page.goto('about:blank');
  await page.goto(shareUrl, { waitUntil: 'domcontentloaded' });
  await sleep(2500);
  out.sharedDesignLoaded = await page.evaluate(() => ({
    note: document.getElementById('saveNote').textContent.slice(0, 80),
    meta: document.getElementById('designMeta').textContent.slice(0, 120)
  }));
  // Back to the gallery, delete one item.
  await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });
  await sleep(2500);
  await page.evaluate(() => {
    const items = document.querySelectorAll('.gallery-item');
    if (items.length) items[0].querySelector('.btn.danger').click();
  });
  await sleep(500);
  out.galleryCountAfterDelete = await page.evaluate(() => document.querySelectorAll('.gallery-item').length);

  // --- 3. Overflow probes ---
  for (const [w, mobile] of [[360, false], [360, true], [390, false], [390, true], [1280, false]]) {
    await page.setViewportSize({ width: w, height: 844 });
    // emulate mobile flag via CDP session (viewport size alone keeps mobile:false)
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: 844, deviceScaleFactor: mobile ? 2 : 1, mobile });
    await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });
    await sleep(3000);
    out['overflow_' + w + '_mobile' + mobile] = await overflowProbe(page);
    if (w === 360 && mobile) {
      await page.screenshot({ path: path.join(SHOT, 'day4-mobile-360.png') });
      await page.evaluate(() => document.querySelector('.gallery-card').scrollIntoView());
      await sleep(800);
      await page.screenshot({ path: path.join(SHOT, 'day4-mobile-gallery.png') });
    }
    if (w === 390 && !mobile) {
      await page.evaluate(() => { document.getElementById('brief').value = 'nuansa laut, tenang'; });
      await page.click('#generateBtn');
      for (let i = 0; i < 30; i++) {
        await sleep(2000);
        status = await page.evaluate(() => document.getElementById('aiStatus').textContent);
        if (status.indexOf('thinking') === -1) break;
      }
      out.aiStatusMobile390 = status;
      await sleep(1500);
      await page.screenshot({ path: path.join(SHOT, 'day4-ai-mobile.png') });
    }
  }

  out.jsErrors = errors.length ? errors : 'NONE';
  out.failedRequests = failedReqs.length ? failedReqs : 'NONE';
  console.log(JSON.stringify(out, null, 2));
  await browser.close();

  const bad = Object.keys(out).filter((k) => k.indexOf('overflow_') === 0 && out[k].worst.length > 0);
  const firstPartyFails = failedReqs.filter((f) => f.indexOf('127.0.0.1:8124') !== -1);
  if (!out.aiViaProxy) { console.error('E2E FAIL: AI via proxy did not produce an AI design'); process.exit(1); }
  if (out.galleryCountAfter2Saves !== 2) { console.error('E2E FAIL: gallery should show 2 items, got ' + out.galleryCountAfter2Saves); process.exit(1); }
  if (out.galleryCountAfterDelete !== 1) { console.error('E2E FAIL: gallery should show 1 item after delete, got ' + out.galleryCountAfterDelete); process.exit(1); }
  if (!out.shareUrlHasHash) { console.error('E2E FAIL: share URL has no #d= hash'); process.exit(1); }
  if (out.sharedDesignLoaded.note.indexOf('Shared design loaded') === -1) { console.error('E2E FAIL: shared design did not load from #d= hash'); process.exit(1); }
  if (bad.length) { console.error('E2E FAIL: overflow at ' + bad.join(', ')); process.exit(1); }
  if (errors.length) { console.error('E2E FAIL: JS errors: ' + JSON.stringify(errors)); process.exit(1); }
  if (firstPartyFails.length) { console.error('E2E FAIL: first-party requests failed: ' + JSON.stringify(firstPartyFails)); process.exit(1); }
  console.log('DAY4 E2E: ALL PASS' + (failedReqs.length ? ' (third-party warnings: ' + JSON.stringify(failedReqs) + ')' : ''));
  process.exit(0);
}
main().catch((e) => { console.error('E2E ERROR:', e.message); process.exit(1); });
