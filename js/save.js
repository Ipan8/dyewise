/* DyeWise — saved designs + share (day 4).
 *
 * Storage: localStorage key 'dyewise-designs' (array, newest first, max 12).
 * A design is a plain JSON object — no functions, no DOM — so it can be
 * shared as a URL hash (#d=<base64url JSON>) and re-loaded on any device.
 *
 * Pure helpers are exported for Node smoke tests (module.exports guard),
 * same pattern as pattern.js / recipe.js / ai.js. The browser wrapper
 * (window.DyeWiseSave) binds them to the real localStorage.
 */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'dyewise-designs';
  var MAX_SAVED = 12;
  var TECHNIQUE_IDS = ['spiral', 'bullseye', 'stripes', 'crumple', 'shibori'];
  var BASE_WHITE = '#F5F1E8';

  function isValidHex(h) {
    return typeof h === 'string' && /^#[0-9A-Fa-f]{6}$/.test(h);
  }

  function newId() {
    return 'd' + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36);
  }

  /* Build a storable design from the app state. palette may be a preset
   * (id + name + mood + colors) or an AI/photo palette (same shape, id
   * 'ai'/'photo'). aiListing is {id, en} or null. */
  function serializeDesign(state) {
    if (!state || !state.palette || !Array.isArray(state.palette.colors)) return null;
    var colors = state.palette.colors.filter(isValidHex).slice(0, 5);
    if (colors.length < 2) return null;
    if (TECHNIQUE_IDS.indexOf(state.technique) === -1) return null;
    return {
      v: 1,
      id: newId(),
      savedAt: Date.now(),
      brief: typeof state.brief === 'string' ? state.brief.slice(0, 200) : '',
      technique: state.technique,
      palette: {
        id: state.palette.id || 'custom',
        name: (state.palette.name || 'Desain').slice(0, 40),
        mood: (state.palette.mood || '').slice(0, 80),
        colors: colors
      },
      seed: (state.seed == null ? 1 : state.seed) >>> 0,
      intensity: Math.min(1, Math.max(0.3, +state.intensity || 0.9)),
      shirtSize: ['S', 'M', 'L', 'XL', 'XXL'].indexOf(state.shirtSize) !== -1 ? state.shirtSize : 'L',
      aiListing: (state.aiListing && state.aiListing.id && state.aiListing.en)
        ? { id: String(state.aiListing.id).slice(0, 1200), en: String(state.aiListing.en).slice(0, 1200) }
        : null
    };
  }

  /* Validate + normalise an unknown object into a design, or null. Used for
   * gallery loads, share links, and anything read back from storage. */
  function deserializeDesign(obj) {
    if (!obj || typeof obj !== 'object' || obj.v !== 1) return null;
    var d = serializeDesign({
      brief: obj.brief,
      technique: obj.technique,
      palette: obj.palette,
      seed: obj.seed,
      intensity: obj.intensity,
      shirtSize: obj.shirtSize,
      aiListing: obj.aiListing
    });
    if (!d) return null;
    d.id = (typeof obj.id === 'string' && obj.id) ? obj.id.slice(0, 32) : newId();
    d.savedAt = (typeof obj.savedAt === 'number' && obj.savedAt > 0) ? obj.savedAt : Date.now();
    return d;
  }

  /* ---------- storage (takes a storage-like object for testability) ---------- */
  function loadSaved(storage) {
    try {
      var raw = storage.getItem(STORAGE_KEY);
      if (!raw) return [];
      var arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      return arr.map(deserializeDesign).filter(function (d) { return !!d; });
    } catch (e) {
      return []; /* corrupt storage must never break the app */
    }
  }

  function storeSaved(storage, list) {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_SAVED)));
      return true;
    } catch (e) {
      return false; /* quota / private mode */
    }
  }

  /* Add a design (newest first, cap MAX_SAVED). Same id twice = move to top. */
  function addSaved(storage, design) {
    if (!design) return loadSaved(storage);
    var list = loadSaved(storage).filter(function (d) { return d.id !== design.id; });
    list.unshift(design);
    storeSaved(storage, list);
    return list.slice(0, MAX_SAVED);
  }

  function removeSaved(storage, id) {
    var list = loadSaved(storage).filter(function (d) { return d.id !== id; });
    storeSaved(storage, list);
    return list;
  }

  function clearSaved(storage) {
    try { storage.removeItem(STORAGE_KEY); } catch (e) {}
    return [];
  }

  /* ---------- share links ---------- */
  function b64urlEncode(str) {
    /* UTF-8 safe base64url (works in browser + Node). */
    var b64;
    if (typeof btoa !== 'undefined') {
      b64 = btoa(unescape(encodeURIComponent(str)));
    } else {
      b64 = Buffer.from(str, 'utf8').toString('base64');
    }
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function b64urlDecode(s) {
    var b64 = String(s).replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    var str;
    if (typeof atob !== 'undefined') {
      str = decodeURIComponent(escape(atob(b64)));
    } else {
      str = Buffer.from(b64, 'base64').toString('utf8');
    }
    return str;
  }

  /* Full share URL: origin + path + #d=<design>. The hash keeps the design
   * out of server logs (fragments are never sent in HTTP requests). */
  function encodeShareUrl(baseUrl, design) {
    if (!design) return null;
    var clean = deserializeDesign(design);
    if (!clean) return null;
    var base = String(baseUrl || '').split('#')[0];
    return base + '#d=' + b64urlEncode(JSON.stringify(clean));
  }

  /* Parse a location.hash (#d=...) back into a design, or null. */
  function decodeShareHash(hash) {
    try {
      var m = /^#d=([A-Za-z0-9\-_]+)$/.exec(String(hash || '').trim());
      if (!m) return null;
      return deserializeDesign(JSON.parse(b64urlDecode(m[1])));
    } catch (e) {
      return null;
    }
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    MAX_SAVED: MAX_SAVED,
    serializeDesign: serializeDesign,
    deserializeDesign: deserializeDesign,
    loadSaved: loadSaved,
    storeSaved: storeSaved,
    addSaved: addSaved,
    removeSaved: removeSaved,
    clearSaved: clearSaved,
    encodeShareUrl: encodeShareUrl,
    decodeShareHash: decodeShareHash,
    b64urlEncode: b64urlEncode,
    b64urlDecode: b64urlDecode
  };
  global.DyeWiseSave = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
