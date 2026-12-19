import { APP_CONFIG } from '../config/app.js';

const WMO_MAP = {
  0: { labelKey: 'weather.code.clear', iconClass: 'fas fa-sun' },
  1: { labelKey: 'weather.code.mostlyClear', iconClass: 'fas fa-sun' },
  2: { labelKey: 'weather.code.partlyCloudy', iconClass: 'fas fa-cloud-sun' },
  3: { labelKey: 'weather.code.overcast', iconClass: 'fas fa-cloud' },
  45: { labelKey: 'weather.code.fog', iconClass: 'fas fa-smog' },
  48: { labelKey: 'weather.code.fog', iconClass: 'fas fa-smog' },
  51: { labelKey: 'weather.code.drizzle', iconClass: 'fas fa-cloud-rain' },
  53: { labelKey: 'weather.code.drizzle', iconClass: 'fas fa-cloud-rain' },
  55: { labelKey: 'weather.code.drizzle', iconClass: 'fas fa-cloud-rain' },
  56: { labelKey: 'weather.code.freezingDrizzle', iconClass: 'fas fa-cloud-rain' },
  57: { labelKey: 'weather.code.freezingDrizzle', iconClass: 'fas fa-cloud-rain' },
  61: { labelKey: 'weather.code.rain', iconClass: 'fas fa-cloud-rain' },
  63: { labelKey: 'weather.code.rain', iconClass: 'fas fa-cloud-showers-heavy' },
  65: { labelKey: 'weather.code.heavyRain', iconClass: 'fas fa-cloud-showers-heavy' },
  66: { labelKey: 'weather.code.freezingRain', iconClass: 'fas fa-cloud-rain' },
  67: { labelKey: 'weather.code.freezingRain', iconClass: 'fas fa-cloud-showers-heavy' },
  71: { labelKey: 'weather.code.snow', iconClass: 'fas fa-snowflake' },
  73: { labelKey: 'weather.code.snow', iconClass: 'fas fa-snowflake' },
  75: { labelKey: 'weather.code.snow', iconClass: 'fas fa-snowflake' },
  77: { labelKey: 'weather.code.snow', iconClass: 'fas fa-snowflake' },
  80: { labelKey: 'weather.code.showers', iconClass: 'fas fa-cloud-rain' },
  81: { labelKey: 'weather.code.showers', iconClass: 'fas fa-cloud-showers-heavy' },
  82: { labelKey: 'weather.code.heavyShowers', iconClass: 'fas fa-cloud-showers-heavy' },
  85: { labelKey: 'weather.code.snow', iconClass: 'fas fa-snowflake' },
  86: { labelKey: 'weather.code.snow', iconClass: 'fas fa-snowflake' },
  95: { labelKey: 'weather.code.thunderstorm', iconClass: 'fas fa-cloud-bolt' },
  96: { labelKey: 'weather.code.thunderstorm', iconClass: 'fas fa-cloud-bolt' },
  99: { labelKey: 'weather.code.thunderstorm', iconClass: 'fas fa-cloud-bolt' },
};

function createWeatherError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

export function describeWeatherCode(code) {
  return WMO_MAP[code] || { labelKey: 'weather.code.unknown', iconClass: 'fas fa-cloud' };
}

export function roundCoords(lat, lon) {
  const decimals = APP_CONFIG.weather.coordDecimals;
  const latStr = Number(lat).toFixed(decimals);
  const lonStr = Number(lon).toFixed(decimals);
  return {
    lat: Number(latStr),
    lon: Number(lonStr),
    latStr,
    lonStr,
    key: `${latStr},${lonStr}`,
  };
}

function readCacheEntries() {
  try {
    const raw = window.localStorage.getItem(APP_CONFIG.weather.cacheKey);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.entries)) {
      return [];
    }
    return parsed.entries.filter(
      (item) => item && typeof item.key === 'string' && Number.isFinite(item.fetchedAt) && item.data
    );
  } catch {
    return [];
  }
}

function writeCacheEntry(key, data, fetchedAt) {
  const { cacheKey, maxCacheEntries } = APP_CONFIG.weather;
  const existing = readCacheEntries().filter((entry) => entry.key !== key);
  existing.push({ key, fetchedAt, data });
  // Keep oldest removed first (up to maxCacheEntries).
  existing.sort((a, b) => a.fetchedAt - b.fetchedAt);
  while (existing.length > maxCacheEntries) {
    existing.shift();
  }
  try {
    window.localStorage.setItem(cacheKey, JSON.stringify({ entries: existing }));
  } catch {
    // Ignore blocked/full storage.
  }
}

function findCachedEntry(key) {
  const entries = readCacheEntries();
  return entries.find((entry) => entry.key === key) || null;
}

function computeMaxRainNext3h(currentTime, hourly) {
  const times = Array.isArray(hourly?.time) ? hourly.time : [];
  const probs = Array.isArray(hourly?.precipitation_probability)
    ? hourly.precipitation_probability
    : [];
  const lookahead = APP_CONFIG.weather.rainLookaheadHours;

  if (probs.length === 0) {
    return null;
  }

  let startIndex = 0;
  if (typeof currentTime === 'string' && currentTime.length >= 13 && times.length > 0) {
    const currentHourPrefix = `${currentTime.slice(0, 13)}:00`;
    const matchIndex = times.findIndex((t) => typeof t === 'string' && t >= currentHourPrefix);
    if (matchIndex >= 0) {
      startIndex = times[matchIndex] === currentHourPrefix && matchIndex + 1 < probs.length
        ? matchIndex + 1
        : matchIndex;
    }
  } else if (probs.length > lookahead) {
    startIndex = 1;
  }

  const upcoming = probs
    .slice(startIndex, startIndex + lookahead)
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v));

  if (upcoming.length === 0) {
    return null;
  }
  return Math.max(...upcoming);
}

export async function fetchWeather(lat, lon, { signal } = {}) {
  const { baseUrl, cacheTtlMs, staleMaxAgeMs, rainWarningThresholdPct } = APP_CONFIG.weather;
  const rounded = roundCoords(lat, lon);
  const now = Date.now();
  const cached = findCachedEntry(rounded.key);

  if (cached && now - cached.fetchedAt < cacheTtlMs) {
    return {
      ...cached.data,
      latStr: rounded.latStr,
      lonStr: rounded.lonStr,
      fetchedAt: cached.fetchedAt,
      fromCache: true,
      isStale: false,
    };
  }

  const url = new URL(baseUrl);
  url.searchParams.set('latitude', rounded.latStr);
  url.searchParams.set('longitude', rounded.lonStr);
  url.searchParams.set(
    'current',
    'temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m'
  );
  url.searchParams.set('hourly', 'precipitation_probability');
  url.searchParams.set('forecast_hours', '4');
  url.searchParams.set('timezone', 'auto');

  let response;
  try {
    response = await fetch(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw err;
    }
    if (cached && now - cached.fetchedAt < staleMaxAgeMs) {
      return {
        ...cached.data,
        latStr: rounded.latStr,
        lonStr: rounded.lonStr,
        fetchedAt: cached.fetchedAt,
        fromCache: true,
        isStale: true,
      };
    }
    throw createWeatherError('WEATHER_UNAVAILABLE', 'Unable to reach Open-Meteo.');
  }

  if (!response.ok) {
    if (cached && now - cached.fetchedAt < staleMaxAgeMs) {
      return {
        ...cached.data,
        latStr: rounded.latStr,
        lonStr: rounded.lonStr,
        fetchedAt: cached.fetchedAt,
        fromCache: true,
        isStale: true,
      };
    }
    throw createWeatherError('WEATHER_UNAVAILABLE', `Open-Meteo returned HTTP ${response.status}.`);
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    if (cached && now - cached.fetchedAt < staleMaxAgeMs) {
      return {
        ...cached.data,
        latStr: rounded.latStr,
        lonStr: rounded.lonStr,
        fetchedAt: cached.fetchedAt,
        fromCache: true,
        isStale: true,
      };
    }
    throw createWeatherError('WEATHER_UNAVAILABLE', 'Invalid response from Open-Meteo.');
  }

  const current = payload?.current;
  if (!current || !Number.isFinite(Number(current.temperature_2m))) {
    throw createWeatherError('WEATHER_UNAVAILABLE', 'Incomplete weather data from Open-Meteo.');
  }

  const maxRainProbNext3h = computeMaxRainNext3h(current.time, payload.hourly);
  const data = {
    temperatureC: Math.round(Number(current.temperature_2m)),
    humidityPct: Number.isFinite(Number(current.relative_humidity_2m))
      ? Math.round(Number(current.relative_humidity_2m))
      : null,
    windKmh: Number.isFinite(Number(current.wind_speed_10m))
      ? Math.round(Number(current.wind_speed_10m))
      : null,
    weatherCode: Number.isFinite(Number(current.weather_code))
      ? Number(current.weather_code)
      : null,
    maxRainProbNext3h,
    shouldWarnRain:
      maxRainProbNext3h !== null && maxRainProbNext3h >= rainWarningThresholdPct,
  };

  writeCacheEntry(rounded.key, data, now);
  return {
    ...data,
    latStr: rounded.latStr,
    lonStr: rounded.lonStr,
    fetchedAt: now,
    fromCache: false,
    isStale: false,
  };
}

export function clearWeatherCache() {
  try {
    window.localStorage.removeItem(APP_CONFIG.weather.cacheKey);
  } catch {
    // Ignore storage errors.
  }
}
