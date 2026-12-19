import { APP_CONFIG } from '../config/app.js';

export function formatFareINR(amount) {
  const numeric = Number(amount);
  if (!Number.isFinite(numeric)) {
    return '';
  }

  const hasFraction = !Number.isInteger(numeric);
  return new Intl.NumberFormat(APP_CONFIG.currency.locale, {
    style: 'currency',
    currency: APP_CONFIG.currency.code,
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  }).format(numeric);
}
