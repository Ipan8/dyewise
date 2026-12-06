/* DyeWise — UI logic (day 1).
 * Wires: brief input -> palette/technique suggestion (deterministic keyword
 * match today; Gemini layer lands day 3) -> procedural pattern on the shirt
 * mockup -> recipe card -> listing copy. Save/gallery lands day 4.
 */
(function () {
  'use strict';

  var P = window.DyeWisePattern;
  var R = window.DyeWiseRecipe;
  var L = window.DyeWiseListing;
  var AI = window.DyeWiseAI;
  var SV = window.DyeWiseSave;

  var state = {
    brief: 'ocean shades, calm, for a shirt',
    technique: 'spiral',
    palette: P.paletteById('ocean'),
    seed: Math.floor(Math.random() * 1e9),
    intensity: 0.9,
    shirtSize: 'L',
    photoPalette: null,
    aiPalette: null,
    aiListing: null
  };

  var els = {};
  ['brief', 'generateBtn', 'shuffleBtn', 'techniqueRow', 'paletteRow',
   'intensity', 'intensityVal', 'shirtSize', 'mockup', 'recipeCard', 'listingId',
   'listingEn', 'copyRecipeBtn', 'printRecipeBtn', 'downloadBtn', 'photoInput', 'photoNote',
   'designMeta', 'aiNote', 'geminiKey', 'saveKeyBtn', 'clearKeyBtn', 'aiStatus',
   'aiPreviewImg', 'aiPreviewBtn', 'aiPreviewNote',
   'saveDesignBtn', 'shareDesignBtn', 'saveNote',
   'galleryList', 'galleryEmpty', 'clearGalleryBtn'].forEach(function (id) { els[id] = document.getElementById(id); });

  function currentPalette() {
    return state.aiPalette || state.photoPalette || state.palette;
  }

  function setAiStatus(text, isError) {
    els.aiStatus.textContent = text;
    els.aiStatus.classList.toggle('error', !!isError);
  }

  /* Pollinations preview (no key): image from brief + palette + technique. */
  function loadAiPreview() {
    var palette = currentPalette();
    var prompt = AI.pollinationsPrompt(state.brief, palette, state.technique);
    var url = AI.pollinationsUrl(prompt, { seed: state.seed % 100000 });
    els.aiPreviewNote.textContent = 'Loading AI preview…';
    els.aiPreviewImg.hidden = true;
    fetch(url).then(function (res) {
      if (!res.ok) { throw new Error('Pollinations HTTP ' + res.status); }
      return res.blob();
    }).then(function (blob) {
      if (els.aiPreviewImg.src && els.aiPreviewImg.src.indexOf('blob:') === 0) {
        URL.revokeObjectURL(els.aiPreviewImg.src);
      }
      els.aiPreviewImg.src = URL.createObjectURL(blob);
      els.aiPreviewImg.hidden = false;
      els.aiPreviewNote.textContent = 'AI preview from Pollinations (flux model) — an alternative to the procedural pattern above.';
    }).catch(function () {
      els.aiPreviewImg.hidden = true;
      els.aiPreviewImg.removeAttribute('src');
      els.aiPreviewNote.textContent = 'AI preview unavailable right now (rate limit) — try again in a moment. The procedural pattern above is your design preview.';
    });
  }

  function applyAiDesign(design) {
    state.aiPalette = design.palette;
    state.technique = design.technique;
    state.aiListing = (design.listingId && design.listingEn)
      ? { id: design.listingId, en: design.listingEn } : null;
    state.photoPalette = null;
    els.photoNote.textContent = '';
  }

  function renderAll() {
    var palette = currentPalette();
    var pattern = P.renderPattern(state.technique, palette, { seed: state.seed, intensity: state.intensity, size: 480 });
    P.drawShirtMockup(els.mockup, pattern, {});

    var recipe = R.buildRecipe(palette, state.technique, { intensity: state.intensity, shirtSize: state.shirtSize });
    renderRecipe(recipe);
    var listing = state.aiListing ||
      L.buildListing({ brief: state.brief, technique: recipe.technique, palette: palette, recipe: recipe });
    els.listingId.value = listing.id;
    els.listingEn.value = listing.en;

    var tech = recipe.technique;
    els.designMeta.innerHTML =
      '<strong>' + escapeHtml(tech.name_en) + '</strong> · ' + escapeHtml(palette.name) +
      ' · ' + escapeHtml(palette.mood) +
      ' · soak ' + tech.soak_hours.min + '–' + tech.soak_hours.max + ' h' +
      (state.aiPalette ? ' · <span class="pill">✦ AI Gemini</span>' : '') +
      ' · <span class="muted">seed #' + state.seed + '</span>';
  }

  function renderRecipe(recipe) {
    var rows = recipe.colors.map(function (c) {
      return '<li><span class="swatch" style="background:' + c.hex + '"></span>' +
        '<span class="rname">' + escapeHtml(c.name_en) + '</span>' +
        '<span class="rgrams">' + c.grams + ' g</span>' +
        '<span class="rcost">' + R.formatIDR(c.cost_idr) + '</span></li>';
    }).join('');
    var aux = recipe.auxiliaries.map(function (a) {
      return '<li><span class="swatch aux"></span>' +
        '<span class="rname">' + escapeHtml(a.name_en) + '</span>' +
        '<span class="rgrams">' + a.grams + ' g</span>' +
        '<span class="rcost">' + R.formatIDR(a.cost_idr) + '</span></li>';
    }).join('');
    var steps = recipe.steps.map(function (s, i) {
      return '<li><b>' + (i + 1) + '.</b> ' + escapeHtml(s) + '</li>';
    }).join('');

    els.recipeCard.innerHTML =
      '<h3>Dye Recipe <span class="pill">' + escapeHtml(recipe.technique.name_en) + '</span></h3>' +
      '<ul class="ingredients">' + rows + aux + '</ul>' +
      '<div class="costline"><span>Total material cost</span><strong>' + recipe.totalCostFormatted + '</strong></div>' +
      '<div class="costline sub"><span>Suggested retail price (materials-based estimate)</span><strong>' + R.formatIDR(recipe.suggestedPriceIdr) + '</strong></div>' +
      '<div class="costline sub"><span>Landoo Tie-Dye shop price (reference)</span><strong>Rp 150.000 / shirt</strong></div>' +
      '<ol class="steps">' + steps + '</ol>' +
      '<p class="fineprint notes">' + recipe.notes.map(escapeHtml).join('<br>') + '</p>' +
      '<p class="fineprint">Cotton tee ' + recipe.shirtWeightGrams + ' g (size ' + recipe.shirtSize + ') · ' +
      recipe.soakWaterLiters + ' L soak water + ±' + Math.round(recipe.dyeWaterLiters * 1000) +
      ' ml dye solution · data: ' + (recipe.dataSource === 'json' ? 'data/dyes.json' : 'built-in fallback') + '</p>';
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function buildTechniqueButtons() {
    var names = { spiral: 'Spiral', bullseye: 'Bullseye', stripes: 'Stripes', crumple: 'Crumple', shibori: 'Shibori' };
    P.TECHNIQUES.forEach(function (t) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (t === state.technique ? ' active' : '');
      b.textContent = names[t];
      b.dataset.tech = t;
      b.addEventListener('click', function () {
        state.technique = t;
        state.aiListing = null; // AI listing mentions the technique — stale now
        syncChips();
        renderAll();
      });
      els.techniqueRow.appendChild(b);
    });
  }

  function buildPaletteButtons() {
    P.PALETTES.forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'swatch-btn' + (p.id === state.palette.id ? ' active' : '');
      b.dataset.palette = p.id;
      b.title = p.name + ' — ' + p.mood;
      b.innerHTML = p.colors.slice(0, 4).map(function (c) {
        return '<span style="background:' + c + '"></span>';
      }).join('') + '<em>' + escapeHtml(p.name) + '</em>';
      b.addEventListener('click', function () {
        state.palette = p;
        state.photoPalette = null;
        state.aiPalette = null;
        state.aiListing = null;
        els.photoNote.textContent = '';
        syncChips();
        renderAll();
      });
      els.paletteRow.appendChild(b);
    });
  }

  function syncChips() {
    Array.prototype.forEach.call(els.techniqueRow.children, function (b) {
      b.classList.toggle('active', b.dataset.tech === state.technique);
    });
    Array.prototype.forEach.call(els.paletteRow.children, function (b) {
      b.classList.toggle('active', !state.photoPalette && !state.aiPalette && b.dataset.palette === state.palette.id);
    });
  }

  /* Generate: AI first — via the server proxy when there is no key (day 4:
   * judges get full AI with no key at all), direct Gemini call when the user
   * has their own key. Deterministic keyword match is the fallback when AI
   * is unavailable or fails. AI design drives the mockup + recipe + listing
   * — never text-only. */
  function onGenerate() {
    state.brief = els.brief.value.trim();
    state.photoPalette = null;
    els.photoNote.textContent = '';
    state.seed = Math.floor(Math.random() * 1e9);
    var key = AI.getStoredKey();
    setAiStatus(key
      ? '✦ Gemini is thinking… (your key)'
      : '✦ Gemini is thinking… (via server, no key)');
    els.generateBtn.disabled = true;
    /* transport 'proxy' tries the server first and falls back to the stored
     * key when the server is down; with no key it is proxy-or-nothing. */
    AI.designFromBrief(state.brief, key, { transport: 'proxy' }).then(function (design) {
      els.generateBtn.disabled = false;
      applyAiDesign(design);
      setAiStatus('✦ AI Gemini: palette "' + design.palette.name + '" + ' + design.technique +
        (design.techniqueReason ? ' — ' + design.techniqueReason : '') +
        (key ? ' (your key)' : ' (via server)'));
      syncChips();
      renderAll();
      loadAiPreview();
    }).catch(function (err) {
      els.generateBtn.disabled = false;
      var found = P.paletteFromBrief(state.brief);
      state.palette = found.palette;
      state.technique = found.technique;
      state.aiPalette = null;
      state.aiListing = null;
      setAiStatus('AI unavailable (' + (err && err.message ? err.message : 'error') +
        ') — using local mode. ' + (key ? 'Check your key / connection, then try again.'
          : 'Try again in a moment, or add your own Gemini key below.'), true);
      syncChips();
      renderAll();
      loadAiPreview();
    });
  }

  /* Local palette extraction from an inspiration photo (no key needed). */
  function extractLocalPhoto(dataUrl) {
    var img = new Image();
    img.onload = function () {
      var pal = P.extractPaletteFromImage(img, 4);
      if (pal) {
        state.photoPalette = pal;
        state.aiPalette = null;
        state.aiListing = null;
        els.photoNote.textContent = 'Palette taken from photo: ' + pal.colors.join(' · ');
        syncChips();
        renderAll();
        loadAiPreview();
      } else {
        els.photoNote.textContent = 'Could not read colours from this photo — try a more colourful photo.';
      }
    };
    img.src = dataUrl;
  }

  function onPhoto(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function (e) {
      var dataUrl = e.target.result;
      var key = AI.getStoredKey();
      els.photoNote.textContent = '✦ Gemini is reading the photo…';
      /* Same as Generate: proxy first (falls back to the stored key), and
       * local colour extraction when AI is unavailable. */
      AI.describePhoto(dataUrl, key, { transport: 'proxy' }).then(function (design) {
        applyAiDesign(design);
        els.photoNote.textContent = 'AI palette from photo: ' + design.palette.colors.join(' · ');
        setAiStatus('✦ AI Gemini read the photo: palette "' + design.palette.name + '" + ' + design.technique + '.');
        syncChips();
        renderAll();
        loadAiPreview();
      }).catch(function () {
        els.photoNote.textContent = 'AI unavailable — using local colour extraction.';
        extractLocalPhoto(dataUrl);
      });
    };
    reader.readAsDataURL(file);
  }

  /* ---------- saved designs + share (day 4) ---------- */
  function currentDesignObject() {
    return SV.serializeDesign({
      brief: state.brief,
      technique: state.technique,
      palette: currentPalette(),
      seed: state.seed,
      intensity: state.intensity,
      shirtSize: state.shirtSize,
      aiListing: state.aiListing
    });
  }

  function applySavedDesign(d) {
    if (!d) return;
    state.brief = d.brief || state.brief;
    els.brief.value = state.brief;
    state.technique = d.technique;
    state.seed = d.seed;
    state.intensity = d.intensity;
    state.shirtSize = d.shirtSize;
    els.intensity.value = String(d.intensity);
    els.intensityVal.textContent = Math.round(d.intensity * 100) + '%';
    els.shirtSize.value = d.shirtSize;
    state.aiListing = d.aiListing || null;
    state.photoPalette = null;
    if (d.palette.id === 'ai') { state.aiPalette = d.palette; state.palette = P.paletteById('ocean'); }
    else if (d.palette.id === 'photo') { state.photoPalette = d.palette; state.aiPalette = null; }
    else {
      var preset = P.paletteById(d.palette.id);
      state.palette = (preset.id === d.palette.id) ? preset : d.palette;
      state.aiPalette = null;
    }
    els.photoNote.textContent = '';
    syncChips();
    renderAll();
    loadAiPreview();
  }

  function renderGallery() {
    var list = SV.loadSaved(window.localStorage);
    els.galleryEmpty.style.display = list.length ? 'none' : '';
    els.clearGalleryBtn.style.display = list.length ? '' : 'none';
    els.galleryList.innerHTML = '';
    list.forEach(function (d) {
      var card = document.createElement('div');
      card.className = 'gallery-item';
      var thumb = document.createElement('canvas');
      thumb.width = 160; thumb.height = 160;
      thumb.className = 'gallery-thumb';
      try {
        var pattern = P.renderPattern(d.technique, d.palette, { seed: d.seed, intensity: d.intensity, size: 160 });
        P.drawShirtMockup(thumb, pattern, {});
      } catch (e) { /* canvas unavailable — swatches below still show */ }
      var sw = document.createElement('div');
      sw.className = 'gallery-swatches';
      sw.innerHTML = d.palette.colors.map(function (c) {
        return '<span style="background:' + escapeHtml(c) + '"></span>';
      }).join('');
      var name = document.createElement('div');
      name.className = 'gallery-name';
      name.textContent = d.palette.name;
      var meta = document.createElement('div');
      meta.className = 'gallery-meta muted';
      var techName = { spiral: 'Spiral', bullseye: 'Bullseye', stripes: 'Stripes', crumple: 'Crumple', shibori: 'Shibori' }[d.technique] || d.technique;
      meta.textContent = techName + ' · ' + new Date(d.savedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
      var row = document.createElement('div');
      row.className = 'gallery-actions';
      var loadBtn = document.createElement('button');
      loadBtn.type = 'button'; loadBtn.className = 'btn ghost small'; loadBtn.textContent = 'Open';
      loadBtn.addEventListener('click', function () {
        applySavedDesign(d);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      var shareBtn = document.createElement('button');
      shareBtn.type = 'button'; shareBtn.className = 'btn ghost small'; shareBtn.textContent = 'Share';
      shareBtn.addEventListener('click', function () {
        var url = SV.encodeShareUrl(window.location.href, d);
        if (url) copyText(url, shareBtn, 'link');
      });
      var delBtn = document.createElement('button');
      delBtn.type = 'button'; delBtn.className = 'btn ghost small danger'; delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', function () {
        SV.removeSaved(window.localStorage, d.id);
        renderGallery();
      });
      row.appendChild(loadBtn); row.appendChild(shareBtn); row.appendChild(delBtn);
      card.appendChild(thumb); card.appendChild(sw); card.appendChild(name);
      card.appendChild(meta); card.appendChild(row);
      els.galleryList.appendChild(card);
    });
  }

  function saveCurrentDesign() {
    var d = currentDesignObject();
    if (!d) { els.saveNote.textContent = 'Current design cannot be saved.'; return; }
    var list = SV.addSaved(window.localStorage, d);
    renderGallery();
    els.saveNote.textContent = 'Design "' + d.palette.name + '" saved ✓ (' + list.length + '/' + SV.MAX_SAVED + ' in gallery).';
  }

  function shareCurrentDesign() {
    var d = currentDesignObject();
    if (!d) { els.saveNote.textContent = 'Current design cannot be shared.'; return; }
    var url = SV.encodeShareUrl(window.location.href, d);
    if (!url) { els.saveNote.textContent = 'Share link failed to create.'; return; }
    copyText(url, els.shareDesignBtn, 'link');
    els.saveNote.textContent = 'Design link copied ✓ — open that link in any browser to load this design.';
  }

  function copyText(text, btn, label) {
    function done() {
      var old = btn.textContent;
      btn.textContent = 'Copied ✓';
      setTimeout(function () { btn.textContent = old; }, 1600);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
    } else { fallbackCopy(text); done(); }
    function fallbackCopy(t) {
      var ta = document.createElement('textarea');
      ta.value = t; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta);
    }
  }

  function init() {
    buildTechniqueButtons();
    buildPaletteButtons();
    if (AI.hasKey()) {
      els.geminiKey.placeholder = 'Key saved ✓ — type again to replace';
      setAiStatus('Gemini key saved in this browser ✓ — Generate will use AI.');
    }
    els.saveKeyBtn.addEventListener('click', function () {
      var v = els.geminiKey.value.trim();
      if (!v) {
        setAiStatus('Enter your Gemini key first (free from Google AI Studio — link under the field).', true);
        return;
      }
      if (!AI.setStoredKey(v)) {
        setAiStatus('Browser refused to save the key (private mode?) — the key only applies to this session.', true);
        return;
      }
      els.geminiKey.value = '';
      els.geminiKey.placeholder = 'Key saved ✓ — type again to replace';
      setAiStatus('Gemini key saved ✓ — the next Generate will use AI.');
    });
    els.clearKeyBtn.addEventListener('click', function () {
      AI.setStoredKey('');
      els.geminiKey.value = '';
      els.geminiKey.placeholder = 'AIza…';
      state.aiPalette = null;
      state.aiListing = null;
      setAiStatus('Gemini key deleted — back to local mode.');
      syncChips();
      renderAll();
    });
    els.aiPreviewBtn.addEventListener('click', loadAiPreview);
    els.generateBtn.addEventListener('click', onGenerate);
    els.brief.addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') onGenerate();
    });
    els.shuffleBtn.addEventListener('click', function () {
      state.seed = Math.floor(Math.random() * 1e9);
      renderAll();
    });
    els.intensity.addEventListener('input', function () {
      state.intensity = parseFloat(els.intensity.value);
      els.intensityVal.textContent = Math.round(state.intensity * 100) + '%';
      renderAll();
    });
    els.shirtSize.addEventListener('change', function () {
      state.shirtSize = els.shirtSize.value;
      renderAll();
    });
    els.photoInput.addEventListener('change', function () {
      onPhoto(els.photoInput.files[0]);
    });
    els.copyRecipeBtn.addEventListener('click', function () {
      var recipe = R.buildRecipe(currentPalette(), state.technique, { intensity: state.intensity, shirtSize: state.shirtSize });
      copyText(R.recipeText(recipe), els.copyRecipeBtn, 'recipe');
    });
    els.printRecipeBtn.addEventListener('click', function () { window.print(); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-copy]'), function (btn) {
      btn.addEventListener('click', function () {
        var target = document.getElementById(btn.dataset.copy);
        if (target) copyText(target.value, btn, 'listing');
      });
    });
    els.downloadBtn.addEventListener('click', function () {
      var a = document.createElement('a');
      a.download = 'dyewise-' + state.technique + '-' + state.seed + '.png';
      a.href = els.mockup.toDataURL('image/png');
      a.click();
    });
    els.saveDesignBtn.addEventListener('click', saveCurrentDesign);
    els.shareDesignBtn.addEventListener('click', shareCurrentDesign);
    els.clearGalleryBtn.addEventListener('click', function () {
      SV.clearSaved(window.localStorage);
      renderGallery();
      els.saveNote.textContent = 'All saved designs deleted.';
    });
    /* Shared design via #d=... link: apply it once on load (validated). */
    var shared = SV.decodeShareHash(window.location.hash);
    if (shared) {
      applySavedDesign(shared);
      els.saveNote.textContent = 'Shared design loaded ✓ — press “💾 Save design” to keep it in your gallery.';
    }
    renderGallery();
    R.loadData().then(function () { renderAll(); });
    renderAll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
