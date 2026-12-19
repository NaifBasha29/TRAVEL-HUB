import './styles/main.css';
import { APP_CONFIG } from './config/app.js';
import { t } from './i18n/strings.js';
import { loadPreferences, updatePreference } from './state/preferences.js';
import { initNavigation, showPage } from './ui/navigation.js';
import { initAuthModal } from './ui/modal.js';
import { showNotification } from './ui/notifications.js';

const MODE_LABEL_KEYS = {
  all: 'notify.modeAll',
  bus: 'notify.modeBus',
  metro: 'notify.modeMetro',
  walk: 'notify.modeWalk',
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

function initPreferencesAndPlanner() {
  let prefs = loadPreferences();
  const prefModeSelect = document.getElementById('prefMode');
  const prefNotifications = document.getElementById('prefNotifications');
  const prefEmailAlerts = document.getElementById('prefEmailAlerts');
  const prefShareLocation = document.getElementById('prefShareLocation');
  const plannerForm = document.getElementById('plannerForm');
  const fromInput = document.getElementById('fromLocation');
  const toInput = document.getElementById('toLocation');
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

  if (plannerForm && fromInput && toInput) {
    plannerForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const from = fromInput.value.trim();
      const to = toInput.value.trim();

      fromInput.classList.toggle('input-error', !from);
      toInput.classList.toggle('input-error', !to);

      if (!from || !to) {
        showNotification(t('notify.plannerEmpty'), 'error');
        (!from ? fromInput : toInput).focus();
        return;
      }

      const modeLabel = t(MODE_LABEL_KEYS[prefs.preferredMode] || 'notify.modeAll');
      const noticeMessage = t('notify.plannerSoon', { from, to, mode: modeLabel });

      if (routeResults) {
        routeResults.textContent = '';
        const box = document.createElement('div');
        box.className = 'empty-state empty-state--card';

        const icon = document.createElement('i');
        icon.className = 'fas fa-map-location-dot';
        icon.setAttribute('aria-hidden', 'true');

        const title = document.createElement('h3');
        title.textContent = t('planner.previewUnavailable');

        const desc = document.createElement('p');
        desc.textContent = noticeMessage;

        box.append(icon, title, desc);
        routeResults.appendChild(box);
      }

      showNotification(noticeMessage, 'info');
    });

    [fromInput, toInput].forEach((input) => {
      input.addEventListener('input', () => input.classList.remove('input-error'));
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
  initNavigation();
  initAuthModal();
  initPreferencesAndPlanner();
  initQuickActions();
  initKeyboardShortcuts();
}

document.addEventListener('DOMContentLoaded', bootstrap);
