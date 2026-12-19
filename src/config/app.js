export const APP_CONFIG = {
  name: 'TransportHub',
  version: '0.1.0',
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || '/api',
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
    nearbyStops: false,   // Phase 2
    liveWeather: false,   // Phase 2
    auth: false,          // Phase 3
    safetyReports: false, // Phase 4
    gtfsData: false,      // Phase 5
  },
};
