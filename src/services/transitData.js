import { APP_CONFIG } from '../config/app.js';

let cmrlPromise = null;
let suburbanPromise = null;

function fetchJson(url) {
  return fetch(url, { headers: { Accept: 'application/json' } }).then((res) => {
    if (!res.ok) {
      throw new Error(`Failed to load ${url} (HTTP ${res.status})`);
    }
    return res.json();
  });
}

export function loadCmrlData() {
  if (!cmrlPromise) {
    cmrlPromise = fetchJson(APP_CONFIG.transit.cmrlUrl).catch((err) => {
      cmrlPromise = null;
      throw err;
    });
  }
  return cmrlPromise;
}

export function loadSuburbanData() {
  if (!suburbanPromise) {
    suburbanPromise = fetchJson(APP_CONFIG.transit.suburbanUrl).catch((err) => {
      suburbanPromise = null;
      throw err;
    });
  }
  return suburbanPromise;
}

export async function loadAllTransitData() {
  const [cmrl, suburban] = await Promise.all([loadCmrlData(), loadSuburbanData()]);
  return { cmrl, suburban };
}

/**
 * Returns { dateStr: 'YYYY-MM-DD', dayIndex: 0(Mon)..6(Sun), secondsSinceMidnight }
 * evaluated in Asia/Kolkata so Chennai schedules stay accurate regardless of device TZ.
 */
export function getChennaiDateParts(date = new Date()) {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: APP_CONFIG.transit.timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    const parts = {};
    for (const part of formatter.formatToParts(date)) {
      parts[part.type] = part.value;
    }
    const weekdayMap = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
    const hour = Number(parts.hour) % 24;
    const minute = Number(parts.minute);
    const second = Number(parts.second);
    return {
      dateStr: `${parts.year}-${parts.month}-${parts.day}`,
      dayIndex: weekdayMap[parts.weekday] ?? ((date.getDay() + 6) % 7),
      secondsSinceMidnight: hour * 3600 + minute * 60 + second,
    };
  } catch {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return {
      dateStr: `${y}-${m}-${d}`,
      dayIndex: (date.getDay() + 6) % 7,
      secondsSinceMidnight: date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds(),
    };
  }
}

export function shiftIsoDate(dateStr, deltaDays) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return {
    dateStr: `${yy}-${mm}-${dd}`,
    dayIndex: (dt.getUTCDay() + 6) % 7,
  };
}

export function isFeedValidOnDate(meta, dateStr) {
  if (!meta || !meta.calendarStart || !meta.calendarEnd || !dateStr) {
    return false;
  }
  return dateStr >= meta.calendarStart && dateStr <= meta.calendarEnd;
}

export function isServiceActiveOnDate(service, dateStr, dayIndex) {
  if (!service || !Array.isArray(service.days)) {
    return false;
  }
  if (dateStr < service.start || dateStr > service.end) {
    return false;
  }
  return service.days[dayIndex] === 1;
}

export function formatDataAsOfDate(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return '';
  }
  const [y, m, d] = isoDate.split('-').map(Number);
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(y, m - 1, d)));
  } catch {
    return isoDate;
  }
}

export function formatSecondsClock(totalSeconds) {
  const norm = ((Math.round(totalSeconds) % 86400) + 86400) % 86400;
  const h24 = Math.floor(norm / 3600);
  const m = Math.floor((norm % 3600) / 60);
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatStraightLineDistance(meters) {
  const m = Math.round(meters);
  if (m >= 1000) {
    return `~${(m / 1000).toFixed(1)} km`;
  }
  return `~${m} m`;
}

export function findNearestStations(
  { cmrl, suburban },
  lat,
  lon,
  {
    maxDistanceMeters = APP_CONFIG.transit.nearbyRadiusMeters,
    limit = APP_CONFIG.transit.nearbyLimit,
    mode = 'all',
  } = {}
) {
  const results = [];

  if (cmrl && (mode === 'all' || mode === 'metro')) {
    cmrl.stations.forEach(([code, name, sLat, sLon], idx) => {
      const dist = haversineMeters(lat, lon, sLat, sLon);
      if (dist <= maxDistanceMeters) {
        results.push({
          key: `metro:${code}`,
          feed: 'cmrl',
          mode: 'metro',
          idx,
          code,
          name,
          lat: sLat,
          lon: sLon,
          distanceMeters: Math.round(dist),
        });
      }
    });
  }

  if (suburban && (mode === 'all' || mode === 'rail')) {
    suburban.stations.forEach(([code, name, sLat, sLon], idx) => {
      const dist = haversineMeters(lat, lon, sLat, sLon);
      if (dist <= maxDistanceMeters) {
        results.push({
          key: `rail:${code}`,
          feed: 'suburban',
          mode: 'rail',
          idx,
          code,
          name,
          lat: sLat,
          lon: sLon,
          distanceMeters: Math.round(dist),
        });
      }
    });
  }

  results.sort((a, b) => a.distanceMeters - b.distanceMeters);
  return results.slice(0, limit);
}

export function getCmrlFareINR(cmrl, fromIdx, toIdx) {
  const row = cmrl?.fareMatrix?.[fromIdx];
  if (!Array.isArray(row)) {
    return null;
  }
  const fare = row[toIdx];
  return Number.isFinite(fare) ? fare : null;
}

/**
 * Searches local CMRL Metro and Suburban/MRTS stations offline.
 * Exact and prefix matches rank before substring matches.
 */
export function searchLocalStations(
  { cmrl, suburban },
  query,
  { limit = 6, metroLabel = 'Metro station', suburbanLabel = 'Suburban station' } = {}
) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) {
    return [];
  }

  const scored = [];
  const collect = (feed, kind, labelText) => {
    if (!feed || !Array.isArray(feed.stations)) {
      return;
    }
    for (const [code, name, lat, lon] of feed.stations) {
      const nameLower = String(name || '').toLowerCase();
      const codeLower = String(code || '').toLowerCase();
      let rank = 99;
      if (nameLower === q || codeLower === q) {
        rank = 0;
      } else if (nameLower.startsWith(q)) {
        rank = 1;
      } else if (nameLower.includes(` ${q}`)) {
        rank = 2;
      } else if (nameLower.includes(q)) {
        rank = 3;
      } else if (codeLower.startsWith(q)) {
        rank = 4;
      }
      if (rank === 99) {
        continue;
      }
      scored.push({
        rank,
        kindRank: kind === 'metro' ? 0 : 1,
        place: {
          id: `station:${kind}:${code}`,
          name,
          context: labelText,
          label: name,
          lat,
          lon,
          isLocalStation: true,
          stationMode: kind,
        },
      });
    }
  };

  collect(cmrl, 'metro', metroLabel);
  collect(suburban, 'suburban', suburbanLabel);

  scored.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    if (a.kindRank !== b.kindRank) return a.kindRank - b.kindRank;
    return a.place.name.localeCompare(b.place.name);
  });

  return scored.slice(0, limit).map((entry) => entry.place);
}
