import { APP_CONFIG } from '../config/app.js';

function createLocationError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

export function isGeolocationSupported() {
  return typeof navigator !== 'undefined' && 'geolocation' in navigator;
}

export function getCurrentPosition() {
  if (!isGeolocationSupported()) {
    return Promise.reject(
      createLocationError('UNSUPPORTED', 'Geolocation API is not available.')
    );
  }

  const {
    timeoutMs,
    maximumAgeMs,
    enableHighAccuracy,
    approximateAccuracyMeters,
  } = APP_CONFIG.geolocation;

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
          isApproximate: accuracy !== null && accuracy > approximateAccuracyMeters,
        });
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          reject(createLocationError('PERMISSION_DENIED', 'Location permission denied.'));
        } else if (error.code === error.TIMEOUT) {
          reject(createLocationError('TIMEOUT', 'Location request timed out.'));
        } else {
          reject(createLocationError('POSITION_UNAVAILABLE', 'Location position unavailable.'));
        }
      },
      {
        enableHighAccuracy,
        timeout: timeoutMs,
        maximumAge: maximumAgeMs,
      }
    );
  });
}
