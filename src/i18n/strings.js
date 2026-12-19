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
  'notify.plannerSoon': 'Route planning for "{from}" to "{to}" ({mode}) launches in Phase 1.',
  'notify.prefSaved': 'Preference saved on this device.',
  'notify.prefStorageFailed': 'Could not save preferences in this browser.',
  'notify.modeAll': 'All modes',
  'notify.modeBus': 'Bus',
  'notify.modeMetro': 'Metro',
  'notify.modeWalk': 'Walk',
  'planner.previewUnavailable': 'Route preview unavailable yet',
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
