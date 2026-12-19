import './styles/main.css';
import { APP_CONFIG } from './config/app.js';
import { t } from './i18n/strings.js';
import { loadPreferences, updatePreference } from './state/preferences.js';
import { createRouteMap } from './services/map.js';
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

function initPreferencesAndPlanner() {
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

  if (prefShareLocation) {
    prefShareLocation.addEventListener('change', () => {
      persist({ shareLocation: prefShareLocation.checked }, true);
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
  initPreferencesAndPlanner();
  initQuickActions();
  initKeyboardShortcuts();
  initNavigation({
    onPageChange: (pageName) => {
      if (pageName === 'planner') {
        ensurePlannerMap();
      }
    },
  });
}

document.addEventListener('DOMContentLoaded', bootstrap);
