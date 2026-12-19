import { APP_CONFIG } from '../config/app.js';
import { t } from '../i18n/strings.js';
import { isPhotonInCooldown, searchPlaces } from '../services/geocoder.js';
import { haversineMeters } from '../services/transitData.js';

function normalizeStationStem(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/\b(metro station|railway station|suburban station|mrts station|metro|station|jn\.?|junction)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function isDuplicateOfStation(photonPlace, localStations) {
  const pName = String(photonPlace.name || '').trim().toLowerCase();
  const pStem = normalizeStationStem(photonPlace.name);

  for (const st of localStations) {
    const sName = String(st.name || '').trim().toLowerCase();
    const sStem = normalizeStationStem(st.name);
    const dist = haversineMeters(photonPlace.lat, photonPlace.lon, st.lat, st.lon);

    if (pName === sName && dist < 1000) {
      return true;
    }
    if (pStem && sStem && pStem === sStem && dist < 400) {
      return true;
    }
  }
  return false;
}

export function createAutocomplete({
  inputEl,
  listEl,
  clearBtnEl,
  idPrefix,
  onSelect,
  searchLocal = null,
}) {
  let debounceTimer = null;
  let activeController = null;
  let options = [];
  let activeIndex = -1;
  let selectedPlace = null;

  function cancelPending() {
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (activeController) {
      activeController.abort();
      activeController = null;
    }
  }

  function updateClearVisibility() {
    if (clearBtnEl) {
      clearBtnEl.hidden = inputEl.value.length === 0;
    }
  }

  function closeList() {
    listEl.hidden = true;
    listEl.textContent = '';
    options = [];
    activeIndex = -1;
    inputEl.setAttribute('aria-expanded', 'false');
    inputEl.removeAttribute('aria-activedescendant');
  }

  function renderStatus(message, isError = false) {
    listEl.textContent = '';
    options = [];
    activeIndex = -1;
    inputEl.removeAttribute('aria-activedescendant');

    const item = document.createElement('li');
    item.className = isError
      ? 'autocomplete-status autocomplete-status--error'
      : 'autocomplete-status';
    item.setAttribute('role', 'presentation');
    item.textContent = message;

    listEl.appendChild(item);
    listEl.hidden = false;
    inputEl.setAttribute('aria-expanded', 'true');
  }

  function highlightOption(index) {
    const optionEls = listEl.querySelectorAll('.autocomplete-option');
    if (optionEls.length === 0) {
      activeIndex = -1;
      inputEl.removeAttribute('aria-activedescendant');
      return;
    }

    const bounded = ((index % optionEls.length) + optionEls.length) % optionEls.length;
    activeIndex = bounded;

    optionEls.forEach((el, idx) => {
      const isActive = idx === bounded;
      el.classList.toggle('is-active', isActive);
      el.setAttribute('aria-selected', String(isActive));
      if (isActive) {
        inputEl.setAttribute('aria-activedescendant', el.id);
        el.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  function selectPlace(place) {
    cancelPending();
    selectedPlace = place;
    inputEl.value = place.label;
    inputEl.classList.remove('input-error');
    updateClearVisibility();
    closeList();
    onSelect?.(place);
  }

  function renderResults(results, { footerNote = null } = {}) {
    if (results.length === 0 && !footerNote) {
      renderStatus(t('autocomplete.empty'));
      return;
    }

    listEl.textContent = '';
    options = results;
    activeIndex = -1;
    inputEl.removeAttribute('aria-activedescendant');

    results.forEach((place, idx) => {
      const item = document.createElement('li');
      item.id = `${idPrefix}-opt-${idx}`;
      item.className = 'autocomplete-option';
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', 'false');

      const nameEl = document.createElement('span');
      nameEl.className = 'autocomplete-option__name';
      nameEl.textContent = place.name;
      item.appendChild(nameEl);

      if (place.context) {
        const ctxEl = document.createElement('span');
        ctxEl.className = place.isLocalStation
          ? 'autocomplete-option__context autocomplete-option__context--station'
          : 'autocomplete-option__context';
        ctxEl.textContent = place.context;
        item.appendChild(ctxEl);
      }

      // Prevent input blur on mousedown, and select on click so pointer, touch, and .click() all work.
      item.addEventListener('mousedown', (event) => {
        event.preventDefault();
      });
      item.addEventListener('click', () => {
        selectPlace(place);
      });

      listEl.appendChild(item);
    });

    if (footerNote) {
      const noteEl = document.createElement('li');
      noteEl.className = 'autocomplete-note';
      noteEl.setAttribute('role', 'presentation');
      noteEl.textContent = footerNote;
      listEl.appendChild(noteEl);
    }

    listEl.hidden = false;
    inputEl.setAttribute('aria-expanded', 'true');
  }

  async function runSearch(query) {
    if (activeController) {
      activeController.abort();
    }
    const controller = new AbortController();
    activeController = controller;

    renderStatus(t('autocomplete.searching'));

    let localMatches = [];
    if (typeof searchLocal === 'function') {
      try {
        localMatches = await searchLocal(query);
      } catch {
        localMatches = [];
      }
      if (activeController !== controller) {
        return;
      }
    }

    // Never hammer Photon after a failure: honour the 60s cooldown immediately.
    if (isPhotonInCooldown()) {
      activeController = null;
      if (localMatches.length > 0) {
        renderResults(localMatches, { footerNote: t('autocomplete.stationsOnlyNote') });
      } else {
        renderStatus(t('autocomplete.networkError'), true);
      }
      return;
    }

    // Show offline-ready station matches right away while Photon loads.
    if (localMatches.length > 0) {
      renderResults(localMatches, { footerNote: t('autocomplete.loadingMore') });
    }

    try {
      const photonResults = await searchPlaces(query, { signal: controller.signal });
      if (activeController !== controller) {
        return;
      }
      activeController = null;

      const dedupedPhoton = photonResults.filter(
        (place) => !isDuplicateOfStation(place, localMatches)
      );
      const maxTotal = Math.max(APP_CONFIG.geocoder.displayLimit, localMatches.length + 2);
      const merged = [...localMatches, ...dedupedPhoton].slice(0, maxTotal);
      renderResults(merged);
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return;
      }
      if (activeController !== controller) {
        return;
      }
      activeController = null;

      if (localMatches.length > 0) {
        renderResults(localMatches, { footerNote: t('autocomplete.stationsOnlyNote') });
        return;
      }
      const key = err && err.code === 'RATE_LIMITED'
        ? 'autocomplete.rateLimited'
        : 'autocomplete.networkError';
      renderStatus(t(key), true);
    }
  }

  inputEl.addEventListener('input', () => {
    inputEl.classList.remove('input-error');
    updateClearVisibility();

    if (selectedPlace !== null) {
      selectedPlace = null;
      onSelect?.(null);
    }

    cancelPending();
    const trimmed = inputEl.value.trim();
    if (trimmed.length < APP_CONFIG.geocoder.minQueryLength) {
      closeList();
      return;
    }

    debounceTimer = window.setTimeout(() => {
      debounceTimer = null;
      runSearch(trimmed);
    }, APP_CONFIG.geocoder.debounceMs);
  });

  inputEl.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown') {
      if (options.length > 0) {
        event.preventDefault();
        highlightOption(activeIndex + 1);
      }
    } else if (event.key === 'ArrowUp') {
      if (options.length > 0) {
        event.preventDefault();
        highlightOption(activeIndex <= 0 ? options.length - 1 : activeIndex - 1);
      }
    } else if (event.key === 'Enter') {
      if (!listEl.hidden && activeIndex >= 0 && options[activeIndex]) {
        event.preventDefault();
        selectPlace(options[activeIndex]);
      }
    } else if (event.key === 'Escape') {
      if (!listEl.hidden) {
        event.preventDefault();
        closeList();
      }
    }
  });

  if (clearBtnEl) {
    clearBtnEl.addEventListener('click', () => {
      cancelPending();
      inputEl.value = '';
      inputEl.classList.remove('input-error');
      const hadSelection = selectedPlace !== null;
      selectedPlace = null;
      updateClearVisibility();
      closeList();
      if (hadSelection) {
        onSelect?.(null);
      }
      inputEl.focus();
    });
  }

  document.addEventListener('click', (event) => {
    if (
      !listEl.hidden
      && event.target !== inputEl
      && !listEl.contains(event.target)
      && event.target !== clearBtnEl
    ) {
      closeList();
    }
  });

  updateClearVisibility();

  return {
    getSelectedPlace: () => selectedPlace,
    getValue: () => inputEl.value.trim(),
    setValue(place) {
      cancelPending();
      selectedPlace = place || null;
      inputEl.value = place ? place.label : '';
      inputEl.classList.remove('input-error');
      updateClearVisibility();
      closeList();
    },
    focus: () => inputEl.focus(),
  };
}
