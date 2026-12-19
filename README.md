# TransportHub

A free, non-commercial, open-source public transit companion for daily commuters in **Chennai, India** — built and operated at ₹0 cost.

> **Status:** Early development (Phases 0, 1a, 2, 4a, 5a, 6, and 7a complete). Installable offline-ready PWA with Privacy Policy (`#privacy`), WCAG AA contrast, self-hosted Inter (`latin` `400–700`, `₹` uses system fallback) and Font Awesome Free solid icons (inline SVG WhatsApp), interactive Chennai map (MapLibre GL JS + OpenFreeMap), Photon search, opt-in Geolocation, live Open-Meteo weather with rain warning, **CMRL Metro & Southern Railway Suburban/MRTS scheduled lines, nearby stations, and direct/1-transfer routing** (`Phase 5a`; MTC buses deferred to `Phase 5b`), SOS confirmation sheet (`tel:112`), localStorage trusted contacts (`+91`), and WhatsApp/SMS/Web Share trip & snapshot-location sharing.

## Architecture

- **Frontend:** Vanilla HTML / CSS / JavaScript built with Vite as ES modules under `src/` (`config`, `i18n`, `state`, `ui`, `utils`, `styles`)
- **Hosting & Helper API:** Google Cloud VPS (Nginx + Let's Encrypt HTTPS + lightweight Node.js proxy/cache for `/api/route`, `/api/search`, `/api/weather`, `/api/live-buses`, and daily Supabase keep-alive cron). Netlify config (`netlify.toml`) is included as an optional static backup.
- **Secrets:** Private API keys (e.g., OpenRouteService, live transit keys) stay strictly on the server — never in `VITE_*` frontend variables.
- **Maps:** MapLibre GL JS + OpenFreeMap (`liberty` style)
- **Search & Directions:** Photon geocoding + OpenRouteService walking/driving (via helper API)
- **Transit Data (Phase 5a):** Preprocessed Chennai GTFS open data from `reclaimchennai/ChennaiGTFS` (`chennai-one-feeds` branch, commit `bd8fc2bf8bff4d58ba1ebc13e93939c8d1b59874`): CMRL Metro (`public/data/cmrl.json`, `5.39 kB` gzip) + Suburban/MRTS (`public/data/suburban.json`, `12.81 kB` gzip) — total `18.21 kB` gzip. Zero MTC bus data yet (deferred to Phase 5b).
- **Weather (Phase 2):** Open-Meteo (non-commercial free tier)
- **Auth & Database (Phase 3):** Supabase free tier (guest-first; Email + Google Sign-In for saved places, trusted contacts, and safety reports)

## Local Development

Requires **Node.js 20.19+ or 22.12+**.

```bash
npm install
npm run dev
```

To test Geolocation on a real phone over the same Wi-Fi LAN (`npm run dev -- --host`), `@vitejs/plugin-basic-ssl` serves the dev server over HTTPS (required by browsers for Geolocation). **Accept the certificate warning once on your phone.** `npm run preview` stays plain HTTP and `npm run build` emits clean static files.

Build and preview:

```bash
npm run build
npm run preview
```

See `.env.example` for public frontend environment variables.

## Rebuilding Chennai Transit Data (Phase 5a)

Raw GTFS archives live under `data/raw/` (gitignored). Download the pinned commit from `reclaimchennai/ChennaiGTFS` (`chennai-one-feeds` branch), extract with PowerShell `Expand-Archive`, and run the zero-dependency preprocessing script:

```powershell
New-Item -ItemType Directory -Force data/raw | Out-Null
$commit = "bd8fc2bf8bff4d58ba1ebc13e93939c8d1b59874"
Invoke-WebRequest "https://raw.githubusercontent.com/reclaimchennai/ChennaiGTFS/$commit/chennai-one-cmrl-gtfs.zip" -OutFile data/raw/chennai-one-cmrl-gtfs.zip
Invoke-WebRequest "https://raw.githubusercontent.com/reclaimchennai/ChennaiGTFS/$commit/chennai-one-suburban-gtfs.zip" -OutFile data/raw/chennai-one-suburban-gtfs.zip
Expand-Archive -Force data/raw/chennai-one-cmrl-gtfs.zip -DestinationPath data/raw/cmrl
Expand-Archive -Force data/raw/chennai-one-suburban-gtfs.zip -DestinationPath data/raw/suburban
npm run build:transit
```

Verified SHA-256 checksums of the pinned raw zips (`feedVersion`: `chennai-one-2026-10-17+cumta`, calendar `2026-01-01` to `2027-12-31`):
- `chennai-one-cmrl-gtfs.zip` (`155,665 B`): `1F4C47E1A6BDED33D1FB7687BACB0DDB2A9E95905AC01B76E4CE859401266659`
- `chennai-one-suburban-gtfs.zip` (`692,788 B`): `99D072ECB83DAB4695F2B910F1C0E8BC3625E6D9DA1A06942F9FAD33CF3A6BC0`

Output sizes in `public/data/`:
- `cmrl.json`: `17.64 kB` raw | **`5.39 kB` gzip** (`41` stations, Blue/Green/Green Direct, `₹0–₹50` standard fare matrix)
- `suburban.json`: `90.07 kB` raw | **`12.81 kB` gzip** (`105` stations, `45` corridors, `756` services, `70` stop_times past midnight, no fares)
- Total: **`18.21 kB` gzip** (lazy-loaded and runtime-cached in `transit-data-v1`, not precached)

Known upstream quirk: in the Monday–Saturday suburban dataset, some `MSB-TBM` trips end 1 stop early at `Tambaram Sanatorium` or `Chennai Fort` (Sunday trips run full `MSB ↔ TBM`). Data is kept faithful without inventing stops.

## Indian Emergency Numbers

- **112** — All Emergencies (Police / Fire / Ambulance)
- **100** — Police
- **101** — Fire
- **108** — Ambulance
- **181** — Women Helpline
- **1098** — Childline

*TransportHub does not replace calling 112 directly in an emergency.*

## Roadmap

See [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) for the full phase-by-phase plan (Phases 0a, 0b, and 1–8).

## Data Credits & Attribution

Planned data sources and libraries:
- Map data: © OpenStreetMap contributors, served via OpenFreeMap
- Geocoding: Photon (`photon.komoot.io`)
- Walking/driving routing: OpenRouteService
- Weather: Open-Meteo (`open-meteo.com`, non-commercial use)
- Chennai transit data: `reclaimchennai/ChennaiGTFS` (`chennai-one-feeds`, commit `bd8fc2bf8bff4d58ba1ebc13e93939c8d1b59874`) — **ODbL v1.0 + GODL-India** (separate from app code; see [public/data/DATA_LICENSE.md](public/data/DATA_LICENSE.md)). No MTC bus data in Phase 5a.
- Icons: Font Awesome Free solid (`@fortawesome/fontawesome-free`, self-hosted) + inline SVG WhatsApp mark
- Fonts: Inter `latin` `400–700` (`@fontsource/inter`, self-hosted; `₹` falls back to system font)
- App icons: generated reproducibly via `node scripts/generate-icons.mjs` (zero-dependency Node built-ins)

## Licence

App source code is **MIT** — Copyright (c) 2026 Naif Basha. See [LICENSE](LICENSE).
Bundled Chennai transit data (`public/data/*.json`) is separately licensed under **ODbL v1.0 + GODL-India** — see [public/data/DATA_LICENSE.md](public/data/DATA_LICENSE.md).
