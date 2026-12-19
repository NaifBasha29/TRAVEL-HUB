import './styles/main.css';
import { APP_CONFIG } from './config/app.js';
import { t } from './i18n/strings.js';
import { loadPreferences, updatePreference } from './state/preferences.js';
import { createRouteMap } from './services/map.js';
import { getCurrentPosition } from './services/location.js';
import { describeWeatherCode, fetchWeather } from './services/weather.js';
import { createAutocomplete } from './ui/autocomplete.js';
import { initNavigation, showPage } from './ui/navigation.js';
import { initAuthModal } from './ui/modal.js';
import { showNotification } from './ui/notifications.js';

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
let weatherRequestId = 0;
let locatingInProgress = false;

const selectedPlaces = {
  from: null,
  to: null,
};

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
  statusEl.classList.remove('location-status--error');
  statusEl.hidden = true;
}

function showLocationStatus(statusEl, message, isError = false) {
  if (!statusEl) {
    return;
  }
  statusEl.textContent = message;
  statusEl.classList.toggle('location-status--error', isError);
  statusEl.hidden = false;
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

function initPreferencesPlannerAndLocation() {
  let prefs = loadPreferences();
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
      },
    })
    : null;

  function setLocatingState(isBusy) {
    locatingInProgress = isBusy;
    [homeLocBtn, plannerLocBtn].forEach((btn) => {
      if (!btn) {
        return;
      }
      btn.disabled = isBusy;
      const span = btn.querySelector('span');
      if (span) {
        span.textContent = isBusy ? t('location.locating') : t('location.useMyLocation');
      }
    });
  }

  async function requestUserLocation(source, statusEl) {
    if (locatingInProgress) {
      return;
    }

    clearLocationStatus(homeLocStatus);
    clearLocationStatus(plannerLocStatus);
    setLocatingState(true);

    try {
      const coords = await getCurrentPosition();
      userLocation = coords;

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

      await refreshWeather(coords);

      if (coords.isApproximate) {
        const km = coords.accuracy !== null ? (coords.accuracy / 1000).toFixed(1) : '?';
        showNotification(t('notify.locationApproximate', { km }), 'info');
      } else {
        showNotification(t('notify.locationUpdated'), 'success', 3000);
      }
    } catch (err) {
      const code = err && err.code;
      let messageKey = 'location.unavailable';
      if (code === 'PERMISSION_DENIED') {
        messageKey = 'location.denied';
      } else if (code === 'TIMEOUT') {
        messageKey = 'location.timeout';
      } else if (code === 'UNSUPPORTED') {
        messageKey = 'location.unsupported';
      }
      const message = t(messageKey);
      showLocationStatus(statusEl, message, true);
      showNotification(message, 'error');
    } finally {
      setLocatingState(false);
    }
  }

  function handleLocationTrigger(source, statusEl) {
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

  if (prefShareLocation) {
    prefShareLocation.addEventListener('change', () => {
      const allowed = prefShareLocation.checked;
      persist({ shareLocation: allowed }, true);
      clearLocationStatus(homeLocStatus);
      clearLocationStatus(plannerLocStatus);

      if (!allowed) {
        userLocation = null;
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
  initPreferencesPlannerAndLocation();
  initQuickActions();
  initKeyboardShortcuts();
  initNavigation({
    onPageChange: (pageName) => {
      if (pageName === 'planner') {
        ensurePlannerMap();
      }
    },
  });
  // Load default Chennai weather immediately — never triggers geolocation on load.
  refreshWeather(null);
}

document.addEventListener('DOMContentLoaded', bootstrap);
