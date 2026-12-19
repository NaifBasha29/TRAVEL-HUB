const STORAGE_KEY = 'transporthub.prefs.v1';

const VALID_MODES = new Set(['all', 'bus', 'metro', 'walk']);

const DEFAULT_PREFERENCES = {
  preferredMode: 'all',
  shareLocation: false,
  notificationsEnabled: false,
  emailAlertsEnabled: false,
};

function sanitizePreferences(raw) {
  const candidate = raw && typeof raw === 'object' ? raw : {};
  return {
    preferredMode: VALID_MODES.has(candidate.preferredMode)
      ? candidate.preferredMode
      : DEFAULT_PREFERENCES.preferredMode,
    shareLocation: Boolean(candidate.shareLocation),
    notificationsEnabled: Boolean(candidate.notificationsEnabled),
    emailAlertsEnabled: Boolean(candidate.emailAlertsEnabled),
  };
}

export function loadPreferences() {
  try {
    const serialized = window.localStorage.getItem(STORAGE_KEY);
    if (!serialized) {
      return { ...DEFAULT_PREFERENCES };
    }
    return sanitizePreferences(JSON.parse(serialized));
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(nextPrefs) {
  const clean = sanitizePreferences(nextPrefs);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
    return { ok: true, preferences: clean };
  } catch {
    return { ok: false, preferences: clean };
  }
}

export function updatePreference(patch) {
  const current = loadPreferences();
  return savePreferences({ ...current, ...patch });
}
