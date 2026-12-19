const EN_STRINGS = {
  'app.name': 'TransportHub',
  'nav.home': 'Home',
  'nav.transport': 'Transport',
  'nav.safety': 'Safety',
  'nav.planner': 'Planner',
  'nav.profile': 'Profile',
  'nav.login': 'Login',
  'emergency.all': 'All Emergencies (Police / Fire / Ambulance)',
  'emergency.police': 'Police',
  'emergency.fire': 'Fire',
  'emergency.ambulance': 'Ambulance',
  'emergency.women': 'Women Helpline',
  'emergency.childline': 'Childline',
  'emergency.callLabel': 'Call {number} — {label}',
  'notify.nearbySoon': 'Nearby Chennai stops lookup using your location arrives in Phase 2.',
  'notify.transportEmpty': 'Showing Chennai transit overview. Live schedules load in Phase 5.',
  'notify.safetyInfo': 'Showing Indian emergency contacts and safety resources.',
  'notify.plannerEmpty': 'Please enter both a starting point and a destination.',
  'notify.plannerPickSuggestion': 'Please select a place from the search suggestions for {field}.',
  'notify.plannerPinned': 'Pinned "{from}" and "{to}" on the map. Routing ({mode}) arrives in Phase 1b.',
  'notify.plannerSwapped': 'Swapped starting point and destination.',
  'notify.prefSaved': 'Preference saved on this device.',
  'notify.prefStorageFailed': 'Could not save preferences in this browser.',
  'notify.modeAll': 'All modes',
  'notify.modeBus': 'Bus',
  'notify.modeMetro': 'Metro',
  'notify.modeWalk': 'Walk',
  'planner.fieldFrom': 'From',
  'planner.fieldTo': 'To',
  'planner.previewUnavailable': 'Route preview unavailable yet',
  'planner.placesPinnedTitle': 'Places pinned on the map',
  'planner.placesPinnedBody': 'Selected "{from}" to "{to}" ({mode}). Turn-by-turn walking/driving directions arrive in Phase 1b (VPS + OpenRouteService), and Chennai transit routing follows in Phase 5.',
  'planner.markerFromLabel': 'Starting point: {name}',
  'planner.markerToLabel': 'Destination: {name}',
  'planner.mapLoading': 'Loading Chennai map…',
  'planner.mapUnsupported': 'Map not supported on this device',
  'planner.mapUnsupportedHint': 'Place search and the route form still work without the map.',
  'autocomplete.searching': 'Searching…',
  'autocomplete.empty': 'No places found',
  'autocomplete.rateLimited': 'Search is busy — please wait a moment and try again.',
  'autocomplete.networkError': 'Search unavailable — check your connection and try again.',
  'auth.modalTitle': 'Accounts Coming in Phase 3',
  'auth.modalBody': 'Real sign-in with Email and Google (via Supabase) arrives in Phase 3. Right now TransportHub runs in Guest Mode — no account is needed to browse transit info, plan routes, or call emergency numbers.',
  'auth.close': 'Close',
};

const CATALOGS = {
  en: EN_STRINGS,
};

let currentLocale = 'en';

export function t(key, params = {}) {
  const catalog = CATALOGS[currentLocale] || EN_STRINGS;
  const template = catalog[key] ?? EN_STRINGS[key] ?? key;

  return template.replace(/\{(\w+)\}/g, (_, token) => {
    return Object.prototype.hasOwnProperty.call(params, token)
      ? String(params[token])
      : `{${token}}`;
  });
}

export function setLocale(locale) {
  if (CATALOGS[locale]) {
    currentLocale = locale;
  }
}
