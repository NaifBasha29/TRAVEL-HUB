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
  'notify.nearbySoon': 'Nearby Chennai stops are waiting for Phase 5 static Chennai GTFS data (public Overpass API is not used directly from phones).',
  'notify.transportEmpty': 'Showing Chennai transit overview. Live schedules load in Phase 5.',
  'notify.safetyInfo': 'Showing Indian emergency contacts and safety resources.',
  'notify.plannerEmpty': 'Please enter both a starting point and a destination.',
  'notify.plannerPickSuggestion': 'Please select a place from the search suggestions for {field}.',
  'notify.plannerPinned': 'Pinned "{from}" and "{to}" on the map. Routing ({mode}) arrives in Phase 1b.',
  'notify.plannerSwapped': 'Swapped starting point and destination.',
  'notify.locationUpdated': 'Location updated. Weather refreshed for your area.',
  'notify.locationApproximate': 'Approximate location set (accuracy ~{km} km). Weather refreshed.',
  'notify.locationCleared': 'Location cleared. Showing Chennai default weather.',
  'notify.prefSaved': 'Preference saved on this device.',
  'notify.prefStorageFailed': 'Could not save preferences in this browser.',
  'notify.modeAll': 'All modes',
  'notify.modeBus': 'Bus',
  'notify.modeMetro': 'Metro',
  'notify.modeWalk': 'Walk',
  'location.useMyLocation': 'Use my location',
  'location.locating': 'Locating…',
  'location.myLocationName': 'My location',
  'location.myLocationContext': 'Current GPS position',
  'location.myLocationApproxContext': 'Approximate position (~{km} km)',
  'location.optInPrompt': 'Location access is turned off in Preferences. Enable it to use your location?',
  'location.enableAndUse': 'Enable & Use Location',
  'location.cancel': 'Not now',
  'location.denied': 'Location is blocked for this site. Tap the lock icon in the address bar → Permissions → Location → Allow.',
  'location.unavailable': 'Location is unavailable on this device right now. Using Chennai centre as default.',
  'location.timeout': 'Location request timed out. Move to an open area or try again.',
  'location.unsupported': 'Geolocation is not supported in this browser (or requires HTTPS). Using Chennai centre as default.',
  'weather.title': 'Weather Conditions',
  'weather.loading': 'Loading weather…',
  'weather.unavailable': 'Weather unavailable',
  'weather.unavailableHint': 'Could not reach Open-Meteo and no recent cached reading is available.',
  'weather.locationDefault': 'Chennai (default)',
  'weather.locationNearYou': 'Near you (~{lat}, {lon})',
  'weather.updatedAt': 'Updated {time}',
  'weather.staleUpdatedAt': 'Offline — last updated {time}',
  'weather.windUnit': '{value} km/h',
  'weather.humidityUnit': '{value}%',
  'weather.rainWarning': 'Rain likely in the next 3 hours (up to {pct}%) — carry an umbrella and allow extra travel time.',
  'weather.attribution': 'Weather data by Open-Meteo',
  'weather.code.clear': 'Clear sky',
  'weather.code.mostlyClear': 'Mainly clear',
  'weather.code.partlyCloudy': 'Partly cloudy',
  'weather.code.overcast': 'Overcast',
  'weather.code.fog': 'Fog',
  'weather.code.drizzle': 'Drizzle',
  'weather.code.freezingDrizzle': 'Freezing drizzle',
  'weather.code.rain': 'Rain',
  'weather.code.heavyRain': 'Heavy rain',
  'weather.code.freezingRain': 'Freezing rain',
  'weather.code.snow': 'Snow',
  'weather.code.showers': 'Rain showers',
  'weather.code.heavyShowers': 'Heavy showers',
  'weather.code.thunderstorm': 'Thunderstorm',
  'weather.code.unknown': 'Conditions unavailable',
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
