/* DyeWise — procedural tie-dye pattern engine (canvas, no dependencies).
 * Renders spiral / bullseye / stripes / crumple / shibori patterns from a
 * colour palette, then composites the pattern into a T-shirt mockup.
 * Deterministic: same (technique, palette, seed) => same pattern.
 * Pure helpers are exported for Node smoke tests (module.exports guard).
 */
(function (global) {
  'use strict';

  var BASE_WHITE = '#F5F1E8'; // undyed cotton base

  /* ---------- seeded PRNG (mulberry32) ---------- */
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- colour utils ---------- */
  function hexToRgb(hex) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function rgbToHex(r, g, b) {
    function p(n) { var s = Math.round(n).toString(16); return s.length === 1 ? '0' + s : s; }
    return ('#' + p(r) + p(g) + p(b)).toUpperCase();
  }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function lerpColor(c1, c2, t) {
    return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
  }
  function smoothstep(t) { return t * t * (3 - 2 * t); }

  /* Map a 0..1 band position onto the palette with soft transitions. */
  function bandColor(t, paletteRgb, intensity) {
    var n = paletteRgb.length;
    var pos = ((t % 1) + 1) % 1 * n;
    var i = Math.floor(pos) % n;
    var j = (i + 1) % n;
    var f = smoothstep(pos - Math.floor(pos));
    var c = lerpColor(paletteRgb[i], paletteRgb[j], f);
    var white = hexToRgb(BASE_WHITE);
    return lerpColor(white, c, intensity);
  }

  /* Deterministic per-pixel grain (hash of x,y,seed) in [-1, 1]. */
  function grain(x, y, seed) {
    var h = (x * 374761393 + y * 668265263 + seed * 974634211) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (((h ^ (h >>> 16)) >>> 0) / 4294967296) * 2 - 1;
  }

  /* ---------- preset palettes ---------- */
  var PALETTES = [
    { id: 'ocean',   name: 'Ocean Calm',   name_id: 'Nuansa Laut',  mood: 'calm like the sea',  mood_id: 'tenang seperti laut',  colors: ['#1B6CA8', '#1ABC9C', '#2C3E70', '#F5F1E8'] },
    { id: 'sunset',  name: 'Sunset',       name_id: 'Senja',        mood: 'warm like a sunset', mood_id: 'hangat seperti senja', colors: ['#E67E22', '#C0392B', '#F4D03F', '#8E44AD'] },
    { id: 'forest',  name: 'Forest',       name_id: 'Hutan',        mood: 'fresh like a forest', mood_id: 'segar seperti hutan', colors: ['#2E8B57', '#1ABC9C', '#F4D03F', '#2C3E70'] },
    { id: 'pastel',  name: 'Soft Pastel',  name_id: 'Pastel Lembut', mood: 'soft and sweet',      mood_id: 'lembut dan manis',    colors: ['#F8BBD0', '#FFE082', '#A5D6A7', '#B39DDB'] },
    { id: 'royal',   name: 'Royal',        name_id: 'Royal',        mood: 'bold and deep',        mood_id: 'berani dan dalam',    colors: ['#2C3E70', '#8E44AD', '#1B6CA8', '#C0392B'] },
    { id: 'earth',   name: 'Earth',        name_id: 'Bumi',         mood: 'natural like soil',    mood_id: 'alami seperti tanah', colors: ['#8D6E63', '#E67E22', '#2E8B57', '#F4D03F'] },
    { id: 'mono',    name: 'Monochrome',   name_id: 'Monokrom',     mood: 'minimal and bold',     mood_id: 'minimal dan tegas',   colors: ['#2C2C2C', '#8D6E63', '#F5F1E8'] },
    { id: 'rainbow', name: 'Classic Rainbow', name_id: 'Pelangi Klasik', mood: 'cheerful and busy', mood_id: 'ceria dan ramai', colors: ['#C0392B', '#E67E22', '#F4D03F', '#2E8B57', '#1B6CA8', '#8E44AD'] }
  ];

  function paletteById(id) {
    for (var i = 0; i < PALETTES.length; i++) if (PALETTES[i].id === id) return PALETTES[i];
    return PALETTES[7];
  }

  /* ---------- brief -> palette + technique (deterministic, no AI) ---------- */
  var BRIEF_RULES = [
    { keys: ['senja', 'sunset', 'sore', 'jingga', 'orange', 'matahari'], palette: 'sunset', technique: 'bullseye' },
    { keys: ['laut', 'sea', 'ocean', 'biru', 'blue', 'pantai', 'beach', 'ombak'], palette: 'ocean', technique: 'spiral' },
    { keys: ['hutan', 'forest', 'daun', 'alam', 'green', 'hijau', 'tumbuhan'], palette: 'forest', technique: 'crumple' },
    { keys: ['pastel', 'lembut', 'soft', 'manis', 'bayi', 'baby'], palette: 'pastel', technique: 'shibori' },
    { keys: ['gelap', 'dark', 'hitam', 'black', 'mono', 'minimal'], palette: 'mono', technique: 'stripes' },
    { keys: ['pelangi', 'rainbow', 'ramai', 'ceria', 'colorful', 'warna-warni', 'festival'], palette: 'rainbow', technique: 'spiral' },
    { keys: ['tanah', 'earth', 'coklat', 'brown', 'kopi', 'natural'], palette: 'earth', technique: 'shibori' },
    { keys: ['bunga', 'flower', 'pink', 'merah muda', 'sakura'], palette: 'pastel', technique: 'bullseye' },
    { keys: ['garis', 'stripes', 'lurus'], palette: 'royal', technique: 'stripes' },
    { keys: ['pusaran', 'spiral', 'putar', 'swirl'], palette: 'ocean', technique: 'spiral' }
  ];

  function paletteFromBrief(brief) {
    var text = (brief || '').toLowerCase();
    for (var i = 0; i < BRIEF_RULES.length; i++) {
      var rule = BRIEF_RULES[i];
      for (var k = 0; k < rule.keys.length; k++) {
        if (text.indexOf(rule.keys[k]) !== -1) {
          var p = paletteById(rule.palette);
          return { palette: p, technique: rule.technique, mood: p.mood, matched: rule.keys[k] };
        }
      }
    }
    var def = paletteById('rainbow');
    return { palette: def, technique: 'spiral', mood: def.mood, matched: null };
  }

  /* ---------- value noise (crumple) ---------- */
  function makeNoise(seed) {
    var rand = mulberry32(seed);
    var grid = [];
    for (var i = 0; i < 64; i++) grid.push(rand());
    function at(gx, gy) { return grid[((gy & 7) * 8) + (gx & 7)]; }
    function fade(t) { return t * t * (3 - 2 * t); }
    return function (x, y) {
      var gx = Math.floor(x), gy = Math.floor(y);
      var fx = x - gx, fy = y - gy;
      var a = at(gx, gy), b = at(gx + 1, gy), c = at(gx, gy + 1), d = at(gx + 1, gy + 1);
      var u = fade(fx), v = fade(fy);
      return lerp(lerp(a, b, u), lerp(c, d, u), v);
    };
  }

  /* ---------- pattern renderers (per-pixel, ImageData) ---------- */
  var TECHNIQUES = ['spiral', 'bullseye', 'stripes', 'crumple', 'shibori'];

  function renderInto(canvas, technique, palette, opts) {
    opts = opts || {};
    var seed = (opts.seed == null ? 1 : opts.seed) >>> 0;
    var intensity = opts.intensity == null ? 0.9 : opts.intensity;
    var w = canvas.width, h = canvas.height;
    var ctx = canvas.getContext('2d');
    var img = ctx.createImageData(w, h);
    var data = img.data;
    var palRgb = palette.colors.map(hexToRgb);
    var rand = mulberry32(seed);
    var phase = rand() * Math.PI * 2;
    var spacing = w / (12 + rand() * 5);
    var cx = w * (0.48 + rand() * 0.04), cy = h * (0.44 + rand() * 0.06);
    var noise = technique === 'crumple' ? makeNoise(seed) : null;
    var angle = (-35 + rand() * 20) * Math.PI / 180;
    var cosA = Math.cos(angle), sinA = Math.sin(angle);
    var cell = w / (5 + Math.floor(rand() * 3));

    function fold(v) { var m = ((v % 2) + 2) % 2; return m > 1 ? 2 - m : m; }

    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var dx = x - cx, dy = y - cy;
        var r = Math.sqrt(dx * dx + dy * dy);
        var theta = Math.atan2(dy, dx);
        var t;
        if (technique === 'spiral') {
          var wob = Math.sin(theta * 3 + phase) * 7;
          t = (theta / (Math.PI * 2) + (r + wob) / spacing) % 1;
        } else if (technique === 'bullseye') {
          t = (r / spacing) % 1;
        } else if (technique === 'stripes') {
          var along = x * cosA + y * sinA;
          t = (along / spacing + Math.sin(y * 0.02 + phase) * 0.12) % 1;
        } else if (technique === 'crumple') {
          t = (noise(x / 46, y / 46) * 2.4) % 1;
        } else { /* shibori itajime: folded diamonds */
          t = ((fold(x / cell) + fold(y / cell)) * 0.75) % 1;
        }
        var c = bandColor(t, palRgb, intensity);
        var g = grain(x, y, seed) * 9;
        var idx = (y * w + x) * 4;
        data[idx] = Math.max(0, Math.min(255, c[0] + g));
        data[idx + 1] = Math.max(0, Math.min(255, c[1] + g));
        data[idx + 2] = Math.max(0, Math.min(255, c[2] + g));
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  function renderPattern(technique, palette, opts) {
    opts = opts || {};
    var size = opts.size || 480;
    var canvas = document.createElement('canvas');
    canvas.width = size; canvas.height = size;
    renderInto(canvas, TECHNIQUES.indexOf(technique) === -1 ? 'spiral' : technique, palette, opts);
    return canvas;
  }

  /* ---------- T-shirt mockup ---------- */
  function shirtPath(ctx, W, H) {
    // Tee silhouette in a 640x640 box, centred.
    ctx.beginPath();
    ctx.moveTo(258, 78);                       // left collar
    ctx.bezierCurveTo(300, 96, 340, 96, 382, 78); // collar dip
    ctx.lineTo(448, 104);                      // right shoulder
    ctx.lineTo(556, 178);                      // right sleeve outer
    ctx.lineTo(516, 258);                      // right sleeve hem
    ctx.lineTo(452, 238);                      // right armpit
    ctx.lineTo(452, 566);                      // right body
    ctx.lineTo(188, 566);                      // bottom hem
    ctx.lineTo(188, 238);                      // left armpit
    ctx.lineTo(124, 258);                      // left sleeve hem
    ctx.lineTo(84, 178);                       // left sleeve outer
    ctx.lineTo(192, 104);                      // left shoulder
    ctx.closePath();
  }

  function drawShirtMockup(canvas, patternCanvas, opts) {
    opts = opts || {};
    var W = canvas.width, H = canvas.height;
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, W, H);

    // All shirt artwork is authored in a 640x640 space; scale to any canvas.
    ctx.save();
    ctx.scale(W / 640, H / 640);

    // soft backdrop disc
    var bg = ctx.createRadialGradient(320, 320, 40, 320, 320, 294);
    bg.addColorStop(0, 'rgba(245, 241, 232, 0.9)');
    bg.addColorStop(1, 'rgba(245, 241, 232, 0)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 640, 640);

    // pattern clipped inside the shirt
    ctx.save();
    shirtPath(ctx, W, H);
    ctx.clip();
    ctx.drawImage(patternCanvas, 52, 48, 536, 536);

    // soft shading: darker at the sides, light at the chest
    var shade = ctx.createLinearGradient(60, 0, 580, 0);
    shade.addColorStop(0, 'rgba(60,40,30,0.16)');
    shade.addColorStop(0.18, 'rgba(60,40,30,0)');
    shade.addColorStop(0.82, 'rgba(60,40,30,0)');
    shade.addColorStop(1, 'rgba(60,40,30,0.16)');
    ctx.fillStyle = shade;
    ctx.fillRect(52, 48, 536, 536);
    var hi = ctx.createRadialGradient(320, 250, 10, 320, 250, 260);
    hi.addColorStop(0, 'rgba(255,255,255,0.10)');
    hi.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hi;
    ctx.fillRect(52, 48, 536, 536);
    ctx.restore();

    // outline + details
    ctx.save();
    shirtPath(ctx, W, H);
    ctx.strokeStyle = '#3A2E2A';
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // collar ribbing
    ctx.beginPath();
    ctx.moveTo(258, 78);
    ctx.bezierCurveTo(300, 104, 340, 104, 382, 78);
    ctx.strokeStyle = '#3A2E2A';
    ctx.lineWidth = 3;
    ctx.stroke();

    // sleeve + bottom hems
    ctx.strokeStyle = 'rgba(58,46,42,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(132, 244); ctx.lineTo(190, 226);
    ctx.moveTo(508, 244); ctx.lineTo(450, 226);
    ctx.moveTo(192, 552); ctx.lineTo(448, 552);
    ctx.stroke();
    ctx.restore();
    ctx.restore(); // outer scale save
    return canvas;
  }

  /* ---------- palette extraction from an inspiration photo ---------- */
  function extractPaletteFromImage(img, count) {
    count = count || 4;
    try {
      var c = document.createElement('canvas');
      c.width = 48; c.height = 48;
      var ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, 48, 48);
      var data = ctx.getImageData(0, 0, 48, 48).data;
      var buckets = {}; // hue bucket -> {count, r, g, b}
      for (var i = 0; i < data.length; i += 4) {
        var r = data[i], g = data[i + 1], b = data[i + 2];
        var max = Math.max(r, g, b), min = Math.min(r, g, b);
        var sat = max === 0 ? 0 : (max - min) / max;
        if (sat < 0.25 || max < 40 || max > 250) continue; // skip grey/white/black
        var hue;
        if (max === r) hue = ((g - b) / (max - min || 1)) % 6;
        else if (max === g) hue = (b - r) / (max - min || 1) + 2;
        else hue = (r - g) / (max - min || 1) + 4;
        hue = Math.round(((hue * 60 + 360) % 360) / 30); // 12 buckets
        var key = 'h' + hue;
        if (!buckets[key]) buckets[key] = { n: 0, r: 0, g: 0, b: 0 };
        buckets[key].n++; buckets[key].r += r; buckets[key].g += g; buckets[key].b += b;
      }
      var list = Object.keys(buckets).map(function (k) {
        var bk = buckets[k];
        return { n: bk.n, hex: rgbToHex(bk.r / bk.n, bk.g / bk.n, bk.b / bk.n) };
      }).sort(function (a, b) { return b.n - a.n; });
      var colors = list.slice(0, count).map(function (x) { return x.hex; });
      if (colors.length === 0) return null;
      while (colors.length < 3) colors.push(BASE_WHITE);
      return { id: 'photo', name: 'From Photo', name_id: 'Dari Foto', mood: 'taken from the inspiration photo', mood_id: 'diambil dari foto inspirasi', colors: colors };
    } catch (e) {
      return null;
    }
  }

  /* ---------- exports ---------- */
  var api = {
    PALETTES: PALETTES,
    TECHNIQUES: TECHNIQUES,
    BASE_WHITE: BASE_WHITE,
    mulberry32: mulberry32,
    hexToRgb: hexToRgb,
    rgbToHex: rgbToHex,
    bandColor: bandColor,
    paletteById: paletteById,
    paletteFromBrief: paletteFromBrief,
    renderPattern: renderPattern,
    renderInto: renderInto,
    drawShirtMockup: drawShirtMockup,
    extractPaletteFromImage: extractPaletteFromImage
  };
  global.DyeWisePattern = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
