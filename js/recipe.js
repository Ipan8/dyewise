/* DyeWise — deterministic dye-recipe engine (v2, day-2 recipe polish).
 * Reads data/dyes.json + data/techniques.json (with an embedded fallback so
 * the app also works from file://). Computes dye grams, soak time and an IDR
 * cost estimate a real artisan can follow. No AI, no network.
 *
 * Accuracy model (checked 2 Des 2026 vs Dharma Trading tie-dye instructions
 * + Paula Burch Procion MX FAQ):
 * - Fiber-reactive dye (Procion MX / Remazol), dose 2-5% owf (on weight of
 *   fabric). Turquoise MX-G needs ~1.5x, deep black up to 2x the base dose.
 * - Soda ash is a PRE-SOAK (1 cup ~227 g per gallon = ~60 g/L), 15-20 min,
 *   wrung damp — NOT mixed into the dye bottle.
 * - Dye is applied from squeeze bottles: ~120 ml solution per colour, with
 *   ~8 g urea per bottle (1 tbsp per 8 oz). A tied adult tee absorbs ~120 ml.
 * - Salt is for IMMERSION dyeing only (20-60 g/L); direct-application
 *   tie-dye does not use salt — it is excluded from the recipe.
 * - Batching (cure): wrap in plastic, min 8 h, ideal 24 h at room temp.
 *   Rinsing before 8 h washes out unbonded dye (~30% colour loss).
 */
(function (global) {
  'use strict';

  /* Embedded fallback = same content as data/dyes.json + data/techniques.json.
   * Canonical source is the JSON files; if you change prices there, update
   * the fallback too (or keep the app served over HTTP so fetch wins). */
  var FALLBACK_DYES = {
    defaults: {
      dye_percent_of_fabric: 0.03,
      shirt_weight_grams: 180,
      shirt_sizes: { S: 150, M: 165, L: 180, XL: 200, XXL: 220 },
      soak_water_liters: 1,
      soda_ash_grams_per_liter: 60,
      water_ml_per_color: 120,
      urea_grams_per_color: 8
    },
    dyes: [
      { id: 'ocean-blue', name_id: 'Biru Laut', name_en: 'Ocean Blue', hex: '#1B6CA8', price_per_gram_idr: 2800, dose_factor: 1 },
      { id: 'turquoise', name_id: 'Toska', name_en: 'Turquoise', hex: '#1ABC9C', price_per_gram_idr: 3000, dose_factor: 1.5 },
      { id: 'indigo', name_id: 'Indigo', name_en: 'Indigo', hex: '#2C3E70', price_per_gram_idr: 3000, dose_factor: 1 },
      { id: 'leaf-green', name_id: 'Hijau Daun', name_en: 'Leaf Green', hex: '#2E8B57', price_per_gram_idr: 2500, dose_factor: 1 },
      { id: 'lemon-yellow', name_id: 'Kuning Lemon', name_en: 'Lemon Yellow', hex: '#F4D03F', price_per_gram_idr: 2200, dose_factor: 1 },
      { id: 'sunset-orange', name_id: 'Oranye Senja', name_en: 'Sunset Orange', hex: '#E67E22', price_per_gram_idr: 2500, dose_factor: 1 },
      { id: 'terracotta', name_id: 'Merah Terakota', name_en: 'Terracotta', hex: '#C0392B', price_per_gram_idr: 2800, dose_factor: 1 },
      { id: 'bright-red', name_id: 'Merah Terang', name_en: 'Bright Red', hex: '#E63946', price_per_gram_idr: 2800, dose_factor: 1 },
      { id: 'fuchsia', name_id: 'Fuchsia', name_en: 'Fuchsia', hex: '#D63384', price_per_gram_idr: 3000, dose_factor: 1 },
      { id: 'pink', name_id: 'Merah Muda', name_en: 'Pink', hex: '#F06292', price_per_gram_idr: 2800, dose_factor: 1 },
      { id: 'lavender', name_id: 'Ungu Lavender', name_en: 'Lavender', hex: '#8E44AD', price_per_gram_idr: 3200, dose_factor: 1 },
      { id: 'royal-blue', name_id: 'Biru Royal', name_en: 'Royal Blue', hex: '#1E40AF', price_per_gram_idr: 3000, dose_factor: 1 },
      { id: 'golden-yellow', name_id: 'Kuning Emas', name_en: 'Golden Yellow', hex: '#F2A007', price_per_gram_idr: 2400, dose_factor: 1 },
      { id: 'earth-brown', name_id: 'Coklat Tanah', name_en: 'Earth Brown', hex: '#8D6E63', price_per_gram_idr: 2500, dose_factor: 1 },
      { id: 'charcoal', name_id: 'Hitam Arang', name_en: 'Charcoal', hex: '#2C2C2C', price_per_gram_idr: 2500, dose_factor: 2 },
      { id: 'white', name_id: 'Putih (dasar)', name_en: 'White (base)', hex: '#F5F1E8', price_per_gram_idr: 0, dose_factor: 1 }
    ],
    auxiliaries: [
      { id: 'soda-ash', name_id: 'Soda Abu (rendaman pra)', name_en: 'Soda ash (pre-soak)', applies_to: 'soak', grams_per_liter: 60, price_per_gram_idr: 80 },
      { id: 'urea', name_id: 'Urea (per botol pewarna)', name_en: 'Urea (per dye bottle)', applies_to: 'per-color', grams_per_color: 8, price_per_gram_idr: 15 },
      { id: 'salt', name_id: 'Garam dapur — HANYA untuk celup/rendam, bukan tie-dye', name_en: 'Table salt — immersion dyeing ONLY, not tie-dye', applies_to: 'immersion-only', grams_per_liter: 40, price_per_gram_idr: 10 }
    ]
  };

  var FALLBACK_TECHNIQUES = {
    techniques: [
      { id: 'spiral', name_id: 'Spiral', name_en: 'Spiral', difficulty: 'Mudah', dye_percent: 0.03, soak_hours: { min: 8, max: 24 },
        fold_steps: ['Letakkan kaos rata di meja, bagian depan menghadap atas.', 'Jepit titik tengah kaos dengan dua jari.', 'Pilin kaos searah jarum jam hingga membentuk cakram padat.', 'Ikat cakram dengan 3 karet gelang membentuk 6 segmen seperti pizza.'],
        fold_steps_en: ['Lay the shirt flat on a table, front side up.', 'Pinch the centre of the shirt (or the swirl point you want) with two fingers.', 'Twist the shirt clockwise until it forms a tight disc.', 'Tie the disc with 3 rubber bands to make 6 segments, like a pizza.'] },
      { id: 'bullseye', name_id: 'Bullseye (Mata Sapi)', name_en: 'Bullseye', difficulty: 'Mudah', dye_percent: 0.025, soak_hours: { min: 8, max: 24 },
        fold_steps: ['Jepit satu titik kaos dan tarik ke atas membentuk kerucut.', 'Ikat karet gelang pada beberapa titik sepanjang kerucut.', 'Setiap segmen di antara karet akan menjadi satu cincin warna.'],
        fold_steps_en: ['Pinch one point of the shirt and pull it up into a cone.', 'Tie rubber bands at several points along the cone.', 'Each segment between the bands becomes one ring of colour.'] },
      { id: 'stripes', name_id: 'Stripes (Garis)', name_en: 'Stripes', difficulty: 'Mudah', dye_percent: 0.025, soak_hours: { min: 8, max: 24 },
        fold_steps: ['Lipat kaos seperti akordeon (lipat bolak-balik) secara vertikal atau diagonal.', 'Ikat dengan karet gelang tiap 4–5 cm.', 'Oleskan warna bergantian pada tiap segmen.'],
        fold_steps_en: ['Fold the shirt like an accordion (back and forth), vertically or diagonally.', 'Tie with a rubber band every 4–5 cm.', 'Apply colours in turn on each segment.'] },
      { id: 'crumple', name_id: 'Crumple (Remas)', name_en: 'Crumple', difficulty: 'Sangat mudah', dye_percent: 0.04, soak_hours: { min: 12, max: 24 },
        fold_steps: ['Remas kaos menjadi gumpalan longgar, jangan terlalu padat.', 'Ikat longgar dengan 2–3 karet gelang agar gumpalan tetap utuh.', 'Teteskan warna secara acak di permukaan gumpalan.'],
        fold_steps_en: ['Scrunch the shirt into a loose bundle — not too tight.', 'Tie loosely with 2–3 rubber bands so the bundle holds together.', 'Drip colours randomly over the surface of the bundle.'] },
      { id: 'shibori', name_id: 'Shibori Itajime', name_en: 'Shibori Itajime', difficulty: 'Sedang', dye_percent: 0.03, soak_hours: { min: 8, max: 24 },
        fold_steps: ['Lipat kaos menjadi segitiga sama sisi (lipat dua, lalu lipat lagi).', 'Jepit segitiga di antara dua papan/kardus, ikat kuat dengan karet.', 'Celupkan ke pewarna — bagian terjepit tetap putih membentuk pola geometris.'],
        fold_steps_en: ['Fold the shirt into an equilateral triangle (fold in half, then fold again).', 'Clamp the triangle between two boards or pieces of cardboard and tie tightly with rubber bands.', 'Dip it into the dye — the clamped parts stay white, forming a geometric pattern.'] }
    ]
  };

  var dyesData = FALLBACK_DYES;
  var techniquesData = FALLBACK_TECHNIQUES;
  var dataSource = 'fallback';

  function loadData() {
    if (typeof fetch === 'undefined') return Promise.resolve(false);
    return Promise.all([
      fetch('data/dyes.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
      fetch('data/techniques.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
    ]).then(function (res) {
      if (res[0] && res[0].dyes) { dyesData = res[0]; dataSource = 'json'; }
      if (res[1] && res[1].techniques) { techniquesData = res[1]; }
      return dataSource === 'json';
    });
  }

  function hexToRgbTriplet(hex) {
    var h = (hex || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0];
  }

  /* Exact match first; otherwise the nearest dye by RGB distance (so pastel
   * and photo palettes get a real dye name + price instead of generic
   * "Pewarna"). Returns the dye object with .approx = true when nearest. */
  function dyeByHex(hex) {
    var h = (hex || '').toUpperCase();
    var i, best = null, bestDist = Infinity;
    for (i = 0; i < dyesData.dyes.length; i++) {
      var d = dyesData.dyes[i];
      if (d.hex.toUpperCase() === h) {
        var exact = {}; for (var k in d) exact[k] = d[k];
        exact.approx = false; return exact;
      }
      // White is the undyed base, not a dye — never a "nearest" match.
      if (d.id === 'white') continue;
      var a = hexToRgbTriplet(d.hex), b = hexToRgbTriplet(hex);
      var dist = (a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]) + (a[2] - b[2]) * (a[2] - b[2]);
      if (dist < bestDist) { bestDist = dist; best = d; }
    }
    if (!best) return null;
    var near = {}; for (var k2 in best) near[k2] = best[k2];
    near.approx = true; return near;
  }
  function techniqueById(id) {
    for (var i = 0; i < techniquesData.techniques.length; i++) {
      if (techniquesData.techniques[i].id === id) return techniquesData.techniques[i];
    }
    return techniquesData.techniques[0];
  }

  function shirtSizes() {
    return dyesData.defaults.shirt_sizes || { S: 150, M: 165, L: 180, XL: 200, XXL: 220 };
  }
  function shirtWeightForSize(size) {
    var sizes = shirtSizes();
    return sizes[size] || dyesData.defaults.shirt_weight_grams;
  }

  function formatIDR(n) {
    return 'Rp ' + Math.round(n).toLocaleString('id-ID');
  }

  /* Build a complete recipe for one shirt.
   * palette: {colors:[hex...]} — white/base colour is skipped (no dye).
   * techniqueId: spiral | bullseye | stripes | crumple | shibori
   * opts: {intensity 0.3..1, shirtWeightGrams, shirtSize 'S'|'M'|'L'|'XL'|'XXL'}
   */
  function buildRecipe(palette, techniqueId, opts) {
    opts = opts || {};
    var tech = techniqueById(techniqueId);
    var intensity = opts.intensity == null ? 0.9 : opts.intensity;
    var shirtSize = opts.shirtSize || 'L';
    var shirtWeight = opts.shirtWeightGrams || shirtWeightForSize(shirtSize);

    // Total dye = % of fabric weight, scaled by intensity (0.5x..1x).
    // 2-5% owf is the standard Procion MX range for cotton.
    var dyePercent = tech.dye_percent * (0.5 + 0.5 * intensity);
    var totalDyeGrams = shirtWeight * dyePercent;

    var dyeColors = palette.colors.filter(function (hex) {
      return hex.toUpperCase() !== '#F5F1E8';
    });
    if (dyeColors.length === 0) dyeColors = palette.colors.slice(0, 1);

    var colors = dyeColors.map(function (hex) {
      var dye = dyeByHex(hex) || { name_id: 'Pewarna', name_en: 'Dye', price_per_gram_idr: 2800, dose_factor: 1, approx: false };
      var factor = dye.dose_factor || 1;
      // Turquoise MX-G and deep black need a higher dose for the same depth.
      var grams = totalDyeGrams / dyeColors.length * factor;
      return {
        hex: hex,
        name_id: (dye.approx ? '≈ ' : '') + dye.name_id,
        name_en: (dye.approx ? '~ ' : '') + dye.name_en,
        name: (dye.approx ? '~ ' : '') + dye.name_en,
        dye_id: dye.id,
        dose_factor: factor,
        approx: !!dye.approx,
        grams: Math.round(grams * 10) / 10,
        cost_idr: Math.round(grams * dye.price_per_gram_idr)
      };
    });

    var d = dyesData.defaults;
    var soakWaterLiters = d.soak_water_liters || 1;
    var sodaAshPerLiter = d.soda_ash_grams_per_liter || 60;
    var waterMlPerColor = d.water_ml_per_color || 120;
    var ureaPerColor = d.urea_grams_per_color || 8;

    var aux = [];
    dyesData.auxiliaries.forEach(function (a) {
      if (a.applies_to === 'immersion-only') return; // salt: not for tie-dye
      var grams = a.applies_to === 'soak'
        ? soakWaterLiters * (a.grams_per_liter || sodaAshPerLiter)
        : (a.grams_per_color || ureaPerColor) * colors.length;
      aux.push({
        name_id: a.name_id,
        name_en: a.name_en,
        grams: Math.round(grams * 10) / 10,
        cost_idr: Math.round(grams * a.price_per_gram_idr)
      });
    });

    var dyeCost = colors.reduce(function (s, c) { return s + c.cost_idr; }, 0);
    var auxCost = aux.reduce(function (s, a) { return s + a.cost_idr; }, 0);
    var totalCost = dyeCost + auxCost;

    var dyeWaterLiters = Math.round(colors.length * waterMlPerColor) / 1000;
    var waterLiters = Math.round((soakWaterLiters + dyeWaterLiters) * 100) / 100;

    var sodaAshGrams = aux.filter(function (a) { return a.name_id.indexOf('Soda Abu') === 0; })[0];
    var ureaGrams = aux.filter(function (a) { return a.name_id.indexOf('Urea') === 0; })[0];

    var notes = ['Soda ash is used as a pre-soak, not mixed into the dye bottle.'];
    if (colors.some(function (c) { return c.dose_factor > 1; })) {
      notes.push('Turquoise needs ~1.5× and Charcoal ~2× the usual dose — already factored into the amounts above.');
    }
    notes.push('Salt is only for immersion dyeing, not squeeze-bottle tie-dye — it is not in this recipe.');
    notes.push('Do not open the bundle before ' + tech.soak_hours.min + ' hours; rinsing too early can wash out up to 30% of the colour.');

    var steps = [
      'Wash the cotton tee (' + shirtWeight + ' g, size ' + shirtSize + ') in warm water + detergent, no fabric softener — the fabric must be clean so the dye bonds.',
      'Fold the shirt with the ' + tech.name_en + ' technique: ' + (tech.fold_steps_en || tech.fold_steps).join(' '),
      'Soda-ash pre-soak: dissolve ' + sodaAshGrams.grams + ' g soda ash in ' + soakWaterLiters + ' L warm water, soak the folded shirt for 15–20 minutes, then wring until damp (do not rinse).',
      'Dissolve each colour in a squeeze bottle (±' + waterMlPerColor + ' ml warm water per colour + ' + ureaPerColor + ' g urea): ' +
        colors.map(function (c) { return c.name_en + ' ' + c.grams + ' g'; }).join(', ') + '.',
      'Apply the dye to the still-damp shirt, front and back, until the colour soaks into the folds.',
      'Wrap tightly in plastic and batch (cure) ' + tech.soak_hours.min + '–' + tech.soak_hours.max +
        ' hours somewhere warm — ideally 24 hours for the deepest colour.',
      'Rinse with cold water until the rinse water runs clear, undo the ties, rinse again.',
      'Wash with mild soap, dry in the shade. The shirt is ready to wear.'
    ];

    return {
      technique: tech,
      palette: palette,
      shirtWeightGrams: shirtWeight,
      shirtSize: shirtSize,
      intensity: intensity,
      soakHours: tech.soak_hours,
      colors: colors,
      auxiliaries: aux,
      dyeCostIdr: dyeCost,
      auxCostIdr: auxCost,
      totalCostIdr: totalCost,
      totalCostFormatted: formatIDR(totalCost),
      suggestedPriceIdr: Math.round((totalCost * 2.5 + 15000) / 5000) * 5000,
      waterLiters: waterLiters,
      soakWaterLiters: soakWaterLiters,
      dyeWaterLiters: dyeWaterLiters,
      steps: steps,
      notes: notes,
      dataSource: dataSource
    };
  }

  function recipeText(recipe) {
    var lines = [];
    lines.push('DYE RECIPE — ' + recipe.technique.name_en + ' (' + recipe.palette.name + ')');
    lines.push('Cotton tee ' + recipe.shirtWeightGrams + ' g (size ' + recipe.shirtSize + ') · Batch ' +
      recipe.soakHours.min + '–' + recipe.soakHours.max + ' h (ideal 24 h) · Water ' +
      recipe.soakWaterLiters + ' L soda-ash soak + ±' + Math.round(recipe.dyeWaterLiters * 1000) + ' ml dye solution');
    lines.push('');
    lines.push('Dyes (per bottle, ±120 ml warm water + 8 g urea):');
    recipe.colors.forEach(function (c) {
      lines.push('- ' + c.name_en + ' (' + c.hex + '): ' + c.grams + ' g — ' + formatIDR(c.cost_idr));
    });
    lines.push('Auxiliaries:');
    recipe.auxiliaries.forEach(function (a) {
      lines.push('- ' + a.name_en + ': ' + a.grams + ' g — ' + formatIDR(a.cost_idr));
    });
    lines.push('');
    lines.push('Total material cost: ' + recipe.totalCostFormatted);
    lines.push('Suggested retail price (materials-based estimate): ' + formatIDR(recipe.suggestedPriceIdr));
    lines.push('Landoo Tie-Dye shop price (reference): Rp 150.000 / shirt');
    lines.push('');
    lines.push('Notes:');
    recipe.notes.forEach(function (n) { lines.push('- ' + n); });
    lines.push('');
    lines.push('Steps:');
    recipe.steps.forEach(function (s, i) { lines.push((i + 1) + '. ' + s); });
    return lines.join('\n');
  }

  var api = {
    loadData: loadData,
    buildRecipe: buildRecipe,
    recipeText: recipeText,
    techniqueById: techniqueById,
    dyeByHex: dyeByHex,
    formatIDR: formatIDR,
    shirtSizes: shirtSizes,
    shirtWeightForSize: shirtWeightForSize,
    getDataSource: function () { return dataSource; }
  };
  global.DyeWiseRecipe = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
