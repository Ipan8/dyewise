# DyeWise — AI Tie-Dye Designer for Micro Artisans

**SLAY HACKS 2026** (Devpost) — https://slayy-hacks.devpost.com/
Solo entry by Ipan8. Status: SCAFFOLDING (strategy approved, prebuild-gate PASS 1 Des 2026). Build window: 1–7 Des 2026. Submit target: 7 Des 2026 before 12:00 WIB (deadline 8 Des 05:00 WIB).

## What it is

An AI design assistant for Indonesian micro textile artisans (tie-dye). A customer or artisan types a free-text brief ("nuansa laut, tenang, untuk kemeja") or uploads an inspiration photo, and DyeWise returns:

1. **A tie-dye pattern preview** rendered on a shirt mockup (procedural canvas generator + AI image preview).
2. **A complete dye recipe** — colours + mixing ratios, folding technique, soak time, and cost estimate in IDR — that a real artisan can follow.
3. **A marketplace listing copy** (Indonesian + English) for the design, ready to paste into an online shop.

Built for a real business: Landoo Tie-Dye (Klaten, Indonesia), owned by the builder.

**Proof it is real (verified 2 Des 2026):**
- Instagram **@landootiedye** — https://www.instagram.com/landootiedye — "Landoo Tie-Dye", bio *"let's dyeing with me 🦚 limited T-shirt in each pattern ~ Klaten, INA 🇮🇩"*, 86 posts, 362 followers (checked live 2 Des 2026).
- Real product photos in `assets/photos/` (4 photos: spiral, koala print, hang tag XL, stripes) + real process/product videos in `assets/videos/` (`landoo-process-01.mp4` — spiral folding; `landoo-products-01.mp4` — finished shirts), all from the builder's own production. Used in the demo video.

## Tech stack (all free, no GPU)

- Static web app: vanilla HTML/CSS/JS (no build step), deployed on Vercel.
- AI layer 1: Gemini 3 Flash (brief → palette + technique + listing copy). **Day 4: serverless proxy `api/gemini.js` — judges use the AI with NO key (key lives only in the Vercel env var `GEMINI_API_KEY`); a personal key in the UI remains as a fallback.** API key via env only, never committed.
- AI layer 2: Pollinations image API (pattern preview alternative, no key).
- Deterministic engine: procedural canvas pattern generator (spiral / bullseye / stripes / crumple) + dye-recipe engine (colour theory, ratios, IDR cost table).
- Storage: localStorage (saved designs). No backend, no database, no login.

## Project structure

```
index.html           # main single-page app
css/style.css        # design system
js/
  pattern.js         # procedural pattern generator (canvas)
  recipe.js          # dye-recipe engine + IDR cost
  ai.js              # Gemini integration + Pollinations fallback
  app.js             # UI logic + saved designs (localStorage)
data/
  dyes.json          # dye table + IDR prices
  techniques.json    # folding techniques + parameters
docs/
  STRATEGY.md        # full strategy (rules, winners, angle, plan)
  DEMO-SCRIPT.md     # 2–4 min demo video script
assets/
  photos/            # real Landoo product photos
  screenshots/       # Devpost screenshots
  videos/            # real Landoo process/product videos
```

## Build status

- **Day 1 (1 Des 2026) — DONE:** scaffold + procedural pattern engine. `index.html` + `css/style.css` + `js/pattern.js` (spiral/bullseye/stripes/crumple/shibori, 8 palettes, brief→palette keyword match, photo palette extraction) + `js/recipe.js` v1 (dye grams, soak time, IDR cost from `data/dyes.json` + `data/techniques.json`) + `js/listing.js` (ID/EN templates) + `js/app.js` (UI). Verified: `node --check` all JS, 14/14 Node smoke tests (`/tmp/dyewise-smoke-test.js`), headless-Chromium screenshots desktop (1280px) + mobile (390px) + all 5 techniques. Preview: `python3 -m http.server` in this folder, open `http://127.0.0.1:8000/`. Details: `BUILD-LOG-2026-12-01.md`.
- **Day 2 (2 Des 2026) — DONE:** recipe polish — takaran dicek ke panduan pencelupan nyata (Dharma Trading + Paula Burch Procion MX): soda abu jadi rendaman pra 60 g/L (bukan dicampur ke botol), batch 8–24 jam ideal 24 jam (bukan 4–6 jam), urea 8 g/botol, garam dikeluarkan (hanya untuk immersion), dosis Toska 1,5× / Hitam 2×, 16 pewarna (+Merah Terang, Fuchsia, Biru Royal, Kuning Emas), pemilih ukuran kaos S–XXL (150–220 g), pencocokan pewarna terdekat (palet pastel/foto dapat nama + harga asli), print stylesheet + tombol Cetak resep, 8 langkah berurutan benar. Smoke test pindah ke repo (`tests/smoke-test.js`): **32/32 PASS** (14 day-1 + 14 day-2 baru + 4 tes yang diperbarui). Screenshot desktop + mobile + recipe card terverifikasi headless Chromium. Details: `BUILD-LOG-2026-12-02.md`.
- **Day 3 (2 Des 2026 — dimajukan dari 3 Des atas perintah Ivan "gas, jangan sampai keduluan") — DONE:** lapisan AI — `js/ai.js` (Gemini 3 Flash: brief → palet + teknik + copy listing ID/EN, strict JSON tervalidasi; foto inspirasi → palet + teknik via Gemini vision; kunci API hanya di browser pengguna — `window.DYEWISE_GEMINI_KEY` atau kolom kunci di UI yang tersimpan di localStorage, tidak pernah di-commit) + preview gambar AI via Pollinations (tanpa kunci, model flux) yang ter-wire ke mockup + resep + listing. Verifikasi: `node --check` semua JS, smoke test **`46/46 PASS`** (32 lama + 14 baru), live test **`6/6 PASS`** (`tests/ai-live-test.js` — panggilan Gemini asli: desain "Kedalaman Samudra" crumple + resep Rp 28.644 dari palet AI; vision foto Landoo asli → "Lembayung Mentari" spiral; Pollinations HTTP 200 image/jpeg 18.101 byte). Dua bug ketemu & diperbaiki saat live test: token thinking Gemini memotong JSON (maxOutputTokens 1400 → 4096, thinkingBudget 256) + model menulis teknik "shibori (Shibori Itajime)" (parser kini toleran + prompt diperketat). Details: `BUILD-LOG-2026-12-03.md`.
- **Day 4 (3 Des — dikerjakan 2 Des 2026, dimajukan atas perintah Ivan "Sekarang garap apa") — DONE:** serverless proxy Gemini (`api/gemini.js` + `vercel.json` maxDuration 30 — juri pakai AI TANPA kunci; kunci hanya di env var Vercel `GEMINI_API_KEY` type sensitive, production+preview) + save/share (`js/save.js`: localStorage galeri maks 12 + link `#d=` berisi desain, tanpa akun/server) + polish responsif + screenshot 7 buah. Verifikasi: `node --check` semua JS OK, smoke test **`65/65 PASS`** (46 lama + 19 baru), E2E lokal **ALL PASS** (AI via proxy tanpa kunci, galeri simpan 2 → hapus 1, share link reload nyata, overflow 0 di 360/390/1280 px mobile:true+false, JS errors NONE), E2E live produksi **ALL PASS** (HTTP 200, AI via proxy live, galeri 1, overflow 0, JS errors NONE, failed requests NONE). Redeploy Vercel **READY** (`dpl_rTSMcUSDoo45vEcvP9VBayWhNnfL`, alias https://dyewise-ipan12.vercel.app/). Details: `BUILD-LOG-2026-12-04.md`.
- **Day 5–7:** video demo 2–4 menit, juri bayangan vision 6 Des, submit Devpost 7 Des sebelum 12:00 WIB.

## Setup

No build step. Serve statically (e.g. `python3 -m http.server`) or deploy the folder to Vercel as a static site. Live demo: https://dyewise-ipan12.vercel.app/. **The AI works with no key** — the demo calls the server proxy `/api/gemini` (key in the Vercel env var, never in the repo). You can still paste your own key into the in-app key field as a fallback (stored only in that browser's localStorage, sent only to Google's API) — get a free key at https://aistudio.google.com/apikey. The app works without a key using the procedural generator + Pollinations fallback. The key is never baked into the site or committed (see `.gitignore` + `.env.example`).

## Strategy & gate

Full strategy: `docs/STRATEGY.md` (also at `~/workspace/makefun-strategies/slay-hacks-2026-2026-12-01.md`).
Prebuild-gate: **PASS** (`python3 ~/workspace/tools/prebuild-gate.py` — 1 Des 2026).
Shadow judge (before submit, 6 Des): Runcrate GLM-5.3-Flash with vision on demo screenshots + video frames; thresholds ≥60% SUBMIT / 40–60% REVISE once / <40% free entry still submits.

## Honest notes

- Prize table totals $4,500 cash (Grand $2,000 / Runner-Up $1,200 / 3rd $800 / Best Beginner $500) vs the $5,000 header claim — $500 unexplained. Organiser is a small student community; payout unproven.
- Best Beginner ($500) is for first-time hackathon participants only — not claimed (builder has prior hackathon entries).
- Field: 935 registered (30 Nov 2026). Only 4 cash prizes.
