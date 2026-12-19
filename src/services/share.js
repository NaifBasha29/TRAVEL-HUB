import { APP_CONFIG } from '../config/app.js';
import { t } from '../i18n/strings.js';

function formatTime(timestampMs) {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(timestampMs));
  } catch {
    return '';
  }
}

export function buildOsmPinUrl(lat, lon) {
  const decimals = APP_CONFIG.safety.shareCoordDecimals;
  const latStr = Number(lat).toFixed(decimals);
  const lonStr = Number(lon).toFixed(decimals);
  return `${APP_CONFIG.safety.osmPinBaseUrl}?mlat=${latStr}&mlon=${lonStr}#map=17/${latStr}/${lonStr}`;
}

export function buildTripSummary(trip) {
  const fromName = trip?.from?.name || '';
  const toName = trip?.to?.name || '';
  if (fromName && toName) {
    return `${fromName} → ${toName}`;
  }
  return fromName || toName || '';
}

export function buildShareMessage({ kind = 'sos', coords = null, isLastKnown = false, trip = null } = {}) {
  const lines = [];

  if (kind === 'trip') {
    lines.push(t('share.messageTripIntro'));
  } else if (kind === 'location') {
    lines.push(t('share.messageLocationIntro'));
  } else {
    lines.push(t('share.messageSosIntro'));
  }

  const fromName = trip?.from?.name || '';
  const toName = trip?.to?.name || '';
  if (fromName && toName) {
    lines.push(t('share.messageTripBoth', { from: fromName, to: toName }));
  } else if (fromName) {
    lines.push(t('share.messageTripFrom', { from: fromName }));
  } else if (toName) {
    lines.push(t('share.messageTripTo', { to: toName }));
  }

  if (coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lon)) {
    const url = buildOsmPinUrl(coords.lat, coords.lon);
    const timeStr = formatTime(coords.capturedAt || Date.now());
    const hasAcc = Number.isFinite(coords.accuracy);
    const accMeters = hasAcc ? Math.max(1, Math.round(coords.accuracy)) : null;

    if (isLastKnown) {
      lines.push(
        hasAcc
          ? t('share.messageLastKnownLine', { time: timeStr, acc: accMeters, url })
          : t('share.messageLastKnownLineNoAcc', { time: timeStr, url })
      );
    } else {
      lines.push(
        hasAcc
          ? t('share.messageLocationLine', { time: timeStr, acc: accMeters, url })
          : t('share.messageLocationLineNoAcc', { time: timeStr, url })
      );
    }
  } else if (kind !== 'trip') {
    lines.push(t('share.messageNoLocation'));
  }

  return lines.join('\n');
}

export function buildWhatsAppUrl(message, waDigits = null) {
  const encoded = encodeURIComponent(message);
  return waDigits ? `https://wa.me/${waDigits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildSmsUrl(message, e164 = null) {
  const encoded = encodeURIComponent(message);
  const isIOS = typeof navigator !== 'undefined' && /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const sep = isIOS ? '&' : '?';
  const target = e164 || '';
  return `sms:${target}${sep}body=${encoded}`;
}

export function canUseWebShare() {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

export async function triggerWebShare({ title, text }) {
  if (!canUseWebShare()) {
    return false;
  }
  try {
    await navigator.share({ title, text });
    return true;
  } catch (err) {
    if (err && err.name === 'AbortError') {
      return false;
    }
    return false;
  }
}
