import * as maplibregl from '/vendor/maplibre-gl.mjs';

maplibregl.setWorkerUrl('/vendor/maplibre-gl-worker.mjs');

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

const DEM_SOURCE = {
  type: 'raster-dem',
  tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
  tileSize: 256,
  maxzoom: 14,
  encoding: 'terrarium',
  attribution: 'Terrain: AWS Open Data / Mapzen'
};

const SATELLITE_STYLE = {
  version: 8,
  sources: {
    'esri-sat': {
      type: 'raster',
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      maxzoom: 19,
      attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics'
    },
    'aws-dem': DEM_SOURCE
  },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#04070f' } },
    { id: 'satellite', type: 'raster', source: 'esri-sat', minzoom: 0, maxzoom: 22 }
  ]
};

const STYLE_URLS = {
  satellite: SATELLITE_STYLE,
  dark: 'https://tiles.openfreemap.org/styles/dark',
  buildings: 'https://tiles.openfreemap.org/styles/liberty'
};

const LOCATIONS = {
  world: { center: [78.96, 20.59], zoom: 1.85, pitch: 18, bearing: 0 },
  india: { center: [82.5, 22.8], zoom: 4.4, pitch: 35, bearing: 0 },
  patna: { center: [85.1376, 25.5941], zoom: 12.2, pitch: 58, bearing: -14 },
  gaya: { center: [85.0002, 24.7955], zoom: 12.4, pitch: 60, bearing: 18 },
  himalayas: { center: [86.925, 27.9881], zoom: 11.4, pitch: 70, bearing: -25 }
};

// Application State (strictly real backend / real API data — no fake simulation!)
const state = {
  setupRequired: false,
  user: null,
  aircraft: [],
  selectedAircraftId: null,
  missions: [],
  incidents: [],
  fleet: [],
  maintenance: [],
  comms: [],
  draftWaypoints: [],
  mapTool: 'inspect', // 'inspect' | 'waypoint' | 'incident'
  currentStyle: 'satellite',
  projection: 'globe',
  exaggeration: 1.5,
  weather: null,
  gpsWatchId: null,
  gpsWs: null
};

const aircraftMarkers = new Map();
const incidentMarkers = new Map();
let draftMarkers = [];
let clientWs = null;

// Helpers
let toastTimer = null;
function toast(msg, isErr = false) {
  const el = $('#toast');
  el.textContent = msg;
  el.style.borderColor = isErr ? '#ef4444' : '#19e3ff';
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3400);
}

function haversineKm(a, b) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

async function api(url, opts = {}) {
  const resp = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts
  });
  let data = {};
  try { data = await resp.json(); } catch {}
  if (!resp.ok) {
    const err = new Error(data.error || `HTTP ${resp.status}`);
    err.status = resp.status;
    throw err;
  }
  return data;
}

// ----------------------------------------------------------------------------
// Initialize MapLibre GL JS 3D World Globe + Real DEM Terrain
// ----------------------------------------------------------------------------
const map = new maplibregl.Map({
  container: 'map',
  style: SATELLITE_STYLE,
  center: LOCATIONS.patna.center,
  zoom: LOCATIONS.patna.zoom,
  pitch: LOCATIONS.patna.pitch,
  bearing: LOCATIONS.patna.bearing,
  maxPitch: 85,
  antialias: true
});

map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');

function apply3DAndOverlays() {
  try {
    map.setProjection({ type: state.projection });
  } catch {}

  if (!map.getSource('aws-dem')) {
    map.addSource('aws-dem', DEM_SOURCE);
  }
  if (state.exaggeration > 0) {
    map.setTerrain({ source: 'aws-dem', exaggeration: state.exaggeration });
  } else {
    map.setTerrain(null);
  }

  try {
    map.setSky({
      'sky-color': '#060c1f',
      'sky-horizon-blend': 0.45,
      'horizon-color': '#183861',
      'horizon-fog-blend': 0.6,
      'fog-color': '#081226',
      'fog-ground-blend': 0.55
    });
  } catch {}

  // Ensure crisp 3D building extrusions when on OpenFreeMap Liberty style
  if (state.currentStyle === 'buildings' && map.getSource('openmaptiles') && !map.getLayer('skyhelp-3d-buildings')) {
    try {
      map.addLayer({
        id: 'skyhelp-3d-buildings',
        source: 'openmaptiles',
        'source-layer': 'building',
        type: 'fill-extrusion',
        minzoom: 13,
        paint: {
          'fill-extrusion-color': '#1d2d4a',
          'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 12],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
          'fill-extrusion-opacity': 0.85
        }
      });
    } catch {}
  }

  // Mission draft GeoJSON path
  if (!map.getSource('draft-path')) {
    map.addSource('draft-path', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] }
    });
    map.addLayer({
      id: 'draft-path-line',
      type: 'line',
      source: 'draft-path',
      paint: {
        'line-color': '#19e3ff',
        'line-width': 2.5,
        'line-dasharray': [2, 1.5]
      }
    });
  }

  renderDraftMissionOverlays();
  syncAircraftMarkers();
  syncIncidentMarkers();
}

map.on('style.load', apply3DAndOverlays);

map.on('mousemove', (e) => {
  $('#cursor-coords').textContent = `${e.lngLat.lat.toFixed(5)}° N, ${e.lngLat.lng.toFixed(5)}° E`;
});

function updateCamReadout() {
  $('#cam-readout').textContent = `Z ${map.getZoom().toFixed(1)} · PITCH ${Math.round(map.getPitch())}° · HDG ${Math.round(((map.getBearing() % 360) + 360) % 360)}°`;
}
map.on('move', updateCamReadout);
map.on('load', () => {
  updateCamReadout();
  fetchWeatherAtCenter();
});

map.on('click', (e) => {
  if (state.mapTool === 'waypoint') {
    const alt = Math.max(5, Math.min(400, Number($('#mission-alt').value || 60)));
    state.draftWaypoints.push({ lat: e.lngLat.lat, lon: e.lngLat.lng, alt_m: alt, action: 'WAYPOINT' });
    renderDraftMissionOverlays();
    renderDraftWaypointsList();
    return;
  }
  if (state.mapTool === 'incident') {
    $('#inc-lat').value = e.lngLat.lat.toFixed(6);
    $('#inc-lon').value = e.lngLat.lng.toFixed(6);
    openRightTab('rtab-incidents');
    setMapTool('inspect');
    toast('Coordinates filled from 3D map.');
  }
});

// Map Controls
$$('[data-style]').forEach((b) => b.addEventListener('click', () => {
  state.currentStyle = b.dataset.style;
  $$('[data-style]').forEach((x) => x.classList.toggle('is-active', x === b));
  map.setStyle(STYLE_URLS[state.currentStyle]);
}));

$('#proj-globe').addEventListener('click', () => {
  state.projection = 'globe';
  $('#proj-globe').classList.add('is-active');
  $('#proj-mercator').classList.remove('is-active');
  map.setProjection({ type: 'globe' });
});

$('#proj-mercator').addEventListener('click', () => {
  state.projection = 'mercator';
  $('#proj-mercator').classList.add('is-active');
  $('#proj-globe').classList.remove('is-active');
  map.setProjection({ type: 'mercator' });
});

$$('[data-exag]').forEach((b) => b.addEventListener('click', () => {
  state.exaggeration = Number(b.dataset.exag);
  $$('[data-exag]').forEach((x) => x.classList.toggle('is-active', x === b));
  if (state.exaggeration > 0 && map.getSource('aws-dem')) {
    map.setTerrain({ source: 'aws-dem', exaggeration: state.exaggeration });
  } else {
    map.setTerrain(null);
  }
}));

$$('[data-fly]').forEach((b) => b.addEventListener('click', () => {
  const loc = LOCATIONS[b.dataset.fly];
  if (!loc) return;
  if (b.dataset.fly === 'world' && state.projection !== 'globe') {
    $('#proj-globe').click();
  }
  map.flyTo({ ...loc, duration: 1600, essential: true });
  setTimeout(fetchWeatherAtCenter, 1700);
}));

function setMapTool(tool) {
  state.mapTool = tool;
  $('#mission-tool-toggle').classList.toggle('is-active', tool === 'waypoint');
  $('#mission-tool-toggle').textContent = tool === 'waypoint' ? 'Click Map: ON' : 'Click Map: Off';
  $('#incident-tool-toggle').classList.toggle('is-active', tool === 'incident');
  $('#incident-tool-toggle').textContent = tool === 'incident' ? 'Picking...' : 'Pick on Map';
  $('#map-mode-banner').textContent = `MODE: ${tool.toUpperCase()}`;
  map.getCanvas().style.cursor = tool === 'inspect' ? '' : 'crosshair';
}

$('#mission-tool-toggle').addEventListener('click', () => setMapTool(state.mapTool === 'waypoint' ? 'inspect' : 'waypoint'));
$('#incident-tool-toggle').addEventListener('click', () => setMapTool(state.mapTool === 'incident' ? 'inspect' : 'incident'));

// ----------------------------------------------------------------------------
// Real-World Geocoding Search (Nominatim Proxy)
// ----------------------------------------------------------------------------
$('#search-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = $('#search-input').value.trim();
  if (!q) return;

  // Support direct "lat, lon" paste
  const coordMatch = q.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (coordMatch) {
    const lat = Number(coordMatch[1]), lon = Number(coordMatch[2]);
    map.flyTo({ center: [lon, lat], zoom: 13.5, pitch: 58, duration: 1400 });
    $('#search-results').hidden = true;
    setTimeout(fetchWeatherAtCenter, 1500);
    return;
  }

  try {
    const { results } = await api(`/api/geocode?q=${encodeURIComponent(q)}`);
    const box = $('#search-results');
    if (!results.length) {
      box.innerHTML = `<div class="search-item">No matching locations found.</div>`;
    } else {
      box.innerHTML = results.map((r, i) => `<button type="button" class="search-item" data-geo-idx="${i}">${r.display_name}</button>`).join('');
      $$('[data-geo-idx]', box).forEach((btn) => btn.addEventListener('click', () => {
        const r = results[Number(btn.dataset.geoIdx)];
        box.hidden = true;
        map.flyTo({ center: [r.lon, r.lat], zoom: 12.8, pitch: 58, duration: 1500 });
        setTimeout(fetchWeatherAtCenter, 1600);
      }));
    }
    box.hidden = false;
  } catch (err) {
    toast(`Search error: ${err.message}`, true);
  }
});

document.addEventListener('click', (e) => {
  if (!$('#search-form').contains(e.target)) $('#search-results').hidden = true;
});

// ----------------------------------------------------------------------------
// Real Live Weather (Open-Meteo Proxy)
// ----------------------------------------------------------------------------
async function fetchWeatherAtCenter() {
  const c = map.getCenter();
  try {
    const wx = await api(`/api/weather?lat=${c.lat.toFixed(4)}&lon=${c.lng.toFixed(4)}`);
    state.weather = wx;
    const gusts = Number(wx.wind_gusts_ms ?? wx.wind_speed_ms ?? 0);
    const rain = Number(wx.precipitation_mm ?? 0);
    let rating = 'VFR NOMINAL', cls = 'is-ok';
    if (gusts >= 14 || rain >= 2) { rating = 'NO-GO'; cls = 'is-nogo'; }
    else if (gusts >= 9 || rain > 0.1) { rating = 'CAUTION'; cls = 'is-warn'; }

    $('#wx-mini-text').textContent = `${wx.temperature_c}°C · ${wx.wind_speed_ms} m/s · ${rating.split(' ')[0]}`;
    const badge = $('#wx-rating');
    badge.textContent = rating;
    badge.className = `wx-badge ${cls}`;
    $('#wx-summary').textContent = `Live reading near ${c.lat.toFixed(3)}°, ${c.lng.toFixed(3)}° (${wx.observed_at || 'now'}).`;
    $('#wx-grid').innerHTML = [
      ['TEMP', `${wx.temperature_c} °C`],
      ['WIND', `${wx.wind_speed_ms} m/s`],
      ['GUSTS', `${gusts} m/s`],
      ['DIRECTION', `${wx.wind_dir_deg}°`],
      ['HUMIDITY', `${wx.humidity_pct}%`],
      ['CLOUD', `${wx.cloud_cover_pct}%`],
      ['PRECIP', `${rain} mm`],
      ['PRESSURE', `${wx.pressure_hpa} hPa`]
    ].map(([k, v]) => `<div class="wx-cell"><span>${k}</span><strong>${v}</strong></div>`).join('');
  } catch (err) {
    $('#wx-mini-text').textContent = 'WX UNAVAIL';
    $('#wx-summary').textContent = `Weather error: ${err.message}`;
  }
}

$('#wx-refresh-btn').addEventListener('click', fetchWeatherAtCenter);

// ----------------------------------------------------------------------------
// Tabs
// ----------------------------------------------------------------------------
function openLeftTab(id) {
  $$('[data-ltab]').forEach((t) => {
    const on = t.id === id;
    t.classList.toggle('is-active', on);
    t.setAttribute('aria-selected', String(on));
    $(`#${t.dataset.ltab}`).hidden = !on;
  });
}
function openRightTab(id) {
  $$('[data-rtab]').forEach((t) => {
    const on = t.id === id;
    t.classList.toggle('is-active', on);
    t.setAttribute('aria-selected', String(on));
    $(`#${t.dataset.rtab}`).hidden = !on;
    if (on && id === 'rtab-audit') loadAuditLogs();
    if (on && id === 'rtab-admin') loadAdminData();
  });
}
$$('[data-ltab]').forEach((t) => t.addEventListener('click', () => openLeftTab(t.id)));
$$('[data-rtab]').forEach((t) => t.addEventListener('click', () => openRightTab(t.id)));

// ----------------------------------------------------------------------------
// Auth & One-Time Initial Admin Setup
// ----------------------------------------------------------------------------
function updateAuthUI() {
  const btn = $('#auth-open-btn');
  const out = $('#logout-btn');
  if (state.user) {
    btn.textContent = `${state.user.name} (${state.user.role.toUpperCase()})`;
    btn.classList.add('is-signed');
    out.hidden = false;
  } else if (state.setupRequired) {
    btn.textContent = 'Setup Admin';
    btn.classList.remove('is-signed');
    out.hidden = true;
  } else {
    btn.textContent = 'Sign In';
    btn.classList.remove('is-signed');
    out.hidden = true;
  }
  loadAdminData();
}

function openAuthModal() {
  const isSetup = state.setupRequired;
  $('#auth-kicker').textContent = isSetup ? 'FIRST-TIME BOOTSTRAP' : 'AUTHENTICATION';
  $('#auth-title').textContent = isSetup ? 'Create Initial Admin Account' : 'Sign In to SKYHELP GCS';
  $('#auth-desc').textContent = isSetup
    ? 'No accounts exist yet. Create your protected Admin account (stored with salted scrypt hash in SQLite).'
    : 'Enter your authorised account credentials. All commands and edits are verified server-side.';
  $('#auth-name-wrap').hidden = !isSetup;
  $('#auth-name').required = isSetup;
  $('#auth-pass-label').textContent = isSetup ? 'Password (min 10 characters)' : 'Password';
  $('#auth-password').minLength = isSetup ? 10 : 1;
  $('#auth-submit').textContent = isSetup ? 'Create Admin' : 'Sign In';
  $('#auth-error').hidden = true;
  $('#auth-modal').hidden = false;
  (isSetup ? $('#auth-name') : $('#auth-email')).focus();
}

$('#auth-open-btn').addEventListener('click', () => {
  if (state.user) { openRightTab('rtab-admin'); return; }
  openAuthModal();
});
$('#auth-close').addEventListener('click', () => { $('#auth-modal').hidden = true; });
$('#auth-cancel').addEventListener('click', () => { $('#auth-modal').hidden = true; });

$('#auth-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = $('#auth-error');
  errEl.hidden = true;
  try {
    const endpoint = state.setupRequired ? '/api/auth/setup' : '/api/auth/login';
    const body = {
      email: $('#auth-email').value.trim(),
      password: $('#auth-password').value,
      ...(state.setupRequired ? { name: $('#auth-name').value.trim() } : {})
    };
    const res = await api(endpoint, { method: 'POST', body: JSON.stringify(body) });
    state.user = res.user;
    state.setupRequired = false;
    $('#auth-password').value = '';
    $('#auth-modal').hidden = true;
    updateAuthUI();
    loadAuditLogs();
    toast(`Signed in as ${res.user.name} (${res.user.role}).`);
  } catch (err) {
    errEl.textContent = err.message;
    errEl.hidden = false;
  }
});

$('#logout-btn').addEventListener('click', async () => {
  await api('/api/auth/logout', { method: 'POST' });
  state.user = null;
  stopGpsSharing();
  updateAuthUI();
  toast('Signed out.');
});

// ----------------------------------------------------------------------------
// Live Aircraft Rendering & Real WebSocket Telemetry
// ----------------------------------------------------------------------------
function renderAircraftList() {
  const list = state.aircraft;
  $('#fleet-count').textContent = `${list.length} online`;
  $('#uplink-text').textContent = `${list.length} AIRCRAFT ONLINE`;
  $('#uplink-pill').classList.toggle('is-online', list.length > 0);

  if (!list.length) {
    $('#aircraft-list').innerHTML = `
      <div class="empty-state">
        <strong>Awaiting real telemetry uplink</strong>
        No aircraft are connected. Stream real hardware via <code>bridge/mavlink_bridge.py</code> using an Admin-issued token, or click <strong>Share GPS</strong> in the top bar to track your own live device GPS on the 3D globe.
      </div>`;
    $('#selected-ac-label').textContent = 'None selected';
    return;
  }

  $('#aircraft-list').innerHTML = list.map((a) => `
    <button type="button" class="card ${a.id === state.selectedAircraftId ? 'is-selected' : ''}" data-pick-ac="${a.id}" style="width:100%;text-align:left;">
      <div class="card-head">
        <span class="mono">${a.id}</span>
        <span class="badge ${a.armed ? 'badge-warn' : 'badge-ok'}">${a.mode}</span>
      </div>
      <div class="mono muted">${a.lat.toFixed(5)}, ${a.lon.toFixed(5)} · ${Math.round(a.alt_agl || a.alt_msl || 0)}m</div>
      <div class="mono muted">${a.speed_ms.toFixed(1)} m/s · ${a.battery_pct == null ? 'Batt N/A' : `${Math.round(a.battery_pct)}%`}${a.lock ? ` · Lock: ${a.lock.name}` : ''}</div>
    </button>`).join('');

  $$('[data-pick-ac]').forEach((b) => b.addEventListener('click', () => {
    state.selectedAircraftId = b.dataset.pickAc;
    const ac = state.aircraft.find((x) => x.id === state.selectedAircraftId);
    if (ac) map.flyTo({ center: [ac.lon, ac.lat], zoom: Math.max(map.getZoom(), 14), pitch: 60, duration: 900 });
    renderAircraftList();
  }));
  $('#selected-ac-label').textContent = state.selectedAircraftId || list[0].id;
}

function syncAircraftMarkers() {
  const seen = new Set();
  state.aircraft.forEach((a) => {
    seen.add(a.id);
    if (!aircraftMarkers.has(a.id)) {
      const el = document.createElement('div');
      el.className = 'ac-marker';
      el.innerHTML = `<div class="ac-marker-tag">${a.id}</div><svg width="20" height="20" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="5" fill="#19e3ff" stroke="#031326" stroke-width="2"/><circle cx="12" cy="12" r="9" stroke="#19e3ff" stroke-width="1.5" stroke-dasharray="3 2"/></svg>`;
      el.addEventListener('click', () => { state.selectedAircraftId = a.id; renderAircraftList(); });
      aircraftMarkers.set(a.id, new maplibregl.Marker({ element: el }).setLngLat([a.lon, a.lat]).addTo(map));
    } else {
      aircraftMarkers.get(a.id).setLngLat([a.lon, a.lat]);
    }
  });
  for (const [id, marker] of aircraftMarkers.entries()) {
    if (!seen.has(id)) { marker.remove(); aircraftMarkers.delete(id); }
  }
}

// Commands
$('#cmd-lock').addEventListener('click', async () => {
  const id = state.selectedAircraftId;
  if (!id) return toast('Select a connected aircraft first.', true);
  try {
    await api(`/api/aircraft/${encodeURIComponent(id)}/lock`, { method: 'POST' });
    toast(`Control lock acquired for ${id}.`);
  } catch (err) { toast(err.message, true); if (err.status === 401) openAuthModal(); }
});

$('#cmd-unlock').addEventListener('click', async () => {
  const id = state.selectedAircraftId;
  if (!id) return;
  try {
    await api(`/api/aircraft/${encodeURIComponent(id)}/lock`, { method: 'DELETE' });
    toast(`Control lock released for ${id}.`);
  } catch (err) { toast(err.message, true); }
});

$$('[data-cmd]').forEach((b) => b.addEventListener('click', async () => {
  const id = state.selectedAircraftId;
  if (!id) return toast('No live aircraft connected or selected.', true);
  try {
    await api(`/api/aircraft/${encodeURIComponent(id)}/command`, {
      method: 'POST',
      body: JSON.stringify({ command: b.dataset.cmd })
    });
    toast(`Command ${b.dataset.cmd} sent to ${id}.`);
  } catch (err) {
    toast(err.message, true);
    if (err.status === 401) openAuthModal();
  }
}));

// Real Device GPS Sharing (browser geolocation -> /ws/telemetry)
function stopGpsSharing() {
  if (state.gpsWatchId != null) navigator.geolocation.clearWatch(state.gpsWatchId);
  state.gpsWatchId = null;
  if (state.gpsWs) { state.gpsWs.close(); state.gpsWs = null; }
  $('#gps-share-btn').textContent = 'Share GPS';
  $('#gps-share-btn').classList.remove('btn-primary');
}

$('#gps-share-btn').addEventListener('click', () => {
  if (state.gpsWatchId != null) { stopGpsSharing(); return toast('Stopped sharing device GPS.'); }
  if (!state.user || !['admin', 'operator'].includes(state.user.role)) {
    toast('Sign in as Operator or Admin to stream real GPS.', true);
    return openAuthModal();
  }
  if (!navigator.geolocation) return toast('Geolocation unavailable in this browser.', true);
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const ws = new WebSocket(`${proto}://${location.host}/ws/telemetry`);
  state.gpsWs = ws;
  ws.onopen = () => {
    $('#gps-share-btn').textContent = 'Stop GPS';
    $('#gps-share-btn').classList.add('btn-primary');
    state.gpsWatchId = navigator.geolocation.watchPosition(
      (pos) => {
        const c = pos.coords;
        if (ws.readyState === 1) {
          ws.send(JSON.stringify({
            type: 'TELEMETRY',
            aircraftId: `FIELD-${state.user.id}`,
            lat: c.latitude,
            lon: c.longitude,
            alt_msl: c.altitude || 0,
            alt_agl: 0,
            heading: c.heading || 0,
            speed_ms: c.speed || 0,
            mode: 'GPS_TRACK'
          }));
        }
        map.flyTo({ center: [c.longitude, c.latitude], zoom: Math.max(map.getZoom(), 14), duration: 800 });
      },
      (err) => { toast(`GPS error: ${err.message}`, true); stopGpsSharing(); },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 }
    );
  };
  ws.onerror = () => { toast('Telemetry WebSocket failed to connect.', true); stopGpsSharing(); };
});

// ----------------------------------------------------------------------------
// Mission Planner (Real SQLite Persistence + QGC Export)
// ----------------------------------------------------------------------------
function renderDraftMissionOverlays() {
  draftMarkers.forEach((m) => m.remove());
  draftMarkers = [];
  state.draftWaypoints.forEach((wp, i) => {
    const el = document.createElement('div');
    el.className = 'wp-marker';
    el.textContent = String(i + 1);
    draftMarkers.push(new maplibregl.Marker({ element: el }).setLngLat([wp.lon, wp.lat]).addTo(map));
  });
  const src = map.getSource('draft-path');
  if (src) {
    src.setData({
      type: 'FeatureCollection',
      features: state.draftWaypoints.length > 1
        ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: state.draftWaypoints.map((w) => [w.lon, w.lat]) } }]
        : []
    });
  }
}

function renderDraftWaypointsList() {
  let km = 0;
  for (let i = 1; i < state.draftWaypoints.length; i++) {
    km += haversineKm(state.draftWaypoints[i - 1], state.draftWaypoints[i]);
  }
  const spd = Math.max(1, Number($('#mission-speed').value || 10));
  $('#m-wp-count').textContent = String(state.draftWaypoints.length);
  $('#m-dist-km').textContent = `${km.toFixed(2)} km`;
  $('#m-eta-min').textContent = `${((km * 1000) / spd / 60).toFixed(1)} min`;

  $('#draft-wp-list').innerHTML = state.draftWaypoints.map((w, i) => `
    <li class="wp-row">
      <span>WP${i + 1} · ${w.lat.toFixed(5)}, ${w.lon.toFixed(5)} (${w.alt_m}m)</span>
      <button type="button" data-rm-wp="${i}" aria-label="Remove waypoint">&times;</button>
    </li>`).join('');
  $$('[data-rm-wp]').forEach((b) => b.addEventListener('click', () => {
    state.draftWaypoints.splice(Number(b.dataset.rmWp), 1);
    renderDraftMissionOverlays();
    renderDraftWaypointsList();
  }));
}

$('#mission-speed').addEventListener('input', renderDraftWaypointsList);
$('#mission-clear-btn').addEventListener('click', () => {
  state.draftWaypoints = [];
  renderDraftMissionOverlays();
  renderDraftWaypointsList();
});

$('#mission-save-btn').addEventListener('click', async () => {
  const name = $('#mission-name').value.trim();
  if (!name || !state.draftWaypoints.length) return toast('Enter a name and place at least 1 waypoint on the map.', true);
  try {
    const res = await api('/api/missions', {
      method: 'POST',
      body: JSON.stringify({
        name,
        default_alt_m: Number($('#mission-alt').value || 60),
        cruise_speed_ms: Number($('#mission-speed').value || 10),
        waypoints: state.draftWaypoints
      })
    });
    if (!state.missions.some((x) => x.id === res.mission.id)) {
      state.missions.unshift(res.mission);
    }
    $('#mission-name').value = '';
    renderSavedMissions();
    toast(`Mission "${name}" saved to SQLite.`);
  } catch (err) { toast(err.message, true); if (err.status === 401) openAuthModal(); }
});

function renderSavedMissions() {
  $('#saved-missions-count').textContent = String(state.missions.length);
  if (!state.missions.length) {
    $('#saved-missions-list').innerHTML = `<div class="muted">No saved missions yet.</div>`;
    return;
  }
  $('#saved-missions-list').innerHTML = state.missions.map((m) => {
    const wps = JSON.parse(m.waypoints_json || '[]');
    return `
      <div class="card">
        <div class="card-head">
          <span>${m.name}</span>
          <span class="badge badge-info">${wps.length} WP</span>
        </div>
        <div class="mono muted">${m.default_alt_m}m AGL · ${m.cruise_speed_ms} m/s</div>
        <div class="btn-row-3">
          <a class="btn btn-outline btn-xs" href="/api/missions/${m.id}/export?format=qgc">.waypoints</a>
          <a class="btn btn-outline btn-xs" href="/api/missions/${m.id}/export?format=plan">.plan</a>
          <a class="btn btn-outline btn-xs" href="/api/missions/${m.id}/export?format=geojson">GeoJSON</a>
        </div>
      </div>`;
  }).join('');
}

// ----------------------------------------------------------------------------
// Field Incidents
// ----------------------------------------------------------------------------
function syncIncidentMarkers() {
  const seen = new Set();
  state.incidents.forEach((inc) => {
    if (inc.status === 'dismissed' || inc.status === 'resolved') return;
    seen.add(inc.id);
    if (!incidentMarkers.has(inc.id)) {
      const el = document.createElement('div');
      el.className = `inc-marker ${inc.status === 'verified' ? 'is-verified' : ''}`;
      el.title = `${inc.title} (${inc.severity})`;
      incidentMarkers.set(inc.id, new maplibregl.Marker({ element: el }).setLngLat([inc.lon, inc.lat]).addTo(map));
    } else {
      incidentMarkers.get(inc.id).getElement().className = `inc-marker ${inc.status === 'verified' ? 'is-verified' : ''}`;
    }
  });
  for (const [id, m] of incidentMarkers.entries()) {
    if (!seen.has(id)) { m.remove(); incidentMarkers.delete(id); }
  }
}

function renderIncidents() {
  if (!state.incidents.length) {
    $('#incidents-list').innerHTML = `<div class="muted">No incidents logged. Use "Pick on Map" and submit above to record a verified field location.</div>`;
    syncIncidentMarkers();
    return;
  }
  $('#incidents-list').innerHTML = state.incidents.map((inc) => {
    const cls = inc.status === 'verified' ? 'badge-ok' : inc.severity === 'critical' || inc.severity === 'high' ? 'badge-crit' : 'badge-warn';
    return `
      <div class="card">
        <div class="card-head">
          <span>${inc.title}</span>
          <span class="badge ${cls}">${inc.status}</span>
        </div>
        <div class="mono muted">${inc.category.toUpperCase()} · ${Number(inc.lat).toFixed(4)}, ${Number(inc.lon).toFixed(4)}</div>
        <div class="btn-row-3">
          <button type="button" class="btn btn-outline btn-xs" data-fly-inc="${inc.id}">Focus</button>
          <button type="button" class="btn btn-outline btn-xs" data-patch-inc="${inc.id}:verified">Verify</button>
          <button type="button" class="btn btn-outline btn-xs" data-patch-inc="${inc.id}:resolved">Resolve</button>
        </div>
      </div>`;
  }).join('');

  $$('[data-fly-inc]').forEach((b) => b.addEventListener('click', () => {
    const inc = state.incidents.find((x) => x.id === Number(b.dataset.flyInc));
    if (inc) map.flyTo({ center: [inc.lon, inc.lat], zoom: 14.2, pitch: 60, duration: 1100 });
  }));
  $$('[data-patch-inc]').forEach((b) => b.addEventListener('click', async () => {
    const [id, status] = b.dataset.patchInc.split(':');
    try {
      const res = await api(`/api/incidents/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      state.incidents = state.incidents.map((x) => (x.id === res.incident.id ? res.incident : x));
      renderIncidents();
    } catch (err) { toast(err.message, true); if (err.status === 401) openAuthModal(); }
  }));
  syncIncidentMarkers();
}

$('#incident-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const res = await api('/api/incidents', {
      method: 'POST',
      body: JSON.stringify({
        title: $('#inc-title').value.trim(),
        category: $('#inc-category').value,
        severity: $('#inc-severity').value,
        lat: Number($('#inc-lat').value),
        lon: Number($('#inc-lon').value)
      })
    });
    if (!state.incidents.some((x) => x.id === res.incident.id)) {
      state.incidents.unshift(res.incident);
    }
    $('#inc-title').value = '';
    renderIncidents();
    toast('Incident recorded in database.');
  } catch (err) { toast(err.message, true); if (err.status === 401) openAuthModal(); }
});

// ----------------------------------------------------------------------------
// AI Operations Copilot
// ----------------------------------------------------------------------------
function appendAi(role, text) {
  const div = document.createElement('div');
  div.className = `ai-msg ${role === 'user' ? 'ai-msg-user' : 'ai-msg-bot'}`;
  div.textContent = text;
  $('#ai-thread').appendChild(div);
  $('#ai-thread').scrollTop = $('#ai-thread').scrollHeight;
}

async function askAi(prompt) {
  appendAi('user', prompt);
  try {
    const res = await api('/api/ai/command', {
      method: 'POST',
      body: JSON.stringify({ prompt, weather: state.weather })
    });
    $('#ai-provider-label').textContent = res.provider;
    appendAi('bot', res.reply + (res.note ? `\n\n(${res.note})` : ''));
  } catch (err) {
    appendAi('bot', err.status === 401 ? 'Sign in required to query Operations Copilot.' : `Error: ${err.message}`);
    if (err.status === 401) openAuthModal();
  }
}

$('#ai-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = $('#ai-input').value.trim();
  if (!q) return;
  $('#ai-input').value = '';
  askAi(q);
});
$$('[data-ai-q]').forEach((c) => c.addEventListener('click', () => askAi(c.dataset.aiQ)));

// ----------------------------------------------------------------------------
// Audit Log & Admin Console
// ----------------------------------------------------------------------------
async function loadAuditLogs() {
  if (!state.user || !['admin', 'operator'].includes(state.user.role)) {
    $('#audit-list').innerHTML = `<div class="muted">Sign in as Operator or Admin to view audit logs.</div>`;
    return;
  }
  try {
    const { logs } = await api('/api/audit');
    $('#audit-list').innerHTML = logs.map((l) => `
      <div class="audit-row">
        <strong>${l.action}</strong> · ${l.actor} (${l.actor_role})<br/>
        <span class="muted">${l.ts.slice(11, 19)} UTC ${l.target ? `· ${l.target}` : ''}</span>
      </div>`).join('');
  } catch {}
}
$('#audit-refresh-btn').addEventListener('click', loadAuditLogs);

async function loadAdminData() {
  const isAdm = state.user && state.user.role === 'admin';
  $('#admin-status-tag').textContent = isAdm ? 'AUTHENTICATED' : 'ADMIN ONLY';
  $('#admin-user-form').hidden = !isAdm;
  $('#admin-token-form').hidden = !isAdm;

  if (!isAdm) {
    $('#admin-users-list').innerHTML = `<div class="muted">Admin sign-in required.</div>`;
    $('#admin-tokens-list').innerHTML = '';
    return;
  }
  try {
    const [{ users }, { tokens }] = await Promise.all([api('/api/admin/users'), api('/api/admin/device-tokens')]);
    $('#admin-users-list').innerHTML = users.map((u) => `
      <div class="card">
        <div class="card-head">
          <span>${u.name}</span>
          <span class="badge badge-info">${u.role}</span>
        </div>
        <div class="mono muted">${u.email}</div>
        ${u.id !== state.user.id ? `<button type="button" class="btn btn-outline btn-xs" data-del-user="${u.id}">Remove</button>` : ''}
      </div>`).join('');
    $$('[data-del-user]').forEach((b) => b.addEventListener('click', async () => {
      await api(`/api/admin/users/${b.dataset.delUser}`, { method: 'DELETE' });
      loadAdminData();
    }));

    $('#admin-tokens-list').innerHTML = tokens.map((t) => `
      <div class="card">
        <div class="card-head">
          <span class="mono">${t.aircraft_id}</span>
          <span class="badge ${t.active ? 'badge-ok' : 'badge-crit'}">${t.active ? 'ACTIVE' : 'REVOKED'}</span>
        </div>
        <div class="mono muted">${t.label} · ${t.token_prefix}</div>
        ${t.active ? `<button type="button" class="btn btn-outline btn-xs" data-revoke-tok="${t.id}">Revoke</button>` : ''}
      </div>`).join('');
    $$('[data-revoke-tok]').forEach((b) => b.addEventListener('click', async () => {
      await api(`/api/admin/device-tokens/${b.dataset.revokeTok}`, { method: 'DELETE' });
      loadAdminData();
    }));
  } catch {}
}

$('#admin-user-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify({
        name: $('#au-name').value.trim(),
        email: $('#au-email').value.trim(),
        password: $('#au-pass').value,
        role: $('#au-role').value
      })
    });
    e.target.reset();
    loadAdminData();
    toast('Account created.');
  } catch (err) { toast(err.message, true); }
});

$('#admin-token-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const res = await api('/api/admin/device-tokens', {
      method: 'POST',
      body: JSON.stringify({ aircraft_id: $('#dt-ac-id').value.trim(), label: $('#dt-label').value.trim() })
    });
    $('#token-reveal').textContent = `Copy token now (shown once): ${res.token}`;
    $('#token-reveal').hidden = false;
    e.target.reset();
    loadAdminData();
  } catch (err) { toast(err.message, true); }
});

// ----------------------------------------------------------------------------
// Live Client WebSocket & Boot
// ----------------------------------------------------------------------------
function connectClientWs() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  clientWs = new WebSocket(`${proto}://${location.host}/ws/client`);
  clientWs.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === 'INIT') {
      state.aircraft = msg.payload.aircraft || [];
      if (!state.selectedAircraftId && state.aircraft[0]) state.selectedAircraftId = state.aircraft[0].id;
      renderAircraftList();
      syncAircraftMarkers();
    } else if (msg.type === 'AIRCRAFT_UPDATE') {
      const idx = state.aircraft.findIndex((a) => a.id === msg.payload.id);
      if (idx === -1) state.aircraft.push(msg.payload); else state.aircraft[idx] = msg.payload;
      if (!state.selectedAircraftId) state.selectedAircraftId = msg.payload.id;
      renderAircraftList();
      syncAircraftMarkers();
    } else if (msg.type === 'AIRCRAFT_OFFLINE') {
      state.aircraft = state.aircraft.filter((a) => a.id !== msg.payload.aircraftId);
      renderAircraftList();
      syncAircraftMarkers();
    } else if (msg.type === 'LOCK_UPDATE') {
      const ac = state.aircraft.find((a) => a.id === msg.payload.aircraftId);
      if (ac) { ac.lock = msg.payload.lock; renderAircraftList(); }
    } else if (msg.type === 'INCIDENT_UPDATE') {
      const inc = msg.payload.incident;
      const idx = state.incidents.findIndex((x) => x.id === inc.id);
      if (idx === -1) state.incidents.unshift(inc); else state.incidents[idx] = inc;
      renderIncidents();
    } else if (msg.type === 'FLEET_UPDATE') {
      const item = msg.payload.item;
      if (!state.fleet.some((x) => x.id === item.id)) state.fleet.push(item);
      if (!$('#fleet-hub-modal').hidden) renderFleetHub();
    } else if (msg.type === 'COMMS_MESSAGE') {
      const m = msg.payload.message;
      if (!state.comms.some((x) => x.id === m.id)) state.comms.push(m);
      renderComms();
    }
  };
  clientWs.onclose = () => setTimeout(connectClientWs, 3000);
}

// ----------------------------------------------------------------------------
// Team Communication Centre (Real-Time SQLite Comms)
// ----------------------------------------------------------------------------
function renderComms() {
  const el = $('#comms-thread');
  if (!state.comms.length) {
    el.innerHTML = `<div class="muted">No team messages yet. Sign in to coordinate with operators and admins.</div>`;
    return;
  }
  el.innerHTML = state.comms.map((m) => `
    <div class="comms-msg">
      <div class="comms-msg-head">
        <span><strong>${m.sender_name}</strong> · ${m.sender_role}</span>
        <span class="mono muted">${(m.created_at || '').slice(11, 16)}</span>
      </div>
      <div>${m.message}</div>
    </div>`).join('');
  el.scrollTop = el.scrollHeight;
}

$('#comms-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const message = $('#comms-input').value.trim();
  if (!message) return;
  try {
    const res = await api('/api/comms', { method: 'POST', body: JSON.stringify({ message, channel: 'ops' }) });
    $('#comms-input').value = '';
    if (!state.comms.some((x) => x.id === res.message.id)) state.comms.push(res.message);
    renderComms();
  } catch (err) {
    toast(err.message, true);
    if (err.status === 401) openAuthModal();
  }
});

// ----------------------------------------------------------------------------
// Fleet Hub 3x3 Dashboard (Inspired by dronefleetmanagement.com — Real DB Data)
// ----------------------------------------------------------------------------
async function renderFleetHub() {
  const online = state.aircraft.length;
  const totalReg = state.fleet.length;
  const inMaint = state.fleet.filter((f) => f.status === 'maintenance').length;
  const dueSoon = state.maintenance.filter((m) => m.status === 'due_soon').length;
  const totalHours = state.fleet.reduce((acc, f) => acc + Number(f.flight_hours || 0), 0);
  const resolved = state.incidents.filter((i) => i.status === 'resolved' || i.status === 'verified').length;

  $('#hub-kpis').innerHTML = `
    <div class="kpi-tile"><strong>${totalReg}</strong><span>Registered Drones</span><div class="gauge-bar"><i style="width:${Math.min(100, totalReg * 10)}%"></i></div></div>
    <div class="kpi-tile"><strong>${online}</strong><span>Live Online</span><div class="gauge-bar"><i style="width:${totalReg ? Math.round((online / totalReg) * 100) : 0}%"></i></div></div>
    <div class="kpi-tile"><strong>${inMaint}</strong><span>In Maintenance</span><div class="gauge-bar"><i class="is-warn" style="width:${totalReg ? Math.round((inMaint / totalReg) * 100) : 0}%"></i></div></div>
    <div class="kpi-tile"><strong>${dueSoon}</strong><span>Due Soon Tasks</span><div class="gauge-bar"><i class="${dueSoon > 0 ? 'is-low' : ''}" style="width:${Math.min(100, dueSoon * 25)}%"></i></div></div>
  `;

  $('#hub-missions').innerHTML = state.missions.length
    ? state.missions.slice(0, 6).map((m) => {
        const wps = JSON.parse(m.waypoints_json || '[]');
        return `<div class="hub-row"><span>${m.name}</span><span class="badge badge-info">${wps.length} WP</span></div>`;
      }).join('')
    : `<div class="muted">No saved missions yet.</div>`;

  // Alert Centre (B+C policy: continuous monitoring + human verification)
  const alertRows = [];
  if (state.weather && Number(state.weather.wind_gusts_ms || state.weather.wind_speed_ms || 0) >= 9) {
    alertRows.push(`<div class="hub-row"><span>High Wind Gusts (${state.weather.wind_gusts_ms || state.weather.wind_speed_ms} m/s)</span><span class="badge badge-warn">WX</span></div>`);
  }
  state.aircraft.filter((a) => a.battery_pct != null && a.battery_pct <= 25).forEach((a) => {
    alertRows.push(`<div class="hub-row"><span>Low Battery · ${a.id}</span><span class="badge badge-crit">${Math.round(a.battery_pct)}%</span></div>`);
  });
  state.incidents.filter((i) => i.status === 'open' || i.status === 'dispatched').slice(0, 5).forEach((i) => {
    alertRows.push(`<div class="hub-row"><span>${i.title}</span><span class="badge badge-warn">${i.severity}</span></div>`);
  });
  dueSoon && alertRows.push(`<div class="hub-row"><span>${dueSoon} maintenance task(s) due soon</span><span class="badge badge-warn">MAINT</span></div>`);
  $('#hub-alerts').innerHTML = alertRows.length ? alertRows.join('') : `<div class="muted">All monitored thresholds nominal. No active alerts.</div>`;

  $('#hub-maintenance').innerHTML = state.maintenance.length
    ? state.maintenance.slice(0, 8).map((m) => `
        <div class="hub-row">
          <span><strong>${m.aircraft_id}</strong> · ${m.task}</span>
          <button type="button" class="badge ${m.status === 'completed' ? 'badge-ok' : m.status === 'due_soon' ? 'badge-crit' : 'badge-info'}" data-toggle-maint="${m.id}" style="border:none;">${m.status.replace('_', ' ')}</button>
        </div>`).join('')
    : `<div class="muted">No maintenance items logged yet.</div>`;

  $$('[data-toggle-maint]').forEach((b) => b.addEventListener('click', async () => {
    try {
      const res = await api(`/api/maintenance/${b.dataset.toggleMaint}`, { method: 'PATCH', body: JSON.stringify({ status: 'completed' }) });
      state.maintenance = state.maintenance.map((x) => (x.id === res.item.id ? res.item : x));
      renderFleetHub();
    } catch (err) { toast(err.message, true); if (err.status === 401) openAuthModal(); }
  }));

  $('#hub-metrics').innerHTML = `
    <div class="hub-row"><span>Logged Flight Hours</span><strong>${totalHours.toFixed(1)} hrs</strong></div>
    <div class="hub-row"><span>Saved Missions</span><strong>${state.missions.length}</strong></div>
    <div class="hub-row"><span>Verified / Resolved</span><strong>${resolved} / ${state.incidents.length}</strong></div>
    <div class="hub-row"><span>Open Incidents</span><strong>${state.incidents.filter((i) => i.status === 'open').length}</strong></div>
  `;

  $('#hub-registry').innerHTML = state.fleet.length
    ? state.fleet.map((f) => `
        <div class="hub-row">
          <span><strong class="mono">${f.aircraft_id}</strong> · ${f.model}${f.uin ? ` (${f.uin})` : ''} · ${Number(f.flight_hours || 0).toFixed(1)}h</span>
          <span class="badge ${f.status === 'active' ? 'badge-ok' : f.status === 'maintenance' ? 'badge-warn' : 'badge-info'}">${f.status}</span>
        </div>`).join('')
    : `<div class="muted">No aircraft registered in inventory yet. Add your real drones below.</div>`;

  // Load real audit/command logs if authorised
  if (state.user && ['admin', 'operator'].includes(state.user.role)) {
    try {
      const { logs } = await api('/api/audit?limit=12');
      $('#hub-flight-logs').innerHTML = logs.map((l) => `<div class="hub-row"><span>${l.action}${l.target ? ` · ${l.target}` : ''}</span><span class="muted">${l.ts.slice(11, 16)}</span></div>`).join('');
    } catch {}
  } else {
    $('#hub-flight-logs').innerHTML = `<div class="muted">Sign in as Operator or Admin to inspect command logs.</div>`;
  }
}

$('#open-fleet-hub-btn').addEventListener('click', () => {
  $('#fleet-hub-modal').hidden = false;
  renderFleetHub();
});
$('#fleet-hub-close').addEventListener('click', () => { $('#fleet-hub-modal').hidden = true; });
$('#fleet-hub-modal').addEventListener('click', (e) => { if (e.target === $('#fleet-hub-modal')) $('#fleet-hub-modal').hidden = true; });

$('#maint-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const res = await api('/api/maintenance', {
      method: 'POST',
      body: JSON.stringify({
        aircraft_id: $('#maint-ac').value.trim(),
        task: $('#maint-task').value.trim(),
        status: $('#maint-status').value
      })
    });
    state.maintenance.unshift(res.item);
    e.target.reset();
    renderFleetHub();
    toast('Maintenance item added.');
  } catch (err) { toast(err.message, true); if (err.status === 401) openAuthModal(); }
});

$('#fleet-reg-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const res = await api('/api/fleet', {
      method: 'POST',
      body: JSON.stringify({
        aircraft_id: $('#reg-ac-id').value.trim(),
        model: $('#reg-model').value.trim(),
        uin: $('#reg-uin').value.trim(),
        status: $('#reg-status').value,
        flight_hours: Number($('#reg-hours').value || 0)
      })
    });
    if (!state.fleet.some((x) => x.id === res.item.id)) state.fleet.push(res.item);
    e.target.reset();
    renderFleetHub();
    toast('Aircraft registered.');
  } catch (err) { toast(err.message, true); if (err.status === 401) openAuthModal(); }
});

// ----------------------------------------------------------------------------
// Per-Drone Manual Inspector + Compass Radar + Real Open-Meteo Elevation Chart
// ----------------------------------------------------------------------------
function renderInspector() {
  const sel = $('#insp-ac-select');
  const ids = [...new Set([...state.aircraft.map((a) => a.id), ...state.fleet.map((f) => f.aircraft_id)])];
  if (!ids.length) {
    sel.innerHTML = `<option value="">No aircraft</option>`;
  } else {
    sel.innerHTML = ids.map((id) => `<option value="${id}" ${id === state.selectedAircraftId ? 'selected' : ''}>${id}</option>`).join('');
    if (!state.selectedAircraftId) state.selectedAircraftId = ids[0];
  }

  const live = state.aircraft.find((a) => a.id === sel.value);
  const alt = live ? Math.round(live.alt_agl || live.alt_msl || 0) : null;
  const spd = live ? live.speed_ms : null;
  const batt = live && live.battery_pct != null ? Math.round(live.battery_pct) : null;
  const sats = live && live.satellites != null ? live.satellites : null;
  const hdg = live ? Math.round(live.heading || 0) : 0;

  $('#insp-gauges').innerHTML = `
    <div class="gauge-tile"><span>Altitude</span><strong>${alt == null ? '—' : `${alt} m`}</strong><div class="gauge-bar"><i style="width:${alt == null ? 0 : Math.min(100, (alt / 150) * 100)}%"></i></div></div>
    <div class="gauge-tile"><span>Speed</span><strong>${spd == null ? '—' : `${spd.toFixed(1)} m/s`}</strong><div class="gauge-bar"><i style="width:${spd == null ? 0 : Math.min(100, (spd / 25) * 100)}%"></i></div></div>
    <div class="gauge-tile"><span>Battery</span><strong>${batt == null ? '—' : `${batt}%`}</strong><div class="gauge-bar"><i class="${batt != null && batt < 25 ? 'is-low' : batt != null && batt < 45 ? 'is-warn' : ''}" style="width:${batt == null ? 0 : batt}%"></i></div></div>
    <div class="gauge-tile"><span>Satellites</span><strong>${sats == null ? '—' : sats}</strong><div class="gauge-bar"><i style="width:${sats == null ? 0 : Math.min(100, (sats / 20) * 100)}%"></i></div></div>
  `;

  $('#insp-lock-status').textContent = live
    ? `Live link active (${live.source}) · Mode: ${live.mode} · Armed: ${live.armed ? 'YES' : 'NO'}${live.lock ? ` · Locked by ${live.lock.name}` : ''}`
    : 'No live hardware telemetry link for this aircraft. Commands still validate auth & log safely, returning 503 offline.';

  // SVG Compass & Wind Vector Radar
  const windDir = state.weather?.wind_dir_deg ?? 0;
  const hRad = ((hdg - 90) * Math.PI) / 180;
  const wRad = ((windDir - 90) * Math.PI) / 180;
  $('#insp-compass').innerHTML = `
    <circle cx="90" cy="90" r="76" fill="#040914" stroke="rgba(148,163,184,0.28)" stroke-width="1.5"/>
    <circle cx="90" cy="90" r="52" fill="none" stroke="rgba(148,163,184,0.14)" stroke-dasharray="3 3"/>
    <circle cx="90" cy="90" r="28" fill="none" stroke="rgba(148,163,184,0.14)"/>
    <line x1="90" y1="14" x2="90" y2="166" stroke="rgba(148,163,184,0.12)"/>
    <line x1="14" y1="90" x2="166" y2="90" stroke="rgba(148,163,184,0.12)"/>
    <text x="90" y="27" text-anchor="middle" fill="#a6b4ca" font-size="10">N</text>
    <text x="155" y="93" text-anchor="middle" fill="#6e7f9a" font-size="9">E</text>
    <text x="90" y="160" text-anchor="middle" fill="#6e7f9a" font-size="9">S</text>
    <text x="25" y="93" text-anchor="middle" fill="#6e7f9a" font-size="9">W</text>
    ${state.weather ? `<line x1="90" y1="90" x2="${90 + Math.cos(wRad) * 58}" y2="${90 + Math.sin(wRad) * 58}" stroke="#f59e0b" stroke-width="2.5" stroke-dasharray="4 3"/>` : ''}
    <line x1="90" y1="90" x2="${90 + Math.cos(hRad) * 62}" y2="${90 + Math.sin(hRad) * 62}" stroke="#19e3ff" stroke-width="3" stroke-linecap="round"/>
    <circle cx="90" cy="90" r="5" fill="#19e3ff"/>
  `;
}

async function fetchRealElevationProfile() {
  let pts = state.draftWaypoints.map((w) => [w.lat, w.lon]);
  if (pts.length < 2 && state.missions.length) {
    const wps = JSON.parse(state.missions[0].waypoints_json || '[]');
    pts = wps.map((w) => [w.lat, w.lon]);
  }
  if (pts.length < 2) {
    const c = map.getCenter();
    pts = [-0.04, -0.02, 0, 0.02, 0.04].map((d) => [c.lat, c.lng + d]);
  }
  try {
    const qs = pts.map(([la, lo]) => `${la.toFixed(5)},${lo.toFixed(5)}`).join('|');
    const res = await api(`/api/elevation?points=${encodeURIComponent(qs)}`);
    const elevs = res.points.map((p) => p.elevation_m);
    const minE = Math.min(...elevs);
    const maxE = Math.max(...elevs);
    const span = Math.max(10, maxE - minE);
    const W = 420, H = 170, padL = 42, padR = 16, padT = 18, padB = 26;
    const coords = elevs.map((e, i) => {
      const x = padL + (i / Math.max(1, elevs.length - 1)) * (W - padL - padR);
      const y = H - padB - ((e - minE) / span) * (H - padT - padB);
      return [x, y, e];
    });
    const linePts = coords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    const areaPts = `${padL},${H - padB} ${linePts} ${coords[coords.length - 1][0].toFixed(1)},${H - padB}`;

    $('#insp-elevation').innerHTML = `
      <defs>
        <linearGradient id="elevFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#19e3ff" stop-opacity="0.45"/>
          <stop offset="100%" stop-color="#10b981" stop-opacity="0.05"/>
        </linearGradient>
      </defs>
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="rgba(148,163,184,0.25)"/>
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="rgba(148,163,184,0.25)"/>
      <polygon points="${areaPts}" fill="url(#elevFill)"/>
      <polyline points="${linePts}" fill="none" stroke="#19e3ff" stroke-width="2.2"/>
      ${coords.map(([x, y, e], i) => `<circle cx="${x}" cy="${y}" r="3.5" fill="#10b981"/><text x="${x}" y="${H - 10}" text-anchor="middle" fill="#6e7f9a" font-size="9">P${i + 1}</text><text x="${x}" y="${Math.max(12, y - 7)}" text-anchor="middle" fill="#e6edf7" font-size="8.5">${Math.round(e)}m</text>`).join('')}
      <text x="6" y="${padT + 6}" fill="#a6b4ca" font-size="9">${Math.round(maxE)}m</text>
      <text x="6" y="${H - padB}" fill="#6e7f9a" font-size="9">${Math.round(minE)}m</text>
    `;
    $('#elev-caption').textContent = `Live Open-Meteo elevation across ${elevs.length} real points: Min ${Math.round(minE)}m MSL · Max ${Math.round(maxE)}m MSL.`;
  } catch (err) {
    $('#elev-caption').textContent = `Elevation fetch failed: ${err.message}`;
  }
}

$('#open-inspector-btn').addEventListener('click', () => {
  $('#inspector-modal').hidden = false;
  renderInspector();
  fetchRealElevationProfile();
});
$('#inspector-close').addEventListener('click', () => { $('#inspector-modal').hidden = true; });
$('#inspector-modal').addEventListener('click', (e) => { if (e.target === $('#inspector-modal')) $('#inspector-modal').hidden = true; });
$('#insp-ac-select').addEventListener('change', (e) => { state.selectedAircraftId = e.target.value; renderInspector(); });
$('#fetch-elev-btn').addEventListener('click', fetchRealElevationProfile);

async function sendInspectorCmd(command, params = {}) {
  const id = $('#insp-ac-select').value || state.selectedAircraftId;
  if (!id) return toast('Register or connect an aircraft first.', true);
  try {
    await api(`/api/aircraft/${encodeURIComponent(id)}/command`, { method: 'POST', body: JSON.stringify({ command, params }) });
    toast(`Command ${command} forwarded to ${id}.`);
  } catch (err) { toast(err.message, true); if (err.status === 401) openAuthModal(); }
}

$('#insp-lock-btn').addEventListener('click', async () => {
  const id = $('#insp-ac-select').value;
  if (!id) return toast('No aircraft selected.', true);
  try { await api(`/api/aircraft/${encodeURIComponent(id)}/lock`, { method: 'POST' }); toast(`Lock acquired for ${id}.`); renderInspector(); }
  catch (err) { toast(err.message, true); if (err.status === 401) openAuthModal(); }
});
$('#insp-unlock-btn').addEventListener('click', async () => {
  const id = $('#insp-ac-select').value;
  if (!id) return;
  try { await api(`/api/aircraft/${encodeURIComponent(id)}/lock`, { method: 'DELETE' }); toast(`Lock released for ${id}.`); renderInspector(); }
  catch (err) { toast(err.message, true); }
});
$$('[data-insp-cmd]').forEach((b) => b.addEventListener('click', () => sendInspectorCmd(b.dataset.inspCmd)));
$('#insp-takeoff-form').addEventListener('submit', (e) => {
  e.preventDefault();
  sendInspectorCmd('TAKEOFF', { alt_m: Number($('#insp-takeoff-alt').value || 20) });
});
$('#insp-goto-form').addEventListener('submit', (e) => {
  e.preventDefault();
  sendInspectorCmd('GOTO', { lat: Number($('#insp-goto-lat').value), lon: Number($('#insp-goto-lon').value) });
});

// ----------------------------------------------------------------------------
// Second Dedicated AI Chat + Audio Voice Assistant (Web Speech API)
// ----------------------------------------------------------------------------
const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;
let isListening = false;

function setVoiceState(label, mode = 'idle') {
  $('#voice-state-label').textContent = label;
  const wave = $('#voice-wave');
  wave.classList.remove('is-active', 'is-speaking');
  if (mode === 'listening') wave.classList.add('is-active');
  if (mode === 'speaking') wave.classList.add('is-speaking');
}

function appendVoiceMsg(role, text) {
  const div = document.createElement('div');
  div.className = `ai-msg ${role === 'user' ? 'ai-msg-user' : 'ai-msg-bot'}`;
  div.textContent = text;
  $('#voice-thread').appendChild(div);
  $('#voice-thread').scrollTop = $('#voice-thread').scrollHeight;
}

function speakText(text) {
  if (!$('#voice-autospeak').checked || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const utt = new SpeechSynthesisUtterance(text);
  utt.lang = $('#voice-lang-select').value;
  utt.rate = 1.0;
  utt.onstart = () => setVoiceState('SPEAKING · Audio output active', 'speaking');
  utt.onend = () => setVoiceState('IDLE · Tap mic or type below', 'idle');
  utt.onerror = () => setVoiceState('IDLE · Tap mic or type below', 'idle');
  window.speechSynthesis.speak(utt);
}

async function askVoiceAi(prompt) {
  const clean = String(prompt || '').trim();
  if (!clean) return;
  appendVoiceMsg('user', clean);
  setVoiceState('THINKING · Querying SKYHELP AI...', 'listening');
  try {
    const res = await api('/api/ai/assistant', {
      method: 'POST',
      body: JSON.stringify({
        prompt: clean,
        lang: $('#voice-lang-select').value,
        selectedAircraftId: state.selectedAircraftId,
        weather: state.weather
      })
    });
    appendVoiceMsg('bot', res.reply);
    speakText(res.reply);
    if (!$('#voice-autospeak').checked || !('speechSynthesis' in window)) {
      setVoiceState('IDLE · Reply ready', 'idle');
    }
  } catch (err) {
    const msg = err.status === 401 ? 'Please sign in first to use the Audio AI Voice Assistant.' : `Error: ${err.message}`;
    appendVoiceMsg('bot', msg);
    setVoiceState('IDLE · Error', 'idle');
    if (err.status === 401) openAuthModal();
  }
}

$('#open-voice-ai-btn').addEventListener('click', () => {
  const drawer = $('#voice-ai-drawer');
  drawer.hidden = !drawer.hidden;
  if (!SpeechRec) {
    $('#voice-compat-note').textContent = 'Voice mic input requires Chromium/Edge/Safari SpeechRecognition. Typing and spoken audio output still work if supported.';
  }
});
$('#voice-close-btn').addEventListener('click', () => { $('#voice-ai-drawer').hidden = true; });
$('#voice-stop-tts').addEventListener('click', () => {
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  setVoiceState('IDLE · Audio stopped', 'idle');
});

$('#voice-mic-btn').addEventListener('click', () => {
  if (!SpeechRec) {
    toast('SpeechRecognition not supported in this browser — type your question instead.', true);
    return;
  }
  if (isListening && recognition) {
    recognition.stop();
    return;
  }
  recognition = new SpeechRec();
  recognition.lang = $('#voice-lang-select').value;
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;
  recognition.onstart = () => {
    isListening = true;
    $('#voice-mic-btn').classList.add('is-listening');
    $('#voice-mic-label').textContent = 'Stop';
    setVoiceState(`LISTENING (${recognition.lang})...`, 'listening');
  };
  recognition.onresult = (e) => {
    const transcript = e.results?.[0]?.[0]?.transcript || '';
    if (transcript) askVoiceAi(transcript);
  };
  recognition.onerror = (e) => {
    setVoiceState(`Mic error: ${e.error}`, 'idle');
  };
  recognition.onend = () => {
    isListening = false;
    $('#voice-mic-btn').classList.remove('is-listening');
    $('#voice-mic-label').textContent = 'Speak';
  };
  recognition.start();
});

$('#voice-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = $('#voice-input').value.trim();
  if (!q) return;
  $('#voice-input').value = '';
  askVoiceAi(q);
});
$$('[data-voice-q]').forEach((c) => c.addEventListener('click', () => askVoiceAi(c.dataset.voiceQ)));

async function boot() {
  try {
    const [auth, st] = await Promise.all([api('/api/auth/status'), api('/api/state')]);
    state.setupRequired = auth.setupRequired;
    state.user = auth.user;
    state.aircraft = st.aircraft || [];
    state.missions = st.missions || [];
    state.incidents = st.incidents || [];
    state.fleet = st.fleet || [];
    state.maintenance = st.maintenance || [];
    state.comms = st.comms || [];
    $('#ai-provider-label').textContent = st.aiProvider || 'local-ops';
    updateAuthUI();
    renderAircraftList();
    renderSavedMissions();
    renderIncidents();
    renderComms();
    connectClientWs();
  } catch (err) {
    toast(`Backend offline: ${err.message}`, true);
  }
  appendAi('bot', 'SKYHELP Operations Copilot online. Ask for weather Go/No-Go, open incidents, saved mission distances, or DGCA compliance checklist.');
  appendVoiceMsg('bot', 'Audio AI Voice Assistant ready (English / Hinglish). Tap Speak or ask below. Critical flight commands always require manual UI confirmation.');
}

boot();
