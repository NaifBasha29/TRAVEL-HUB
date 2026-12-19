import { APP_CONFIG } from '../config/app.js';

function createLocationError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

export function isGeolocationSupported() {
  return typeof navigator !== 'undefined' && 'geolocation' in navigator;
}

export function getCurrentPosition(overrides = {}) {
  if (!isGeolocationSupported()) {
    return Promise.reject(
      createLocationError('UNSUPPORTED', 'Geolocation API is not available.')
    );
  }

  const defaults = APP_CONFIG.geolocation;
  const enableHighAccuracy = overrides.enableHighAccuracy ?? defaults.enableHighAccuracy;
  const timeout = overrides.timeoutMs ?? defaults.timeoutMs;
  const maximumAge = overrides.maximumAgeMs ?? defaults.maximumAgeMs;

  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lon = position.coords.longitude;
        const accuracy = Number.isFinite(position.coords.accuracy)
          ? position.coords.accuracy
          : null;
        resolve({
          lat,
          lon,
          accuracy,
          capturedAt: Number.isFinite(position.timestamp) ? position.timestamp : Date.now(),
          isApproximate: accuracy !== null && accuracy > defaults.approximateAccuracyMeters,
        });
      },
      (error) => {
        // Fall back to standard numeric codes if constants are absent on error objects.
        const deniedCode = error?.PERMISSION_DENIED ?? 1;
        const unavailableCode = error?.POSITION_UNAVAILABLE ?? 2;
        const timeoutCode = error?.TIMEOUT ?? 3;

        if (error?.code === deniedCode) {
          reject(createLocationError('PERMISSION_DENIED', 'Location permission denied.'));
        } else if (error?.code === timeoutCode) {
          reject(createLocationError('TIMEOUT', 'Location request timed out.'));
        } else if (error?.code === unavailableCode) {
          reject(createLocationError('POSITION_UNAVAILABLE', 'Location position unavailable.'));
        } else {
          reject(createLocationError('POSITION_UNAVAILABLE', 'Location position unavailable.'));
        }
      },
      {
        enableHighAccuracy,
        timeout,
        maximumAge,
      }
    );
  });
}
