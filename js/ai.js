/* DyeWise — AI layer (day 3): Gemini 3 Flash + Pollinations fallback.
 *
 * What it does:
 *  - designFromBrief(brief, apiKey): free brief -> palette + fold technique +
 *    listing copy ID/EN, via Gemini 3 Flash (strict JSON, validated).
 *  - describePhoto(dataUrl, apiKey): inspiration photo -> palette + technique,
 *    via Gemini vision (inline image data).
 *  - pollinationsUrl(prompt): alternative image preview, no key needed.
 *
 * Key handling (no key is ever committed or shipped in this file):
 *  - In the browser the key comes from window.DYEWISE_GEMINI_KEY, or from
 *    a key the user types into the UI (stored in THEIR browser's
 *    localStorage only, never sent anywhere except Google's API).
 *  - For local testing the key is read from ~/workspace/gemini-api/.env
 *    by the test harness (tests/ai-live-test.js), never printed.
 * Without a key the app keeps working: deterministic keyword match
 * (pattern.js) + template listing (listing.js) + Pollinations preview.
 *
 * Pure helpers are exported for Node smoke tests (module.exports guard),
 * same pattern as pattern.js / recipe.js / listing.js.
 */
(function (global) {
  'use strict';

  var GEMINI_MODEL = 'gemini-3-flash-preview';
  var GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/' +
    GEMINI_MODEL + ':generateContent';
  /* Serverless proxy (day 4): POST /api/gemini forwards to Gemini with the
   * server-side key, so judges can use the AI without pasting their own key.
   * Default transport: no key -> proxy; key present -> direct to Google.
   * opts.transport can force 'proxy' or 'direct' (used by app + tests). */
  var PROXY_URL = '/api/gemini';
  var POLLINATIONS_BASE = 'https://image.pollinations.ai/prompt/';
  var KEY_STORAGE = 'dyewise-gemini-key';
  var BASE_WHITE = '#F5F1E8';

  var TECHNIQUE_IDS = ['spiral', 'bullseye', 'stripes', 'crumple', 'shibori'];
  var TECHNIQUE_NAMES = {
    spiral: 'Spiral', bullseye: 'Bullseye', stripes: 'Stripes',
    crumple: 'Crumple', shibori: 'Shibori Itajime'
  };

  /* Dye table mirrored from data/dyes.json — the prompt tells Gemini to pick
   * colours close to these hexes so the recipe engine can name real dyes
   * (with real IDR prices) instead of inventing colours we cannot mix. */
  var DEFAULT_DYES = [
    { name_id: 'Biru Laut', name_en: 'Ocean Blue', hex: '#1B6CA8' },
    { name_id: 'Toska', name_en: 'Turquoise', hex: '#1ABC9C' },
    { name_id: 'Indigo', name_en: 'Indigo', hex: '#2C3E70' },
    { name_id: 'Hijau Daun', name_en: 'Leaf Green', hex: '#2E8B57' },
    { name_id: 'Kuning Lemon', name_en: 'Lemon Yellow', hex: '#F4D03F' },
    { name_id: 'Oranye Senja', name_en: 'Sunset Orange', hex: '#E67E22' },
    { name_id: 'Merah Terakota', name_en: 'Terracotta', hex: '#C0392B' },
    { name_id: 'Merah Terang', name_en: 'Bright Red', hex: '#E63946' },
    { name_id: 'Fuchsia', name_en: 'Fuchsia', hex: '#D63384' },
    { name_id: 'Merah Muda', name_en: 'Pink', hex: '#F06292' },
    { name_id: 'Ungu Lavender', name_en: 'Lavender', hex: '#8E44AD' },
    { name_id: 'Biru Royal', name_en: 'Royal Blue', hex: '#1E40AF' },
    { name_id: 'Kuning Emas', name_en: 'Golden Yellow', hex: '#F2A007' },
    { name_id: 'Coklat Tanah', name_en: 'Earth Brown', hex: '#8D6E63' },
    { name_id: 'Hitam Arang', name_en: 'Charcoal', hex: '#2C2C2C' }
  ];

  /* ---------- pure helpers ---------- */
  function isValidHex(h) {
    return typeof h === 'string' && /^#[0-9A-Fa-f]{6}$/.test(h);
  }

  /* Normalise a colour list from the model: uppercase, valid hex only,
   * deduped, 3-5 entries. Returns null when fewer than 2 dye colours
   * survive (a palette needs at least 2 real colours; white is the base). */
  function normalizePalette(colors) {
    if (!Array.isArray(colors)) return null;
    var out = [];
    colors.forEach(function (c) {
      if (!isValidHex(c)) return;
      var h = c.toUpperCase();
      if (out.indexOf(h) === -1) out.push(h);
    });
    var dyes = out.filter(function (h) { return h !== BASE_WHITE; });
    if (dyes.length < 2) return null;
    while (out.length < 3) out.push(BASE_WHITE);
    return out.slice(0, 5);
  }

  /* Pull a JSON object out of model text (tolerates ```json fences and
   * surrounding prose). Returns the parsed object or null. */
  function extractJson(text) {
    if (typeof text !== 'string') return null;
    var cleaned = text.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
    var start = cleaned.indexOf('{');
    var end = cleaned.lastIndexOf('}');
    if (start === -1 || end === -1 || end <= start) return null;
    try {
      return JSON.parse(cleaned.slice(start, end + 1));
    } catch (e) {
      return null;
    }
  }

  /* Validate a parsed Gemini design object. Returns a clean design or null
   * (null = unusable, caller must fall back to the deterministic path). */
  function parseDesignResponse(text) {
    var obj = extractJson(text);
    if (!obj || typeof obj !== 'object') return null;
    var technique = normalizeTechnique(obj.technique);
    if (!technique) return null;
    var colors = normalizePalette(obj.colors);
    if (!colors) return null;
    var name = typeof obj.paletteName === 'string' && obj.paletteName.trim()
      ? obj.paletteName.trim().slice(0, 40) : 'AI Design';
    var mood = typeof obj.mood === 'string' ? obj.mood.trim().slice(0, 80) : '';
    function cleanListing(s) {
      return (typeof s === 'string' && s.trim().length > 20) ? s.trim().slice(0, 1200) : null;
    }
    return {
      palette: { id: 'ai', name: name, mood: mood || 'made by AI from your brief', colors: colors },
      technique: technique,
      techniqueReason: typeof obj.techniqueReason === 'string' ? obj.techniqueReason.slice(0, 200) : '',
      listingId: cleanListing(obj.listingId),
      listingEn: cleanListing(obj.listingEn)
    };
  }

  /* The model sometimes embellishes the id ("shibori (Shibori Itajime)").
   * Accept the exact id, an id at the start, or an id as a whole word. */
  function normalizeTechnique(t) {
    if (typeof t !== 'string') return null;
    var s = t.trim().toLowerCase();
    if (TECHNIQUE_IDS.indexOf(s) !== -1) return s;
    for (var i = 0; i < TECHNIQUE_IDS.length; i++) {
      if (s.indexOf(TECHNIQUE_IDS[i]) === 0) return TECHNIQUE_IDS[i];
    }
    for (var j = 0; j < TECHNIQUE_IDS.length; j++) {
      if (new RegExp('\\b' + TECHNIQUE_IDS[j] + '\\b').test(s)) return TECHNIQUE_IDS[j];
    }
    return null;
  }

  function dyeTableText() {
    return DEFAULT_DYES.map(function (d) { return d.name_en + ' ' + d.hex; }).join(', ');
  }

  function techniqueText() {
    return TECHNIQUE_IDS.map(function (id) { return id + ' (' + TECHNIQUE_NAMES[id] + ')'; }).join(', ');
  }

  /* Strict-JSON prompt: brief -> palette + technique + listing copy. */
  function buildDesignPrompt(brief) {
    return [
      'You are a tie-dye designer for micro textile artisans in Indonesia.',
      'From the user brief below, make ONE tie-dye design and answer ONLY with a single valid JSON object (no markdown, no explanation outside the JSON).',
      '',
      'User brief: "' + (brief || '').trim() + '"',
      '',
      'Available dyes (pick hexes as close as possible to this list so the recipe can use real dyes): ' + dyeTableText() + '.',
      'Available fold techniques: ' + techniqueText() + '.',
      '',
      'JSON format to use:',
      '{',
      '  "paletteName": "short palette name IN ENGLISH, e.g. Beach Sunset",',
      '  "mood": "the mood of the design in one short phrase, IN ENGLISH, e.g. warm like a sunset at the beach",',
      '  "colors": ["#HEX", "#HEX", "#HEX"],',
      '  "technique": "the technique id only, EXACTLY one of: spiral, bullseye, stripes, crumple, shibori — no extra words, no parentheses",',
      '  "techniqueReason": "one sentence IN ENGLISH why this technique fits the brief",',
      '  "listingId": "shop listing copy in Bahasa Indonesia, warm and honest, mention handmade, technique, and colours. Max 700 characters.",',
      '  "listingEn": "English version of the listing copy, same content. Max 700 characters."',
      '}',
      '',
      'Rules: colors holds 3-5 valid hex codes (#RRGGBB), at least 2 dye colours (not white #F5F1E8). Do not mention prices in the listing (prices are computed by the app). Do not claim materials that are not there (e.g. silk) — cotton tees.'
    ].join('\n');
  }

  function buildPhotoPrompt() {
    return [
      'You are a tie-dye designer for micro textile artisans in Indonesia.',
      'Look at this inspiration photo, then make ONE tie-dye design from it and answer ONLY with a single valid JSON object (no markdown, no explanation outside the JSON).',
      '',
      'Available dyes (pick hexes as close as possible to this list): ' + dyeTableText() + '.',
      'Available fold techniques: ' + techniqueText() + '.',
      '',
      'JSON format to use:',
      '{',
      '  "paletteName": "short palette name IN ENGLISH, from the dominant colours in the photo",',
      '  "mood": "the mood of the design in one short phrase, IN ENGLISH",',
      '  "colors": ["#HEX", "#HEX", "#HEX"],',
      '  "technique": "the technique id only, EXACTLY one of: spiral, bullseye, stripes, crumple, shibori — no extra words, no parentheses",',
      '  "techniqueReason": "one sentence IN ENGLISH why this technique fits",',
      '  "listingId": "shop listing copy in Bahasa Indonesia, max 700 characters.",',
      '  "listingEn": "English version of the listing copy, max 700 characters."',
      '}',
      '',
      'Rules: colors holds 3-5 valid hex codes, at least 2 dye colours. Extract the DOMINANT colours from the photo (ignore white/grey backgrounds). Do not mention prices in the listing.'
    ].join('\n');
  }

  /* English prompt for the Pollinations image preview (product photo). */
  function pollinationsPrompt(brief, palette, technique) {
    var colors = (palette && palette.colors ? palette.colors : []).join(', ');
    var techName = TECHNIQUE_NAMES[technique] || technique || 'spiral tie-dye';
    return 'Handmade tie-dye t-shirt product photo, flat lay on warm cream background, ' +
      techName + ' fold pattern with colors ' + colors +
      (brief ? ', inspired by "' + String(brief).slice(0, 80) + '"' : '') +
      ', soft natural light, vibrant reactive dye, artisan craft, no text, no model';
  }

  /* Pollinations image URL (no key). Seed pins the image so re-renders match. */
  function pollinationsUrl(prompt, opts) {
    opts = opts || {};
    var seed = opts.seed == null ? 7 : opts.seed;
    var w = opts.width || 768, h = opts.height || 768;
    return POLLINATIONS_BASE + encodeURIComponent(prompt) +
      '?width=' + w + '&height=' + h + '&model=flux&nologo=true&seed=' + seed;
  }

  /* ---------- Gemini transport (fetch; works in browser + Node 18+) ---------- */
  function generationConfig(opts) {
    return {
      temperature: 0.7,
      maxOutputTokens: opts.maxOutputTokens || 4096,
      thinkingConfig: { thinkingBudget: (opts.thinkingBudget == null) ? 256 : opts.thinkingBudget }
    };
  }

  /* Pull the model text out of a generateContent response (shared by the
   * direct and proxy transports — both return Gemini's JSON verbatim). */
  function textFromGeminiResponse(data, status) {
    if (status && status !== 200) {
      var msg = (data && data.error && data.error.message) ? data.error.message : ('HTTP ' + status);
      throw new Error('Gemini error ' + status + ': ' + msg);
    }
    var cands = (data && data.candidates) || [];
    var partsOut = (cands[0] && cands[0].content && cands[0].content.parts) || [];
    var text = partsOut.map(function (p) { return p.text || ''; }).join('');
    if (!text) throw new Error('Gemini returned an empty answer.');
    return text;
  }

  /* Direct call to Google (needs the user's own key). */
  function callGemini(parts, apiKey, opts) {
    opts = opts || {};
    if (!apiKey) return Promise.reject(new Error('Gemini API key not set yet.'));
    var timeoutMs = opts.timeoutMs || 25000;
    /* Gemini 3 Flash "thinks" before answering and the thinking tokens eat
     * the output budget — a 1400-token cap truncated a full JSON reply at
     * 135 chars (verified 2 Des). Keep thinking small (256) and the output
     * budget generous (4096) so the JSON always fits. */
    var controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = null;
    if (controller) {
      timer = setTimeout(function () { controller.abort(); }, timeoutMs);
    }
    var init = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: [{ parts: parts }],
        generationConfig: generationConfig(opts)
      })
    };
    if (controller) init.signal = controller.signal;
    return fetch(GEMINI_URL, init).then(function (res) {
      if (timer) clearTimeout(timer);
      return res.json().then(function (data) {
        return textFromGeminiResponse(data, res.status);
      });
    }).catch(function (err) {
      if (timer) clearTimeout(timer);
      if (err && err.name === 'AbortError') throw new Error('Gemini timeout (' + timeoutMs + ' ms).');
      throw err;
    });
  }

  /* Proxy call (day 4): same request, but the key lives on the server.
   * proxyUrl is overridable (tests point it at a stub). */
  function callGeminiProxy(parts, opts) {
    opts = opts || {};
    var url = opts.proxyUrl || PROXY_URL;
    var timeoutMs = opts.timeoutMs || 25000;
    var controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = null;
    if (controller) {
      timer = setTimeout(function () { controller.abort(); }, timeoutMs);
    }
    var init = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: parts }],
        generationConfig: generationConfig(opts)
      })
    };
    if (controller) init.signal = controller.signal;
    return fetch(url, init).then(function (res) {
      if (timer) clearTimeout(timer);
      return res.json().then(function (data) {
        if (!res.ok) {
          /* The proxy returns { error: '<string>' } — a string, not an
           * object with .message. Read both shapes so the real cause
           * (e.g. upstream Gemini 503 vs missing server key) reaches the UI
           * instead of a bare 'HTTP 503'. */
          var errVal = data && data.error;
          var msg = (errVal && (errVal.message || errVal)) || ('HTTP ' + res.status);
          throw new Error('Proxy AI error ' + res.status + ': ' + msg);
        }
        return textFromGeminiResponse(data, res.status);
      });
    }).catch(function (err) {
      if (timer) clearTimeout(timer);
      if (err && err.name === 'AbortError') throw new Error('Proxy AI timeout (' + timeoutMs + ' ms).');
      throw err;
    });
  }

  /* Pick a transport: 'proxy' forces the server proxy (falls back to the
   * direct key call when the proxy fails and a key exists); 'direct' forces
   * the key call; default (auto) is direct when a key exists, proxy when
   * there is none — so judges get AI with no key at all. */
  function callGeminiAuto(parts, apiKey, opts) {
    opts = opts || {};
    var transport = opts.transport;
    if (transport === 'direct') return callGemini(parts, apiKey, opts);
    if (transport === 'proxy') {
      return callGeminiProxy(parts, opts).catch(function (err) {
        if (apiKey) return callGemini(parts, apiKey, opts);
        throw err;
      });
    }
    if (apiKey) return callGemini(parts, apiKey, opts);
    return callGeminiProxy(parts, opts);
  }

  /* Full flow: brief -> validated design object. Rejects on any failure so
   * the caller can fall back to the deterministic keyword path. */
  function designFromBrief(brief, apiKey, opts) {
    return callGeminiAuto([{ text: buildDesignPrompt(brief) }], apiKey, opts).then(function (text) {
      var design = parseDesignResponse(text);
      if (!design) throw new Error('Gemini response could not be parsed as a design.');
      return design;
    });
  }

  /* Full flow: inspiration photo (data URL) -> validated design object. */
  function describePhoto(dataUrl, apiKey, opts) {
    var m = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl || '');
    if (!m) return Promise.reject(new Error('Photo is not a valid image data URL.'));
    var parts = [
      { text: buildPhotoPrompt() },
      { inlineData: { mimeType: m[1], data: m[2] } }
    ];
    return callGeminiAuto(parts, apiKey, opts).then(function (text) {
      var design = parseDesignResponse(text);
      if (!design) throw new Error('Gemini response (photo) could not be parsed as a design.');
      return design;
    });
  }

  /* ---------- key storage (browser only; key never leaves the device
   * except to Google's API) ---------- */
  function getStoredKey() {
    try {
      if (typeof window !== 'undefined' && window.DYEWISE_GEMINI_KEY) return window.DYEWISE_GEMINI_KEY;
      if (typeof localStorage !== 'undefined') return localStorage.getItem(KEY_STORAGE) || '';
    } catch (e) { /* storage unavailable (private mode etc.) */ }
    return '';
  }
  function setStoredKey(key) {
    try {
      if (typeof localStorage === 'undefined') return false;
      if (!key) { localStorage.removeItem(KEY_STORAGE); return true; }
      localStorage.setItem(KEY_STORAGE, key);
      return true;
    } catch (e) { return false; }
  }
  function hasKey() { return !!getStoredKey(); }

  var api = {
    GEMINI_MODEL: GEMINI_MODEL,
    GEMINI_URL: GEMINI_URL,
    PROXY_URL: PROXY_URL,
    TECHNIQUE_IDS: TECHNIQUE_IDS,
    TECHNIQUE_NAMES: TECHNIQUE_NAMES,
    DEFAULT_DYES: DEFAULT_DYES,
    isValidHex: isValidHex,
    normalizePalette: normalizePalette,
    normalizeTechnique: normalizeTechnique,
    extractJson: extractJson,
    parseDesignResponse: parseDesignResponse,
    buildDesignPrompt: buildDesignPrompt,
    buildPhotoPrompt: buildPhotoPrompt,
    pollinationsPrompt: pollinationsPrompt,
    pollinationsUrl: pollinationsUrl,
    callGemini: callGemini,
    callGeminiProxy: callGeminiProxy,
    callGeminiAuto: callGeminiAuto,
    designFromBrief: designFromBrief,
    describePhoto: describePhoto,
    getStoredKey: getStoredKey,
    setStoredKey: setStoredKey,
    hasKey: hasKey
  };
  global.DyeWiseAI = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
