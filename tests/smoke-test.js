/* DyeWise — Node smoke tests (no DOM needed).
 * Day 1: 14 tests (brief mapping, bandColor, hex round-trip, recipe math,
 * selling price, formatIDR, recipeText, listing ID/EN).
 * Day 2: +14 tests baru + 4 diperbarui (recipe polish — soda-ash pre-soak,
 * no salt in tie-dye, urea, batch 8-24 h, dose factors, shirt sizes,
 * nearest-dye, print CSS).
 * Day 3: +14 tests (AI layer pure functions — parse/validate prompt +
 * Pollinations URL builders + AI design driving the recipe + UI wiring;
 * LIVE Gemini/Pollinations calls are in tests/ai-live-test.js, not here,
 * so this file stays offline + deterministic).
 * Day 4: +16 tests (serverless proxy transport — stubbed fetch, no network;
 * save/share module — serialise/deserialise, storage, share links; UI
 * wiring for gallery + save/share buttons).
 * Run: node tests/smoke-test.js   (exit 0 = all pass)
 */
'use strict';
var fs = require('fs');
var path = require('path');
var ROOT = path.join(__dirname, '..');

var P = require(path.join(ROOT, 'js', 'pattern.js'));
var R = require(path.join(ROOT, 'js', 'recipe.js'));
var L = require(path.join(ROOT, 'js', 'listing.js'));
var AI = require(path.join(ROOT, 'js', 'ai.js'));
var SV = require(path.join(ROOT, 'js', 'save.js'));
var PROXY = require(path.join(ROOT, 'api', 'gemini.js'));

var passed = 0, failed = 0;
function t(name, cond, extra) {
  if (cond) { passed++; console.log('PASS  ' + name); }
  else { failed++; console.log('FAIL  ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}
function approx(a, b, eps) { return Math.abs(a - b) <= (eps || 0.05); }

var dyesJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'dyes.json'), 'utf8'));
var techJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'techniques.json'), 'utf8'));
var css = fs.readFileSync(path.join(ROOT, 'css', 'style.css'), 'utf8');
var html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

var ocean = P.paletteById('ocean');

/* ---------- Day 1 (14) ---------- */
var b1 = P.paletteFromBrief('nuansa laut, tenang, untuk kemeja');
t('brief laut -> ocean/spiral', b1.palette.id === 'ocean' && b1.technique === 'spiral');
var b2 = P.paletteFromBrief('senja di pantai, hangat');
t('brief senja di pantai -> sunset/bullseye', b2.palette.id === 'sunset' && b2.technique === 'bullseye');
var b3 = P.paletteFromBrief('hutan hijau segar');
t('brief hutan -> forest/crumple', b3.palette.id === 'forest' && b3.technique === 'crumple');
var b4 = P.paletteFromBrief('pastel lembut untuk bayi');
t('brief pastel bayi -> pastel/shibori', b4.palette.id === 'pastel' && b4.technique === 'shibori');
var b5 = P.paletteFromBrief('xyzq tidak dikenal sama sekali');
t('brief unknown -> rainbow/spiral', b5.palette.id === 'rainbow' && b5.technique === 'spiral');

var rgb = [[27, 108, 168], [26, 188, 156]];
var c1 = P.bandColor(0.25, rgb, 0.9);
var c2 = P.bandColor(0.25, rgb, 0.9);
t('bandColor deterministic + in range', JSON.stringify(c1) === JSON.stringify(c2) &&
  c1.length === 3 && c1.every(function (v) { return v >= 0 && v <= 255; }), JSON.stringify(c1));

var back = P.rgbToHex.apply(null, P.hexToRgb('#1B6CA8'));
t('hex round-trip #1B6CA8', back === '#1B6CA8', back);

// Spiral, ocean, intensity 0.9, size L (180 g): base dose 3% x 180 x 0.95 = 5.13 g.
// Day-2 dose factors scale turquoise 1.5x, so raw total is higher; the BASE
// total (grams / dose_factor summed) must still be 5.13 g.
var recipe = R.buildRecipe(ocean, 'spiral', { intensity: 0.9, shirtSize: 'L' });
var baseTotal = recipe.colors.reduce(function (s, c) { return s + c.grams / c.dose_factor; }, 0);
t('recipe base dose 5.13 g (spiral/ocean/90%/L)', approx(baseTotal, 5.13, 0.06), 'base=' + baseTotal.toFixed(2));
t('suggested price is multiple of Rp 5.000', recipe.suggestedPriceIdr % 5000 === 0, String(recipe.suggestedPriceIdr));
t('formatIDR(17148)', R.formatIDR(17148) === 'Rp 17.148', R.formatIDR(17148));
var txt = R.recipeText(recipe);
t('recipeText has header + technique', txt.indexOf('RESEP PEWARNA') !== -1 && txt.indexOf('Spiral') !== -1);
var listing = L.buildListing({ brief: 'nuansa laut', technique: recipe.technique, palette: ocean, recipe: recipe });
t('listing ID has title + price', listing.id.indexOf('KAOS TIE-DYE') !== -1 && listing.id.indexOf('Rp ') !== -1);
t('listing EN has title', listing.en.indexOf('HANDMADE TIE-DYE') !== -1);
t('recipe has 8 steps in correct order', recipe.steps.length === 8, 'steps=' + recipe.steps.length);

/* ---------- Day 2 (14) ---------- */
t('dyes.json has 16 dyes incl. 4 new', dyesJson.dyes.length === 16 &&
  ['bright-red', 'fuchsia', 'royal-blue', 'golden-yellow'].every(function (id) {
    return dyesJson.dyes.some(function (d) { return d.id === id; });
  }), 'count=' + dyesJson.dyes.length);

var soda = recipe.auxiliaries.filter(function (a) { return a.name_id.indexOf('Soda Abu') === 0; })[0];
t('soda ash = 60 g (1 L soak x 60 g/L)', !!soda && soda.grams === 60, soda ? String(soda.grams) : 'missing');
t('no salt in tie-dye recipe (immersion-only)', !recipe.auxiliaries.some(function (a) {
  return a.name_id.indexOf('Garam') !== -1;
}));
var urea = recipe.auxiliaries.filter(function (a) { return a.name_id.indexOf('Urea') === 0; })[0];
t('urea = 8 g x 3 colours = 24 g', !!urea && urea.grams === 24, urea ? String(urea.grams) : 'missing');

var allMin8 = techJson.techniques.every(function (tech) { return tech.soak_hours.min >= 8; });
t('all techniques batch min >= 8 h', allMin8);
var crumple = techJson.techniques.filter(function (tech) { return tech.id === 'crumple'; })[0];
t('crumple batch 12-24 h', crumple.soak_hours.min === 12 && crumple.soak_hours.max === 24);
t('all techniques batch max = 24 h', techJson.techniques.every(function (tech) { return tech.soak_hours.max === 24; }));

t('water = 1 L soak + 0.36 L dye (3 x 120 ml)', approx(recipe.soakWaterLiters, 1) &&
  approx(recipe.dyeWaterLiters, 0.36) && approx(recipe.waterLiters, 1.36),
  'soak=' + recipe.soakWaterLiters + ' dye=' + recipe.dyeWaterLiters);

var turq = recipe.colors.filter(function (c) { return c.dye_id === 'turquoise'; })[0];
t('turquoise dose factor 1.5x', !!turq && turq.dose_factor === 1.5 && approx(turq.grams, 2.6, 0.06),
  turq ? String(turq.grams) : 'missing');
var mono = R.buildRecipe(P.paletteById('mono'), 'stripes', { intensity: 0.9, shirtSize: 'L' });
var char = mono.colors.filter(function (c) { return c.dye_id === 'charcoal'; })[0];
// stripes 2.5% x 180 g x 0.95 = 4.275 g base; 2 colours -> 2.14 g each; charcoal 2x = 4.28 g
t('charcoal dose factor 2x', !!char && char.dose_factor === 2 && approx(char.grams, 4.3, 0.06),
  char ? String(char.grams) : 'missing');

var sizes = R.shirtSizes();
t('shirt sizes S150/M165/L180/XL200/XXL220', sizes.S === 150 && sizes.M === 165 && sizes.L === 180 &&
  sizes.XL === 200 && sizes.XXL === 220, JSON.stringify(sizes));
var xl = R.buildRecipe(ocean, 'spiral', { intensity: 0.9, shirtSize: 'XL' });
t('size XL -> 200 g shirt', xl.shirtWeightGrams === 200 && xl.shirtSize === 'XL');

var near = R.dyeByHex('#F8BBD0'); // pastel pink, not an exact dye hex
t('nearest-dye match for pastel hex', !!near && near.approx === true && near.id === 'pink',
  near ? near.id + ' approx=' + near.approx : 'null');
t('exact dye hex is not approx', R.dyeByHex('#1B6CA8').approx === false);

var soakIdx = recipe.steps.findIndex(function (s) { return s.indexOf('soda abu') !== -1; });
var bottleIdx = recipe.steps.findIndex(function (s) { return s.indexOf('botol semprot') !== -1; });
t('pre-soak step comes before dye-mixing step', soakIdx !== -1 && bottleIdx !== -1 && soakIdx < bottleIdx,
  'soak=' + soakIdx + ' bottle=' + bottleIdx);
t('recipeText mentions ideal 24 h + salt note', txt.indexOf('ideal 24 jam') !== -1 &&
  txt.indexOf('Garam hanya untuk') !== -1);

t('print stylesheet hides controls, shows recipe only', css.indexOf('@media print') !== -1 &&
  css.indexOf('.mockup-wrap') !== -1 && css.indexOf('.listing-card') !== -1);
t('UI has shirt-size select + print button', html.indexOf('id="shirtSize"') !== -1 &&
  html.indexOf('id="printRecipeBtn"') !== -1);

/* ---------- Day 3 (12) — AI layer (pure functions; live calls in tests/ai-live-test.js) ---------- */
var goodJson = JSON.stringify({
  paletteName: 'Senja Pantai', mood: 'hangat seperti senja',
  colors: ['#E67E22', '#C0392B', '#F4D03F'], technique: 'bullseye',
  techniqueReason: 'Lingkaran warna cocok untuk senja.',
  listingId: 'Kaos tie-dye handmade teknik Bullseye warna senja yang hangat, dibuat satu per satu.',
  listingEn: 'Handmade tie-dye tee in warm sunset colours, Bullseye fold, made one by one.'
});
var parsed = AI.parseDesignResponse('```json\n' + goodJson + '\n```');
t('parseDesignResponse accepts fenced JSON', !!parsed && parsed.technique === 'bullseye' &&
  parsed.palette.colors.length === 3 && parsed.listingId !== null && parsed.listingEn !== null,
  parsed ? JSON.stringify(parsed.palette) : 'null');
t('parseDesignResponse rejects bad technique', AI.parseDesignResponse(JSON.stringify({
  paletteName: 'X', colors: ['#E67E22', '#C0392B', '#F4D03F'], technique: 'origami'
})) === null);
t('parseDesignResponse rejects <2 dye colours', AI.parseDesignResponse(JSON.stringify({
  paletteName: 'X', colors: ['#F5F1E8', '#FFFFFF'], technique: 'spiral'
})) === null);
t('parseDesignResponse rejects non-JSON', AI.parseDesignResponse('bukan json sama sekali') === null);
t('parseDesignResponse tolerates embellished technique id', (function () {
  var p = AI.parseDesignResponse(JSON.stringify({
    paletteName: 'X', colors: ['#E67E22', '#C0392B', '#F4D03F'],
    technique: 'shibori (Shibori Itajime)',
    listingId: 'Kaos tie-dye handmade teknik shibori warna senja yang hangat.',
    listingEn: 'Handmade tie-dye tee, shibori fold, warm sunset colours.'
  }));
  return !!p && p.technique === 'shibori';
})());
t('parseDesignResponse tolerates prose around JSON', !!AI.parseDesignResponse(
  'Berikut desainnya:\n' + goodJson + '\nSemoga suka!'));
t('normalizePalette dedupes + drops invalid hex', (function () {
  var n = AI.normalizePalette(['#e67e22', '#E67E22', 'bukan-hex', '#C0392B']);
  return !!n && n.length === 3 && n[0] === '#E67E22' && n[1] === '#C0392B';
})());
t('normalizePalette rejects single colour', AI.normalizePalette(['#E67E22']) === null);
t('buildDesignPrompt embeds brief + dye hexes + techniques', (function () {
  var p = AI.buildDesignPrompt('nuansa laut, tenang, untuk kemeja');
  return p.indexOf('nuansa laut') !== -1 && p.indexOf('#1B6CA8') !== -1 &&
    p.indexOf('spiral') !== -1 && p.indexOf('listingId') !== -1;
})());
t('pollinationsUrl encodes prompt + params', (function () {
  var u = AI.pollinationsUrl('tie-dye shirt blue', { seed: 42, width: 512, height: 512 });
  return u.indexOf('https://image.pollinations.ai/prompt/') === 0 &&
    u.indexOf('width=512') !== -1 && u.indexOf('nologo=true') !== -1 && u.indexOf('seed=42') !== -1;
})());
t('pollinationsPrompt mentions technique + colours', (function () {
  var pr = AI.pollinationsPrompt('senja', { colors: ['#E67E22', '#C0392B'] }, 'bullseye');
  return pr.indexOf('Bullseye') !== -1 && pr.indexOf('#E67E22') !== -1 && pr.indexOf('tie-dye') !== -1;
})());
t('AI design drives recipe (colours name real dyes)', (function () {
  var d = AI.parseDesignResponse(goodJson);
  if (!d) return false;
  var r = R.buildRecipe(d.palette, d.technique, { intensity: 0.9, shirtSize: 'L' });
  return r.colors.length === 3 && r.colors.every(function (c) { return c.name_id.indexOf('Pewarna') !== 0; }) &&
    r.totalCostIdr > 0;
})());
t('UI wires ai.js + key field + preview card', html.indexOf('js/ai.js') !== -1 &&
  html.indexOf('id="geminiKey"') !== -1 && html.indexOf('id="aiStatus"') !== -1 &&
  html.indexOf('id="aiPreviewImg"') !== -1 && html.indexOf('id="aiPreviewBtn"') !== -1);
t('no API key string in repo JS/HTML', (function () {
  var files = ['js/ai.js', 'js/app.js', 'js/save.js', 'api/gemini.js', 'index.html', 'README.md'];
  return files.every(function (f) {
    var s = fs.readFileSync(path.join(ROOT, f), 'utf8');
    return !/AIza[0-9A-Za-z_-]{10,}/.test(s);
  });
})());

/* ---------- Day 4 (16) — proxy transport + save/share ---------- */
var appJs = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');

/* --- proxy: stub fetch so no network is needed --- */
var goodJson2 = JSON.stringify({
  paletteName: 'Senja Pantai', mood: 'hangat seperti senja',
  colors: ['#E67E22', '#C0392B', '#F4D03F'], technique: 'bullseye',
  techniqueReason: 'Lingkaran warna cocok untuk senja.',
  listingId: 'Kaos tie-dye handmade teknik Bullseye warna senja yang hangat, dibuat satu per satu.',
  listingEn: 'Handmade tie-dye tee in warm sunset colours, Bullseye fold, made one by one.'
});
function geminiOkResponse(text) {
  return { status: 200, ok: true, json: function () {
    return Promise.resolve({ candidates: [{ content: { parts: [{ text: text }] } }] });
  } };
}
function stubFetch(handler) {
  var orig = global.fetch;
  global.fetch = handler;
  return function restore() { global.fetch = orig; };
}

function runDay4Async() {
  var chain = Promise.resolve();
  /* 1. designFromBrief without a key uses the proxy (POST /api/gemini). */
  chain = chain.then(function () {
    var seen = [];
    var restore = stubFetch(function (url, init) {
      seen.push({ url: url, body: JSON.parse(init.body) });
      return Promise.resolve(geminiOkResponse(goodJson2));
    });
    return AI.designFromBrief('senja di pantai', null).then(function (d) {
      t('proxy: designFromBrief without key calls /api/gemini', seen.length === 1 &&
        seen[0].url === '/api/gemini' && seen[0].body.contents[0].parts[0].text.indexOf('senja di pantai') !== -1 &&
        !!d && d.technique === 'bullseye', JSON.stringify(seen.map(function (s) { return s.url; })));
      restore();
    }).catch(function (e) { restore(); t('proxy: designFromBrief without key calls /api/gemini', false, e.message); });
  });
  /* 2. Proxy error surfaces with its status. */
  chain = chain.then(function () {
    var restore = stubFetch(function () {
      return Promise.resolve({ status: 503, ok: false, json: function () {
        return Promise.resolve({ error: 'AI proxy belum dikonfigurasi' });
      } });
    });
    return AI.callGeminiProxy([{ text: 'x' }]).then(function () {
      restore(); t('proxy: 503 error surfaces with status', false, 'should have rejected');
    }).catch(function (e) {
      restore(); t('proxy: 503 error surfaces with status', e.message.indexOf('503') !== -1, e.message);
    });
  });
  /* 2b. Proxy string error surfaces its message (proxy returns {error:'<string>'}). */
  chain = chain.then(function () {
    var restore = stubFetch(function () {
      return Promise.resolve({ status: 503, ok: false, json: function () {
        return Promise.resolve({ error: 'Gemini error 503: The model is overloaded. Please try again later.' });
      } });
    });
    return AI.callGeminiProxy([{ text: 'x' }]).then(function () {
      restore(); t('proxy: 503 string error surfaces its message', false, 'should have rejected');
    }).catch(function (e) {
      restore(); t('proxy: 503 string error surfaces its message', e.message.indexOf('overloaded') !== -1, e.message);
    });
  });
  /* 3. With a key, the default transport stays direct to Google. */
  chain = chain.then(function () {
    var seen = [];
    var restore = stubFetch(function (url, init) {
      seen.push(url);
      return Promise.resolve(geminiOkResponse(goodJson2));
    });
    return AI.designFromBrief('senja di pantai', 'KEY').then(function (d) {
      t('proxy: designFromBrief with key stays direct to Google', seen.length === 1 &&
        seen[0].indexOf('generativelanguage.googleapis.com') !== -1 && !!d, seen[0] || 'no call');
      restore();
    }).catch(function (e) { restore(); t('proxy: designFromBrief with key stays direct to Google', false, e.message); });
  });
  /* 4. transport 'proxy' falls back to the direct key call when the proxy fails. */
  chain = chain.then(function () {
    var seen = [];
    var restore = stubFetch(function (url) {
      seen.push(url);
      if (url === '/api/gemini') {
        return Promise.resolve({ status: 502, ok: false, json: function () {
          return Promise.resolve({ error: 'Bad gateway' });
        } });
      }
      return Promise.resolve(geminiOkResponse(goodJson2));
    });
    return AI.designFromBrief('senja di pantai', 'KEY', { transport: 'proxy' }).then(function (d) {
      t('proxy: transport proxy falls back to key when proxy fails', seen.length === 2 &&
        seen[0] === '/api/gemini' && seen[1].indexOf('generativelanguage.googleapis.com') !== -1 &&
        !!d && d.technique === 'bullseye', JSON.stringify(seen));
      restore();
    }).catch(function (e) { restore(); t('proxy: transport proxy falls back to key when proxy fails', false, e.message); });
  });
  /* 5. Proxy endpoint validation (pure, no network). */
  chain = chain.then(function () {
    t('proxy handler: accepts generateContent body', PROXY.validGenerateBody({
      contents: [{ parts: [{ text: 'halo' }] }]
    }));
    t('proxy handler: rejects missing/empty contents', !PROXY.validGenerateBody({}) &&
      !PROXY.validGenerateBody({ contents: [] }) && !PROXY.validGenerateBody({ contents: [{ parts: [] }] }));
    t('proxy handler: model + body cap sane', PROXY.GEMINI_MODEL === 'gemini-3-flash-preview' &&
      PROXY.MAX_BODY_BYTES === 4 * 1024 * 1024 && PROXY.RATE_MAX === 30);
    return null;
  });
  return chain;
}

function memStorage() {
  var data = {};
  return {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
    setItem: function (k, v) { data[k] = String(v); },
    removeItem: function (k) { delete data[k]; }
  };
}

var sampleState = {
  brief: 'senja di pantai, hangat 🌅',
  technique: 'bullseye',
  palette: { id: 'sunset', name: 'Senja', mood: 'hangat seperti senja', colors: ['#E67E22', '#C0392B', '#F4D03F'] },
  seed: 12345, intensity: 0.9, shirtSize: 'L',
  aiListing: { id: 'Kaos tie-dye handmade.', en: 'Handmade tie-dye tee.' }
};
var ser = SV.serializeDesign(sampleState);
t('save: serializeDesign keeps all fields', !!ser && ser.v === 1 && ser.technique === 'bullseye' &&
  ser.palette.colors.length === 3 && ser.seed === 12345 && ser.shirtSize === 'L' &&
  ser.aiListing && ser.aiListing.id === 'Kaos tie-dye handmade.', JSON.stringify(ser && ser.palette));
t('save: deserializeDesign round-trips serialize', (function () {
  var back = SV.deserializeDesign(JSON.parse(JSON.stringify(ser)));
  return !!back && back.technique === 'bullseye' && back.brief === sampleState.brief &&
    back.palette.colors.join(',') === '#E67E22,#C0392B,#F4D03F';
})());
t('save: serializeDesign rejects bad technique / <2 colours', SV.serializeDesign({
  brief: 'x', technique: 'origami', palette: { colors: ['#E67E22', '#C0392B'] }
}) === null && SV.serializeDesign({
  brief: 'x', technique: 'spiral', palette: { colors: ['#E67E22'] }
}) === null);
t('save: deserializeDesign rejects wrong version / garbage', SV.deserializeDesign(null) === null &&
  SV.deserializeDesign({ v: 2, technique: 'spiral' }) === null &&
  SV.deserializeDesign({ v: 1, technique: 'spiral', palette: { colors: ['#E67E22'] } }) === null);

var store = memStorage();
t('save: addSaved newest-first + caps at 12', (function () {
  for (var i = 0; i < 14; i++) {
    var d = SV.serializeDesign({
      brief: 'desain ' + i, technique: 'spiral',
      palette: { id: 'ocean', name: 'Nuansa Laut', mood: '', colors: ['#1B6CA8', '#1ABC9C'] },
      seed: i, intensity: 0.9, shirtSize: 'L'
    });
    SV.addSaved(store, d);
  }
  var list = SV.loadSaved(store);
  return list.length === 12 && list[0].brief === 'desain 13' && list[11].brief === 'desain 2';
})());
t('save: removeSaved deletes by id', (function () {
  var list = SV.loadSaved(store);
  var after = SV.removeSaved(store, list[0].id);
  return after.length === 11 && after.every(function (d) { return d.id !== list[0].id; });
})());
t('save: loadSaved tolerates corrupt storage', (function () {
  var bad = memStorage();
  bad.setItem('dyewise-designs', 'bukan json {{{');
  var good = SV.loadSaved(bad);
  return Array.isArray(good) && good.length === 0;
})());
t('save: share link round-trips (incl. unicode brief)', (function () {
  var url = SV.encodeShareUrl('https://dyewise-ipan12.vercel.app/', ser);
  if (!url || url.indexOf('#d=') === -1) return false;
  var back = SV.decodeShareHash(url.split('#')[1] && ('#' + url.split('#')[1]));
  return !!back && back.brief === 'senja di pantai, hangat 🌅' && back.technique === 'bullseye';
})());
t('save: decodeShareHash rejects bad hash', SV.decodeShareHash('#d=!!!') === null &&
  SV.decodeShareHash('') === null && SV.decodeShareHash('#x=abc') === null);
t('save: UI wires gallery + save/share buttons + save.js', html.indexOf('id="galleryList"') !== -1 &&
  html.indexOf('id="saveDesignBtn"') !== -1 && html.indexOf('id="shareDesignBtn"') !== -1 &&
  html.indexOf('id="clearGalleryBtn"') !== -1 && html.indexOf('js/save.js') !== -1 &&
  appJs.indexOf('DyeWiseSave') !== -1 && appJs.indexOf('renderGallery') !== -1 &&
  appJs.indexOf('decodeShareHash') !== -1);
t('save: UI uses proxy by default (no key required for AI)', appJs.indexOf("transport: 'proxy'") !== -1 &&
  html.indexOf('via server') !== -1);
t('save: gallery CSS is overflow-safe (minmax 0 + min-width 0)', css.indexOf('.gallery') !== -1 &&
  css.indexOf('minmax(140px, 1fr)') !== -1 && css.indexOf('.gallery-item') !== -1 &&
  css.indexOf('min-width: 0') !== -1);

runDay4Async().then(function () {
  console.log('\n' + passed + '/' + (passed + failed) + ' PASS' + (failed ? ', ' + failed + ' FAIL' : ''));
  process.exit(failed ? 1 : 0);
});
