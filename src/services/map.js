import { APP_CONFIG } from '../config/app.js';
import { t } from '../i18n/strings.js';

function hasWebGLSupport() {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) {
      return false;
    }
    const loseExt = gl.getExtension('WEBGL_lose_context');
    if (loseExt) {
      loseExt.loseContext();
    }
    return true;
  } catch {
    return false;
  }
}

function createMarkerElement(kind, placeName) {
  const el = document.createElement('div');
  el.className = `map-marker map-marker--${kind}`;
  el.setAttribute('role', 'img');
  const labelKey = kind === 'from' ? 'planner.markerFromLabel' : 'planner.markerToLabel';
  el.setAttribute('aria-label', t(labelKey, { name: placeName }));
  el.title = t(labelKey, { name: placeName });

  const dot = document.createElement('span');
  dot.className = 'map-marker__dot';
  dot.setAttribute('aria-hidden', 'true');
  el.appendChild(dot);

  return el;
}

export async function createRouteMap(containerEl, { onReady, onError } = {}) {
  if (!containerEl) {
    return null;
  }

  if (!hasWebGLSupport()) {
    onError?.('WEBGL_UNSUPPORTED');
    return null;
  }

  let maplibregl;
  try {
    const [module, workerUrlModule] = await Promise.all([
      import('maplibre-gl'),
      import('maplibre-gl/dist/maplibre-gl-worker.mjs?url'),
      import('maplibre-gl/dist/maplibre-gl.css'),
    ]);
    maplibregl = module;
    if (typeof maplibregl.setWorkerUrl === 'function' && workerUrlModule?.default) {
      maplibregl.setWorkerUrl(workerUrlModule.default);
    }
  } catch {
    onError?.('LOAD_FAILED');
    return null;
  }

  const { Map: MapLibreMap, Marker, NavigationControl, LngLatBounds } = maplibregl;
  let map;
  let hasLoaded = false;
  let errorReported = false;

  const reportErrorOnce = (code) => {
    if (errorReported) {
      return;
    }
    errorReported = true;
    onError?.(code);
  };

  try {
    map = new MapLibreMap({
      container: containerEl,
      style: APP_CONFIG.map.styleUrl,
      // MapLibre expects [longitude, latitude].
      center: [APP_CONFIG.city.center.lon, APP_CONFIG.city.center.lat],
      zoom: APP_CONFIG.city.defaultZoom,
      cooperativeGestures: APP_CONFIG.map.cooperativeGestures,
      attributionControl: true,
    });
  } catch {
    reportErrorOnce('WEBGL_UNSUPPORTED');
    return null;
  }

  map.addControl(new NavigationControl({ showCompass: false }), 'top-right');

  map.on('load', () => {
    hasLoaded = true;
    map.resize();
    onReady?.();
  });

  map.on('error', () => {
    if (!hasLoaded) {
      reportErrorOnce('LOAD_FAILED');
    }
  });

  window.requestAnimationFrame(() => {
    map.resize();
  });

  const markers = {
    from: null,
    to: null,
  };
  let transitMarkers = [];
  const places = {
    from: null,
    to: null,
  };

  function createStationMarkerElement(station) {
    const el = document.createElement('div');
    el.className = 'map-marker map-marker--station';
    if (station.color) {
      el.style.background = station.color;
    }
    el.setAttribute('role', 'img');
    const label = t('planner.markerStationLabel', { name: station.name });
    el.setAttribute('aria-label', label);
    el.title = station.name;
    return el;
  }

  function clearTransitMarkers() {
    for (const m of transitMarkers) {
      m.remove();
    }
    transitMarkers = [];
  }

  function setTransitMarkers(stations = []) {
    clearTransitMarkers();
    for (const st of stations) {
      if (!Number.isFinite(st.lat) || !Number.isFinite(st.lon)) continue;
      const m = new Marker({
        element: createStationMarkerElement(st),
        anchor: 'center',
      })
        .setLngLat([st.lon, st.lat])
        .addTo(map);
      transitMarkers.push(m);
    }
  }

  function fitMarkers() {
    const active = [places.from, places.to].filter(Boolean);
    if (active.length === 1) {
      map.flyTo({
        center: [active[0].lon, active[0].lat],
        zoom: APP_CONFIG.map.singleMarkerZoom,
        essential: true,
      });
    } else if (active.length === 2) {
      const bounds = new LngLatBounds();
      active.forEach((place) => bounds.extend([place.lon, place.lat]));
      map.fitBounds(bounds, {
        padding: APP_CONFIG.map.fitBoundsPadding,
        maxZoom: APP_CONFIG.map.singleMarkerZoom,
        duration: 500,
      });
    }
  }

  function setMarker(kind, place) {
    if (kind !== 'from' && kind !== 'to') {
      return;
    }

    if (markers[kind]) {
      markers[kind].remove();
      markers[kind] = null;
    }
    places[kind] = place || null;

    if (place) {
      const el = createMarkerElement(kind, place.name);
      markers[kind] = new Marker({ element: el, anchor: 'center' })
        .setLngLat([place.lon, place.lat])
        .addTo(map);
    }

    fitMarkers();
  }

  function setBothMarkers(fromPlace, toPlace) {
    if (markers.from) {
      markers.from.remove();
      markers.from = null;
    }
    if (markers.to) {
      markers.to.remove();
      markers.to = null;
    }
    places.from = fromPlace || null;
    places.to = toPlace || null;

    if (fromPlace) {
      markers.from = new Marker({
        element: createMarkerElement('from', fromPlace.name),
        anchor: 'center',
      })
        .setLngLat([fromPlace.lon, fromPlace.lat])
        .addTo(map);
    }
    if (toPlace) {
      markers.to = new Marker({
        element: createMarkerElement('to', toPlace.name),
        anchor: 'center',
      })
        .setLngLat([toPlace.lon, toPlace.lat])
        .addTo(map);
    }

    fitMarkers();
  }

  function resize() {
    map.resize();
  }

  function destroy() {
    if (markers.from) markers.from.remove();
    if (markers.to) markers.to.remove();
    clearTransitMarkers();
    map.remove();
  }

  return { setMarker, setBothMarkers, setTransitMarkers, clearTransitMarkers, fitMarkers, resize, destroy };
}
