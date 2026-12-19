import { APP_CONFIG } from '../config/app.js';
import {
  findNearestStations,
  getChennaiDateParts,
  getCmrlFareINR,
  haversineMeters,
  isFeedValidOnDate,
  isServiceActiveOnDate,
  shiftIsoDate,
} from './transitData.js';

function buildFeedIndex(data, feedKey, mode) {
  const lineNames = new Map();
  const lineColors = new Map();
  for (const line of data.lines) {
    lineNames.set(line.id, line.name);
    lineColors.set(line.id, line.color);
  }

  // Build pattern index by station index for fast lookup.
  const patternsAtStation = Array.from({ length: data.stations.length }, () => []);
  data.patterns.forEach((pattern, pIdx) => {
    const stops = pattern[2];
    stops.forEach((stIdx, pos) => {
      patternsAtStation[stIdx].push({ pIdx, pos });
    });
  });

  return {
    feedKey,
    mode,
    data,
    lineNames,
    lineColors,
    patternsAtStation,
  };
}

function getActiveDayContexts(dateStr, dayIndex) {
  const yesterday = shiftIsoDate(dateStr, -1);
  const tomorrow = shiftIsoDate(dateStr, 1);
  return {
    today: { dateStr, dayIndex, offsetSec: 0 },
    // Yesterday's service runs past midnight: e.g. 24:30:00 yesterday == 00:30 today.
    yesterday: { dateStr: yesterday.dateStr, dayIndex: yesterday.dayIndex, offsetSec: -86400 },
    tomorrow: { dateStr: tomorrow.dateStr, dayIndex: tomorrow.dayIndex, offsetSec: 86400 },
  };
}

/**
 * Finds scheduled rides on one feed between two station indices.
 * Checks both yesterday's post-midnight trips and today's trips in relative-to-today seconds.
 */
function findDirectLegs(
  feedIdx,
  fromStIdx,
  toStIdx,
  { dayContexts, timeMode, querySec, minDepSec = null, maxArrSec = null }
) {
  const { data, patternsAtStation, lineNames, lineColors, mode, feedKey } = feedIdx;
  const results = [];
  const contexts = [dayContexts.yesterday, dayContexts.today];

  for (const entry of patternsAtStation[fromStIdx]) {
    const pattern = data.patterns[entry.pIdx];
    const [lineId, serviceId, stops, offsets, deps] = pattern;
    const toPos = stops.indexOf(toStIdx, entry.pos + 1);
    if (toPos === -1) {
      continue;
    }

    const service = data.services[serviceId];
    const fromOffset = offsets[entry.pos];
    const toOffset = offsets[toPos];
    const rideDuration = toOffset - fromOffset;
    if (rideDuration <= 0) {
      continue;
    }

    for (const ctx of contexts) {
      if (!isServiceActiveOnDate(service, ctx.dateStr, ctx.dayIndex)) {
        continue;
      }

      if (timeMode === 'arrive') {
        const limitArr = maxArrSec !== null ? maxArrSec : querySec;
        // Find the LATEST departure whose arrival <= limitArr (and after 00:00 today unless yesterday cross-midnight).
        let bestDep = null;
        for (let i = deps.length - 1; i >= 0; i--) {
          const depTodaySec = deps[i] + fromOffset + ctx.offsetSec;
          const arrTodaySec = deps[i] + toOffset + ctx.offsetSec;
          if (arrTodaySec <= limitArr && arrTodaySec >= 0) {
            bestDep = { depSec: depTodaySec, arrSec: arrTodaySec };
            break;
          }
        }
        if (bestDep) {
          results.push({
            feed: feedKey,
            mode,
            lineId,
            lineName: lineNames.get(lineId) || lineId,
            lineColor: lineColors.get(lineId) || '#2563eb',
            fromIdx: fromStIdx,
            toIdx: toStIdx,
            fromName: data.stations[fromStIdx][1],
            toName: data.stations[toStIdx][1],
            depSec: bestDep.depSec,
            arrSec: bestDep.arrSec,
            durationSec: rideDuration,
            stopsCount: toPos - entry.pos,
            isPreviousServiceDay: ctx.offsetSec < 0,
          });
        }
      } else {
        const lowerDep = minDepSec !== null ? minDepSec : querySec;
        // Find the FIRST departure >= lowerDep.
        for (let i = 0; i < deps.length; i++) {
          const depTodaySec = deps[i] + fromOffset + ctx.offsetSec;
          const arrTodaySec = deps[i] + toOffset + ctx.offsetSec;
          if (depTodaySec >= lowerDep) {
            results.push({
              feed: feedKey,
              mode,
              lineId,
              lineName: lineNames.get(lineId) || lineId,
              lineColor: lineColors.get(lineId) || '#2563eb',
              fromIdx: fromStIdx,
              toIdx: toStIdx,
              fromName: data.stations[fromStIdx][1],
              toName: data.stations[toStIdx][1],
              depSec: depTodaySec,
              arrSec: arrTodaySec,
              durationSec: rideDuration,
              stopsCount: toPos - entry.pos,
              isPreviousServiceDay: ctx.offsetSec < 0,
            });
            break;
          }
        }
      }
    }
  }

  return results;
}

/**
 * Computes earliest scheduled departure across active services today/tomorrow
 * (used when no departures remain today so we can show "first train at <time>").
 */
function findEarliestDepartureForPair(feedIndices, fromStations, toStations, dayContexts) {
  let earliestSec = Infinity;
  let earliestInfo = null;
  // Look up tomorrow's first train so weekday vs. Sunday start times are accurate.
  const ctx = dayContexts.tomorrow;

  for (const fromSt of fromStations) {
    const fIdx = feedIndices[fromSt.feed];
    if (!fIdx) continue;
    for (const toSt of toStations) {
      if (toSt.feed !== fromSt.feed || toSt.idx === fromSt.idx) continue;
      for (const entry of fIdx.patternsAtStation[fromSt.idx]) {
        const pattern = fIdx.data.patterns[entry.pIdx];
        const [, serviceId, stops, offsets, deps] = pattern;
        const toPos = stops.indexOf(toSt.idx, entry.pos + 1);
        if (toPos === -1 || deps.length === 0) continue;

        const service = fIdx.data.services[serviceId];
        if (!isServiceActiveOnDate(service, ctx.dateStr, ctx.dayIndex)) continue;
        const depSec = deps[0] + offsets[entry.pos];
        if (depSec >= 0 && depSec < earliestSec) {
          earliestSec = depSec;
          earliestInfo = {
            depSec,
            stationName: fromSt.name,
            isTomorrow: true,
          };
        }
      }
    }
  }
  return earliestInfo;
}

/**
 * Plans direct and 1-transfer scheduled itineraries across CMRL Metro & Suburban/MRTS.
 *
 * @param {object} transitData - { cmrl, suburban }
 * @param {object} params
 * @param {{lat:number, lon:number}} params.fromCoords
 * @param {{lat:number, lon:number}} params.toCoords
 * @param {'all'|'metro'} params.modeFilter
 * @param {'now'|'depart'|'arrive'} params.timeMode
 * @param {number|null} params.targetTimeMinutes - minutes since midnight (0..1439) for depart/arrive
 * @param {Date} [params.now]
 */
export function planTransitRoutes(
  transitData,
  {
    fromCoords,
    toCoords,
    modeFilter = 'all',
    timeMode = 'now',
    targetTimeMinutes = null,
    now = new Date(),
  }
) {
  const { cmrl, suburban } = transitData;
  const parts = getChennaiDateParts(now);
  const querySec =
    (timeMode === 'depart' || timeMode === 'arrive') && Number.isFinite(targetTimeMinutes)
      ? Math.max(0, Math.min(86399, Math.round(targetTimeMinutes * 60)))
      : parts.secondsSinceMidnight;
  const dayContexts = getActiveDayContexts(parts.dateStr, parts.dayIndex);

  const cmrlValid = isFeedValidOnDate(cmrl?.meta, parts.dateStr);
  const suburbanValid = isFeedValidOnDate(suburban?.meta, parts.dateStr);

  const outdatedFeeds = [];
  if (!cmrlValid) outdatedFeeds.push('CMRL Metro');
  if (modeFilter !== 'metro' && !suburbanValid) outdatedFeeds.push('Suburban Rail / MRTS');

  const activeFeedIndices = {};
  if (cmrlValid) {
    activeFeedIndices.cmrl = buildFeedIndex(cmrl, 'cmrl', 'metro');
  }
  if (modeFilter !== 'metro' && suburbanValid) {
    activeFeedIndices.suburban = buildFeedIndex(suburban, 'suburban', 'rail');
  }

  // If all requested feeds are outside their calendar window, suppress times honestly.
  if (Object.keys(activeFeedIndices).length === 0) {
    return {
      status: 'outdated',
      itineraries: [],
      outdatedFeeds,
      querySec,
      dateStr: parts.dateStr,
      firstTrain: null,
    };
  }

  const allowedMode = modeFilter === 'metro' ? 'metro' : 'all';
  const candidateData = {
    cmrl: activeFeedIndices.cmrl ? cmrl : null,
    suburban: activeFeedIndices.suburban ? suburban : null,
  };

  const fromCandidates = findNearestStations(candidateData, fromCoords.lat, fromCoords.lon, {
    maxDistanceMeters: APP_CONFIG.transit.plannerMaxWalkMeters,
    limit: APP_CONFIG.transit.maxCandidateStations,
    mode: allowedMode,
  });
  const toCandidates = findNearestStations(candidateData, toCoords.lat, toCoords.lon, {
    maxDistanceMeters: APP_CONFIG.transit.plannerMaxWalkMeters,
    limit: APP_CONFIG.transit.maxCandidateStations,
    mode: allowedMode,
  });

  if (fromCandidates.length === 0 || toCandidates.length === 0) {
    return {
      status: 'no_nearby_station',
      itineraries: [],
      outdatedFeeds,
      querySec,
      dateStr: parts.dateStr,
      firstTrain: null,
    };
  }

  const rawItineraries = [];

  const WALK_SPEED_MPS = 1.2; // ~4.3 km/h conservative straight-line estimate
  const walkSec = (meters) => (meters > 50 ? Math.round(meters / WALK_SPEED_MPS) : 0);

  // 1) Direct options (same feed).
  for (const fromSt of fromCandidates) {
    const fIdx = activeFeedIndices[fromSt.feed];
    if (!fIdx) continue;
    const minDep = timeMode === 'arrive' ? null : querySec + walkSec(fromSt.distanceMeters);
    for (const toSt of toCandidates) {
      if (toSt.feed !== fromSt.feed || toSt.idx === fromSt.idx) continue;
      const maxArr = timeMode === 'arrive' ? querySec - walkSec(toSt.distanceMeters) : null;
      const legs = findDirectLegs(fIdx, fromSt.idx, toSt.idx, {
        dayContexts,
        timeMode,
        querySec,
        minDepSec: minDep,
        maxArrSec: maxArr,
      });
      for (const leg of legs) {
        const fareINR =
          leg.feed === 'cmrl' ? getCmrlFareINR(cmrl, fromSt.idx, toSt.idx) : null;
        rawItineraries.push({
          id: `d:${leg.feed}:${leg.lineId}:${fromSt.code}:${toSt.code}:${leg.depSec}`,
          transfers: 0,
          originWalkMeters: fromSt.distanceMeters,
          destWalkMeters: toSt.distanceMeters,
          legs: [leg],
          transferWalkMeters: 0,
          depSec: leg.depSec,
          arrSec: leg.arrSec,
          durationSec: leg.arrSec - leg.depSec,
          fareINR,
          fareType: fareINR !== null ? 'cmrl_standard' : 'unavailable',
          hasPreviousDayTrip: leg.isPreviousServiceDay,
        });
      }
    }
  }

  // 2) Precompute valid transfer pairs across active feeds (same station or <= maxTransferWalkMeters).
  const maxXferM = APP_CONFIG.transit.maxTransferWalkMeters;
  const minXferSec = APP_CONFIG.transit.minTransferSeconds;
  const transferLinks = [];
  const allStationList = [];
  for (const [feedKey, fIdx] of Object.entries(activeFeedIndices)) {
    fIdx.data.stations.forEach(([code, name, lat, lon], idx) => {
      allStationList.push({ feed: feedKey, idx, code, name, lat, lon });
    });
  }
  for (const fromSt of fromCandidates) {
    const f1 = activeFeedIndices[fromSt.feed];
    if (!f1) continue;
    const reachable1 = new Map();
    for (const entry of f1.patternsAtStation[fromSt.idx]) {
      const stops = f1.data.patterns[entry.pIdx][2];
      for (let i = entry.pos + 1; i < stops.length; i++) {
        reachable1.set(stops[i], true);
      }
    }

    for (const xferAIdx of reachable1.keys()) {
      const stA = f1.data.stations[xferAIdx];
      // Find matching xferB in any active feed within maxXferM.
      for (const stB of allStationList) {
        const dist = haversineMeters(stA[2], stA[3], stB.lat, stB.lon);
        if (dist > maxXferM) continue;
        // Skip identical station same-feed unless transferring between lines.
        const isSameStation = stB.feed === fromSt.feed && stB.idx === xferAIdx;
        transferLinks.push({
          fromSt,
          xferAIdx,
          xferAName: stA[1],
          xferB: stB,
          transferWalkMeters: Math.round(dist),
          isSameStation,
        });
      }
    }
  }

  // Evaluate 1-transfer itineraries (capped to keep searches instant on mobile).
  for (const link of transferLinks) {
    const { fromSt, xferAIdx, xferB, transferWalkMeters } = link;
    const f1 = activeFeedIndices[fromSt.feed];
    const f2 = activeFeedIndices[xferB.feed];
    if (!f1 || !f2) continue;

    for (const toSt of toCandidates) {
      if (toSt.feed !== xferB.feed || toSt.idx === xferB.idx) continue;
      if (fromSt.feed === toSt.feed && fromSt.idx === toSt.idx) continue;
      if (fromSt.feed === xferB.feed && fromSt.idx === xferB.idx) continue;
      if (toSt.feed === fromSt.feed && toSt.idx === xferAIdx) continue;

      if (timeMode === 'arrive') {
        const leg2MaxArr = querySec - walkSec(toSt.distanceMeters);
        const leg2List = findDirectLegs(f2, xferB.idx, toSt.idx, {
          dayContexts,
          timeMode: 'arrive',
          querySec: leg2MaxArr,
          maxArrSec: leg2MaxArr,
        });
        for (const leg2 of leg2List) {
          const maxLeg1Arr = leg2.depSec - Math.max(minXferSec, walkSec(transferWalkMeters));
          const leg1List = findDirectLegs(f1, fromSt.idx, xferAIdx, {
            dayContexts,
            timeMode: 'arrive',
            querySec: maxLeg1Arr,
            maxArrSec: maxLeg1Arr,
          });
          for (const leg1 of leg1List) {
            if (leg1.feed === leg2.feed && leg1.lineId === leg2.lineId) continue;
            const pureCmrl = leg1.feed === 'cmrl' && leg2.feed === 'cmrl';
            const fareINR = pureCmrl ? getCmrlFareINR(cmrl, fromSt.idx, toSt.idx) : null;
            rawItineraries.push({
              id: `t:${leg1.feed}:${leg1.lineId}:${leg2.feed}:${leg2.lineId}:${fromSt.code}:${xferB.code}:${toSt.code}:${leg1.depSec}`,
              transfers: 1,
              originWalkMeters: fromSt.distanceMeters,
              destWalkMeters: toSt.distanceMeters,
              transferWalkMeters,
              legs: [leg1, leg2],
              depSec: leg1.depSec,
              arrSec: leg2.arrSec,
              durationSec: leg2.arrSec - leg1.depSec,
              fareINR,
              fareType: fareINR !== null ? 'cmrl_standard' : 'unavailable',
              hasPreviousDayTrip: leg1.isPreviousServiceDay || leg2.isPreviousServiceDay,
            });
          }
        }
      } else {
        const minLeg1Dep = querySec + walkSec(fromSt.distanceMeters);
        const leg1List = findDirectLegs(f1, fromSt.idx, xferAIdx, {
          dayContexts,
          timeMode: 'depart',
          querySec: minLeg1Dep,
          minDepSec: minLeg1Dep,
        });
        // Pick fastest leg1 arrivals to pair with leg2.
        leg1List.sort((a, b) => a.arrSec - b.arrSec);
        for (const leg1 of leg1List.slice(0, 2)) {
          const minLeg2Dep = leg1.arrSec + Math.max(minXferSec, walkSec(transferWalkMeters));
          const leg2List = findDirectLegs(f2, xferB.idx, toSt.idx, {
            dayContexts,
            timeMode: 'depart',
            querySec: minLeg2Dep,
            minDepSec: minLeg2Dep,
          });
          for (const leg2 of leg2List) {
            if (leg1.feed === leg2.feed && leg1.lineId === leg2.lineId) continue;
            const pureCmrl = leg1.feed === 'cmrl' && leg2.feed === 'cmrl';
            const fareINR = pureCmrl ? getCmrlFareINR(cmrl, fromSt.idx, toSt.idx) : null;
            rawItineraries.push({
              id: `t:${leg1.feed}:${leg1.lineId}:${leg2.feed}:${leg2.lineId}:${fromSt.code}:${xferB.code}:${toSt.code}:${leg1.depSec}`,
              transfers: 1,
              originWalkMeters: fromSt.distanceMeters,
              destWalkMeters: toSt.distanceMeters,
              transferWalkMeters,
              legs: [leg1, leg2],
              depSec: leg1.depSec,
              arrSec: leg2.arrSec,
              durationSec: leg2.arrSec - leg1.depSec,
              fareINR,
              fareType: fareINR !== null ? 'cmrl_standard' : 'unavailable',
              hasPreviousDayTrip: leg1.isPreviousServiceDay || leg2.isPreviousServiceDay,
            });
          }
        }
      }
    }
  }

  // Sort & filter dominated 1-transfer itineraries (e.g., Green->Blue on the same
  // corridor when a direct Blue trip between the exact same stations is at least as good).
  const directBestByPair = new Map();
  for (const it of rawItineraries) {
    if (it.transfers !== 0) continue;
    const key = `${it.legs[0].feed}:${it.legs[0].fromIdx}->${it.legs[0].toIdx}`;
    const prev = directBestByPair.get(key);
    if (!prev) {
      directBestByPair.set(key, it);
    } else if (timeMode === 'arrive' ? it.depSec > prev.depSec : it.arrSec < prev.arrSec) {
      directBestByPair.set(key, it);
    }
  }

  const pruned = rawItineraries.filter((it) => {
    if (it.transfers === 0) return true;
    const first = it.legs[0];
    const last = it.legs[it.legs.length - 1];
    if (first.feed === last.feed) {
      const direct = directBestByPair.get(`${first.feed}:${first.fromIdx}->${last.toIdx}`);
      if (direct) {
        if (timeMode === 'arrive' ? direct.depSec >= it.depSec : direct.arrSec <= it.arrSec) {
          return false;
        }
      }
    }
    return true;
  });

  const doorLeaveSec = (it) => it.depSec - Math.round(it.originWalkMeters / WALK_SPEED_MPS);
  const doorArriveSec = (it) => it.arrSec + Math.round(it.destWalkMeters / WALK_SPEED_MPS);

  if (timeMode === 'arrive') {
    // Latest door-to-door departure that still arrives before target time; fewest transfers on tie.
    pruned.sort((a, b) => {
      const diff = doorLeaveSec(b) - doorLeaveSec(a);
      if (diff !== 0) return diff;
      if (a.transfers !== b.transfers) return a.transfers - b.transfers;
      return b.depSec - a.depSec;
    });
  } else {
    // Earliest door-to-door arrival first; fewest transfers and shorter walk on tie.
    pruned.sort((a, b) => {
      const diff = doorArriveSec(a) - doorArriveSec(b);
      if (diff !== 0) return diff;
      if (a.transfers !== b.transfers) return a.transfers - b.transfers;
      return a.originWalkMeters + a.destWalkMeters - (b.originWalkMeters + b.destWalkMeters);
    });
  }

  const unique = [];
  const seenSig = new Set();
  for (const it of pruned) {
    const legSig = it.legs.map((l) => `${l.feed}:${l.lineId}:${l.fromIdx}->${l.toIdx}`).join('|');
    if (seenSig.has(legSig)) continue;
    seenSig.add(legSig);
    unique.push(it);
    if (unique.length >= APP_CONFIG.transit.maxItineraries) break;
  }

  if (unique.length === 0) {
    const firstTrain = findEarliestDepartureForPair(
      activeFeedIndices,
      fromCandidates,
      toCandidates,
      dayContexts
    );
    return {
      status: firstTrain ? 'no_more_today' : 'no_route',
      itineraries: [],
      outdatedFeeds,
      querySec,
      dateStr: parts.dateStr,
      firstTrain,
    };
  }

  return {
    status: 'ok',
    itineraries: unique,
    outdatedFeeds,
    querySec,
    dateStr: parts.dateStr,
    firstTrain: null,
  };
}
