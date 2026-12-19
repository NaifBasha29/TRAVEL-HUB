# TransportHub – Implementation Plan (₹0 Budget)

> Goal: turn TransportHub from a demo into a real, working app that people in India (launching in **Chennai**) can use on their phones for daily travel – built and run at **zero cost** (no paid plans, no credit card, no domain purchase).

Last updated: 19 December 2026

---

## 1. Where the project stands today

TransportHub is a vanilla HTML / CSS / JavaScript web app built with Vite ES modules under `src/`. Phases 0a and 0b establish the clean repo, India/Chennai defaults, mobile bottom tab bar, Guest Mode preferences, and honest empty states while Phases 1–5 wire real data.

| Part | Current state (after Phase 0b) |
|---|---|
| Login | Honest Phase 3 notice modal (no fake login); Guest Mode active |
| Route Planner | Real Chennai map (OpenFreeMap + MapLibre GL JS) & Photon autocomplete with India filtering and From/To markers; turn-by-turn routing arrives in Phase 1b |
| Bus, metro & suburban rail | CMRL Metro & Suburban/MRTS scheduled lines, search, and direct/1-transfer routing loaded lazily (`Phase 5a`, `18.21 kB` gzip); MTC buses deferred to `Phase 5b` |
| Weather | Live Open-Meteo weather (2-decimal rounded coords, 15-min cache / max 5 entries, `< 3h` stale fallback) + 3-hour rain warning on Planner |
| Nearby Stops | Nearest CMRL Metro & Suburban/MRTS stations computed locally via Haversine straight-line distance (`Phase 5a`; zero Overpass calls) |
| Home stats | Removed fabricated stats; replaced with honest Chennai Essentials (`112`, `₹0`, Guest Mode) |
| Emergency numbers | Indian `tel:` numbers (`112`, `100`, `101`, `108`, `181`, `1098`) + `112` disclaimer |
| Prices | `formatFareINR()` helper ready for `₹` fares |

---

## 2. What the finished app will do

| Page | Final working version |
|---|---|
| **Home** | Real weather for the user's location, quick actions, recent and saved trips |
| **Route Planner** | Search places as you type; real bus, metro and walking routes with times and ₹ fares (where data exists) |
| **Nearby Stops** | Uses phone location to show real nearby bus stops and metro stations on a map |
| **Transport** | Real lines and timetables for Chennai; live bus positions where available |
| **Safety** | Indian emergency numbers (`112`, `100`, `101`, `108`, `181`, `1098`), one-tap SOS (call `112` + share live location), user safety reports |
| **Profile** | Guest-first browsing; real Email + Google sign-up/login for saved Home/Work places, favourite routes, trusted contacts, preferences |
| **Install** | Can be added to the phone's home screen and opens like a normal app |

---

## 3. Confirmed Decisions & Free Tech Stack

| Need | Free service / choice | Notes |
|---|---|---|
| Launch city | **Chennai** (`13.0827° N, 80.2707° E`) | MTC buses, CMRL metro, Southern Railway suburban rail (SRR) |
| Map display | **OpenFreeMap** (OpenStreetMap data) + MapLibre GL JS | No API key, no sign-up, no usage cap |
| Place search (autocomplete) | **Photon** (`photon.komoot.io`) | Free for fair use; ~400 ms debounce, Chennai bias |
| Walking / driving directions | **OpenRouteService** | Free key stored on VPS only, ~2,000 directions/day, 40/min |
| Transit routing & data | Static preprocessed **Chennai GTFS JSON** + lightweight client-side router (direct + 1-transfer) | Verify exact `ChennaiGTFS` file names (Mobility Database lists `chennai-unified-gtfs.zip`), licence terms, and actual Transitous Chennai coverage before Phase 5 |
| Weather | **Open-Meteo** | No key; free for non-commercial use, under 10,000 calls/day |
| Login & database | **Supabase** free plan | Guest-first; Email + Google Sign-In; 500 MB DB, RLS enabled; pauses after 1 week idle |
| Hosting & helper API | **Google Cloud VPS** (Nginx + Let's Encrypt + Node.js helper API); **Netlify** as optional static backup | `VITE_API_BASE_URL=/api` when same-origin on VPS |
| Languages | English v1, centralized `src/i18n/strings.js` | Ready to add Tamil (`ta`) and Hindi (`hi`) later |
| SOS / sharing | Phone dialler (`tel:`), WhatsApp / SMS share links | No service needed |
| Code storage | **GitHub** (public repository, MIT licence) | Copyright (c) 2026 Naif Basha |

### Rules for staying at ₹0
1. **Non-commercial only** – no ads, no paid features (Open-Meteo free plan condition).
2. **Code is public on GitHub** (open source, MIT licence).
3. **Be gentle with free servers** – debounce search (~400 ms), cache results on the VPS, never search on every keystroke.
4. **Keep Supabase awake** – daily cron ping from the VPS; export data regularly (no backups on free plan).
5. **Show attribution** – "© OpenStreetMap contributors", "Weather data by Open-Meteo", and verified transit data credits.

### 3a. Using your Google Cloud VPS

| Job | Why it needs a server |
|---|---|
| **Hide API keys** (OpenRouteService, future live-bus keys) | Keys in browser `VITE_*` bundles can be copied; the VPS keeps them secret |
| **Cache results** (searches, routes, weather) | Fewer calls to free services → stay inside their limits |
| **Fetch live bus data** on a schedule | Feeds needing private keys or binary protobuf decoding |
| **Keep Supabase awake** | Daily scheduled cron job pings the project so it never pauses |
| **Host the website itself** | Nginx + free HTTPS certificate from Let's Encrypt |

**Free-tier checklist:**
- Only **one `e2-micro`** in `us-west1`, `us-central1`, or `us-east1` with ≤ **30 GB standard disk** is always-free.
- Serve big files (map tiles) from OpenFreeMap, not from the VPS (~1 GB/month free egress).
- Set a **₹1 budget alert** in Google Cloud Billing.
- `e2-micro` (~1 GB RAM) is too small to self-host Photon, OpenRouteService, or a full city transit router.

**VPS tasks** (alongside Phases 1–5):
- [ ] Confirm machine type, region, disk type, and ₹1 budget alert
- [ ] Install Node.js LTS, Nginx, Certbot; firewall open only on ports 22, 80, 443 (ensure Nginx serves `.mjs` as `application/javascript` for the MapLibre worker, and sends `Cache-Control: no-cache` for `/index.html`, `/sw.js`, and `/manifest.webmanifest`)
- [ ] Small Node.js helper API: `/api/route`, `/api/search`, `/api/weather`, `/api/live-buses` with caching
- [ ] Store private keys strictly in a server-side `.env` (never committed)
- [ ] Daily cron job to ping Supabase
- [ ] Automatic restart (`pm2` or `systemd`)

---

## 4. Build plan – phase by phase

### Phase 0a – Safety net, clean-up, tooling & India fixes
- [x] Verify Node.js meets `20.19+` or `22.12+`
- [x] Update `.gitignore` (`.bolt/`, `*.docx`, `~$*`, `.env*`, `data/raw/`) before initializing Git
- [x] `git init -b main` and commit original demo (`"Initial commit - original demo"`)
- [x] Move the 4 `.docx` files to `../TransportHub-Backup-Docs/` (leave the 5 hidden `~$*.docx` untouched & ignored)
- [x] Delete unused starter leftovers (`main.js`, `counter.js`, `javascript.svg`, `public/vite.svg`)
- [x] Upgrade Vite via `npm install -D vite@latest`; rename package in `package.json` to `transporthub`
- [x] Add `vite.config.js`, `netlify.toml` (optional static backup), and `.env.example` (public vars only)
- [x] India emergency numbers as `tel:` links: **112**, **100**, **101**, **108**, **181**, **1098**
- [x] Change `$` fares to `₹`
- [x] Replace `fa-construction` with `fa-person-digging`
- [x] Add `README.md` and MIT `LICENSE` (`Copyright (c) 2026 Naif Basha`)
- [x] Verify build, audit, and commit Phase 0a — **stop for review before Phase 0b**

### Phase 0b – ES module refactor, mobile bottom nav & honest empty states
- [x] Refactor root `script.js` and `style.css` into Vite ES modules under `src/` (`config`, `i18n`, `state`, `ui`, `utils`, `styles`)
- [x] Replace inline `onclick` attributes with `data-page` / `data-action` delegation and `<script type="module" src="/src/main.js">`
- [x] Add mobile bottom tab bar (`≤ 768px`, `env(safe-area-inset-bottom)`, ≥ 44 px touch targets)
- [x] Remove fake home stats, `updateStats()` / `updateWeather()` timers, fake Route 42 / Downtown Express schedules, fake safe routes/incidents, and John Doe profile — replace with honest empty states + `112` disclaimer
- [x] Wire device-local preferences (`localStorage`) in Guest Mode and honest Phase 3 notice in Auth modal
- [x] Run `npm run build`, audit command (`Get-ChildItem index.html, src -Recurse -Include *.html,*.js | Select-String ...`), desktop/mobile browser QA, and commit Phase 0b

### Phase 0c – Polish
- [x] Verify `390×844` mobile bottom-nav clearance on the Transport page (`+23.78px` footer gap, zero horizontal overflow)
- [x] Upgrade Font Awesome CDN from `6.0.0` to `6.7.2` with SRI and verify all 45 icons render
- [x] Add `Tab` / `Shift+Tab` focus trap to the auth modal
- [x] Fix `"MTC · CMRL · SRR"` wrap at `1280px` (all 4 essentials cards single-line)
- [x] Move `'Route preview unavailable yet'` into `src/i18n/strings.js` and rename `data-action="live-updates"` to `"view-transport"`

### Phase 1a – Frontend map & place search (no server needed)
- [x] Add MapLibre GL JS (lazy-loaded) with the OpenFreeMap `liberty` style centered on Chennai (`cooperativeGestures: true` on all devices, WebGL/style-load fallback)
- [x] Photon autocomplete for From / To (`400 ms` debounce, Chennai location bias, min 3 characters, `requestLimit: 10`, `lang=en`, India `countrycode: 'IN'` filter before caching, top `6` shown, `"© OpenStreetMap contributors"` always visible)
- [x] Render selected From / To places as markers on the map with Swap/Clear controls (no routing yet)

### Phase 1b – Helper API & walking/driving routing (needs VPS + ORS key)
- [ ] Node.js helper API on the Google Cloud VPS (`/api/search`, `/api/route`) hiding `ORS_API_KEY` with caching
- [ ] OpenRouteService walking / driving routes drawn on the map with step-by-step instructions, total time, and arrival time
- [ ] Mode filter buttons (`All`, `Bus`, `Metro`, `Walk`) and friendly error/offline states

### Phase 2 – Location, nearby stops & weather
- [x] Opt-in `"Use my location"` on Home and Planner (never requested on load; respects `"Allow location"` preference; handles Allow / Deny with lock-icon instructions / Unavailable / Timeout)
- [x] `@vitejs/plugin-basic-ssl` enabled only on `npm run dev` for HTTPS phone testing over LAN
- [x] Live Open-Meteo weather (2-decimal rounded coords, 15-min `localStorage` cache, max 5 entries FIFO, `< 3h` stale fallback, `"Weather data by Open-Meteo"` attribution)
- [x] 3-hour rain warning banner on Route Planner (`>= 60%` precipitation probability)
- [x] Nearby Stops decision: **deferred to Phase 5 static Chennai GTFS** (public Overpass API policy & Indian Carrier-NAT shared-IP limits make direct mobile queries unsuitable)

### Phase 3 – Real accounts (1–2 weeks)
- [ ] Create free Supabase project (guest-first; Email + Google Sign-In)
- [ ] Tables with Row Level Security: `profiles`, `saved_places`, `favourite_routes`, `recent_searches`
- [ ] Persistent sessions, real Profile page stats, and VPS daily keep-alive cron

### Phase 4a – SOS basics (frontend only, no server, no accounts)
- [x] Prominent SOS button on Safety + compact SOS button on Home opening a confirm sheet with `tel:112` (never auto-dials; never disables/delays `Call 112`)
- [x] One-time SOS location consent (`enableHighAccuracy: true`, ~8s timeout, last-known session fallback labelled honestly) without altering saved `shareLocation` preference
- [x] Snapshot message (`"My location at <time> (accurate to ~<n> m): <OSM link>"`) + WhatsApp / Android-iOS SMS / Web Share API + live-location hint + offline mode placing SMS first
- [x] Calm `"Share my trip"` mode (distinct from red emergency SOS; small `112` link only)
- [x] Up to 3 trusted contacts stored only in `localStorage` with Indian `+91` 10-digit mobile validation and per-contact WhatsApp/SMS buttons
- [x] `location.js` numeric error-code fallback hardening (`1` / `2` / `3`)

### Phase 4b – Community safety reports (needs Phase 3 Supabase)
- [ ] Logged-in users report problems at a stop/route (poor lighting, harassment, crowding); shown on Safety page and map
- [ ] Way to flag/remove false or abusive reports

### Phase 5a – Chennai CMRL Metro & Suburban/MRTS data (frontend only)
- [x] Verify Transitous Chennai coverage directly (`0` MTC / `0` CMRL stops, `0` itineraries on T. Nagar → Central)
- [x] Reject `ungalsoththu/ChennaiGTFS` (expired CMRL calendar `2021-12-31`, literal XSS payload in MTC `calendar.txt`, inactive feed); approve `reclaimchennai/ChennaiGTFS` (`chennai-one-feeds`, pinned commit `bd8fc2bf8bff4d58ba1ebc13e93939c8d1b59874`)
- [x] Document ODbL v1.0 + GODL-India licence separately from MIT code in `public/data/DATA_LICENSE.md` and show attribution on Transport + `#privacy`
- [x] Zero-dependency `scripts/build-transit-data.mjs` (reads PowerShell-extracted `.txt` files, RFC-4180 CSV parser + self-tests, HTML sanitiser, `>24:00:00` time parser, `frequencies.txt` expander)
- [x] Output compact JSON (`cmrl.json`: `5.39 kB` gzip, `suburban.json`: `12.81 kB` gzip, total `18.21 kB` gzip), lazy-loaded & runtime-cached (`transit-data-v1`), NOT precached
- [x] Transport page: CMRL Blue/Green/Green Direct + Suburban/MRTS corridors with search, freshness badge (`Data as of 17 Oct 2026 – scheduled times, not live`), `Public holiday timetables may differ`, outdated calendar suppression, and local Nearby Stations (no Overpass)
- [x] Route Planner: direct + 1-transfer routing (today + yesterday post-midnight services), working `Depart at` / `Arrive by`, door-to-door ranking + walk feasibility check, straight-line walk estimates, CMRL exact fare label vs `Fare not available`, `No more scheduled trains today – first train at <time>`, and optional MapLibre station pins

### Phase 5b – MTC bus data (later, separate approval)
- [ ] Verify MTC GTFS feed freshness, licence, and size budget before bundling
- [ ] Populate MTC bus routes, stops, and bus-mode planning (plus `/api/live-buses` if live feeds become available)

### Phase 6 – Installable phone app / PWA
- [x] Web app manifest (`short_name: "TransportHub"`, `192×192`, `512×512`, `maskable`, `apple-touch-icon`, `#3b82f6`, `display: standalone`, generated via zero-dependency `scripts/generate-icons.mjs`)
- [x] Self-hosted `@fontsource/inter` (`latin` + `latin-ext` weights `400–700`) and `@fortawesome/fontawesome-free` (`fontawesome` + `solid` + `brands` `woff2`) — removed Google Fonts and cdnjs `<link>` tags
- [x] Workbox service worker via `vite-plugin-pwa`: precaches app shell & `woff2` (explicitly excluding `maplibre-gl*`); `NetworkFirst` for navigation (`index.html`, 3s timeout); `"New version available – Reload"` prompt; zero SW caching for Photon, Open-Meteo, or OpenFreeMap tiles
- [x] `navigator.storage?.persist?.()` requested after first saved trusted contact + iOS non-standalone 7-day warning note
- [x] Inline `#sosModal` location status (`"Location attached ✓"` / errors — no overlapping toast on mobile)

### Phase 7a – Pre-launch privacy policy, Lighthouse fixes & size trims
- [x] Privacy Policy page (`#privacy`, linked from Footer and Profile): local storage note, IP/browser-info disclosure for Photon/OpenFreeMap/Open-Meteo/host, trusted contacts consent note, WhatsApp/SMS/share-sheet third-party policies note, Disclaimer (`112`), delete-data steps, and dedicated email placeholder
- [x] Lighthouse fixes: `#2563eb` / `#1d4ed8` primary blue and `#dc2626` danger red for WCAG AA `>= 4.5:1` contrast, proper `h1 → h2 → h3` heading order on every page, and `public/robots.txt`
- [x] Size trims: inline SVG WhatsApp icon (dropped `fa-brands` font/CSS) and dropped Inter `latin-ext` (`₹` uses system fallback)

### Phase 7b – Testing & launch (1 week)
- [ ] Test on real Android phones and an iPhone on slow mobile data
- [ ] Audit Supabase RLS and verify zero secret keys exist in frontend bundles
- [x] Add Privacy Policy page and full data attributions — discloses IP/browser info + search text sent to Photon (komoot), map tiles from OpenFreeMap, rounded coordinates (~1 km) to Open-Meteo, and exact coordinates only in user-initiated share drafts
- [ ] Deploy on Google Cloud VPS (Nginx + Let's Encrypt HTTPS + helper API), with Netlify ready as backup
- [ ] 10–20 commuter pilot in Chennai; fix reported issues

### Phase 8 – Optional extras (later)
- Tamil (`ta`) and Hindi (`hi`) translations using `src/i18n/strings.js`
- Auto-rickshaw and cab fare estimates
- Admin page for alerts and report moderation
- Play Store wrapper (TWA)

---

## 5. Risks

| Risk | Plan |
|---|---|
| Chennai GTFS feed gaps or licence restrictions | Verify licence & exact archive contents before committing; fall back to walking + permitted feeds |
| A free service goes down or changes rules | Keep each API in its own module under `src/services/` so it can be swapped quickly |
| Free limits or VPS egress reached | Cache on VPS, debounce search, serve map tiles from OpenFreeMap (never proxy tiles) |
| Supabase project paused | Daily cron ping from VPS; export data regularly |
| Google Cloud starts charging | Confirm `e2-micro` free-tier region/disk and ₹1 billing alert |
| SOS fails on some phones | Test on many devices; always show `112` plainly as a clickable `tel:` link |
