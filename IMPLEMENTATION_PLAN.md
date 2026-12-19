# TransportHub – Implementation Plan (₹0 Budget)

> Goal: turn TransportHub from a demo into a real, working app that people in India can use on their phones for daily travel – built and run at **zero cost** (no paid plans, no credit card, no domain purchase).

Last updated: 19 December 2026

---

## 1. Where the project stands today

TransportHub is a plain HTML / CSS / JavaScript website built with Vite. The design and pages are done, but everything behind them is fake:

| Part | Current state |
|---|---|
| Login | Accepts any email/password, nothing is saved, logs out on refresh |
| Route Planner | Always shows the same two made-up routes |
| Bus & metro times | Typed into the page, never change |
| Weather | Random temperature every minute |
| Nearby Stops | Always says "Found 8 stops" without checking location |
| Home stats | Invented numbers that change randomly |
| Emergency numbers | US numbers (911) instead of Indian |
| Prices | Shown in $ instead of ₹ |

Housekeeping issues:
- Vite is on version 5; the latest is 8.
- `main.js`, `counter.js` and `javascript.svg` are unused leftovers from the Vite starter template.
- `script.js` is loaded without `type="module"`, so Vite may leave it out of the production build.
- Word documents and `~$` temporary files are mixed into the project folder.

---

## 2. What the finished app will do

| Page | Final working version |
|---|---|
| **Home** | Real weather for the user's location, quick actions, recent and saved trips |
| **Route Planner** | Search places as you type; real bus, metro and walking routes with times and ₹ fares (where data exists) |
| **Nearby Stops** | Uses phone location to show real nearby bus stops and metro stations on a map |
| **Transport** | Real lines and timetables for the chosen city; live bus positions where the city provides them |
| **Safety** | Indian emergency numbers, one-tap SOS (call 112 + share live location), user safety reports |
| **Profile** | Real sign-up/login, saved Home/Work places, favourite routes, preferences |
| **Install** | Can be added to the phone's home screen and opens like a normal app |

---

## 3. The free tech stack

| Need | Free service | Notes |
|---|---|---|
| Map display | **OpenFreeMap** (OpenStreetMap data) + MapLibre GL JS | No API key, no sign-up, no usage cap |
| Place search (autocomplete) | **Photon** (photon.komoot.io) | Free for fair use; heavy use is throttled |
| Walking / driving directions | **OpenRouteService** | Free key, ~2,000 directions/day, 40/min |
| Bus & metro routing | **Transitous** (api.transitous.org) | Free community service for open-source apps; check city coverage |
| City transit data | City open-data portals (GTFS) | Delhi OTD, Bengaluru BMTC/BMRCL, Kochi Metro, etc. |
| Weather | **Open-Meteo** | No key; free for non-commercial use, under 10,000 calls/day |
| Login & database | **Supabase** free plan | 2 projects, 500 MB database, 50,000 monthly users; pauses after 1 week idle |
| Hosting | **Your Google Cloud VPS** (see section 3a), or **Netlify / GitHub Pages** as backup | Free `yourapp.netlify.app` style address if not using the VPS |
| SOS / sharing | Phone dialler (`tel:`), WhatsApp / SMS share links | No service needed |
| Code storage | **GitHub** (public repository) | Free; public code also satisfies Transitous' open-source condition |

### Rules for staying at ₹0
1. **Non-commercial only** – no ads, no paid features (Open-Meteo free plan condition).
2. **Code is public on GitHub** (open source) – needed for fair use of Transitous.
3. **Be gentle with free servers** – search only after the user stops typing (~400 ms delay), cache results, never search on every keystroke.
4. **Keep Supabase awake** – open the app at least once a week; export data regularly (no backups on free plan).
5. **Show attribution** – "© OpenStreetMap contributors" on the map and "Weather data by Open-Meteo" near the weather.

### 3a. Using your Google Cloud VPS

The VPS is useful as a small **helper server** sitting between the app and the free services:

| Job | Why it needs a server |
|---|---|
| **Hide API keys** (OpenRouteService, Delhi live-bus key) | Keys put in browser code can be copied by anyone; the VPS keeps them secret |
| **Cache results** (searches, routes, weather) | Fewer calls to free services → stay inside their limits |
| **Fetch live bus data** on a schedule | Delhi OTD live feed needs a private key and a binary format the browser can't read easily |
| **Keep Supabase awake** | A daily scheduled job (cron) pings the project so it never pauses |
| **Host the website itself** | Nginx + free HTTPS certificate from Let's Encrypt |

**Stay at ₹0 on Google Cloud – check these:**
- Only **one e2-micro** machine in **us-west1, us-central1 or us-east1** is in the always-free tier, with up to **30 GB standard disk**. Any other machine type, region or an SSD disk is billed.
- If it runs on the **$300 / 90-day trial credit**, it will start costing money (or shut down) when the trial ends – move it to an e2-micro before then.
- Free outbound data is small (about 1 GB/month from North America) – serve big files (map tiles) from OpenFreeMap, not from the VPS.
- Set a **budget alert of ₹1** in Google Cloud Billing so you are warned the moment anything is charged.
- No custom domain is needed: use a free subdomain (for example from DuckDNS) for HTTPS, or keep the website on Netlify and use the VPS only as the helper API.

**What the e2-micro can't do:** it has only ~1 GB RAM, too small to self-host Photon, OpenRouteService or a transit router for a whole Indian city. Keep using their public free services.

**VPS tasks** (done alongside Phases 1–5):
- [ ] Confirm machine type, region and disk type are within the free tier; set the ₹1 budget alert
- [ ] Install Node.js LTS, Nginx, Certbot; firewall open only on ports 22, 80, 443
- [ ] Small Node.js helper API: `/api/route`, `/api/search`, `/api/weather`, `/api/live-buses` with caching
- [ ] Store keys in an `.env` file on the server only (never commit it)
- [ ] Daily cron job to ping Supabase
- [ ] Automatic restart of the helper API (pm2 or systemd)

### Trade-offs vs. paid Google Maps
- Place search is weaker for small shops and exact house addresses (landmarks, stations and areas work well).
- Bus/metro routing depends on what open data the city has published.
- Free community services have no uptime guarantee.

---

## 4. Build plan – phase by phase

### Phase 0 – Clean-up (about half a day)

Do these in order – the first commit is the safety net for everything after it.

**A. Safety net**
- [ ] Check Node.js: `node -v` must show **20.19+ or 22.12+** (install the current LTS from nodejs.org if not)
- [ ] `git init` and commit the project exactly as it is now ("Initial commit – original demo")

**B. Tooling**
- [ ] Upgrade Vite: `npm install -D vite@latest`
- [ ] Rename the package in `package.json` from `vite-starter` to `transporthub`

**C. Clean the folder**
- [ ] Delete unused starter files: `main.js`, `counter.js`, `javascript.svg`
- [ ] Close Word, then **delete** the `~$...docx` files (they are Word lock files from another project)
- [ ] Move the real `.docx` files (A User, INDEX AND CONTENTS SIMPLE MUSIC, literature of review, PROJECT HEADING) to their own project folder
- [ ] Add `.bolt` to `.gitignore` (Bolt.new leftover – harmless)

**D. Fix the build**
- [ ] Move `script.js` into `public/` and load it with `<script src="/script.js"></script>` so it is copied into the build and inline `onclick` keeps working

**E. India fixes**
- [ ] Emergency numbers: **112** (all emergencies), **100** (police), **101** (fire), **108** (ambulance)
- [ ] Change `$` to `₹` everywhere
- [ ] Replace the `fa-construction` icon (not in free Font Awesome 6, shows blank) with `fa-person-digging`

**F. Be honest about fake data**
- [ ] **Remove** the home-page stats (Active Routes, Wait Time, Safety Score, Active Users)
- [ ] **Remove** `updateStats()` and its 30-second timer – it breaks values ("8 min" → "5", "15.2k" → "17") and also changes profile numbers
- [ ] **Remove** `updateWeather()` and its timer (random weather) – show "Weather coming soon" until Phase 2
- [ ] **Label** everything else that is still made up with a small "Sample data" tag until its phase replaces it: bus/metro lists, service alerts, safe routes, recent incidents, route results, profile (John Doe, stats, recent activity)
- [ ] Hide the sample route results until the user presses "Plan My Route"

**G. Open-source basics**
- [ ] Add `README.md` (what the app is, how to run it, data credits)
- [ ] Add an MIT `LICENSE` file (code on GitHub is not open source without a licence)

**H. Check and publish**
- [ ] `npm run build` – no errors or warnings about `script.js`
- [ ] `npm run preview` – click through every page, login modal, planner and notifications
- [ ] Commit, create a **public** GitHub repository, push

**Done when:** the project builds cleanly, every page still works, no number changes randomly, all made-up content is clearly labelled "Sample data", and the code is on a public GitHub repo with a licence.

### Phase 1 – Real maps & route planning (1–2 weeks)
- [ ] Add MapLibre GL JS with the OpenFreeMap "liberty" style
- [ ] Add a map to the Route Planner page
- [ ] Connect From / To boxes to Photon autocomplete (with typing delay, biased to the user's city)
- [ ] Walking / driving routes via OpenRouteService
- [ ] Bus & metro routes via Transitous (or city GTFS data – see Phase 5)
- [ ] Draw routes on the map with step-by-step instructions, total time and arrival time
- [ ] Make Bus / Metro / Walk buttons filter results
- [ ] Show friendly messages when no route is found or a service is down

**Done when:** entering two real places in the city shows real routes on a map.

### Phase 2 – Location, nearby stops & weather (1 week)
- [ ] Ask for location permission; handle Allow and Deny properly
- [ ] "Nearby Stops" shows real stops within ~500 m on a map (from city GTFS data or OpenStreetMap)
- [ ] Replace random weather with real Open-Meteo data for the user's location
- [ ] Add a rain warning to route results (useful during monsoon)

**Done when:** Home and Nearby show real information for wherever the phone is.

### Phase 3 – Real accounts (1–2 weeks)
- [ ] Create a free Supabase project
- [ ] Real sign-up, login, logout, "forgot password" (email); optional "Sign in with Google"
- [ ] Tables: `profiles`, `saved_places`, `favourite_routes`, `recent_searches`
- [ ] Turn on Row Level Security so users only see their own data
- [ ] Profile page shows real data (routes planned, saved places, recent activity)
- [ ] Stay logged in after refresh

**Done when:** a user signs up on one phone, logs in on another, and sees their saved routes.

### Phase 4 – Real safety features (1 week)
- [ ] **SOS button:** one tap calls 112
- [ ] **Share live location** to a trusted contact via WhatsApp / SMS link
- [ ] **Trusted contacts:** user saves 1–3 contacts in their profile
- [ ] **Share my trip:** send route + expected arrival time to a contact
- [ ] **Safety reports:** logged-in users report problems at a stop/route (poor lighting, harassment, crowding); shown on the Safety page and map
- [ ] Way to remove false or abusive reports
- [ ] Clear note that the app does not replace calling 112

**Done when:** SOS works on a real phone and reports are saved and visible to others.

### Phase 5 – City bus & metro data (1–3 weeks, depends on city)
- [ ] Choose the launch city
- [ ] Check Transitous coverage for that city
- [ ] Download the city's GTFS data, if available:
  - **Delhi** – Open Transit Data portal (otd.delhi.gov.in): static + live bus data (free registration for live key)
  - **Bengaluru** – BMTC buses and Namma Metro (BMRCL) open GTFS data
  - **Kochi** – Kochi Metro open data
  - **Other cities** – check the city/state open-data portal and data.gov.in
- [ ] Load real lines, stops and timetables into the Transport page (replace "Route 42 – Downtown Express")
- [ ] Live bus arrival times / positions where the city allows
- [ ] Service alerts (from the authority, or added by an admin)

**Done when:** the Transport page shows the city's real lines, with live times where possible.

### Phase 6 – Installable phone app / PWA (3–4 days)
- [ ] Web app manifest (name, icons, theme colour)
- [ ] Service worker: fast loading, offline access to saved routes and emergency numbers
- [ ] "Add to Home Screen" prompt
- [ ] Optional: free web push notifications for delays / trip reminders

**Done when:** it installs on a phone and opens like a normal app.

### Phase 7 – Testing & launch (1 week)
- [ ] Test on real Android phones and an iPhone, on slow mobile data
- [ ] Check Supabase security rules and that no secret keys are exposed
- [ ] Add a Privacy Policy page (location + accounts are collected)
- [ ] Add attribution (OpenStreetMap, Open-Meteo, Transitous, city data source)
- [ ] Deploy to Netlify / GitHub Pages (free address)
- [ ] 10–20 people use it for real trips for a week; fix what they report

**Done when:** it's live at a free web address and real people are using it.

### Phase 8 – Optional extras (later)
- Hindi / regional language version
- Auto-rickshaw and cab fare estimates
- Admin page for alerts and reports
- Play Store version by wrapping the same web app

---

## 5. Timeline (one person, part-time)

| Week | Work | Milestone |
|---|---|---|
| 1 | Phase 0 + start Phase 1 | Clean project, India fixes |
| 2–3 | Phase 1 | Real route planning works |
| 4 | Phase 2 | Location, nearby stops, real weather |
| 5–6 | Phase 3 | Real login and saved routes |
| 7 | Phase 4 | SOS and safety reports |
| 8–9 | Phase 5 | City bus & metro data |
| 10 | Phase 6 | Installs on phones |
| 11 | Phase 7 | **Live launch** |

About **2½–3 months part-time** (roughly half that full-time).

---

## 6. Risks

| Risk | Plan |
|---|---|
| City has no open bus/metro data | Fall back to walking + whatever Transitous covers; show timetables only |
| A free service goes down or changes rules | Keep each service in its own file so it can be swapped quickly |
| Free limits reached if the app grows | Cache results, add typing delays; if it grows big, self-host the open-source services |
| Supabase project paused | Daily ping from the VPS; export data regularly |
| Google Cloud starts charging | Use only the free e2-micro setup; ₹1 budget alert |
| SOS fails on some phones | Test on many devices; always show 112 clearly as a plain number too |

---

## 7. Decisions needed before starting

1. **Launch city** – decides Phase 5 and routing coverage.
2. **College project or real public product?** – affects polish level and privacy work.
3. **Login methods** – email only, or email + Google.
4. **Languages** – English only, or English + Hindi/regional.
