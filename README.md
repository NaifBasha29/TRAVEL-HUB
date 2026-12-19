# TransportHub

A free, non-commercial, open-source public transit companion for daily commuters in **Chennai, India** — built and operated at ₹0 cost.

> **Status:** Early development (Phases 0, 1a, 2, 4a, 6, and 7a complete). Installable offline-ready PWA with Privacy Policy (`#privacy`), WCAG AA contrast, self-hosted Inter (`latin` `400–700`, `₹` uses system fallback) and Font Awesome Free solid icons (inline SVG WhatsApp), interactive Chennai map (MapLibre GL JS + OpenFreeMap), Photon search, opt-in Geolocation, live Open-Meteo weather with rain warning, SOS confirmation sheet (`tel:112`), localStorage trusted contacts (`+91`), and WhatsApp/SMS/Web Share trip & snapshot-location sharing.

## Architecture

- **Frontend:** Vanilla HTML / CSS / JavaScript built with Vite as ES modules under `src/` (`config`, `i18n`, `state`, `ui`, `utils`, `styles`)
- **Hosting & Helper API:** Google Cloud VPS (Nginx + Let's Encrypt HTTPS + lightweight Node.js proxy/cache for `/api/route`, `/api/search`, `/api/weather`, `/api/live-buses`, and daily Supabase keep-alive cron). Netlify config (`netlify.toml`) is included as an optional static backup.
- **Secrets:** Private API keys (e.g., OpenRouteService, live transit keys) stay strictly on the server — never in `VITE_*` frontend variables.
- **Maps:** MapLibre GL JS + OpenFreeMap (`liberty` style)
- **Search & Directions:** Photon geocoding + OpenRouteService walking/driving (via helper API)
- **Transit Data (Phase 5):** Preprocessed Chennai GTFS open data (verify exact file names, licence terms, and Transitous coverage before bundling)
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
- Chennai transit data: CUMTA / ChennaiGTFS (subject to licence verification in Phase 5)
- Icons: Font Awesome Free solid (`@fortawesome/fontawesome-free`, self-hosted) + inline SVG WhatsApp mark
- Fonts: Inter `latin` `400–700` (`@fontsource/inter`, self-hosted; `₹` falls back to system font)
- App icons: generated reproducibly via `node scripts/generate-icons.mjs` (zero-dependency Node built-ins)

## Licence

MIT — Copyright (c) 2026 Naif Basha. See [LICENSE](LICENSE).
