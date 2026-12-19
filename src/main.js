import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/inter/latin-ext-400.css';
import '@fontsource/inter/latin-ext-500.css';
import '@fontsource/inter/latin-ext-600.css';
import '@fontsource/inter/latin-ext-700.css';
import '@fortawesome/fontawesome-free/css/fontawesome.min.css';
import '@fortawesome/fontawesome-free/css/solid.min.css';
import '@fortawesome/fontawesome-free/css/brands.min.css';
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
import { createAutocomplete } from './ui/autocomplete.js';
import { initNavigation, showPage } from './ui/navigation.js';
import { createDialogController, initAuthModal } from './ui/modal.js';
import { showNotification } from './ui/notifications.js';
import { initPwaUpdates } from './ui/pwaUpdate.js';

const MODE_LABEL_KEYS = {
  all: 'notify.modeAll',
  bus: 'notify.modeBus',
  metro: 'notify.modeMetro',
  walk: 'notify.modeWalk',
};

let routeMap = null;
let mapInitPromise = null;
let mapUnavailable = false;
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
  const waIcon = document.createElement('i');
  waIcon.className = 'fab fa-whatsapp';
  waIcon.setAttribute('aria-hidden', 'true');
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
  const homeSosBtn = document.getElementById('homeSosBtn');
  const safetySosBtn = document.getElementById('safetySosBtn');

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

  const fromAutocomplete = fromInput && fromList
    ? createAutocomplete({
      inputEl: fromInput,
      listEl: fromList,
      clearBtnEl: fromClear,
      idPrefix: 'from',
      onSelect: (place) => {
        selectedPlaces.from = place;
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
      onSelect: (place) => {
        selectedPlaces.to = place;
        routeMap?.setMarker('to', place);
        syncShareAndContactsUI();
      },
    })
    : null;

  function setLocatingState(isBusy) {
    locatingInProgress = isBusy;
    [
      { el: homeLocBtn, idleKey: 'location.useMyLocation' },
      { el: plannerLocBtn, idleKey: 'location.useMyLocation' },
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
        routeMap?.setMarker('from', userPlace);
      }

      syncShareAndContactsUI();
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
      clearLocationStatus(safetyLocStatus);
      clearLocationStatus(sosLocStatus);

      if (!allowed) {
        userLocation = null;
        lastKnownLocation = null;
        sosSheetLocation = null;
        sosSheetIsLastKnown = false;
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
      routeMap?.setBothMarkers(selectedPlaces.from, selectedPlaces.to);
      syncShareAndContactsUI();
      if (prevFrom || prevTo) {
        showNotification(t('notify.plannerSwapped'), 'info', 2500);
      }
    });
  }

  if (plannerForm && fromInput && toInput) {
    plannerForm.addEventListener('submit', (event) => {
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
        renderResultCard(routeResults, {
          iconClass: 'fas fa-search-location',
          title: t('planner.previewUnavailable'),
          body: msg,
        });
        showNotification(msg, 'warning');
        toInput.focus();
        return;
      }

      const modeLabel = t(MODE_LABEL_KEYS[prefs.preferredMode] || 'notify.modeAll');
      const body = t('planner.placesPinnedBody', {
        from: selectedPlaces.from.name,
        to: selectedPlaces.to.name,
        mode: modeLabel,
      });

      renderResultCard(routeResults, {
        iconClass: 'fas fa-map-pin',
        title: t('planner.placesPinnedTitle'),
        body,
      });
      showNotification(
        t('notify.plannerPinned', {
          from: selectedPlaces.from.name,
          to: selectedPlaces.to.name,
          mode: modeLabel,
        }),
        'info'
      );
    });
  }

  window.addEventListener('online', syncShareAndContactsUI);
  window.addEventListener('offline', syncShareAndContactsUI);

  syncShareAndContactsUI();
}

function initQuickActions() {
  document.addEventListener('click', (event) => {
    const actionBtn = event.target.closest('[data-action]');
    if (!actionBtn) {
      return;
    }

    const action = actionBtn.getAttribute('data-action');
    if (action === 'nearby-stops') {
      showNotification(t('notify.nearbySoon'), 'info');
    } else if (action === 'view-transport') {
      showPage('transport');
      showNotification(t('notify.transportEmpty'), 'info');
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
  initAppFeatures();
  initQuickActions();
  initKeyboardShortcuts();
  initNavigation({
    onPageChange: (pageName) => {
      if (pageName === 'planner') {
        ensurePlannerMap();
      }
    },
  });
  initPwaUpdates();
  // Load default Chennai weather immediately — never triggers geolocation on load.
  refreshWeather(null);
}

document.addEventListener('DOMContentLoaded', bootstrap);
