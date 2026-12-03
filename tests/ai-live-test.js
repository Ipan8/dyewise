/* DyeWise — LIVE AI test (day 3). Proves the Gemini + Pollinations calls
 * really work end-to-end (not mocks): real brief -> real Gemini 3 Flash
 * response -> validated design -> recipe from AI colours; real photo ->
 * Gemini vision; real Pollinations image fetch (HTTP 200 + image bytes).
 *
 * The Gemini key is read at runtime from ~/workspace/gemini-api/.env and
 * NEVER printed or logged (only its presence/length class is reported).
 * Run: node tests/ai-live-test.js   (exit 0 = all pass)
 * Requires network. Not part of tests/smoke-test.js (offline).
 */
'use strict';
var fs = require('fs');
var path = require('path');
var ROOT = path.join(__dirname, '..');

var AI = require(path.join(ROOT, 'js', 'ai.js'));
var R = require(path.join(ROOT, 'js', 'recipe.js'));

var passed = 0, failed = 0;
function t(name, cond, extra) {
  if (cond) { passed++; console.log('PASS  ' + name); }
  else { failed++; console.log('FAIL  ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}
function done() {
  console.log('\n' + passed + '/' + (passed + failed) + ' PASS' + (failed ? ', ' + failed + ' FAIL' : ''));
  process.exit(failed ? 1 : 0);
}

function readKey() {
  var envPath = path.join(process.env.HOME || '/home/hatch', 'workspace', 'gemini-api', '.env');
  var raw = fs.readFileSync(envPath, 'utf8');
  var m = /^GEMINI_API_KEY=(.+)$/m.exec(raw);
  return m ? m[1].trim() : '';
}

var key = readKey();
t('Gemini key present in ~/workspace/gemini-api/.env (length ' + key.length + ', not shown)', key.length > 20);
if (!key) { console.log('No key — cannot run live tests.'); done(); }

var brief = 'nuansa laut, tenang, untuk kemeja';
console.log('Brief: "' + brief + '" — calling Gemini 3 Flash (' + AI.GEMINI_MODEL + ')...');

AI.designFromBrief(brief, key, { timeoutMs: 60000 }).then(function (design) {
  console.log('Gemini design: palette "' + design.palette.name + '" ' +
    JSON.stringify(design.palette.colors) + ' · technique ' + design.technique);
  t('live Gemini returns validated design', !!design && !!design.palette &&
    design.palette.colors.length >= 3 && AI.TECHNIQUE_IDS.indexOf(design.technique) !== -1);
  t('live Gemini listing ID + EN non-empty', !!(design.listingId && design.listingId.length > 20) &&
    !!(design.listingEn && design.listingEn.length > 20));
  var recipe = R.buildRecipe(design.palette, design.technique, { intensity: 0.9, shirtSize: 'L' });
  console.log('Recipe from AI palette: ' + recipe.colors.map(function (c) {
    return c.name_id + ' ' + c.grams + 'g';
  }).join(' · ') + ' · total ' + recipe.totalCostFormatted);
  t('live AI palette drives a real recipe', recipe.colors.length >= 2 &&
    recipe.totalCostIdr > 0 && recipe.suggestedPriceIdr > recipe.totalCostIdr);

  // Vision: real Landoo photo -> Gemini describes palette + technique.
  var photoPath = path.join(ROOT, 'assets', 'photos', 'landoo-spiral-01.jpg');
  var b64 = fs.readFileSync(photoPath).toString('base64');
  console.log('Photo vision: ' + path.basename(photoPath) + ' (' + b64.length + ' base64 chars) -> Gemini...');
  return AI.describePhoto('data:image/jpeg;base64,' + b64, key, { timeoutMs: 60000 });
}).then(function (photoDesign) {
  console.log('Gemini photo design: palette "' + photoDesign.palette.name + '" ' +
    JSON.stringify(photoDesign.palette.colors) + ' · technique ' + photoDesign.technique);
  t('live Gemini vision returns validated design from real photo', !!photoDesign &&
    photoDesign.palette.colors.length >= 3 &&
    AI.TECHNIQUE_IDS.indexOf(photoDesign.technique) !== -1);

  // Pollinations: real image fetch for the design.
  var url = AI.pollinationsUrl(
    AI.pollinationsPrompt(brief, { colors: ['#1B6CA8', '#1ABC9C', '#2C3E70'] }, 'spiral'),
    { seed: 7, width: 256, height: 256 });
  console.log('Pollinations URL (truncated): ' + url.slice(0, 90) + '...');
  return fetch(url, { method: 'GET' }).then(function (res) {
    return res.arrayBuffer().then(function (buf) {
      var ct = res.headers.get('content-type') || '';
      console.log('Pollinations: HTTP ' + res.status + ' · ' + ct + ' · ' + buf.byteLength + ' bytes');
      t('live Pollinations returns an image (HTTP 200)', res.status === 200 &&
        ct.indexOf('image/') === 0 && buf.byteLength > 1000);
      done();
    });
  });
}).catch(function (err) {
  console.log('LIVE ERROR: ' + (err && err.message ? err.message : String(err)));
  failed++;
  done();
});
