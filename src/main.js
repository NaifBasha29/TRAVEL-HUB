import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fortawesome/fontawesome-free/css/fontawesome.min.css';
import '@fortawesome/fontawesome-free/css/solid.min.css';
import './styles/main.css';
import { APP_CONFIG } from './config/app.js';
import { t } from './i18n/strings.js';
import { loadPreferences, updatePreference } from './state/preferences.js';
import { addContact, loadContacts, removeContact } from './state/contacts.js';
import { createRouteMap } from './services/map.js';
import { getCurrentPosition } from './services/location.js';
import { describeWeatherCode, fetchWeather } from './services/weather.js';
import {
  buildShareMessage,
  buildSmsUrl,
  buildTripSummary,
  buildWhatsAppUrl,
  canUseWebShare,
  triggerWebShare,
} from './services/share.js';
import {
  findNearestStations,
  formatDataAsOfDate,
  formatSecondsClock,
  formatStraightLineDistance,
  getChennaiDateParts,
  isFeedValidOnDate,
  loadAllTransitData,
  searchLocalStations,
} from './services/transitData.js';
import { planTransitRoutes } from './services/transitRouter.js';
import { createAutocomplete } from './ui/autocomplete.js';
import { initNavigation, showPage } from './ui/navigation.js';
import { createDialogController, initAuthModal } from './ui/modal.js';
import { showNotification } from './ui/notifications.js';
import { initPwaUpdates } from './ui/pwaUpdate.js';
import { createWhatsAppIconSvg } from './ui/icons.js';

const MODE_LABEL_KEYS = {
  all: 'notify.modeAll',
  bus: 'notify.modeBus',
  metro: 'notify.modeMetro',
  walk: 'notify.modeWalk',
};

let routeMap = null;
let mapInitPromise = null;
let mapUnavailable = false;
let transitDataCache = null;
let transitLoadPromise = null;
let userLocation = null;
let lastKnownLocation = null;
let sosSheetLocation = null;
let sosSheetIsLastKnown = false;
let currentSheetMode = 'sos';
let weatherRequestId = 0;
let locatingInProgress = false;
let sosLocatingInProgress = false;

const selectedPlaces = {
  from: null,
  to: null,
};

function isDeviceOffline() {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function formatClockTime(timestampMs) {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(timestampMs));
  } catch {
    return '';
  }
}

function renderEmergencyContacts() {
  const container = document.getElementById('emergencyList');
  if (!container) {
    return;
  }

  container.textContent = '';

  APP_CONFIG.emergencyNumbers.forEach(({ number, labelKey, priority }) => {
    const label = t(labelKey);
    const link = document.createElement('a');
    link.className = priority ? 'emergency-item emergency-item--priority' : 'emergency-item';
    link.href = `tel:${number}`;
    link.setAttribute('aria-label', t('emergency.callLabel', { number, label }));

    const numberEl = document.createElement('span');
    numberEl.className = 'emergency-number';
    numberEl.textContent = number;

    const labelEl = document.createElement('span');
    labelEl.className = 'emergency-label';
    labelEl.textContent = label;

    const iconEl = document.createElement('i');
    iconEl.className = 'fas fa-phone-alt emergency-call-icon';
    iconEl.setAttribute('aria-hidden', 'true');

    link.append(numberEl, labelEl, iconEl);
    container.appendChild(link);
  });
}

function applyModeToButtons(mode) {
  document.querySelectorAll('.mode-btn').forEach((btn) => {
    const isSelected = btn.getAttribute('data-mode') === mode;
    btn.classList.toggle('active', isSelected);
    btn.setAttribute('aria-pressed', String(isSelected));
  });
}

function updateRainWarning(weather) {
  const banner = document.getElementById('rainWarningBanner');
  const textEl = document.getElementById('rainWarningText');
  if (!banner || !textEl) {
    return;
  }

  if (weather && weather.shouldWarnRain && Number.isFinite(weather.maxRainProbNext3h)) {
    textEl.textContent = t('weather.rainWarning', {
      pct: Math.round(weather.maxRainProbNext3h),
    });
    banner.hidden = false;
  } else {
    textEl.textContent = '';
    banner.hidden = true;
  }
}

function renderWeatherUnavailable(isDefaultLocation) {
  const locationText = isDefaultLocation ? t('weather.locationDefault') : t('location.myLocationName');
  const homeIcon = document.getElementById('homeWeatherIcon');
  const homeTemp = document.getElementById('homeWeatherTemp');
  const homeCond = document.getElementById('homeWeatherCondition');
  const homeMeta = document.getElementById('homeWeatherMeta');
  const homeWind = document.getElementById('homeWeatherWind');
  const homeHumidity = document.getElementById('homeWeatherHumidity');

  const trIcon = document.getElementById('transportWeatherIcon');
  const trTemp = document.getElementById('transportWeatherTemp');
  const trCond = document.getElementById('transportWeatherCondition');
  const trMeta = document.getElementById('transportWeatherMeta');
  const trWind = document.getElementById('transportWeatherWind');
  const trHumidity = document.getElementById('transportWeatherHumidity');

  if (homeIcon) homeIcon.className = 'fas fa-cloud';
  if (homeTemp) homeTemp.textContent = '--°C';
  if (homeCond) homeCond.textContent = t('weather.unavailable');
  if (homeMeta) homeMeta.textContent = `${locationText} · ${t('weather.unavailableHint')}`;
  if (homeWind) homeWind.textContent = t('weather.windUnit', { value: '--' });
  if (homeHumidity) homeHumidity.textContent = t('weather.humidityUnit', { value: '--' });

  if (trIcon) trIcon.className = 'fas fa-cloud';
  if (trTemp) trTemp.textContent = '--°C';
  if (trCond) trCond.textContent = t('weather.unavailable');
  if (trMeta) trMeta.textContent = `${locationText} · ${t('weather.unavailableHint')}`;
  if (trWind) trWind.textContent = t('weather.windUnit', { value: '--' });
  if (trHumidity) trHumidity.textContent = t('weather.humidityUnit', { value: '--' });

  updateRainWarning(null);
}

function renderWeather(weather, isDefaultLocation) {
  const { labelKey, iconClass } = describeWeatherCode(weather.weatherCode);
  const conditionText = t(labelKey);
  const locationText = isDefaultLocation
    ? t('weather.locationDefault')
    : t('weather.locationNearYou', { lat: weather.latStr, lon: weather.lonStr });
  const timeText = formatClockTime(weather.fetchedAt);
  const statusText = weather.isStale
    ? t('weather.staleUpdatedAt', { time: timeText })
    : t('weather.updatedAt', { time: timeText });
  const metaLine = `${locationText} · ${statusText}`;
  const windText = t('weather.windUnit', {
    value: weather.windKmh !== null ? weather.windKmh : '--',
  });
  const humidityText = t('weather.humidityUnit', {
    value: weather.humidityPct !== null ? weather.humidityPct : '--',
  });
  const tempText = `${weather.temperatureC}°C`;

  const homeIcon = document.getElementById('homeWeatherIcon');
  const homeTemp = document.getElementById('homeWeatherTemp');
  const homeCond = document.getElementById('homeWeatherCondition');
  const homeMeta = document.getElementById('homeWeatherMeta');
  const homeWind = document.getElementById('homeWeatherWind');
  const homeHumidity = document.getElementById('homeWeatherHumidity');

  const trIcon = document.getElementById('transportWeatherIcon');
  const trTemp = document.getElementById('transportWeatherTemp');
  const trCond = document.getElementById('transportWeatherCondition');
  const trMeta = document.getElementById('transportWeatherMeta');
  const trWind = document.getElementById('transportWeatherWind');
  const trHumidity = document.getElementById('transportWeatherHumidity');

  if (homeIcon) homeIcon.className = iconClass;
  if (homeTemp) homeTemp.textContent = tempText;
  if (homeCond) homeCond.textContent = conditionText;
  if (homeMeta) homeMeta.textContent = metaLine;
  if (homeWind) homeWind.textContent = windText;
  if (homeHumidity) homeHumidity.textContent = humidityText;

  if (trIcon) trIcon.className = iconClass;
  if (trTemp) trTemp.textContent = tempText;
  if (trCond) trCond.textContent = conditionText;
  if (trMeta) trMeta.textContent = metaLine;
  if (trWind) trWind.textContent = windText;
  if (trHumidity) trHumidity.textContent = humidityText;

  updateRainWarning(weather);
}

async function refreshWeather(targetCoords = null) {
  const requestId = ++weatherRequestId;
  const isDefault = !targetCoords;
  const coords = targetCoords || APP_CONFIG.city.center;

  try {
    const weather = await fetchWeather(coords.lat, coords.lon);
    if (requestId !== weatherRequestId) {
      return;
    }
    renderWeather(weather, isDefault);
  } catch (err) {
    if (err && err.name === 'AbortError') {
      return;
    }
    if (requestId !== weatherRequestId) {
      return;
    }
    renderWeatherUnavailable(isDefault);
  }
}

function clearLocationStatus(statusEl) {
  if (!statusEl) {
    return;
  }
  statusEl.textContent = '';
  statusEl.classList.remove('location-status--error', 'location-status--success');
  statusEl.hidden = true;
}

function showLocationStatus(statusEl, message, variant = 'info') {
  if (!statusEl) {
    return;
  }
  statusEl.textContent = message;
  statusEl.classList.toggle('location-status--error', variant === 'error' || variant === true);
  statusEl.classList.toggle('location-status--success', variant === 'success');
  statusEl.hidden = false;
}

function isIosNonStandalone() {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') {
    return false;
  }
  const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches
    || navigator.standalone === true;
  return isIos && !isStandalone;
}

function showLocationOptIn(statusEl, onConfirm) {
  if (!statusEl) {
    return;
  }
  statusEl.textContent = '';
  statusEl.classList.remove('location-status--error');

  const prompt = document.createElement('p');
  prompt.textContent = t('location.optInPrompt');

  const actions = document.createElement('div');
  actions.className = 'location-optin-actions';

  const enableBtn = document.createElement('button');
  enableBtn.type = 'button';
  enableBtn.className = 'btn-optin';
  enableBtn.textContent = t('location.enableAndUse');
  enableBtn.addEventListener('click', () => {
    clearLocationStatus(statusEl);
    onConfirm();
  });

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'btn-optin-cancel';
  cancelBtn.textContent = t('location.cancel');
  cancelBtn.addEventListener('click', () => clearLocationStatus(statusEl));

  actions.append(enableBtn, cancelBtn);
  statusEl.append(prompt, actions);
  statusEl.hidden = false;
}

function getLocationErrorKey(err) {
  const code = err && err.code;
  if (code === 'PERMISSION_DENIED') {
    return 'location.denied';
  }
  if (code === 'TIMEOUT') {
    return 'location.timeout';
  }
  if (code === 'UNSUPPORTED') {
    return 'location.unsupported';
  }
  return 'location.unavailable';
}

function createContactQuickActions(contact, message, offline) {
  const actions = document.createElement('div');
  actions.className = offline
    ? 'contact-row__actions contact-row__actions--offline'
    : 'contact-row__actions';

  const waLink = document.createElement('a');
  waLink.className = 'share-btn share-btn--whatsapp share-btn--compact';
  waLink.href = buildWhatsAppUrl(message, contact.waDigits);
  waLink.target = '_blank';
  waLink.rel = 'noopener noreferrer';
  waLink.setAttribute('aria-label', t('share.sendWhatsAppTo', { name: contact.name }));
  const waIcon = createWhatsAppIconSvg();
  const waText = document.createElement('span');
  waText.textContent = t('share.whatsapp');
  waLink.append(waIcon, waText);

  const smsLink = document.createElement('a');
  smsLink.className = 'share-btn share-btn--sms share-btn--compact';
  smsLink.href = buildSmsUrl(message, contact.e164);
  smsLink.setAttribute('aria-label', t('share.sendSmsTo', { name: contact.name }));
  const smsIcon = document.createElement('i');
  smsIcon.className = 'fas fa-comment-sms';
  smsIcon.setAttribute('aria-hidden', 'true');
  const smsText = document.createElement('span');
  smsText.textContent = t('share.sms');
  smsLink.append(smsIcon, smsText);

  actions.append(waLink, smsLink);
  return actions;
}

function renderTrustedContactsList(container, contacts, message, { offline, onRemove }) {
  if (!container) {
    return;
  }
  container.textContent = '';

  if (contacts.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'contacts-empty';
    empty.textContent = onRemove ? t('contacts.empty') : t('share.noTrustedContacts');
    container.appendChild(empty);
    return;
  }

  contacts.forEach((contact) => {
    const row = document.createElement('div');
    row.className = 'contact-row';

    const top = document.createElement('div');
    top.className = 'contact-row__top';

    const info = document.createElement('div');
    info.className = 'contact-row__info';
    const nameEl = document.createElement('strong');
    nameEl.textContent = contact.name;
    const phoneEl = document.createElement('span');
    phoneEl.textContent = contact.display;
    info.append(nameEl, phoneEl);
    top.appendChild(info);

    if (typeof onRemove === 'function') {
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'contact-remove-btn';
      removeBtn.setAttribute('aria-label', t('contacts.removeAria', { name: contact.name }));
      removeBtn.textContent = '×';
      removeBtn.addEventListener('click', () => onRemove(contact.id));
      top.appendChild(removeBtn);
    }

    row.append(top, createContactQuickActions(contact, message, offline));
    container.appendChild(row);
  });
}

function showMapFallback() {
  mapUnavailable = true;
  const mapEl = document.getElementById('plannerMap');
  const loadingEl = document.getElementById('mapLoading');
  const fallbackEl = document.getElementById('mapFallback');
  if (loadingEl) loadingEl.hidden = true;
  if (mapEl) mapEl.hidden = true;
  if (fallbackEl) fallbackEl.hidden = false;
}

function hideMapLoading() {
  const loadingEl = document.getElementById('mapLoading');
  if (loadingEl) loadingEl.hidden = true;
}

function ensurePlannerMap() {
  if (mapUnavailable) {
    return;
  }
  if (routeMap) {
    window.requestAnimationFrame(() => {
      routeMap.resize();
    });
    return;
  }
  if (mapInitPromise) {
    return;
  }

  const mapEl = document.getElementById('plannerMap');
  if (!mapEl) {
    return;
  }

  mapInitPromise = createRouteMap(mapEl, {
    onReady: () => {
      hideMapLoading();
    },
    onError: () => {
      showMapFallback();
    },
  }).then((instance) => {
    if (!instance) {
      showMapFallback();
      return null;
    }
    routeMap = instance;
    if (selectedPlaces.from || selectedPlaces.to) {
      routeMap.setBothMarkers(selectedPlaces.from, selectedPlaces.to);
    }
    window.requestAnimationFrame(() => {
      routeMap.resize();
    });
    return instance;
  });
}

function formatDuration(seconds) {
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) {
    return t('transit.durationMin', { min: mins });
  }
  const hr = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? t('transit.durationHrMin', { hr, min: rem }) : `${hr} hr`;
}

function getCurrentChennaiTimeHHMM() {
  const parts = getChennaiDateParts();
  const h = String(Math.floor(parts.secondsSinceMidnight / 3600)).padStart(2, '0');
  const m = String(Math.floor((parts.secondsSinceMidnight % 3600) / 60)).padStart(2, '0');
  return `${h}:${m}`;
}

function parseTimeInputMinutes(value) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value || '').trim());
  if (!match) {
    return null;
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

function renderLinesList(container, feed, query, { outdated, showSuburbanNote = false }) {
  if (!container) {
    return;
  }
  container.textContent = '';
  container.classList.add('is-loaded');

  if (outdated) {
    const p = document.createElement('p');
    p.className = 'transit-empty-text';
    p.textContent = t('transit.outdatedBanner');
    container.appendChild(p);
    return;
  }

  const q = String(query || '').trim().toLowerCase();
  const lines = feed?.lines || [];
  const stations = feed?.stations || [];
  const matchedLines = [];

  for (const line of lines) {
    const lineMatches =
      !q
      || line.name.toLowerCase().includes(q)
      || line.id.toLowerCase().includes(q)
      || (line.longName && line.longName.toLowerCase().includes(q));
    const stationMatches = q
      ? line.stops.some((stIdx) => {
        const st = stations[stIdx];
        return st && (st[1].toLowerCase().includes(q) || st[0].toLowerCase().includes(q));
      })
      : true;

    if (lineMatches || stationMatches) {
      matchedLines.push({ line, openBySearch: Boolean(q) && stationMatches });
    }
  }

  if (matchedLines.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'transit-empty-text';
    empty.textContent = t('transit.searchEmpty', { query });
    container.appendChild(empty);
    return;
  }

  matchedLines.forEach(({ line, openBySearch }, idx) => {
    const details = document.createElement('details');
    details.className = 'line-accordion';
    if (openBySearch || (!q && showSuburbanNote === false && idx === 0)) {
      details.open = true;
    }

    const summary = document.createElement('summary');
    summary.className = 'line-accordion__summary';

    const badge = document.createElement('span');
    badge.className = 'line-badge';
    badge.style.backgroundColor = line.color || '#2563eb';
    badge.setAttribute('aria-hidden', 'true');

    const info = document.createElement('span');
    info.className = 'line-accordion__info';

    const nameEl = document.createElement('span');
    nameEl.className = 'line-accordion__name';
    nameEl.textContent = line.name;

    const metaEl = document.createElement('span');
    metaEl.className = 'line-accordion__meta';
    metaEl.textContent = t('transit.lineMeta', {
      stops: line.stops.length,
      trips: line.tripCount,
    });

    info.append(nameEl, metaEl);

    const chevron = document.createElement('i');
    chevron.className = 'fas fa-chevron-down line-accordion__chevron';
    chevron.setAttribute('aria-hidden', 'true');

    summary.append(badge, info, chevron);

    const ul = document.createElement('ul');
    ul.className = 'station-list';

    line.stops.forEach((stIdx) => {
      const st = stations[stIdx];
      if (!st) return;
      const li = document.createElement('li');
      const isMatch =
        Boolean(q) && (st[1].toLowerCase().includes(q) || st[0].toLowerCase().includes(q));
      li.className = isMatch ? 'station-chip station-chip--match' : 'station-chip';
      li.textContent = st[1];
      ul.appendChild(li);
    });

    details.append(summary, ul);
    container.appendChild(details);
  });

  if (showSuburbanNote) {
    const note = document.createElement('p');
    note.className = 'transit-data-note';
    note.textContent = t('transit.suburbanDataNote');
    container.appendChild(note);
  }
}

function renderResultCard(routeResults, { iconClass, title, body }) {
  if (!routeResults) {
    return;
  }
  routeResults.textContent = '';

  const box = document.createElement('div');
  box.className = 'empty-state empty-state--card';

  const icon = document.createElement('i');
  icon.className = iconClass;
  icon.setAttribute('aria-hidden', 'true');

  const heading = document.createElement('h3');
  heading.textContent = title;

  const desc = document.createElement('p');
  desc.textContent = body;

  box.append(icon, heading, desc);
  routeResults.appendChild(box);
}

function initAppFeatures() {
  let prefs = loadPreferences();
  let contacts = loadContacts();

  const prefModeSelect = document.getElementById('prefMode');
  const prefNotifications = document.getElementById('prefNotifications');
  const prefEmailAlerts = document.getElementById('prefEmailAlerts');
  const prefShareLocation = document.getElementById('prefShareLocation');
  const plannerForm = document.getElementById('plannerForm');
  const fromInput = document.getElementById('fromLocation');
  const fromList = document.getElementById('fromResults');
  const fromClear = document.getElementById('fromClear');
  const toInput = document.getElementById('toLocation');
  const toList = document.getElementById('toResults');
  const toClear = document.getElementById('toClear');
  const swapBtn = document.getElementById('swapLocationsBtn');
  const routeResults = document.getElementById('routeResults');
  const homeLocBtn = document.getElementById('homeUseLocationBtn');
  const homeLocStatus = document.getElementById('homeLocationStatus');
  const plannerLocBtn = document.getElementById('plannerUseLocationBtn');
  const plannerLocStatus = document.getElementById('plannerLocationStatus');
  const plannerShareTripBtn = document.getElementById('plannerShareTripBtn');
  const travelTimeSelect = document.getElementById('travelTime');
  const targetTimeRow = document.getElementById('targetTimeRow');
  const targetTimeLabel = document.getElementById('targetTimeLabel');
  const targetTimeInput = document.getElementById('targetTime');
  const homeSosBtn = document.getElementById('homeSosBtn');
  const safetySosBtn = document.getElementById('safetySosBtn');

  // Phase 5a Transport elements
  const transportFreshnessBadge = document.getElementById('transportFreshnessBadge');
  const transportOutdatedBanner = document.getElementById('transportOutdatedBanner');
  const transportOutdatedDetail = document.getElementById('transportOutdatedDetail');
  const transportSearchInput = document.getElementById('transitSearchInput');
  const transportSearchClear = document.getElementById('transitSearchClear');
  const transportLoadError = document.getElementById('transportLoadError');
  const transportLoadErrorText = document.getElementById('transportLoadErrorText');
  const transportRetryBtn = document.getElementById('transportRetryBtn');
  const cmrlLinesList = document.getElementById('cmrlLinesList');
  const suburbanLinesList = document.getElementById('suburbanLinesList');
  const transportUseLocBtn = document.getElementById('transportUseLocationBtn');
  const transportLocStatus = document.getElementById('transportLocationStatus');
  const nearbyStationsList = document.getElementById('nearbyStationsList');

  // Safety Share Card
  const safetyOfflineBanner = document.getElementById('safetyOfflineBanner');
  const safetyShareLocBtn = document.getElementById('safetyShareLocBtn');
  const safetyLocStatus = document.getElementById('safetyLocationStatus');
  const safetyTripBadge = document.getElementById('safetyTripBadge');
  const safetyMsgPreview = document.getElementById('safetyMessagePreview');
  const safetyShareActions = document.getElementById('safetyShareActions');
  const safetyWhatsAppLink = document.getElementById('safetyWhatsAppLink');
  const safetySmsLink = document.getElementById('safetySmsLink');
  const safetyWebShareBtn = document.getElementById('safetyWebShareBtn');

  // Trusted Contacts
  const contactForm = document.getElementById('trustedContactForm');
  const contactNameInput = document.getElementById('contactNameInput');
  const contactPhoneInput = document.getElementById('contactPhoneInput');
  const contactFormError = document.getElementById('contactFormError');
  const contactAddBtn = document.getElementById('contactAddBtn');
  const trustedContactsList = document.getElementById('trustedContactsList');
  const iosContactsNote = document.getElementById('iosContactsNote');

  if (iosContactsNote && isIosNonStandalone()) {
    iosContactsNote.textContent = t('contacts.iosStandaloneNote');
    iosContactsNote.hidden = false;
  }

  // Dual-Mode Sheet (#sosModal: 'sos' vs calm 'trip')
  const sosModalEl = document.getElementById('sosModal');
  const sosModalContent = document.getElementById('sosModalContent');
  const sosModalIcon = document.getElementById('sosModalIcon');
  const sosModalTitle = document.getElementById('sosModalTitle');
  const sosModalSubtitle = document.getElementById('sosModalSubtitle');
  const sosCall112Btn = document.getElementById('sosCall112Btn');
  const sosOfflineBanner = document.getElementById('sosOfflineBanner');
  const sosAttachLocBtn = document.getElementById('sosAttachLocationBtn');
  const sosOneTimeNote = document.getElementById('sosOneTimeNote');
  const sosLocStatus = document.getElementById('sosLocationStatus');
  const sosTripBadge = document.getElementById('sosTripBadge');
  const sosMsgPreview = document.getElementById('sosMessagePreview');
  const sosShareActions = document.getElementById('sosShareActions');
  const sosWhatsAppLink = document.getElementById('sosWhatsAppLink');
  const sosSmsLink = document.getElementById('sosSmsLink');
  const sosWebShareBtn = document.getElementById('sosWebShareBtn');
  const sosTrustedList = document.getElementById('sosTrustedList');
  const sosSubtleCallRow = document.getElementById('sosSubtleCallRow');

  applyModeToButtons(prefs.preferredMode);
  if (prefModeSelect) prefModeSelect.value = prefs.preferredMode;
  if (prefNotifications) prefNotifications.checked = prefs.notificationsEnabled;
  if (prefEmailAlerts) prefEmailAlerts.checked = prefs.emailAlertsEnabled;
  if (prefShareLocation) prefShareLocation.checked = prefs.shareLocation;

  function persist(patch, notifySuccess = false) {
    const result = updatePreference(patch);
    prefs = result.preferences;
    if (!result.ok) {
      showNotification(t('notify.prefStorageFailed'), 'warning');
      return;
    }
    if (notifySuccess) {
      showNotification(t('notify.prefSaved'), 'success', 2500);
    }
  }

  function getActiveTrip() {
    if (!selectedPlaces.from && !selectedPlaces.to) {
      return null;
    }
    return { from: selectedPlaces.from, to: selectedPlaces.to };
  }

  function getSafetyMessage() {
    const trip = getActiveTrip();
    return buildShareMessage({
      kind: 'location',
      coords: userLocation,
      isLastKnown: false,
      trip,
    });
  }

  function getSheetMessage() {
    const trip = getActiveTrip();
    const coords = currentSheetMode === 'sos' ? (sosSheetLocation || userLocation) : userLocation;
    const isLastKnown = currentSheetMode === 'sos' ? (sosSheetLocation ? sosSheetIsLastKnown : false) : false;
    return buildShareMessage({
      kind: currentSheetMode === 'trip' ? 'trip' : 'sos',
      coords,
      isLastKnown,
      trip,
    });
  }

  function syncShareAndContactsUI() {
    const offline = isDeviceOffline();
    const trip = getActiveTrip();
    const tripSummary = buildTripSummary(trip);
    const hasNativeShare = canUseWebShare();

    // Safety Share Card
    if (safetyOfflineBanner) safetyOfflineBanner.hidden = !offline;
    if (safetyShareActions) {
      safetyShareActions.classList.toggle('share-actions--offline', offline);
    }
    if (safetyTripBadge) {
      if (tripSummary) {
        safetyTripBadge.textContent = t('share.pinnedTripBadge', { trip: tripSummary });
        safetyTripBadge.hidden = false;
      } else {
        safetyTripBadge.textContent = '';
        safetyTripBadge.hidden = true;
      }
    }
    const safetyMessage = getSafetyMessage();
    if (safetyMsgPreview) safetyMsgPreview.textContent = safetyMessage;
    if (safetyWhatsAppLink) safetyWhatsAppLink.href = buildWhatsAppUrl(safetyMessage);
    if (safetySmsLink) safetySmsLink.href = buildSmsUrl(safetyMessage);
    if (safetyWebShareBtn) safetyWebShareBtn.hidden = !hasNativeShare;

    // Contact form cap state
    const atLimit = contacts.length >= APP_CONFIG.safety.maxTrustedContacts;
    if (contactNameInput) contactNameInput.disabled = atLimit;
    if (contactPhoneInput) contactPhoneInput.disabled = atLimit;
    if (contactAddBtn) contactAddBtn.disabled = atLimit;
    if (contactFormError && atLimit) {
      contactFormError.textContent = t('contacts.limitReached');
      contactFormError.hidden = false;
    }

    renderTrustedContactsList(trustedContactsList, contacts, safetyMessage, {
      offline,
      onRemove: (id) => {
        const res = removeContact(id);
        contacts = res.contacts;
        if (contactFormError) {
          contactFormError.textContent = '';
          contactFormError.hidden = true;
        }
        syncShareAndContactsUI();
        showNotification(t('notify.contactRemoved'), 'info', 2500);
      },
    });

    // Dual-Mode Sheet (#sosModal)
    if (sosOfflineBanner) sosOfflineBanner.hidden = !offline;
    if (sosShareActions) {
      sosShareActions.classList.toggle('share-actions--offline', offline);
    }
    if (sosTripBadge) {
      if (tripSummary) {
        sosTripBadge.textContent = t('share.pinnedTripBadge', { trip: tripSummary });
        sosTripBadge.hidden = false;
      } else if (currentSheetMode === 'trip') {
        sosTripBadge.textContent = t('share.noPinnedTrip');
        sosTripBadge.hidden = false;
      } else {
        sosTripBadge.textContent = '';
        sosTripBadge.hidden = true;
      }
    }
    const sheetMessage = getSheetMessage();
    if (sosMsgPreview) sosMsgPreview.textContent = sheetMessage;
    if (sosWhatsAppLink) sosWhatsAppLink.href = buildWhatsAppUrl(sheetMessage);
    if (sosSmsLink) sosSmsLink.href = buildSmsUrl(sheetMessage);
    if (sosWebShareBtn) sosWebShareBtn.hidden = !hasNativeShare;

    renderTrustedContactsList(sosTrustedList, contacts, sheetMessage, {
      offline,
      onRemove: null,
    });
  }

  function applySheetMode(mode) {
    currentSheetMode = mode === 'trip' ? 'trip' : 'sos';
    const isTrip = currentSheetMode === 'trip';
    sosSheetLocation = null;
    sosSheetIsLastKnown = false;
    clearLocationStatus(sosLocStatus);

    if (sosModalContent) {
      sosModalContent.classList.toggle('modal-content--trip', isTrip);
    }
    if (sosModalIcon) {
      sosModalIcon.className = isTrip
        ? 'fas fa-route sos-sheet-icon'
        : 'fas fa-triangle-exclamation sos-sheet-icon';
    }
    if (sosModalTitle) {
      sosModalTitle.textContent = isTrip ? t('share.tripModalTitle') : t('sos.title');
    }
    if (sosModalSubtitle) {
      sosModalSubtitle.textContent = isTrip
        ? t('share.tripModalSubtitle')
        : t('sos.disclaimer');
    }
    if (sosCall112Btn) sosCall112Btn.hidden = isTrip;
    if (sosOneTimeNote) sosOneTimeNote.hidden = isTrip;
    if (sosSubtleCallRow) sosSubtleCallRow.hidden = !isTrip;

    syncShareAndContactsUI();
  }

  const sosDialog = createDialogController(sosModalEl, {
    closeBtn: document.getElementById('sosModalClose'),
    onOpen: (mode) => applySheetMode(mode),
    onClose: () => {
      sosSheetLocation = null;
      sosSheetIsLastKnown = false;
      clearLocationStatus(sosLocStatus);
    },
  });

  if (homeSosBtn) {
    homeSosBtn.addEventListener('click', () => sosDialog.open(homeSosBtn, 'sos'));
  }
  if (safetySosBtn) {
    safetySosBtn.addEventListener('click', () => sosDialog.open(safetySosBtn, 'sos'));
  }
  if (plannerShareTripBtn) {
    plannerShareTripBtn.addEventListener('click', () => sosDialog.open(plannerShareTripBtn, 'trip'));
  }

  if (safetyWebShareBtn) {
    safetyWebShareBtn.addEventListener('click', () => {
      triggerWebShare({
        title: t('share.shareTitleLocation'),
        text: getSafetyMessage(),
      });
    });
  }
  if (sosWebShareBtn) {
    sosWebShareBtn.addEventListener('click', () => {
      triggerWebShare({
        title: currentSheetMode === 'trip' ? t('share.shareTitleTrip') : t('share.shareTitleSos'),
        text: getSheetMessage(),
      });
    });
  }

  if (contactForm && contactNameInput && contactPhoneInput) {
    contactForm.addEventListener('submit', (event) => {
      event.preventDefault();
      if (contactFormError) {
        contactFormError.textContent = '';
        contactFormError.hidden = true;
      }

      const result = addContact({
        name: contactNameInput.value,
        phone: contactPhoneInput.value,
      });
      if (!result.ok) {
        if (contactFormError) {
          contactFormError.textContent = t(result.errorKey);
          contactFormError.hidden = false;
        }
        return;
      }

      contacts = result.contacts;
      contactNameInput.value = '';
      contactPhoneInput.value = '';
      syncShareAndContactsUI();
      showNotification(t('notify.contactAdded'), 'success', 2500);
    });
  }

  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.getAttribute('data-mode') || 'all';
      applyModeToButtons(mode);
      if (prefModeSelect) prefModeSelect.value = mode;
      persist({ preferredMode: mode });
    });
  });

  if (prefModeSelect) {
    prefModeSelect.addEventListener('change', () => {
      const mode = prefModeSelect.value;
      applyModeToButtons(mode);
      persist({ preferredMode: mode }, true);
    });
  }

  if (prefNotifications) {
    prefNotifications.addEventListener('change', () => {
      persist({ notificationsEnabled: prefNotifications.checked }, true);
    });
  }

  if (prefEmailAlerts) {
    prefEmailAlerts.addEventListener('change', () => {
      persist({ emailAlertsEnabled: prefEmailAlerts.checked }, true);
    });
  }

  const searchLocalStationsLazy = async (query) => {
    try {
      const data = await ensureTransitLoaded();
      return searchLocalStations(data, query, {
        metroLabel: t('autocomplete.stationMetro'),
        suburbanLabel: t('autocomplete.stationSuburban'),
      });
    } catch {
      return [];
    }
  };

  const fromAutocomplete = fromInput && fromList
    ? createAutocomplete({
      inputEl: fromInput,
      listEl: fromList,
      clearBtnEl: fromClear,
      idPrefix: 'from',
      searchLocal: searchLocalStationsLazy,
      onSelect: (place) => {
        selectedPlaces.from = place;
        routeMap?.clearTransitMarkers();
        routeMap?.setMarker('from', place);
        syncShareAndContactsUI();
      },
    })
    : null;

  const toAutocomplete = toInput && toList
    ? createAutocomplete({
      inputEl: toInput,
      listEl: toList,
      clearBtnEl: toClear,
      idPrefix: 'to',
      searchLocal: searchLocalStationsLazy,
      onSelect: (place) => {
        selectedPlaces.to = place;
        routeMap?.clearTransitMarkers();
        routeMap?.setMarker('to', place);
        syncShareAndContactsUI();
      },
    })
    : null;

  function renderNearbyStations() {
    if (!nearbyStationsList) {
      return;
    }
    nearbyStationsList.textContent = '';

    const kmLabel = (APP_CONFIG.transit.nearbyRadiusMeters / 1000).toFixed(0);
    if (!userLocation) {
      const p = document.createElement('p');
      p.className = 'transit-empty-text';
      p.textContent = t('transit.nearbyPrompt');
      nearbyStationsList.appendChild(p);
      return;
    }
    if (!transitDataCache) {
      const p = document.createElement('p');
      p.className = 'transit-loading-text';
      p.textContent = t('transit.loading');
      nearbyStationsList.appendChild(p);
      return;
    }

    const todayStr = getChennaiDateParts().dateStr;
    const cmrlValid = isFeedValidOnDate(transitDataCache.cmrl?.meta, todayStr);
    const srrValid = isFeedValidOnDate(transitDataCache.suburban?.meta, todayStr);
    if (!cmrlValid && !srrValid) {
      const p = document.createElement('p');
      p.className = 'transit-empty-text';
      p.textContent = `${t('transit.nearbyOutdated')} — ${t('transit.nearbyOutdatedSub')}`;
      nearbyStationsList.appendChild(p);
      return;
    }

    const nearest = findNearestStations(
      {
        cmrl: cmrlValid ? transitDataCache.cmrl : null,
        suburban: srrValid ? transitDataCache.suburban : null,
      },
      userLocation.lat,
      userLocation.lon
    );
    if (nearest.length === 0) {
      const p = document.createElement('p');
      p.className = 'transit-empty-text';
      p.textContent = t('transit.nearbyEmpty', { km: kmLabel });
      nearbyStationsList.appendChild(p);
      return;
    }

    nearest.forEach((st) => {
      const row = document.createElement('div');
      row.className = 'nearby-row';

      const info = document.createElement('div');
      info.className = 'nearby-row__info';
      const nameEl = document.createElement('span');
      nameEl.className = 'nearby-row__name';
      nameEl.textContent = st.name;
      const modeEl = document.createElement('span');
      modeEl.className = 'nearby-row__mode';
      modeEl.textContent = st.mode === 'metro'
        ? t('transit.nearbyModeMetro')
        : t('transit.nearbyModeRail');
      info.append(nameEl, modeEl);

      const distWrap = document.createElement('div');
      distWrap.className = 'nearby-row__dist';
      const distVal = document.createElement('strong');
      distVal.textContent = formatStraightLineDistance(st.distanceMeters);
      const distSub = document.createElement('span');
      distSub.textContent = t('transit.nearbyWalkNote', {
        dist: formatStraightLineDistance(st.distanceMeters),
      }).replace(formatStraightLineDistance(st.distanceMeters), '').trim();
      distWrap.append(distVal, distSub);

      row.append(info, distWrap);
      nearbyStationsList.appendChild(row);
    });
  }

  function renderTransportPage() {
    if (!transitDataCache) {
      return;
    }
    const { cmrl, suburban } = transitDataCache;
    const todayStr = getChennaiDateParts().dateStr;
    const cmrlValid = isFeedValidOnDate(cmrl?.meta, todayStr);
    const srrValid = isFeedValidOnDate(suburban?.meta, todayStr);
    const asOfDate = formatDataAsOfDate(cmrl?.meta?.dataAsOf || suburban?.meta?.dataAsOf);

    if (transportFreshnessBadge) {
      if (!cmrlValid && !srrValid) {
        transportFreshnessBadge.textContent = t('transit.outdatedBanner');
        transportFreshnessBadge.classList.add('data-freshness--outdated');
      } else {
        transportFreshnessBadge.textContent = t('transit.dataAsOf', { date: asOfDate });
        transportFreshnessBadge.classList.remove('data-freshness--outdated');
      }
    }

    if (transportOutdatedBanner && transportOutdatedDetail) {
      if (!cmrlValid || !srrValid) {
        const start = cmrl?.meta?.calendarStart || suburban?.meta?.calendarStart || '';
        const end = cmrl?.meta?.calendarEnd || suburban?.meta?.calendarEnd || '';
        transportOutdatedDetail.textContent = t('transit.outdatedDetail', { start, end });
        transportOutdatedBanner.hidden = false;
      } else {
        transportOutdatedBanner.hidden = true;
      }
    }

    const q = transportSearchInput ? transportSearchInput.value : '';
    renderLinesList(cmrlLinesList, cmrl, q, { outdated: !cmrlValid });
    renderLinesList(suburbanLinesList, suburban, q, {
      outdated: !srrValid,
      showSuburbanNote: true,
    });
    renderNearbyStations();
  }

  async function ensureTransitLoaded() {
    if (transitDataCache) {
      renderTransportPage();
      return transitDataCache;
    }
    if (transitLoadPromise) {
      return transitLoadPromise;
    }
    if (transportLoadError) {
      transportLoadError.hidden = true;
    }

    transitLoadPromise = loadAllTransitData()
      .then((data) => {
        transitDataCache = data;
        renderTransportPage();
        return data;
      })
      .catch((err) => {
        transitLoadPromise = null;
        if (transportLoadError && transportLoadErrorText) {
          transportLoadErrorText.textContent = t('transit.loadError');
          transportLoadError.hidden = false;
        }
        if (cmrlLinesList) {
          cmrlLinesList.textContent = '';
          cmrlLinesList.classList.add('is-loaded');
          const p = document.createElement('p');
          p.className = 'transit-empty-text';
          p.textContent = t('transit.loadError');
          cmrlLinesList.appendChild(p);
        }
        if (suburbanLinesList) {
          suburbanLinesList.textContent = '';
          suburbanLinesList.classList.add('is-loaded');
          const p = document.createElement('p');
          p.className = 'transit-empty-text';
          p.textContent = t('transit.loadError');
          suburbanLinesList.appendChild(p);
        }
        throw err;
      });

    return transitLoadPromise;
  }

  if (transportRetryBtn) {
    transportRetryBtn.addEventListener('click', () => {
      ensureTransitLoaded().catch(() => {});
    });
  }

  if (transportSearchInput) {
    transportSearchInput.addEventListener('input', () => {
      const hasText = transportSearchInput.value.length > 0;
      if (transportSearchClear) {
        transportSearchClear.hidden = !hasText;
      }
      renderTransportPage();
    });
  }

  if (transportSearchClear && transportSearchInput) {
    transportSearchClear.addEventListener('click', () => {
      transportSearchInput.value = '';
      transportSearchClear.hidden = true;
      renderTransportPage();
      transportSearchInput.focus();
    });
  }

  function syncTargetTimeRow() {
    if (!travelTimeSelect || !targetTimeRow || !targetTimeLabel || !targetTimeInput) {
      return;
    }
    const mode = travelTimeSelect.value;
    if (mode === 'depart' || mode === 'arrive') {
      targetTimeRow.hidden = false;
      targetTimeLabel.textContent = mode === 'arrive'
        ? t('transit.targetTimeArriveLabel')
        : t('transit.targetTimeDepartLabel');
      if (!targetTimeInput.value) {
        targetTimeInput.value = getCurrentChennaiTimeHHMM();
      }
    } else {
      targetTimeRow.hidden = true;
    }
  }

  if (travelTimeSelect) {
    travelTimeSelect.addEventListener('change', syncTargetTimeRow);
    syncTargetTimeRow();
  }

  function renderTransitItineraries(result, transitData, timeMode) {
    if (!routeResults) {
      return;
    }
    routeResults.textContent = '';
    routeMap?.clearTransitMarkers();

    const asOfDate = formatDataAsOfDate(
      transitData?.cmrl?.meta?.dataAsOf || transitData?.suburban?.meta?.dataAsOf
    );

    if (result.status === 'outdated') {
      const start = transitData?.cmrl?.meta?.calendarStart || '';
      const end = transitData?.cmrl?.meta?.calendarEnd || '';
      renderResultCard(routeResults, {
        iconClass: 'fas fa-triangle-exclamation',
        title: t('transit.outdatedBanner'),
        body: t('transit.outdatedDetail', { start, end }),
      });
      return;
    }

    if (result.status === 'no_nearby_station') {
      renderResultCard(routeResults, {
        iconClass: 'fas fa-person-walking',
        title: t('transit.noNearbyStationTitle'),
        body: t('transit.noNearbyStationBody', {
          km: (APP_CONFIG.transit.plannerMaxWalkMeters / 1000).toFixed(1),
        }),
      });
      return;
    }

    if (result.status === 'no_more_today' && result.firstTrain) {
      const firstClock = formatSecondsClock(result.firstTrain.depSec);
      renderResultCard(routeResults, {
        iconClass: 'fas fa-moon',
        title: t('transit.noMoreToday', { time: firstClock }),
        body: `${t('transit.noMoreTodayAt', { station: result.firstTrain.stationName })} · ${t('transit.dataAsOf', { date: asOfDate })}`,
      });
      return;
    }

    if (result.status !== 'ok' || result.itineraries.length === 0) {
      renderResultCard(routeResults, {
        iconClass: 'fas fa-train',
        title: t('transit.noRouteTitle'),
        body: t('transit.noRouteBody'),
      });
      return;
    }

    // Meta bar: data freshness + holiday disclaimer + query time summary.
    const metaBar = document.createElement('div');
    metaBar.className = 'itinerary-meta-bar';
    const metaTop = document.createElement('div');
    metaTop.className = 'itinerary-meta-bar__top';
    const freshSpan = document.createElement('span');
    freshSpan.className = 'data-freshness';
    freshSpan.textContent = t('transit.dataAsOf', { date: asOfDate });
    metaTop.appendChild(freshSpan);

    const summaryP = document.createElement('p');
    summaryP.className = 'itinerary-meta-bar__note';
    const queryClock = formatSecondsClock(result.querySec);
    if (timeMode === 'arrive') {
      summaryP.textContent = t('transit.resultsSummaryArrive', { time: queryClock });
    } else if (timeMode === 'depart') {
      summaryP.textContent = t('transit.resultsSummaryDepart', { time: queryClock });
    } else {
      summaryP.textContent = t('transit.resultsSummaryNow', { time: queryClock });
    }

    const holidayP = document.createElement('p');
    holidayP.className = 'itinerary-meta-bar__note';
    holidayP.textContent = t('transit.holidayNote');

    metaBar.append(metaTop, summaryP, holidayP);
    if (result.outdatedFeeds.length > 0) {
      const exclP = document.createElement('p');
      exclP.className = 'itinerary-meta-bar__note';
      exclP.textContent = t('transit.outdatedFeedNote', {
        feeds: result.outdatedFeeds.join(', '),
      });
      metaBar.appendChild(exclP);
    }
    routeResults.appendChild(metaBar);

    result.itineraries.forEach((it) => {
      const card = document.createElement('article');
      card.className = 'itinerary-card';

      const header = document.createElement('div');
      header.className = 'itinerary-header';

      const times = document.createElement('div');
      times.className = 'itinerary-times';
      const timeRange = document.createElement('strong');
      timeRange.textContent = `${formatSecondsClock(it.depSec)} → ${formatSecondsClock(it.arrSec)}`;
      const dur = document.createElement('span');
      dur.className = 'itinerary-duration';
      dur.textContent = formatDuration(it.durationSec);
      times.append(timeRange, dur);

      const badges = document.createElement('div');
      badges.className = 'itinerary-badges';
      const xferBadge = document.createElement('span');
      xferBadge.className = 'itinerary-badge';
      xferBadge.textContent = it.transfers === 0
        ? t('transit.directBadge')
        : t('transit.oneTransferBadge');
      badges.appendChild(xferBadge);
      if (it.hasPreviousDayTrip) {
        const prevTag = document.createElement('span');
        prevTag.className = 'itinerary-prev-day';
        prevTag.textContent = t('transit.prevDayTag');
        badges.appendChild(prevTag);
      }

      header.append(times, badges);

      const legsWrap = document.createElement('div');
      legsWrap.className = 'itinerary-legs';

      if (it.originWalkMeters > 25) {
        const walkIn = document.createElement('p');
        walkIn.className = 'itinerary-walk-note';
        const walkIcon = document.createElement('i');
        walkIcon.className = 'fas fa-person-walking';
        walkIcon.setAttribute('aria-hidden', 'true');
        const walkText = document.createElement('span');
        walkText.textContent = t('transit.walkToStation', {
          dist: formatStraightLineDistance(it.originWalkMeters),
          station: it.legs[0].fromName,
        });
        walkIn.append(walkIcon, walkText);
        legsWrap.appendChild(walkIn);
      }

      it.legs.forEach((leg, legIdx) => {
        if (legIdx > 0) {
          const xferP = document.createElement('p');
          xferP.className = 'itinerary-walk-note';
          const xferIcon = document.createElement('i');
          xferIcon.className = 'fas fa-right-left';
          xferIcon.setAttribute('aria-hidden', 'true');
          const xferText = document.createElement('span');
          xferText.textContent = it.transferWalkMeters > 30
            ? t('transit.transferWalk', {
              dist: formatStraightLineDistance(it.transferWalkMeters),
            })
            : t('transit.transferSame');
          xferP.append(xferIcon, xferText);
          legsWrap.appendChild(xferP);
        }

        const legEl = document.createElement('div');
        legEl.className = 'itinerary-leg';
        legEl.style.borderLeftColor = leg.lineColor || '#2563eb';

        const top = document.createElement('div');
        top.className = 'itinerary-leg__top';
        const pill = document.createElement('span');
        pill.className = 'itinerary-line-pill';
        pill.style.backgroundColor = leg.lineColor || '#2563eb';
        pill.textContent = leg.lineName;
        const routeSpan = document.createElement('span');
        routeSpan.className = 'itinerary-leg__route';
        routeSpan.textContent = `${leg.fromName} → ${leg.toName}`;
        top.append(pill, routeSpan);

        const detail = document.createElement('span');
        detail.className = 'itinerary-leg__detail';
        detail.textContent = `${formatSecondsClock(leg.depSec)} – ${formatSecondsClock(leg.arrSec)} · ${t('transit.stopsCount', { count: leg.stopsCount })}`;

        legEl.append(top, detail);
        legsWrap.appendChild(legEl);
      });

      if (it.destWalkMeters > 25) {
        const walkOut = document.createElement('p');
        walkOut.className = 'itinerary-walk-note';
        const walkIcon = document.createElement('i');
        walkIcon.className = 'fas fa-person-walking';
        walkIcon.setAttribute('aria-hidden', 'true');
        const lastLeg = it.legs[it.legs.length - 1];
        const walkText = document.createElement('span');
        walkText.textContent = t('transit.walkFromStation', {
          dist: formatStraightLineDistance(it.destWalkMeters),
          station: lastLeg.toName,
        });
        walkOut.append(walkIcon, walkText);
        legsWrap.appendChild(walkOut);
      }

      const footer = document.createElement('div');
      footer.className = 'itinerary-footer';
      const farePill = document.createElement('span');
      if (it.fareType === 'cmrl_standard' && it.fareINR !== null) {
        farePill.className = 'itinerary-fare-pill';
        farePill.textContent = t('transit.fareCmrlStandard', { fare: `₹${it.fareINR}` });
      } else {
        farePill.className = 'itinerary-fare-pill itinerary-fare-pill--unavailable';
        farePill.textContent = t('transit.fareUnavailable');
      }
      footer.appendChild(farePill);

      card.append(header, legsWrap, footer);
      routeResults.appendChild(card);
    });

    const attrP = document.createElement('p');
    attrP.className = 'itinerary-attribution';
    attrP.textContent = `${t('transit.attributionPrefix')} (${t('transit.scheduledBadge')})`;
    routeResults.appendChild(attrP);

    // Pin stations from the top itinerary on MapLibre (straight-line pins, no fake road polyline).
    if (routeMap) {
      const topIt = result.itineraries[0];
      const stationPins = [];
      const seenPin = new Set();
      for (const leg of topIt.legs) {
        const feedObj = leg.feed === 'cmrl' ? transitData.cmrl : transitData.suburban;
        const fromArr = feedObj.stations[leg.fromIdx];
        const toArr = feedObj.stations[leg.toIdx];
        if (fromArr && !seenPin.has(`${leg.feed}:${leg.fromIdx}`)) {
          seenPin.add(`${leg.feed}:${leg.fromIdx}`);
          stationPins.push({ name: fromArr[1], lat: fromArr[2], lon: fromArr[3], color: leg.lineColor });
        }
        if (toArr && !seenPin.has(`${leg.feed}:${leg.toIdx}`)) {
          seenPin.add(`${leg.feed}:${leg.toIdx}`);
          stationPins.push({ name: toArr[1], lat: toArr[2], lon: toArr[3], color: leg.lineColor });
        }
      }
      routeMap.setTransitMarkers(stationPins);
    }
  }

  function setLocatingState(isBusy) {
    locatingInProgress = isBusy;
    [
      { el: homeLocBtn, idleKey: 'location.useMyLocation' },
      { el: plannerLocBtn, idleKey: 'location.useMyLocation' },
      { el: transportUseLocBtn, idleKey: 'location.useMyLocation' },
      { el: safetyShareLocBtn, idleKey: 'share.locationButton' },
    ].forEach(({ el, idleKey }) => {
      if (!el) {
        return;
      }
      el.disabled = isBusy;
      const span = el.querySelector('span');
      if (span) {
        span.textContent = isBusy ? t('location.locating') : t(idleKey);
      }
    });
  }

  function setSosLocatingState(isBusy) {
    sosLocatingInProgress = isBusy;
    if (!sosAttachLocBtn) {
      return;
    }
    sosAttachLocBtn.disabled = isBusy;
    const span = sosAttachLocBtn.querySelector('span');
    if (span) {
      span.textContent = isBusy ? t('location.locating') : t('location.attachMyLocation');
    }
  }

  async function requestUserLocation(source, statusEl) {
    if (locatingInProgress) {
      return;
    }

    clearLocationStatus(homeLocStatus);
    clearLocationStatus(plannerLocStatus);
    clearLocationStatus(transportLocStatus);
    clearLocationStatus(safetyLocStatus);
    if (source === 'sheet-trip') {
      clearLocationStatus(sosLocStatus);
    }
    setLocatingState(true);

    try {
      const coords = await getCurrentPosition();
      userLocation = coords;
      lastKnownLocation = coords;

      if (source === 'planner' && fromAutocomplete) {
        const km = coords.accuracy !== null ? (coords.accuracy / 1000).toFixed(1) : '?';
        const context = coords.isApproximate
          ? t('location.myLocationApproxContext', { km })
          : t('location.myLocationContext');
        const userPlace = {
          id: 'user-location',
          name: t('location.myLocationName'),
          context,
          label: t('location.myLocationName'),
          lat: coords.lat,
          lon: coords.lon,
          isUserLocation: true,
        };
        selectedPlaces.from = userPlace;
        fromAutocomplete.setValue(userPlace);
        routeMap?.clearTransitMarkers();
        routeMap?.setMarker('from', userPlace);
      }

      syncShareAndContactsUI();
      if (source === 'transport' || transitDataCache) {
        renderNearbyStations();
      }
      await refreshWeather(coords);

      if (source === 'sheet-trip') {
        showLocationStatus(sosLocStatus, t('location.sosAttachedInline'), 'success');
      } else if (coords.isApproximate) {
        const km = coords.accuracy !== null ? (coords.accuracy / 1000).toFixed(1) : '?';
        showNotification(t('notify.locationApproximate', { km }), 'info');
      } else {
        showNotification(t('notify.locationUpdated'), 'success', 3000);
      }
    } catch (err) {
      const message = t(getLocationErrorKey(err));
      const fullMessage = source === 'safety' || source === 'sheet-trip'
        ? `${message} ${t('location.shareNotAttached')}`
        : message;
      showLocationStatus(statusEl, fullMessage, 'error');
      // Keep feedback strictly inline inside #sosModal so toasts never overlap it on mobile.
      if (source !== 'sheet-trip') {
        showNotification(message, 'error');
      }
    } finally {
      setLocatingState(false);
    }
  }

  // One-time SOS location consent: NEVER modifies saved prefs.shareLocation;
  // NEVER delays/disables Call 112 or messaging links; falls back to last known.
  // Feedback stays strictly inline inside #sosLocationStatus (no overlapping toast).
  async function requestSosLocationOneTime() {
    if (sosLocatingInProgress) {
      return;
    }

    clearLocationStatus(sosLocStatus);
    setSosLocatingState(true);

    try {
      const coords = await getCurrentPosition(APP_CONFIG.geolocation.sos);
      sosSheetLocation = coords;
      sosSheetIsLastKnown = false;
      lastKnownLocation = coords;
      syncShareAndContactsUI();
      showLocationStatus(sosLocStatus, t('location.sosAttachedInline'), 'success');
    } catch (err) {
      if (lastKnownLocation) {
        const timeStr = formatClockTime(lastKnownLocation.capturedAt);
        sosSheetLocation = lastKnownLocation;
        sosSheetIsLastKnown = true;
        syncShareAndContactsUI();
        showLocationStatus(
          sosLocStatus,
          t('location.sosLastKnownUsed', { time: timeStr }),
          'info'
        );
      } else {
        const msg = `${t(getLocationErrorKey(err))} ${t('location.shareNotAttached')}`;
        showLocationStatus(sosLocStatus, msg, 'error');
      }
    } finally {
      setSosLocatingState(false);
    }
  }

  function handleLocationTrigger(source, statusEl) {
    if (source === 'sheet-trip' && locatingInProgress) {
      return;
    }
    if (source === 'sheet-sos') {
      requestSosLocationOneTime();
      return;
    }
    if (locatingInProgress) {
      return;
    }
    if (!prefs.shareLocation) {
      showLocationOptIn(statusEl, () => {
        persist({ shareLocation: true });
        if (prefShareLocation) {
          prefShareLocation.checked = true;
        }
        requestUserLocation(source, statusEl);
      });
      return;
    }
    requestUserLocation(source, statusEl);
  }

  if (homeLocBtn) {
    homeLocBtn.addEventListener('click', () => handleLocationTrigger('home', homeLocStatus));
  }
  if (plannerLocBtn) {
    plannerLocBtn.addEventListener('click', () => handleLocationTrigger('planner', plannerLocStatus));
  }
  if (transportUseLocBtn) {
    transportUseLocBtn.addEventListener('click', () => {
      ensureTransitLoaded().catch(() => {});
      handleLocationTrigger('transport', transportLocStatus);
    });
  }
  if (safetyShareLocBtn) {
    safetyShareLocBtn.addEventListener('click', () => handleLocationTrigger('safety', safetyLocStatus));
  }
  if (sosAttachLocBtn) {
    sosAttachLocBtn.addEventListener('click', () => {
      const mode = currentSheetMode === 'sos' ? 'sheet-sos' : 'sheet-trip';
      handleLocationTrigger(mode, sosLocStatus);
    });
  }

  if (prefShareLocation) {
    prefShareLocation.addEventListener('change', () => {
      const allowed = prefShareLocation.checked;
      persist({ shareLocation: allowed }, true);
      clearLocationStatus(homeLocStatus);
      clearLocationStatus(plannerLocStatus);
      clearLocationStatus(transportLocStatus);
      clearLocationStatus(safetyLocStatus);
      clearLocationStatus(sosLocStatus);

      if (!allowed) {
        userLocation = null;
        lastKnownLocation = null;
        sosSheetLocation = null;
        sosSheetIsLastKnown = false;
        renderNearbyStations();
        let clearedMarker = false;
        if (selectedPlaces.from && selectedPlaces.from.isUserLocation) {
          selectedPlaces.from = null;
          fromAutocomplete?.setValue(null);
          clearedMarker = true;
        }
        if (selectedPlaces.to && selectedPlaces.to.isUserLocation) {
          selectedPlaces.to = null;
          toAutocomplete?.setValue(null);
          clearedMarker = true;
        }
        if (clearedMarker) {
          routeMap?.setBothMarkers(selectedPlaces.from, selectedPlaces.to);
        }
        syncShareAndContactsUI();
        refreshWeather(null);
        showNotification(t('notify.locationCleared'), 'info', 3000);
      }
    });
  }

  if (swapBtn && fromAutocomplete && toAutocomplete) {
    swapBtn.addEventListener('click', () => {
      const prevFrom = selectedPlaces.from;
      const prevTo = selectedPlaces.to;
      selectedPlaces.from = prevTo;
      selectedPlaces.to = prevFrom;
      fromAutocomplete.setValue(prevTo);
      toAutocomplete.setValue(prevFrom);
      routeMap?.clearTransitMarkers();
      routeMap?.setBothMarkers(selectedPlaces.from, selectedPlaces.to);
      syncShareAndContactsUI();
      if (prevFrom || prevTo) {
        showNotification(t('notify.plannerSwapped'), 'info', 2500);
      }
    });
  }

  if (plannerForm && fromInput && toInput) {
    plannerForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const fromText = fromInput.value.trim();
      const toText = toInput.value.trim();

      fromInput.classList.toggle('input-error', !fromText);
      toInput.classList.toggle('input-error', !toText);

      if (!fromText || !toText) {
        showNotification(t('notify.plannerEmpty'), 'error');
        (!fromText ? fromInput : toInput).focus();
        return;
      }

      if (!selectedPlaces.from) {
        fromInput.classList.add('input-error');
        const msg = t('notify.plannerPickSuggestion', { field: t('planner.fieldFrom') });
        routeMap?.clearTransitMarkers();
        renderResultCard(routeResults, {
          iconClass: 'fas fa-search-location',
          title: t('planner.previewUnavailable'),
          body: msg,
        });
        showNotification(msg, 'warning');
        fromInput.focus();
        return;
      }

      if (!selectedPlaces.to) {
        toInput.classList.add('input-error');
        const msg = t('notify.plannerPickSuggestion', { field: t('planner.fieldTo') });
        routeMap?.clearTransitMarkers();
        renderResultCard(routeResults, {
          iconClass: 'fas fa-search-location',
          title: t('planner.previewUnavailable'),
          body: msg,
        });
        showNotification(msg, 'warning');
        toInput.focus();
        return;
      }

      const selectedMode = prefs.preferredMode || 'all';
      if (selectedMode === 'bus') {
        routeMap?.clearTransitMarkers();
        renderResultCard(routeResults, {
          iconClass: 'fas fa-bus',
          title: t('transit.busModeTitle'),
          body: t('transit.busModeBody'),
        });
        return;
      }
      if (selectedMode === 'walk') {
        routeMap?.clearTransitMarkers();
        renderResultCard(routeResults, {
          iconClass: 'fas fa-person-walking',
          title: t('transit.walkModeTitle'),
          body: t('transit.walkModeBody'),
        });
        return;
      }

      const timeMode = travelTimeSelect ? travelTimeSelect.value : 'now';
      let targetTimeMinutes = null;
      if (timeMode === 'depart' || timeMode === 'arrive') {
        targetTimeMinutes = parseTimeInputMinutes(targetTimeInput?.value);
        if (targetTimeMinutes === null) {
          showNotification(t('transit.targetTimeInvalid'), 'warning');
          targetTimeInput?.focus();
          return;
        }
      }

      renderResultCard(routeResults, {
        iconClass: 'fas fa-spinner fa-spin',
        title: t('transit.loading'),
        body: t('transit.scheduledBadge'),
      });

      let transitData;
      try {
        transitData = await ensureTransitLoaded();
      } catch {
        routeMap?.clearTransitMarkers();
        renderResultCard(routeResults, {
          iconClass: 'fas fa-triangle-exclamation',
          title: t('transit.loadError'),
          body: t('transit.noRouteBody'),
        });
        return;
      }

      const result = planTransitRoutes(transitData, {
        fromCoords: { lat: selectedPlaces.from.lat, lon: selectedPlaces.from.lon },
        toCoords: { lat: selectedPlaces.to.lat, lon: selectedPlaces.to.lon },
        modeFilter: selectedMode === 'metro' ? 'metro' : 'all',
        timeMode,
        targetTimeMinutes,
      });

      renderTransitItineraries(result, transitData, timeMode);
      showNotification(
        t('notify.plannerPinned', {
          from: selectedPlaces.from.name,
          to: selectedPlaces.to.name,
          mode: t(MODE_LABEL_KEYS[selectedMode] || 'notify.modeAll'),
        }),
        'info',
        2500
      );
    });
  }

  window.addEventListener('online', syncShareAndContactsUI);
  window.addEventListener('offline', syncShareAndContactsUI);

  syncShareAndContactsUI();

  return {
    ensureTransitLoaded,
  };
}

function initQuickActions(app) {
  document.addEventListener('click', (event) => {
    const actionBtn = event.target.closest('[data-action]');
    if (!actionBtn) {
      return;
    }

    const action = actionBtn.getAttribute('data-action');
    if (action === 'nearby-stops') {
      showPage('transport');
      app.ensureTransitLoaded().catch(() => {});
      const card = document.getElementById('nearbyStationsCard');
      if (card) {
        window.requestAnimationFrame(() => {
          card.scrollIntoView({ behavior: 'smooth', block: 'start' });
          card.focus({ preventScroll: true });
        });
      }
      showNotification(t('notify.nearbySoon'), 'info', 2500);
    } else if (action === 'view-transport') {
      showPage('transport');
      app.ensureTransitLoaded().catch(() => {});
      showNotification(t('notify.transportEmpty'), 'info', 2500);
    } else if (action === 'safety-alerts') {
      showPage('safety');
      showNotification(t('notify.safetyInfo'), 'info');
    }
  });
}

function initKeyboardShortcuts() {
  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      showPage('planner');
      const fromInput = document.getElementById('fromLocation');
      if (fromInput) {
        fromInput.focus();
      }
    }
  });
}

function bootstrap() {
  renderEmergencyContacts();
  initAuthModal();
  const app = initAppFeatures();
  initQuickActions(app);
  initKeyboardShortcuts();
  initNavigation({
    onPageChange: (pageName) => {
      if (pageName === 'planner') {
        ensurePlannerMap();
      } else if (pageName === 'transport') {
        app.ensureTransitLoaded().catch(() => {});
      }
    },
  });
  initPwaUpdates();
  // Load default Chennai weather immediately — never triggers geolocation on load.
  refreshWeather(null);
}

document.addEventListener('DOMContentLoaded', bootstrap);
