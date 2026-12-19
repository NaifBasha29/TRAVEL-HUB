import { APP_CONFIG } from '../config/app.js';

const queryCache = new Map();
let photonBlockedUntil = 0;

function normalizeQuery(query) {
  return String(query || '').trim().toLowerCase();
}

function storeInCache(key, results) {
  const { maxCacheEntries } = APP_CONFIG.geocoder;
  if (queryCache.has(key)) {
    queryCache.delete(key);
  }
  queryCache.set(key, results);
  while (queryCache.size > maxCacheEntries) {
    const oldestKey = queryCache.keys().next().value;
    queryCache.delete(oldestKey);
  }
}

function normalizeFeature(feature) {
  const coords = feature?.geometry?.coordinates;
  if (!Array.isArray(coords) || coords.length < 2) {
    return null;
  }

  const lon = Number(coords[0]);
  const lat = Number(coords[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return null;
  }

  const props = feature.properties || {};
  const countryCode = typeof props.countrycode === 'string'
    ? props.countrycode.toUpperCase()
    : '';
  if (countryCode !== APP_CONFIG.geocoder.countryCode) {
    return null;
  }

  const name = props.name || props.street || props.district || props.city || props.locality || '';
  if (!name) {
    return null;
  }

  const contextParts = [];
  const seen = new Set([name.toLowerCase()]);
  for (const part of [props.district, props.locality, props.city, props.county, props.state]) {
    if (!part || typeof part !== 'string') {
      continue;
    }
    const lower = part.trim().toLowerCase();
    if (lower && !seen.has(lower)) {
      seen.add(lower);
      contextParts.push(part.trim());
    }
  }

  const context = contextParts.join(', ');
  const label = context ? `${name}, ${context}` : name;
  const id = `${props.osm_type || 'p'}-${props.osm_id || `${lat.toFixed(5)},${lon.toFixed(5)}`}`;

  return { id, name, context, label, lat, lon };
}

function createGeocoderError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

export function isPhotonInCooldown() {
  return Date.now() < photonBlockedUntil;
}

export function resetGeocoderCooldown() {
  photonBlockedUntil = 0;
}

function startPhotonCooldown() {
  const cooldownMs = APP_CONFIG.geocoder.cooldownMs ?? 60000;
  photonBlockedUntil = Date.now() + cooldownMs;
}

export async function searchPlaces(query, { signal } = {}) {
  const {
    baseUrl,
    minQueryLength,
    requestLimit,
    displayLimit,
    lang,
    timeoutMs = 5000,
  } = APP_CONFIG.geocoder;
  const trimmed = String(query || '').trim();
  if (trimmed.length < minQueryLength) {
    return [];
  }

  const cacheKey = normalizeQuery(trimmed);
  if (queryCache.has(cacheKey)) {
    return queryCache.get(cacheKey).slice(0, displayLimit);
  }

  if (isPhotonInCooldown()) {
    throw createGeocoderError('COOLDOWN', 'Place search temporarily skipped after failure.');
  }

  const url = new URL(baseUrl);
  url.searchParams.set('q', trimmed);
  url.searchParams.set('lat', String(APP_CONFIG.city.center.lat));
  url.searchParams.set('lon', String(APP_CONFIG.city.center.lon));
  url.searchParams.set('limit', String(requestLimit));
  url.searchParams.set('lang', lang);

  // Abort Photon quickly on mobile blackhole timeouts while distinguishing user aborts.
  const controller = new AbortController();
  let timedOut = false;
  const onCallerAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      const abortErr = new Error('Search aborted');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    signal.addEventListener('abort', onCallerAbort, { once: true });
  }
  const timerId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  let response;
  try {
    response = await fetch(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
  } catch (err) {
    if (!timedOut && (err?.name === 'AbortError' || signal?.aborted)) {
      throw err;
    }
    startPhotonCooldown();
    throw createGeocoderError('NETWORK_ERROR', 'Unable to reach place search service.');
  } finally {
    clearTimeout(timerId);
    if (signal) {
      signal.removeEventListener('abort', onCallerAbort);
    }
  }

  if (response.status === 429) {
    startPhotonCooldown();
    throw createGeocoderError('RATE_LIMITED', 'Place search rate limit reached.');
  }
  if (!response.ok) {
    startPhotonCooldown();
    throw createGeocoderError('NETWORK_ERROR', `Place search failed with status ${response.status}.`);
  }

  let data;
  try {
    data = await response.json();
  } catch {
    startPhotonCooldown();
    throw createGeocoderError('NETWORK_ERROR', 'Invalid response from place search service.');
  }

  const features = Array.isArray(data?.features) ? data.features : [];
  const seenLabels = new Set();
  const filtered = [];
  for (const feature of features) {
    const place = normalizeFeature(feature);
    if (!place) {
      continue;
    }
    const labelKey = place.label.toLowerCase();
    if (seenLabels.has(labelKey)) {
      continue;
    }
    seenLabels.add(labelKey);
    filtered.push(place);
  }

  // Store India-filtered, label-deduplicated results in cache; expose top displayLimit items.
  storeInCache(cacheKey, filtered);
  return filtered.slice(0, displayLimit);
}

export function clearGeocoderCache() {
  queryCache.clear();
}
