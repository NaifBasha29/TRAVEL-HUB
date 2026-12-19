// Manual preprocessing script (Node.js built-ins only — zero extra dependencies).
// Reads extracted GTFS .txt files from data/raw/cmrl/ and data/raw/suburban/
// (never MTC bus data in Phase 5a) and emits compact JSON into public/data/.
//
// Usage:
//   npm run build:transit
//   node scripts/build-transit-data.mjs --self-test
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const RAW_DIR = path.join(ROOT, 'data', 'raw');
const OUT_DIR = path.join(ROOT, 'public', 'data');

const SOURCE_META = {
  sourceRepo: 'https://github.com/reclaimchennai/ChennaiGTFS',
  sourceBranch: 'chennai-one-feeds',
  sourceCommit: 'bd8fc2bf8bff4d58ba1ebc13e93939c8d1b59874',
  licence: 'ODbL + GODL-India',
};

const TN_BBOX = {
  minLat: 11.5,
  maxLat: 14.0,
  minLon: 78.5,
  maxLon: 81.0,
};

const CMRL_LINE_COLORS = {
  Blue: '#0066b3',
  Green: '#008c45',
  'Green Direct': '#0f766e',
};

/**
 * RFC-4180 style CSV parser handling:
 * - UTF-8 BOM
 * - CRLF and LF line endings
 * - Quoted fields containing commas or newlines
 * - Escaped quotes ("")
 * - Trailing blank lines
 */
export function parseCsv(input) {
  const text = String(input || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') {
        i++;
      }
      row.push(field);
      field = '';
      if (row.some((c) => c.length > 0)) {
        rows.push(row);
      }
      row = [];
    } else if (ch === '\n') {
      row.push(field);
      field = '';
      if (row.some((c) => c.length > 0)) {
        rows.push(row);
      }
      row = [];
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((c) => c.length > 0)) {
      rows.push(row);
    }
  }

  if (rows.length === 0) {
    return [];
  }

  const headers = rows[0].map((h) => h.trim());
  const records = [];
  for (let r = 1; r < rows.length; r++) {
    const values = rows[r];
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = values[c] !== undefined ? values[c] : '';
    }
    records.push(obj);
  }
  return records;
}

/**
 * Strips any HTML/script tags, stray angle brackets, and ASCII control chars.
 */
export function sanitizeText(value, maxLen = 160) {
  return String(value || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Parses GTFS HH:MM:SS allowing hours >= 24 (e.g. 25:10:00 -> 90600).
 */
export function parseGtfsTimeSeconds(value) {
  const match = /^(\d{1,3}):([0-5]\d):([0-5]\d)$/.exec(String(value || '').trim());
  if (!match) {
    return null;
  }
  const h = Number(match[1]);
  const m = Number(match[2]);
  const s = Number(match[3]);
  return h * 3600 + m * 60 + s;
}

/**
 * Expands GTFS frequencies.txt rows into trip departure offsets (if present).
 */
export function expandFrequencyEntries(freqRows) {
  const expanded = [];
  for (const row of freqRows) {
    const startSec = parseGtfsTimeSeconds(row.start_time);
    const endSec = parseGtfsTimeSeconds(row.end_time);
    const headwaySec = Number(row.headway_secs);
    if (startSec === null || endSec === null || !Number.isFinite(headwaySec) || headwaySec <= 0) {
      continue;
    }
    for (let t = startSec; t <= endSec; t += headwaySec) {
      expanded.push({ tripId: row.trip_id, startSec: t });
    }
  }
  return expanded;
}

function runSelfTests() {
  // 1. BOM + CRLF + quotes + commas + escaped quotes + blank lines
  const sample =
    '\uFEFFid,name,note\r\n' +
    '1,"Central, Chennai","Say ""Hello""\nWorld"\r\n' +
    '\r\n' +
    '2,Guindy,Plain\n';
  const parsed = parseCsv(sample);
  assert.equal(parsed.length, 2, 'CSV should skip blank line and parse 2 rows');
  assert.equal(parsed[0].id, '1');
  assert.equal(parsed[0].name, 'Central, Chennai');
  assert.equal(parsed[0].note, 'Say "Hello"\nWorld');
  assert.equal(parsed[1].name, 'Guindy');

  // 2. HTML / XSS sanitisation
  assert.equal(sanitizeText("MTC-'/><script>alert(1)</script> Stop"), "MTC-'/ alert(1) Stop");
  assert.ok(!/[<>]/.test(sanitizeText("MTC-'/><script>alert(1)</script> Stop")));
  assert.equal(sanitizeText('  <b>Park</b>\tTown  '), 'Park Town');
  assert.equal(sanitizeText('a < b > c'), 'a c');
  assert.equal(sanitizeText('a < b'), 'a b');

  // 3. GTFS time > 24:00:00
  assert.equal(parseGtfsTimeSeconds('25:10:00'), 25 * 3600 + 10 * 60);
  assert.equal(parseGtfsTimeSeconds('04:55:15'), 4 * 3600 + 55 * 60 + 15);
  assert.equal(parseGtfsTimeSeconds('24:00:00'), 86400);
  assert.equal(parseGtfsTimeSeconds('bad'), null);
  assert.equal(parseGtfsTimeSeconds('12:75:00'), null);

  // 4. Headway expansion
  const freq = expandFrequencyEntries([
    { trip_id: 'T1', start_time: '06:00:00', end_time: '06:20:00', headway_secs: '600' },
  ]);
  assert.equal(freq.length, 3);
  assert.equal(freq[0].startSec, 21600);
  assert.equal(freq[2].startSec, 22800);

  console.log('Self-tests passed (CSV parser, sanitiser, >24h time parser, frequencies expander).');
}

function readCsvFile(dir, filename, { optional = false } = {}) {
  const filePath = path.join(dir, filename);
  if (!fs.existsSync(filePath)) {
    if (optional) {
      return [];
    }
    throw new Error(
      `Missing ${filePath}. Extract the raw GTFS zips into data/raw/cmrl/ and data/raw/suburban/ first (see README.md).`
    );
  }
  return parseCsv(fs.readFileSync(filePath, 'utf8'));
}

function sha256IfExists(filePath) {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex').toUpperCase();
}

function formatIsoDate(yyyymmdd) {
  const s = String(yyyymmdd || '').trim();
  if (/^\d{8}$/.test(s)) {
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  }
  return '';
}

function titleCaseStationName(raw) {
  const clean = sanitizeText(raw);
  // Keep mixed-case CMRL names; convert ALL-CAPS SRR names into clean readable Title Case.
  if (clean && clean === clean.toUpperCase() && /[A-Z]{3}/.test(clean)) {
    return clean
      .toLowerCase()
      .replace(/\b([a-z])/g, (m) => m.toUpperCase())
      .replace(/\bJn\b\.?/gi, 'Jn.')
      .replace(/\bDr\b\.?/gi, 'Dr.')
      .replace(/\bMrts\b/gi, 'MRTS')
      .replace(/\bCmrl\b/gi, 'CMRL')
      .replace(/\.{2,}/g, '.');
  }
  return clean;
}

function isValidChennaiCoord(lat, lon) {
  return (
    Number.isFinite(lat)
    && Number.isFinite(lon)
    && lat >= TN_BBOX.minLat
    && lat <= TN_BBOX.maxLat
    && lon >= TN_BBOX.minLon
    && lon <= TN_BBOX.maxLon
  );
}

function buildCalendarMap(calendarRows) {
  const services = {};
  let minStart = '9999-12-31';
  let maxEnd = '0000-01-01';

  for (const row of calendarRows) {
    const id = sanitizeText(row.service_id, 64);
    if (!id) continue;
    const start = formatIsoDate(row.start_date);
    const end = formatIsoDate(row.end_date);
    if (!start || !end) continue;

    // GTFS weekday array indexed Monday=0 .. Sunday=6.
    const days = [
      row.monday === '1' ? 1 : 0,
      row.tuesday === '1' ? 1 : 0,
      row.wednesday === '1' ? 1 : 0,
      row.thursday === '1' ? 1 : 0,
      row.friday === '1' ? 1 : 0,
      row.saturday === '1' ? 1 : 0,
      row.sunday === '1' ? 1 : 0,
    ];
    services[id] = { days, start, end };
    if (start < minStart) minStart = start;
    if (end > maxEnd) maxEnd = end;
  }

  return {
    services,
    calendarStart: minStart === '9999-12-31' ? '' : minStart,
    calendarEnd: maxEnd === '0000-01-01' ? '' : maxEnd,
  };
}

function buildStations(stopRows) {
  const stationIndexByCode = new Map();
  const stopIdToCode = new Map();
  const stations = [];
  let droppedStops = 0;

  for (const row of stopRows) {
    if (row.location_type !== '0' && row.location_type !== '') {
      continue;
    }
    const rawName = sanitizeText(row.stop_name);
    if (!rawName || /\[TEST\]/i.test(rawName)) {
      droppedStops++;
      continue;
    }
    const lat = Number(row.stop_lat);
    const lon = Number(row.stop_lon);
    if (!isValidChennaiCoord(lat, lon)) {
      droppedStops++;
      continue;
    }
    const code = sanitizeText(row.stop_code || row.zone_id || row.stop_id, 24);
    if (!code) {
      droppedStops++;
      continue;
    }

    stopIdToCode.set(row.stop_id, code);
    if (!stationIndexByCode.has(code)) {
      stationIndexByCode.set(code, stations.length);
      stations.push([
        code,
        titleCaseStationName(rawName),
        Number(lat.toFixed(5)),
        Number(lon.toFixed(5)),
      ]);
    }
  }

  return { stations, stationIndexByCode, stopIdToCode, droppedStops };
}

function buildPatternsAndTrips({
  tripRows,
  stopTimeRows,
  frequencyRows,
  services,
  stopIdToCode,
  stationIndexByCode,
  routeKeyFn,
}) {
  const stopTimesByTrip = new Map();
  let droppedStopTimes = 0;
  let afterMidnightStopTimes = 0;

  for (const row of stopTimeRows) {
    const code = stopIdToCode.get(row.stop_id);
    if (!code || !stationIndexByCode.has(code)) {
      droppedStopTimes++;
      continue;
    }
    const depSec = parseGtfsTimeSeconds(row.departure_time || row.arrival_time);
    const arrSec = parseGtfsTimeSeconds(row.arrival_time || row.departure_time);
    const seq = Number(row.stop_sequence);
    if (depSec === null || arrSec === null || !Number.isFinite(seq)) {
      droppedStopTimes++;
      continue;
    }
    if (depSec >= 86400 || arrSec >= 86400) {
      afterMidnightStopTimes++;
    }
    if (!stopTimesByTrip.has(row.trip_id)) {
      stopTimesByTrip.set(row.trip_id, []);
    }
    stopTimesByTrip.get(row.trip_id).push({
      seq,
      stIdx: stationIndexByCode.get(code),
      arrSec,
      depSec,
    });
  }

  const freqByTrip = new Map();
  for (const row of frequencyRows) {
    if (!freqByTrip.has(row.trip_id)) {
      freqByTrip.set(row.trip_id, []);
    }
    freqByTrip.get(row.trip_id).push(row);
  }

  const patternMap = new Map();
  const patterns = [];
  const lineTripCounts = new Map();
  let droppedTrips = 0;
  let expandedFromFrequencies = 0;

  for (const trip of tripRows) {
    const serviceId = sanitizeText(trip.service_id, 64);
    if (!services[serviceId]) {
      droppedTrips++;
      continue;
    }
    const stList = stopTimesByTrip.get(trip.trip_id);
    if (!stList || stList.length < 2) {
      droppedTrips++;
      continue;
    }
    stList.sort((a, b) => a.seq - b.seq);

    const stopIndices = stList.map((s) => s.stIdx);
    const firstDep = stList[0].depSec;
    const relTimes = stList.map((s) => s.depSec - firstDep);
    const lineKey = routeKeyFn(trip);

    // Pattern key groups identical line + service + exact stop sequence + relative runtime profile.
    const patternKey = `${lineKey}|${serviceId}|${stopIndices.join(',')}|${relTimes.join(',')}`;
    let patternIdx = patternMap.get(patternKey);
    if (patternIdx === undefined) {
      patternIdx = patterns.length;
      patternMap.set(patternKey, patternIdx);
      patterns.push({
        lineId: lineKey,
        serviceId,
        stops: stopIndices,
        offsets: relTimes,
        deps: [],
      });
    }

    const freqRows = freqByTrip.get(trip.trip_id);
    if (freqRows && freqRows.length > 0) {
      const expanded = expandFrequencyEntries(freqRows);
      for (const item of expanded) {
        patterns[patternIdx].deps.push(item.startSec);
        lineTripCounts.set(lineKey, (lineTripCounts.get(lineKey) || 0) + 1);
        expandedFromFrequencies++;
      }
    } else {
      patterns[patternIdx].deps.push(firstDep);
      lineTripCounts.set(lineKey, (lineTripCounts.get(lineKey) || 0) + 1);
    }
  }

  // Sort departure times ascending and deduplicate identical departures inside each pattern.
  const compactPatterns = patterns.map((p) => {
    const uniqueDeps = Array.from(new Set(p.deps)).sort((a, b) => a - b);
    return [p.lineId, p.serviceId, p.stops, p.offsets, uniqueDeps];
  });

  return {
    patterns: compactPatterns,
    lineTripCounts,
    droppedStopTimes,
    droppedTrips,
    afterMidnightStopTimes,
    expandedFromFrequencies,
  };
}

function buildCmrl() {
  const dir = path.join(RAW_DIR, 'cmrl');
  const feedInfo = readCsvFile(dir, 'feed_info.txt')[0] || {};
  const routes = readCsvFile(dir, 'routes.txt');
  const stopRows = readCsvFile(dir, 'stops.txt');
  const calendarRows = readCsvFile(dir, 'calendar.txt');
  const tripRows = readCsvFile(dir, 'trips.txt');
  const stopTimeRows = readCsvFile(dir, 'stop_times.txt');
  const frequencyRows = readCsvFile(dir, 'frequencies.txt', { optional: true });
  const fareAttrs = readCsvFile(dir, 'fare_attributes.txt', { optional: true });
  const fareRules = readCsvFile(dir, 'fare_rules.txt', { optional: true });

  const { services, calendarStart, calendarEnd } = buildCalendarMap(calendarRows);
  const { stations, stationIndexByCode, stopIdToCode, droppedStops } = buildStations(stopRows);
  const routeIds = new Set(routes.map((r) => sanitizeText(r.route_id, 64)));

  const {
    patterns,
    lineTripCounts,
    droppedStopTimes,
    droppedTrips,
    afterMidnightStopTimes,
    expandedFromFrequencies,
  } = buildPatternsAndTrips({
    tripRows: tripRows.filter((t) => routeIds.has(sanitizeText(t.route_id, 64))),
    stopTimeRows,
    frequencyRows,
    services,
    stopIdToCode,
    stationIndexByCode,
    routeKeyFn: (t) => sanitizeText(t.route_id, 64),
  });

  // Build ordered line summaries for Transport page (longest stop sequence per line).
  const lines = routes.map((r) => {
    const id = sanitizeText(r.route_id, 64);
    const matching = patterns.filter((p) => p[0] === id);
    let bestStops = [];
    for (const p of matching) {
      if (p[2].length > bestStops.length) {
        bestStops = p[2];
      }
    }
    return {
      id,
      name: sanitizeText(r.route_short_name || id, 64),
      longName: sanitizeText(r.route_long_name, 140),
      color: CMRL_LINE_COLORS[id] || '#2563eb',
      stops: bestStops,
      tripCount: matching.reduce((sum, p) => sum + p[4].length, 0),
    };
  });

  // Build compact fare matrix indexed by station index ("fromIdx:toIdx" -> INR int? No, 2D array is tiny for 41 stations).
  const fareById = new Map();
  for (const fa of fareAttrs) {
    const price = Number(fa.price);
    if (fa.fare_id && Number.isFinite(price)) {
      fareById.set(sanitizeText(fa.fare_id, 32), Math.round(price));
    }
  }
  const fareMatrix = Array.from({ length: stations.length }, () =>
    Array(stations.length).fill(null)
  );
  for (const rule of fareRules) {
    const originIdx = stationIndexByCode.get(sanitizeText(rule.origin_id, 24));
    const destIdx = stationIndexByCode.get(sanitizeText(rule.destination_id, 24));
    const price = fareById.get(sanitizeText(rule.fare_id, 32));
    if (originIdx !== undefined && destIdx !== undefined && price !== undefined) {
      fareMatrix[originIdx][destIdx] = price;
    }
  }

  const feedVersion = sanitizeText(feedInfo.feed_version, 100);
  const dataAsOfMatch = /(\d{4}-\d{2}-\d{2})/.exec(feedVersion);

  const output = {
    meta: {
      mode: 'metro',
      agency: 'CMRL',
      ...SOURCE_META,
      feedFile: 'chennai-one-cmrl-gtfs.zip',
      feedSha256: sha256IfExists(path.join(RAW_DIR, 'chennai-one-cmrl-gtfs.zip')),
      feedVersion,
      dataAsOf: dataAsOfMatch ? dataAsOfMatch[1] : '',
      calendarStart: formatIsoDate(feedInfo.feed_start_date) || calendarStart,
      calendarEnd: formatIsoDate(feedInfo.feed_end_date) || calendarEnd,
      hasFares: fareRules.length > 0,
      hasFrequencies: frequencyRows.length > 0,
      expandedFromFrequencies,
      generatedAt: new Date().toISOString().slice(0, 10),
    },
    stations,
    lines,
    services,
    patterns,
    fareMatrix,
  };

  console.log('[CMRL]', {
    stations: stations.length,
    patterns: patterns.length,
    droppedStops,
    droppedTrips,
    droppedStopTimes,
    afterMidnightStopTimes,
    hasFrequencies: frequencyRows.length > 0,
    expandedFromFrequencies,
    lines: lines.map((l) => ({ id: l.id, trips: l.tripCount, stops: l.stops.length })),
  });

  return output;
}

function buildSuburban() {
  const dir = path.join(RAW_DIR, 'suburban');
  const feedInfo = readCsvFile(dir, 'feed_info.txt')[0] || {};
  const routes = readCsvFile(dir, 'routes.txt');
  const stopRows = readCsvFile(dir, 'stops.txt');
  const calendarRows = readCsvFile(dir, 'calendar.txt');
  const tripRows = readCsvFile(dir, 'trips.txt');
  const stopTimeRows = readCsvFile(dir, 'stop_times.txt');
  const frequencyRows = readCsvFile(dir, 'frequencies.txt', { optional: true });

  const { services, calendarStart, calendarEnd } = buildCalendarMap(calendarRows);
  const { stations, stationIndexByCode, stopIdToCode, droppedStops } = buildStations(stopRows);

  const routeMetaById = new Map();
  for (const r of routes) {
    const id = sanitizeText(r.route_id, 64);
    const longName = sanitizeText(r.route_long_name, 80);
    // Group reverse directions into one corridor label (e.g., MSB ↔ TBM).
    const parts = longName.split('-').map((p) => p.trim()).filter(Boolean);
    const corridorKey =
      parts.length === 2 ? [parts[0], parts[1]].sort().join('-') : longName || id;
    routeMetaById.set(id, { id, longName, corridorKey });
  }

  const {
    patterns,
    droppedStopTimes,
    droppedTrips,
    afterMidnightStopTimes,
    expandedFromFrequencies,
  } = buildPatternsAndTrips({
    tripRows: tripRows.filter((t) => routeMetaById.has(sanitizeText(t.route_id, 64))),
    stopTimeRows,
    frequencyRows,
    services,
    stopIdToCode,
    stationIndexByCode,
    routeKeyFn: (t) => routeMetaById.get(sanitizeText(t.route_id, 64)).corridorKey,
  });

  // Build readable corridor lines sorted by train count descending.
  const corridorGroups = new Map();
  for (const p of patterns) {
    const key = p[0];
    if (!corridorGroups.has(key)) {
      corridorGroups.set(key, { id: key, patterns: [], tripCount: 0, bestStops: [] });
    }
    const g = corridorGroups.get(key);
    g.patterns.push(p);
    g.tripCount += p[4].length;
    if (p[2].length > g.bestStops.length) {
      g.bestStops = p[2];
    }
  }

  const lines = Array.from(corridorGroups.values())
    .map((g) => {
      const parts = g.id.split('-').map((p) => p.trim()).filter(Boolean);
      const startCodeIdx = parts.length === 2 ? stationIndexByCode.get(parts[0]) : undefined;
      const endCodeIdx = parts.length === 2 ? stationIndexByCode.get(parts[1]) : undefined;
      const firstSt =
        startCodeIdx !== undefined ? stations[startCodeIdx] : stations[g.bestStops[0]];
      const lastSt =
        endCodeIdx !== undefined
          ? stations[endCodeIdx]
          : stations[g.bestStops[g.bestStops.length - 1]];
      const name =
        firstSt && lastSt ? `${firstSt[1]} ↔ ${lastSt[1]}` : g.id;
      return {
        id: g.id,
        name,
        color: '#1d4ed8',
        stops: g.bestStops,
        tripCount: g.tripCount,
      };
    })
    .sort((a, b) => b.tripCount - a.tripCount);

  const feedVersion = sanitizeText(feedInfo.feed_version, 100);
  const dataAsOfMatch = /(\d{4}-\d{2}-\d{2})/.exec(feedVersion);

  const output = {
    meta: {
      mode: 'rail',
      agency: 'SR',
      ...SOURCE_META,
      feedFile: 'chennai-one-suburban-gtfs.zip',
      feedSha256: sha256IfExists(path.join(RAW_DIR, 'chennai-one-suburban-gtfs.zip')),
      feedVersion,
      dataAsOf: dataAsOfMatch ? dataAsOfMatch[1] : '',
      calendarStart: formatIsoDate(feedInfo.feed_start_date) || calendarStart,
      calendarEnd: formatIsoDate(feedInfo.feed_end_date) || calendarEnd,
      hasFares: false,
      hasFrequencies: frequencyRows.length > 0,
      expandedFromFrequencies,
      generatedAt: new Date().toISOString().slice(0, 10),
    },
    stations,
    lines,
    services,
    patterns,
  };

  console.log('[Suburban/MRTS]', {
    stations: stations.length,
    corridors: lines.length,
    patterns: patterns.length,
    totalServices: lines.reduce((sum, l) => sum + l.tripCount, 0),
    droppedStops,
    droppedTrips,
    droppedStopTimes,
    afterMidnightStopTimes,
    hasFrequencies: frequencyRows.length > 0,
    expandedFromFrequencies,
    top5Corridors: lines.slice(0, 5).map((l) => ({ id: l.id, name: l.name, trips: l.tripCount })),
  });

  return output;
}

function writeJsonWithStats(filename, obj) {
  const fullPath = path.join(OUT_DIR, filename);
  const json = JSON.stringify(obj);
  fs.writeFileSync(fullPath, json, 'utf8');
  const rawBytes = Buffer.byteLength(json, 'utf8');
  const gzipBytes = zlib.gzipSync(json, { level: 9 }).length;
  console.log(
    `Wrote public/data/${filename}: ${(rawBytes / 1024).toFixed(2)} kB raw | ${(gzipBytes / 1024).toFixed(2)} kB gzip`
  );
  return { rawBytes, gzipBytes };
}

function main() {
  runSelfTests();
  if (process.argv.includes('--self-test')) {
    return;
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const cmrl = buildCmrl();
  const suburban = buildSuburban();

  const cmrlStats = writeJsonWithStats('cmrl.json', cmrl);
  const srrStats = writeJsonWithStats('suburban.json', suburban);
  const totalGzipKb = (cmrlStats.gzipBytes + srrStats.gzipBytes) / 1024;
  console.log(`TOTAL gzip size: ${totalGzipKb.toFixed(2)} kB`);
}

main();
