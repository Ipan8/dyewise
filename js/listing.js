/* DyeWise — marketplace listing copy templates (ID + EN).
 * Template-based today (day 1). Day 3: Gemini rewrites these from the
 * design + brief. No AI, no network.
 */
(function (global) {
  'use strict';

  function fmtIDR(n) {
    return 'Rp ' + Math.round(n).toLocaleString('id-ID');
  }

  /* design: { brief, technique:{name_id,name_en}, palette:{name,colors}, recipe }
   * Returns { id, en } listing copy strings. */
  function buildListing(design) {
    var tech = design.technique;
    var pal = design.palette;
    var recipe = design.recipe;
    var brief = (design.brief || '').trim();
    var colorNames = recipe.colors.map(function (c) { return c.name_id; }).join(', ');
    var colorNamesEn = recipe.colors.map(function (c) { return c.name_en; }).join(', ');
    /* Palette display names are English by default (UI language); the
     * Indonesian names live in name_id/mood_id so the ID listing stays
     * fully Indonesian. AI/photo palettes have no _id variant — fall back
     * to the English name/mood there. */
    var palNameId = pal.name_id || pal.name;
    var palMoodId = pal.mood_id || pal.mood;
    var price = fmtIDR(recipe.suggestedPriceIdr);

    var id = [
      'KAOS TIE-DYE ' + tech.name_id.toUpperCase() + ' — ' + palNameId.toUpperCase(),
      '',
      'Dibuat manual (handmade) satu per satu — tidak ada dua kaos yang persis sama.',
      brief ? 'Desain ini terinspirasi dari: "' + brief + '".' : 'Desain ' + palMoodId + '.',
      'Teknik lipat: ' + tech.name_id + ' · Warna: ' + colorNames + '.',
      'Bahan: kaos katun ' + recipe.shirtWeightGrams + ' g, pewarna reaktif (tahan luntur, aman dicuci).',
      'Perawatan: cuci dengan air dingin, jangan gunakan pemutih, jemur di tempat teduh.',
      '',
      'Harga saran (estimasi biaya bahan): ' + price + ' (belum termasuk ongkir).',
      'Harga kaos di toko Landoo Tie-Dye: Rp 150.000.',
      'Tersedia ukuran S–XL. Chat dulu untuk ukuran & warna custom.',
      '',
      '#tiedye #kaostiedye #handmade #lokal #LandooTieDye'
    ].join('\n');

    var en = [
      'HANDMADE TIE-DYE TEE — ' + tech.name_en.toUpperCase() + ' · ' + pal.name.toUpperCase(),
      '',
      'Handmade one by one — no two shirts are exactly alike.',
      brief ? 'Inspired by: "' + brief + '".' : 'A ' + pal.mood + ' design.',
      'Fold technique: ' + tech.name_en + ' · Colours: ' + colorNamesEn + '.',
      'Material: ' + recipe.shirtWeightGrams + ' g cotton tee, reactive dyes (colourfast, wash-safe).',
      'Care: cold wash, no bleach, dry in the shade.',
      '',
      'Suggested price (materials-based estimate): ' + price + ' (shipping not included).',
      'Landoo Tie-Dye shop price (reference): Rp 150,000 / shirt.',
      'Sizes S–XL. Message us for custom sizes & colours.',
      '',
      '#tiedye #handmade #local'
    ].join('\n');

    return { id: id, en: en };
  }

  var api = { buildListing: buildListing, fmtIDR: fmtIDR };
  global.DyeWiseListing = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
