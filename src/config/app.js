export const APP_CONFIG = {
  name: 'TransportHub',
  version: '0.1.0',
  apiBaseUrl: import.meta.env?.VITE_API_BASE_URL || '/api',
  city: {
    id: 'chennai',
    name: 'Chennai',
    state: 'Tamil Nadu',
    country: 'India',
    center: { lat: 13.0827, lon: 80.2707 },
    defaultZoom: 12,
  },
  currency: {
    code: 'INR',
    symbol: '₹',
    locale: 'en-IN',
  },
  map: {
    styleUrl: 'https://tiles.openfreemap.org/styles/liberty',
    attribution: '© OpenStreetMap contributors',
    cooperativeGestures: true,
    singleMarkerZoom: 14,
    fitBoundsPadding: 64,
  },
  geocoder: {
    // Phase 1b will switch this to `${apiBaseUrl}/search` via the VPS proxy
    baseUrl: 'https://photon.komoot.io/api/',
    debounceMs: 400,
    minQueryLength: 3,
    requestLimit: 10,
    displayLimit: 6,
    lang: 'en',
    countryCode: 'IN',
    maxCacheEntries: 50,
    timeoutMs: 5000,
    cooldownMs: 60000,
  },
  geolocation: {
    timeoutMs: 10000,
    maximumAgeMs: 120000,
    enableHighAccuracy: false,
    approximateAccuracyMeters: 1000,
    sos: {
      enableHighAccuracy: true,
      timeoutMs: 8000,
      maximumAgeMs: 0,
    },
  },
  weather: {
    baseUrl: 'https://api.open-meteo.com/v1/forecast',
    cacheKey: 'transporthub.weather.v1',
    cacheTtlMs: 15 * 60 * 1000,
    staleMaxAgeMs: 3 * 60 * 60 * 1000,
    maxCacheEntries: 5,
    coordDecimals: 2,
    rainWarningThresholdPct: 60,
    rainLookaheadHours: 3,
    attributionUrl: 'https://open-meteo.com/',
  },
  safety: {
    emergencyDial: '112',
    maxTrustedContacts: 3,
    contactsStorageKey: 'transporthub.contacts.v1',
    shareCoordDecimals: 5,
    osmPinBaseUrl: 'https://www.openstreetmap.org/',
  },
  transit: {
    cmrlUrl: '/data/cmrl.json',
    suburbanUrl: '/data/suburban.json',
    timeZone: 'Asia/Kolkata',
    nearbyRadiusMeters: 3000,
    nearbyLimit: 8,
    plannerMaxWalkMeters: 2500,
    maxCandidateStations: 3,
    maxTransferWalkMeters: 450,
    minTransferSeconds: 300,
    maxItineraries: 4,
  },
  emergencyNumbers: [
    { number: '112', labelKey: 'emergency.all', priority: true },
    { number: '100', labelKey: 'emergency.police' },
    { number: '101', labelKey: 'emergency.fire' },
    { number: '108', labelKey: 'emergency.ambulance' },
    { number: '181', labelKey: 'emergency.women' },
    { number: '1098', labelKey: 'emergency.childline' },
  ],
  features: {
    mapAndSearch: true,   // Phase 1a
    liveRouting: false,   // Phase 1b (needs VPS + ORS key)
    liveWeather: true,    // Phase 2 (Open-Meteo)
    nearbyStops: true,    // Phase 5a (local CMRL + Suburban/MRTS GTFS)
    auth: false,          // Phase 3
    sosBasics: true,      // Phase 4a (frontend-only)
    safetyReports: false, // Phase 4b (needs Supabase)
    gtfsData: true,       // Phase 5a (CMRL + Suburban/MRTS; MTC waits for 5b)
  },
};
