/* ============================================================================
   SKYHELP AI · 3D GCS — Autonomous Fleet Engine, WebGL 3D Holographic Twin,
   Strict SHA-256 Prototype Auth + RBAC, and Local AI Commander Orchestrator
   ============================================================================ */

(() => {
  'use strict';

  const WORLD_W = 1000;
  const WORLD_H = 640;
  const GEOFENCE = { x: 45, y: 45, w: 910, h: 550 };
  const HOME_BASE = { x: 500, y: 330 };

  const SECTORS = {
    patna: {
      name: 'Patna Sector', seed: 1.4, ridgeBoost: 1.05,
      baseLat: 25.5941, baseLon: 85.1376, wind: '4.2 m/s NE',
      riverPts: [[0, 290], [180, 250], [360, 310], [540, 290], [740, 355], [1000, 325]],
      villages: [
        { x: 245, y: 415, r: 44, label: 'Danapur' },
        { x: 530, y: 385, r: 38, label: 'Patna Hub' },
        { x: 755, y: 215, r: 34, label: 'River North' }
      ],
      fields: [
        { x: 110, y: 120, w: 150, h: 90 },
        { x: 320, y: 110, w: 170, h: 85 },
        { x: 600, y: 430, w: 200, h: 110 },
        { x: 140, y: 490, w: 185, h: 80 }
      ],
      hubs: [
        { x: 210, y: 190, label: 'WEST NODE' },
        { x: 500, y: 330, label: 'PATNA CENTRAL' },
        { x: 800, y: 230, label: 'EAST NODE' }
      ],
      initialHazards: [
        { id: 'HZ-101', type: 'Smoke / Fire Signal', x: 735, y: 185, radius: 75, intensity: 0.9, status: 'PENDING', detected: true, detectedBy: 'DRONE-2', aiAssigned: false }
      ]
    },
    gaya: {
      name: 'Gaya Sector', seed: 3.1, ridgeBoost: 1.32,
      baseLat: 24.7955, baseLon: 84.9994, wind: '5.8 m/s W',
      riverPts: [[140, 0], [260, 180], [420, 310], [460, 480], [540, 640]],
      villages: [
        { x: 500, y: 330, r: 46, label: 'Gaya Hub' },
        { x: 260, y: 470, r: 32, label: 'Bodh South' },
        { x: 790, y: 175, r: 34, label: 'Hill Ridge' }
      ],
      fields: [
        { x: 90, y: 200, w: 140, h: 120 },
        { x: 620, y: 360, w: 210, h: 140 },
        { x: 320, y: 80, w: 160, h: 80 }
      ],
      hubs: [
        { x: 260, y: 470, label: 'SOUTH NODE' },
        { x: 500, y: 330, label: 'GAYA CENTRAL' },
        { x: 790, y: 175, label: 'RIDGE NODE' }
      ],
      initialHazards: [
        { id: 'HZ-201', type: 'High Heat Spike', x: 795, y: 195, radius: 82, intensity: 0.95, status: 'PENDING', detected: true, detectedBy: 'DRONE-2', aiAssigned: false }
      ]
    },
    muzaffarpur: {
      name: 'Muzaffarpur Sector', seed: 5.7, ridgeBoost: 0.9,
      baseLat: 26.1197, baseLon: 85.3910, wind: '3.1 m/s SE',
      riverPts: [[0, 185], [220, 240], [440, 195], [690, 265], [1000, 215]],
      villages: [
        { x: 485, y: 350, r: 42, label: 'Muz. Central' },
        { x: 210, y: 145, r: 36, label: 'North Bank' },
        { x: 745, y: 465, r: 38, label: 'Orchard Belt' }
      ],
      fields: [
        { x: 100, y: 340, w: 190, h: 130 },
        { x: 620, y: 90, w: 220, h: 90 },
        { x: 350, y: 470, w: 190, h: 95 }
      ],
      hubs: [
        { x: 210, y: 145, label: 'NORTH NODE' },
        { x: 485, y: 350, label: 'MUZ CENTRAL' },
        { x: 745, y: 465, label: 'ORCHARD NODE' }
      ],
      initialHazards: [
        { id: 'HZ-301', type: 'Water Level Watch', x: 235, y: 235, radius: 78, intensity: 0.72, status: 'PENDING', detected: true, detectedBy: 'DRONE-3', aiAssigned: false }
      ]
    }
  };

  const DEFAULT_PATROLS = {
    'DRONE-1': [
      { x: 220, y: 165, alt: 95 },
      { x: 460, y: 145, alt: 95 },
      { x: 430, y: 435, alt: 95 },
      { x: 185, y: 430, alt: 95 }
    ],
    'DRONE-2': [
      { x: 645, y: 160, alt: 88 },
      { x: 840, y: 240, alt: 88 },
      { x: 780, y: 465, alt: 88 },
      { x: 590, y: 335, alt: 88 }
    ],
    'DRONE-3': [
      { x: 330, y: 295, alt: 115 },
      { x: 615, y: 290, alt: 115 },
      { x: 720, y: 515, alt: 115 },
      { x: 290, y: 515, alt: 115 }
    ]
  };

  // --------------------------------------------------------------------------
  // SHA-256 Passcode Hashing & Client-Side Demo User Directory
  // (Demo only — production deployments must verify credentials on a server!)
  // --------------------------------------------------------------------------
  async function sha256Hex(text) {
    if (window.crypto && window.crypto.subtle) {
      const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    // Fallback deterministic hash for insecure file:// contexts
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return `fallback-${(h >>> 0).toString(16)}`;
  }

  let userDirectory = [];
  async function seedUsers() {
    userDirectory = [
      { id: 'OP-BR-042', role: 'Authorised Operator', hash: await sha256Hex('skyhelp-op'), builtIn: true },
      { id: 'ADMIN-01', role: 'Admin', hash: await sha256Hex('skyhelp-admin'), builtIn: true }
    ];
    renderAdminUsers();
  }

  let failedAttempts = 0;
  let lockoutUntil = 0;
  let sessionExpiresAt = 0;
  const SESSION_MS = 10 * 60 * 1000;

  // --------------------------------------------------------------------------
  // Application State
  // --------------------------------------------------------------------------
  let sectorKey = 'patna';
  let simPaused = false;
  let estopActive = false;
  let camMode = 'rgb';
  let activeTool = 'goto';
  let manualSpeedLimit = 14;
  let gimbalPitch = -45;
  let clockTick = 0;
  let aiTickAcc = 0;

  let operator = { id: 'GUEST', role: 'Viewer' };
  let pendingAction = null;

  let drones = [];
  let hazards = [];
  let logs = [];
  let nextHazardSeq = 400;
  let selectedDroneId = 'DRONE-1';

  let keys = new Set();
  let leftStick = { x: 0, y: 0 };
  let rightStick = { x: 0, y: 0 };
  let wsClient = null;
  let linkMode = 'SIM';

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  const terrainCanvas = $('#terrain3d-canvas');
  const hudCanvas = $('#hud-canvas');
  const hudCtx = hudCanvas.getContext('2d');
  const camCanvas = $('#camera-canvas');
  const camCtx = camCanvas.getContext('2d');

  const terrain = new window.Terrain3DEngine(terrainCanvas, WORLD_W, WORLD_H);

  // Preload exact PDF aerial village + smoke plume image for Live Drone Feed
  const camFeedImg = new Image();
  let camFeedLoaded = false;
  camFeedImg.onload = () => { camFeedLoaded = true; };
  camFeedImg.src = 'assets/camera-village.jpg';

  // --------------------------------------------------------------------------
  // Utility Helpers
  // --------------------------------------------------------------------------
  function nowTime() {
    return new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  function addLog(tag, msg, level = 'info') {
    logs.unshift({ time: nowTime(), tag, msg, level });
    if (logs.length > 100) logs.pop();
    renderLogs();
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $('#map-toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 3000);
  }

  function worldToLatLon(wx, wy) {
    const s = SECTORS[sectorKey];
    return {
      lat: s.baseLat + ((HOME_BASE.y - wy) / 640) * 0.085,
      lon: s.baseLon + ((wx - HOME_BASE.x) / 1000) * 0.145
    };
  }

  function getSelectedDrone() {
    return drones.find((d) => d.id === selectedDroneId) || drones[0];
  }

  function isAuth() {
    return operator.role === 'Authorised Operator' || operator.role === 'Admin';
  }

  function isAdmin() {
    return operator.role === 'Admin';
  }

  function touchSession() {
    if (isAuth()) sessionExpiresAt = Date.now() + SESSION_MS;
  }

  function cloneWaypoints(list) {
    return list.map((w) => ({ x: w.x, y: w.y, alt: w.alt || 95 }));
  }

  function normalizeAngle(rad) {
    while (rad > Math.PI) rad -= Math.PI * 2;
    while (rad < -Math.PI) rad += Math.PI * 2;
    return rad;
  }

  function emitCommand(payload) {
    if (linkMode === 'WS' && wsClient && wsClient.readyState === WebSocket.OPEN) {
      wsClient.send(JSON.stringify({ ...payload, operatorId: operator.id, ts: Date.now() }));
    }
  }

  // --------------------------------------------------------------------------
  // Strict Auth Gate
  // --------------------------------------------------------------------------
  const authModal = $('#auth-modal');

  function openAuthModal(cb = null, reason = '') {
    pendingAction = cb;
    const errEl = $('#auth-error');
    if (reason) {
      errEl.textContent = reason;
      errEl.hidden = false;
    } else {
      errEl.hidden = true;
    }
    authModal.hidden = false;
    $('#auth-operator-id').focus();
  }

  function requireAuth(role = 'op', cb = null) {
    if (role === 'admin' && isAdmin()) { touchSession(); return true; }
    if (role !== 'admin' && isAuth()) { touchSession(); return true; }
    const msg = role === 'admin' ? 'Admin authentication required for this action.' : 'Authentication required — sign in to manage drones.';
    addLog('AUTH-GATE', `Blocked unauthenticated action (${role}).`, 'warn');
    openAuthModal(cb, msg);
    return false;
  }

  function signOut(reason = 'Locked by user') {
    if (isAuth()) {
      drones.forEach((d) => { if (d.mode === 'MANUAL') d.mode = 'AUTO'; });
      addLog('AUTH', `${operator.id} signed out (${reason}). Returned manual units to AUTO.`);
    }
    operator = { id: 'GUEST', role: 'Viewer' };
    sessionExpiresAt = 0;
    syncUI();
    renderAdminUsers();
    showToast('Session locked — Read-Only mode');
  }

  $('#operator-auth-btn').addEventListener('click', () => openAuthModal(null, ''));
  $('#signout-btn').addEventListener('click', () => signOut('Manual lock'));
  $('#auth-modal-close').addEventListener('click', () => { authModal.hidden = true; pendingAction = null; });
  $('#auth-cancel-btn').addEventListener('click', () => { authModal.hidden = true; pendingAction = null; });
  authModal.addEventListener('click', (e) => {
    if (e.target === authModal) { authModal.hidden = true; pendingAction = null; }
  });

  $('#auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = $('#auth-error');
    const now = Date.now();
    if (now < lockoutUntil) {
      const wait = Math.ceil((lockoutUntil - now) / 1000);
      errEl.textContent = `Too many failed attempts. Try again in ${wait}s.`;
      errEl.hidden = false;
      return;
    }

    const uid = $('#auth-operator-id').value.trim().toUpperCase();
    const pass = $('#auth-passcode').value;
    const hash = await sha256Hex(pass);
    const match = userDirectory.find((u) => u.id === uid && u.hash === hash);

    if (!match) {
      failedAttempts += 1;
      addLog('AUTH-FAIL', `Invalid login attempt for "${uid}" (${failedAttempts}/3).`, 'danger');
      if (failedAttempts >= 3) {
        lockoutUntil = Date.now() + 15000;
        failedAttempts = 0;
        errEl.textContent = '3 failed attempts — login temporarily locked for 15 seconds.';
      } else {
        errEl.textContent = `Invalid User ID or Passcode (${failedAttempts}/3).`;
      }
      errEl.hidden = false;
      return;
    }

    failedAttempts = 0;
    operator = { id: match.id, role: match.role };
    touchSession();
    $('#auth-passcode').value = '';
    errEl.hidden = true;
    authModal.hidden = true;

    addLog('AUTH-OK', `${match.id} signed in as ${match.role}. Management unlocked.`);
    showToast(`Signed in: ${match.id} (${match.role})`);

    const cb = pendingAction;
    pendingAction = null;
    syncUI();
    renderAdminUsers();
    if (cb) cb();
  });

  // Admin User Management
  function renderAdminUsers() {
    const adminOn = isAdmin();
    $('#admin-lock-note').textContent = adminOn ? 'UNLOCKED' : 'ADMIN ONLY';
    $('#admin-add-form').hidden = !adminOn;

    $('#admin-user-list').innerHTML = userDirectory.map((u) => `
      <div class="admin-user-row">
        <span><strong>${u.id}</strong> · ${u.role}</span>
        ${adminOn && !u.builtIn ? `<button type="button" class="admin-revoke-btn" data-revoke-id="${u.id}">Revoke</button>` : `<span class="muted-xs">${u.builtIn ? 'Core' : 'Locked'}</span>`}
      </div>
    `).join('');

    $$('[data-revoke-id]').forEach((b) => {
      b.addEventListener('click', () => {
        if (!requireAuth('admin')) return;
        userDirectory = userDirectory.filter((u) => u.id !== b.dataset.revokeId);
        addLog('ADMIN', `${operator.id} revoked operator account ${b.dataset.revokeId}.`, 'warn');
        renderAdminUsers();
      });
    });
  }

  $('#admin-add-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!requireAuth('admin')) return;
    const id = $('#new-op-id').value.trim().toUpperCase();
    const pin = $('#new-op-pin').value;
    if (userDirectory.some((u) => u.id === id)) {
      showToast(`User ${id} already exists`);
      return;
    }
    userDirectory.push({ id, role: 'Authorised Operator', hash: await sha256Hex(pin), builtIn: false });
    $('#new-op-id').value = '';
    $('#new-op-pin').value = '';
    addLog('ADMIN', `${operator.id} added new Authorised Operator ${id}.`);
    showToast(`Added operator ${id}`);
    renderAdminUsers();
  });

  // --------------------------------------------------------------------------
  // Sector & Fleet Initialization
  // --------------------------------------------------------------------------
  function initSector(key) {
    sectorKey = key;
    const s = SECTORS[key];
    hazards = s.initialHazards.map((h) => ({ ...h }));
    drones = [
      {
        id: 'DRONE-1', role: 'Mapping & RGB', color: '#19e3ff',
        x: 240, y: 195, alt: 95, targetAlt: 95, vx: 0, vy: 0, speed: 0, heading: 0.4,
        battery: 88, mode: 'AUTO', wpIndex: 1,
        waypoints: cloneWaypoints(DEFAULT_PATROLS['DRONE-1']),
        trail: [], sensors: { temp: 31, smoke: 10, gas: 'Normal', flame: 'None', water: 'Stable' },
        orbitCenter: null, orbitAngle: 0, fenceWarnCooldown: 0
      },
      {
        id: 'DRONE-2', role: 'Thermal & Fire', color: '#2ee59d',
        x: 685, y: 195, alt: 88, targetAlt: 88, vx: 0, vy: 0, speed: 0, heading: 2.1,
        battery: 81, mode: 'AUTO', wpIndex: 1,
        waypoints: cloneWaypoints(DEFAULT_PATROLS['DRONE-2']),
        trail: [], sensors: { temp: 36, smoke: 28, gas: 'Normal', flame: 'Low', water: 'Stable' },
        orbitCenter: null, orbitAngle: 0, fenceWarnCooldown: 0
      },
      {
        id: 'DRONE-3', role: 'Env. Relay', color: '#8fb1d4',
        x: 345, y: 310, alt: 115, targetAlt: 115, vx: 0, vy: 0, speed: 0, heading: -0.5,
        battery: 94, mode: 'AUTO', wpIndex: 1,
        waypoints: cloneWaypoints(DEFAULT_PATROLS['DRONE-3']),
        trail: [], sensors: { temp: 29, smoke: 8, gas: 'Normal', flame: 'None', water: 'Stable' },
        orbitCenter: null, orbitAngle: 0, fenceWarnCooldown: 0
      }
    ];
    estopActive = false;
    terrain.setSector(s);
    $('#cursor-latlon').textContent = `${s.baseLat.toFixed(4)}° N, ${s.baseLon.toFixed(4)}° E`;
    $('#wind-readout').textContent = `WIND ${s.wind}`;
    $$('[data-sector]').forEach((b) => b.classList.toggle('is-active', b.dataset.sector === key));
    addLog('SECTOR', `Loaded ${s.name} 3D holographic terrain — 3 units on autonomous patrol.`);
    updateAiAdvisory(`Loaded ${s.name}. AI monitoring 3 units and ${hazards.length} active anomaly.`);
    syncUI();
  }

  function resizeViewports() {
    const rect = $('#map-viewport').getBoundingClientRect();
    const w = Math.max(300, Math.floor(rect.width));
    const h = Math.max(260, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    terrain.resize(w, h);
    hudCanvas.width = Math.floor(w * dpr);
    hudCanvas.height = Math.floor(h * dpr);
    hudCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const label = terrain.getResolutionLabel();
    $('#res-label-top').textContent = `${terrain.quality.toUpperCase()} ${terrain.useWebGL ? 'WebGL' : '2D'}`;
    $('#gpu-res-readout').textContent = `${label} · Drag orbit`;
    $('#snapshot-btn').textContent = `Save ${terrain.quality === '8k' ? '8K' : terrain.quality === '2k' ? '2K' : terrain.quality === 'hd' ? 'HD' : '4K'} PNG`;
  }

  // --------------------------------------------------------------------------
  // SKYHELP AI Commander (Local Orchestrator + Hinglish/English NLP)
  // --------------------------------------------------------------------------
  function updateAiAdvisory(text) {
    $('#ai-advisory-text').textContent = text;
  }

  function appendAiMessage(role, text, locked = false) {
    const feed = $('#ai-feed');
    const div = document.createElement('div');
    div.className = `ai-msg ${role === 'user' ? 'ai-msg-user' : 'ai-msg-bot'} ${locked ? 'is-locked' : ''}`;
    div.textContent = text;
    feed.appendChild(div);
    feed.scrollTop = feed.scrollHeight;
  }

  function runAiOrchestratorTick() {
    const aiOn = $('#rule-ai-auto').checked;
    $('#top-ai-pill').textContent = aiOn ? 'AI ON' : 'AI OFF';
    $('#top-ai-pill').classList.toggle('is-off', !aiOn);
    $('#ai-orch-state').textContent = aiOn ? 'AUTOPILOT ON' : 'STANDBY';
    if (!aiOn || simPaused || estopActive) return;

    // 1. Auto-assign specialized drone to inspect uninspected detected hazards
    const pendingHz = hazards.find((h) => h.detected && h.status === 'PENDING' && !h.aiAssigned);
    if (pendingHz) {
      const isWater = pendingHz.type.toLowerCase().includes('water');
      const preferredId = isWater ? 'DRONE-3' : 'DRONE-2';
      const candidate = drones.find((d) => d.id === preferredId && d.mode === 'AUTO' && d.battery > 25)
        || drones.find((d) => d.mode === 'AUTO' && d.battery > 25);
      if (candidate) {
        pendingHz.aiAssigned = true;
        candidate.waypoints = [
          { x: pendingHz.x, y: pendingHz.y, alt: 76 },
          { x: Math.min(920, pendingHz.x + 56), y: Math.min(560, pendingHz.y + 42), alt: 80 },
          { x: Math.max(70, pendingHz.x - 56), y: Math.min(560, pendingHz.y + 42), alt: 80 }
        ];
        candidate.wpIndex = 0;
        const msg = `AI assigned ${candidate.id} (${candidate.role}) to scan ${pendingHz.id} (${pendingHz.type}). Human verification required.`;
        updateAiAdvisory(msg);
        addLog('AI-AUTO', msg);
      }
    }

    // 2. Battery reserve watch
    const lowUnit = drones.find((d) => d.battery < 26 && d.battery > 20 && d.mode === 'AUTO');
    if (lowUnit) {
      updateAiAdvisory(`Advisory: ${lowUnit.id} battery at ${Math.round(lowUnit.battery)}%. Auto-RTH will trigger at 20%; consider dispatching reserve unit.`);
    }
  }

  function processAiCommand(raw) {
    const cmd = raw.trim().toLowerCase();
    if (!cmd) return;
    appendAiMessage('user', raw.trim());

    const needsAuth = (cb, desc) => {
      if (isAuth()) { cb(); return; }
      appendAiMessage('bot', `🔒 Auth required: "${desc}" needs an authenticated Operator/Admin. Click Sign In to unlock drone management.`, true);
      openAuthModal(cb, 'Sign in to let AI execute this control command.');
    };

    // Match Hinglish & English intents cleanly
    if (cmd.includes('status') || cmd.includes('report') || cmd.includes('kya haal') || cmd.includes('summary')) {
      const airborne = drones.filter((d) => d.mode !== 'LANDED').length;
      const pending = hazards.filter((h) => h.detected && h.status === 'PENDING').length;
      const list = drones.map((d) => `${d.id}: ${d.mode}, ${Math.round(d.alt)}m, ${Math.round(d.battery)}%`).join(' | ');
      appendAiMessage('bot', `Fleet (${airborne}/${drones.length} airborne, ${SECTORS[sectorKey].name}): ${list}. Pending alerts: ${pending}. Auth: ${operator.role}.`);
      return;
    }

    if (cmd.includes('safety') || cmd.includes('check') || cmd.includes('battery')) {
      const minB = Math.min(...drones.map((d) => d.battery));
      const geo = $('#rule-geofence').checked ? 'ON' : 'OFF';
      const rth = $('#rule-auto-rth').checked ? 'ON' : 'OFF';
      appendAiMessage('bot', `Safety Check — Min Battery: ${Math.round(minB)}%. Geofence: ${geo}. Auto-RTH <20%: ${rth}. Human Review Gate: ${$('#rule-human-review').checked ? 'ON' : 'OFF'}. E-STOP: ${estopActive ? 'ACTIVE' : 'Clear'}.`);
      return;
    }

    if (cmd.includes('8k')) {
      setQuality('8k');
      appendAiMessage('bot', `Switched 3D terrain render profile to 8K target (${terrain.getResolutionLabel()}).`);
      return;
    }
    if (cmd.includes('4k')) {
      setQuality('4k');
      appendAiMessage('bot', `Switched 3D terrain render profile to 4K target (${terrain.getResolutionLabel()}).`);
      return;
    }
    if (cmd.includes('relief') || cmd.includes('bihar')) {
      setTheme('relief');
      if (cmd.includes('4k')) setQuality('4k');
      appendAiMessage('bot', 'Activated Bihar Relief emerald 3D extruded terrain theme (Slide 5 style).');
      return;
    }
    if (cmd.includes('agri') || cmd.includes('farm') || cmd.includes('mesh') || cmd.includes('khet')) {
      setTheme('agri');
      appendAiMessage('bot', 'Activated Agri Mesh twilight solar-relay farmland monitoring view.');
      return;
    }
    if (cmd.includes('cyan') || cmd.includes('twin') || cmd.includes('wireframe')) {
      setTheme('twin');
      appendAiMessage('bot', 'Activated Cyan Twin holographic wireframe contour map (Slide 2 style).');
      return;
    }
    if (cmd.includes('thermal')) {
      setCamMode('thermal');
      appendAiMessage('bot', 'Switched live synthetic camera to THERMAL infrared view.');
      return;
    }
    if (cmd.includes('rgb')) {
      setCamMode('rgb');
      appendAiMessage('bot', 'Switched live synthetic camera to RGB optical view.');
      return;
    }
    if (cmd.includes('gaya')) { initSector('gaya'); appendAiMessage('bot', 'Loaded Gaya Sector 3D topography.'); return; }
    if (cmd.includes('muzaffarpur')) { initSector('muzaffarpur'); appendAiMessage('bot', 'Loaded Muzaffarpur Sector 3D topography.'); return; }
    if (cmd.includes('patna')) { initSector('patna'); appendAiMessage('bot', 'Loaded Patna Sector 3D topography.'); return; }

    if (cmd.includes('estop') || cmd.includes('e-stop') || cmd.includes('sab roko') || cmd.includes('emergency stop')) {
      needsAuth(() => {
        estopActive = true;
        drones.forEach((d) => { d.vx = 0; d.vy = 0; });
        addLog('AI-CMD', `${operator.id} triggered E-STOP ALL via AI Commander.`, 'danger');
        appendAiMessage('bot', 'E-STOP ALL executed. Every drone is holding position safely.');
        syncUI();
      }, 'Emergency Stop All');
      return;
    }

    if (cmd.includes('rth') || cmd.includes('wapas') || cmd.includes('return all') || cmd.includes('ghar')) {
      needsAuth(() => {
        estopActive = false;
        drones.forEach((d) => { d.mode = 'RTH'; d.orbitCenter = null; });
        addLog('AI-CMD', `${operator.id} commanded fleet-wide RTH via AI.`);
        appendAiMessage('bot', 'All 3 drones returning to Home Base (RTH) at 110m cruise altitude.');
        syncUI();
      }, 'Return All Drones (RTH)');
      return;
    }

    if (cmd.includes('patrol all') || cmd.includes('auto patrol') || cmd.includes('sab auto')) {
      needsAuth(() => {
        estopActive = false;
        drones.forEach((d) => {
          d.waypoints = cloneWaypoints(DEFAULT_PATROLS[d.id]);
          d.wpIndex = 0;
          d.alt = Math.max(d.alt, 88);
          d.mode = 'AUTO';
        });
        addLog('AI-CMD', `${operator.id} started coordinated 3-drone autonomous patrol via AI.`);
        appendAiMessage('bot', 'Coordinated patrol active: DRONE-1 (Mapping), DRONE-2 (Thermal), DRONE-3 (Env Relay).');
        syncUI();
      }, 'Start Autonomous Patrol All');
      return;
    }

    if (cmd.includes('manual')) {
      const m = cmd.match(/drone[- ]?([123])/);
      const id = m ? `DRONE-${m[1]}` : selectedDroneId;
      needsAuth(() => {
        selectedDroneId = id;
        activateMode('MANUAL');
        appendAiMessage('bot', `${id} unlocked for MANUAL control. Use WASD/Arrows or virtual joysticks.`);
      }, `Switch ${id} to Manual`);
      return;
    }

    if (cmd.includes('fire') || cmd.includes('smoke') || cmd.includes('hazard') || cmd.includes('inspect') || cmd.includes('bhejo')) {
      if (cmd.includes('test') || cmd.includes('spawn') || cmd.includes('lagao')) {
        needsAuth(() => {
          nextHazardSeq += 1;
          const hz = {
            id: `HZ-${nextHazardSeq}`, type: 'Smoke / Fire Signal',
            x: 240 + Math.random() * 520, y: 150 + Math.random() * 340,
            radius: 78, intensity: 0.92, status: 'PENDING', detected: false, detectedBy: 'Unscanned', aiAssigned: false
          };
          hazards.push(hz);
          addLog('AI-CMD', `Spawned test hazard ${hz.id} for autonomous detection.`);
          appendAiMessage('bot', `Test hazard ${hz.id} spawned. Patrol drones will scan and alert automatically.`);
        }, 'Spawn Test Hazard');
        return;
      }

      const hz = hazards.find((h) => h.status !== 'DISMISSED') || hazards[0];
      if (!hz) {
        appendAiMessage('bot', 'No active hazard found in this sector. Try "spawn test fire" first.');
        return;
      }
      needsAuth(() => {
        const target = drones.find((d) => d.id === 'DRONE-2') || getSelectedDrone();
        selectedDroneId = target.id;
        target.mode = 'AUTO';
        target.alt = Math.max(target.alt, 78);
        target.waypoints = [{ x: hz.x, y: hz.y, alt: 76 }, { x: hz.x + 52, y: hz.y + 40, alt: 80 }, { x: hz.x - 52, y: hz.y + 40, alt: 80 }];
        target.wpIndex = 0;
        addLog('AI-DISPATCH', `${operator.id} used AI to dispatch ${target.id} to ${hz.id}.`);
        appendAiMessage('bot', `Dispatched ${target.id} (Thermal & Fire) to inspect ${hz.id}. Human review stays required before response dispatch.`);
        syncUI();
      }, 'Dispatch Drone to Hazard');
      return;
    }

    appendAiMessage('bot', 'Commands I handle: "status report", "inspect fire" / "fire ke paas drone bhejo", "drone 1 manual karo", "patrol all", "rth all" / "sabko wapas bulao", "4K relief", "8K mode", "thermal camera", "Gaya sector", "safety check", "spawn test fire", "e-stop".');
  }

  $('#ai-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const val = $('#ai-input').value;
    $('#ai-input').value = '';
    processAiCommand(val);
  });

  $$('[data-ai-cmd]').forEach((chip) => {
    chip.addEventListener('click', () => processAiCommand(chip.dataset.aiCmd));
  });

  // --------------------------------------------------------------------------
  // Physics Loop
  // --------------------------------------------------------------------------
  function stepPhysics(dt) {
    if (simPaused) return;
    clockTick += dt;
    aiTickAcc += dt;

    // Session inactivity timeout check
    if (isAuth() && sessionExpiresAt > 0 && Date.now() > sessionExpiresAt) {
      signOut('Session timeout');
    }

    const autoRthOn = $('#rule-auto-rth').checked;
    const geofenceOn = $('#rule-geofence').checked;
    const humanReviewOn = $('#rule-human-review').checked;

    drones.forEach((d) => {
      if (d.fenceWarnCooldown > 0) d.fenceWarnCooldown -= dt;
      if (d.mode === 'LANDED') { d.speed = 0; d.vx = 0; d.vy = 0; d.alt = 0; return; }
      if (estopActive || d.mode === 'HOVER') {
        d.vx *= 0.85; d.vy *= 0.85; d.speed = Math.hypot(d.vx, d.vy) * 0.2;
        d.battery = Math.max(0, d.battery - dt * 0.08);
        return;
      }

      d.battery = Math.max(0, d.battery - dt * (d.mode === 'MANUAL' ? 0.22 : 0.13));

      if (autoRthOn && d.battery <= 20 && d.mode !== 'RTH' && d.mode !== 'LAND') {
        d.mode = 'RTH';
        addLog('SAFETY', `${d.id} below 20% battery — Auto-RTH engaged.`, 'warn');
        showToast(`${d.id}: Low battery — Auto-RTH`);
      }
      if (d.battery <= 0.2 && d.mode !== 'LAND') d.mode = 'LAND';

      if (d.mode === 'LAND') {
        d.vx *= 0.82; d.vy *= 0.82;
        d.alt = Math.max(0, d.alt - dt * 22);
        d.speed = Math.hypot(d.vx, d.vy) * 0.2;
        if (d.alt <= 0.2) { d.alt = 0; d.mode = 'LANDED'; addLog('FLIGHT', `${d.id} landed safely.`); }
      } else if (d.mode === 'MANUAL' && d.id === selectedDroneId) {
        let mx = rightStick.x, my = rightStick.y, yawIn = leftStick.x, altIn = -leftStick.y;
        if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
        if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
        if (keys.has('KeyW') || keys.has('ArrowUp')) my -= 1;
        if (keys.has('KeyS') || keys.has('ArrowDown')) my += 1;
        if (keys.has('KeyQ')) yawIn -= 1;
        if (keys.has('KeyE')) yawIn += 1;
        if (keys.has('KeyR')) altIn += 1;
        if (keys.has('KeyF')) altIn -= 1;
        const mag = Math.hypot(mx, my);
        if (mag > 1) { mx /= mag; my /= mag; }

        const worldSpeed = manualSpeedLimit * 4.4;
        d.vx += (mx * worldSpeed - d.vx) * Math.min(1, dt * 6);
        d.vy += (my * worldSpeed - d.vy) * Math.min(1, dt * 6);

        if (Math.abs(yawIn) > 0.05) d.heading = normalizeAngle(d.heading + yawIn * dt * 2.4);
        else if (Math.hypot(d.vx, d.vy) > 6) d.heading = normalizeAngle(d.heading + normalizeAngle(Math.atan2(d.vy, d.vx) - d.heading) * dt * 3.5);

        d.alt = Math.max(10, Math.min(180, d.alt + altIn * dt * 36));
        d.x += d.vx * dt; d.y += d.vy * dt;
        d.speed = Math.hypot(d.vx, d.vy) / 4.4;
      } else if (d.mode === 'RTH') {
        const dx = HOME_BASE.x - d.x, dy = HOME_BASE.y - d.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 10) d.mode = 'LAND';
        else {
          const spd = 66;
          d.vx = (dx / dist) * spd; d.vy = (dy / dist) * spd;
          d.x += d.vx * dt; d.y += d.vy * dt;
          d.alt += (110 - d.alt) * dt * 1.4;
          d.heading = Math.atan2(d.vy, d.vx);
          d.speed = spd / 4.4;
        }
      } else if (d.mode === 'ORBIT' && d.orbitCenter) {
        d.orbitAngle += dt * 0.72;
        const r = 68;
        const tx = d.orbitCenter.x + Math.cos(d.orbitAngle) * r;
        const ty = d.orbitCenter.y + Math.sin(d.orbitAngle) * r;
        d.vx = (tx - d.x) * 2.5; d.vy = (ty - d.y) * 2.5;
        d.x += d.vx * dt; d.y += d.vy * dt;
        d.heading = Math.atan2(d.vy, d.vx);
        d.speed = Math.min(15, Math.hypot(d.vx, d.vy) / 4.4);
      } else {
        if (d.waypoints.length === 0) {
          d.vx *= 0.85; d.vy *= 0.85; d.speed = Math.hypot(d.vx, d.vy) / 4.4;
        } else {
          const wp = d.waypoints[d.wpIndex % d.waypoints.length];
          const dx = wp.x - d.x, dy = wp.y - d.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 14) d.wpIndex = (d.wpIndex + 1) % d.waypoints.length;
          else {
            const cruise = 52;
            d.vx += ((dx / dist) * cruise - d.vx) * Math.min(1, dt * 4);
            d.vy += ((dy / dist) * cruise - d.vy) * Math.min(1, dt * 4);
            d.heading = normalizeAngle(d.heading + normalizeAngle(Math.atan2(d.vy, d.vx) - d.heading) * dt * 4.5);
            d.x += d.vx * dt; d.y += d.vy * dt;
            d.alt += ((wp.alt || 95) - d.alt) * dt * 1.2;
            d.speed = Math.hypot(d.vx, d.vy) / 4.4;
          }
        }
      }

      if (geofenceOn) {
        let clamped = false;
        if (d.x < GEOFENCE.x) { d.x = GEOFENCE.x; d.vx = Math.max(0, d.vx); clamped = true; }
        if (d.x > GEOFENCE.x + GEOFENCE.w) { d.x = GEOFENCE.x + GEOFENCE.w; d.vx = Math.min(0, d.vx); clamped = true; }
        if (d.y < GEOFENCE.y) { d.y = GEOFENCE.y; d.vy = Math.max(0, d.vy); clamped = true; }
        if (d.y > GEOFENCE.y + GEOFENCE.h) { d.y = GEOFENCE.y + GEOFENCE.h; d.vy = Math.min(0, d.vy); clamped = true; }
        if (clamped && d.fenceWarnCooldown <= 0) { d.fenceWarnCooldown = 4; addLog('GEOFENCE', `${d.id} clamped inside safe perimeter.`, 'warn'); }
      }

      if (d.trail.length === 0 || Math.hypot(d.trail[d.trail.length - 1].x - d.x, d.trail[d.trail.length - 1].y - d.y) > 9) {
        d.trail.push({ x: d.x, y: d.y });
        if (d.trail.length > 40) d.trail.shift();
      }

      // Sensor fusion + autonomous hazard detection
      let maxHeat = 0, nearestHz = null;
      hazards.forEach((h) => {
        if (h.status === 'DISMISSED') return;
        const dist = Math.hypot(d.x - h.x, d.y - h.y);
        const prox = Math.exp(-Math.pow(dist / (h.radius * 1.35), 2)) * h.intensity;
        if (prox > maxHeat) { maxHeat = prox; nearestHz = h; }
        if (!h.detected && dist < 140) {
          h.detected = true; h.detectedBy = d.id;
          h.status = humanReviewOn ? 'PENDING' : 'VERIFIED';
          addLog('AI-DETECT', `${d.id} detected ${h.type} (${h.id}).`, 'warn');
          showToast(`${d.id} detected ${h.type}!`);
          renderAlerts();
        }
      });

      const isWater = nearestHz && nearestHz.type.toLowerCase().includes('water');
      d.sensors = {
        temp: isWater ? 29.2 + maxHeat * 2 : 30.8 + maxHeat * 34,
        smoke: isWater ? 8 + Math.round(maxHeat * 6) : Math.round(9 + maxHeat * 86),
        gas: isWater ? 'Normal' : maxHeat > 0.55 ? 'CO Spike' : maxHeat > 0.25 ? 'Trace' : 'Normal',
        flame: isWater ? 'None' : maxHeat > 0.62 ? 'High' : maxHeat > 0.28 ? 'Watch' : 'None',
        water: isWater && maxHeat > 0.35 ? 'Elevated' : 'Stable'
      };
    });

    if (aiTickAcc >= 1.8) {
      aiTickAcc = 0;
      runAiOrchestratorTick();
    }
  }

  // --------------------------------------------------------------------------
  // Crisp DPR 2D HUD Overlay projected over the WebGL 3D Terrain
  // --------------------------------------------------------------------------
  function renderHudOverlay() {
    const w = terrain.cssW, h = terrain.cssH;
    hudCtx.clearRect(0, 0, w, h);

    // Fallback to exact PDF artwork on 2D Canvas ONLY if WebGL context failed
    if (!terrain.useWebGL) {
      hudCtx.fillStyle = '#050b1f';
      hudCtx.fillRect(0, 0, w, h);
      const fbImg = terrain.getCurrentImage();
      if (fbImg) {
        const s = Math.max(w / fbImg.width, h / fbImg.height);
        const dw = fbImg.width * s, dh = fbImg.height * s;
        hudCtx.drawImage(fbImg, (w - dw) / 2, (h - dh) / 2, dw, dh);
      }
    }

    const s = SECTORS[sectorKey];

    // Geofence glowing outline on 3D terrain plane
    const gf = [
      terrain.project(GEOFENCE.x, GEOFENCE.y, 2),
      terrain.project(GEOFENCE.x + GEOFENCE.w, GEOFENCE.y, 2),
      terrain.project(GEOFENCE.x + GEOFENCE.w, GEOFENCE.y + GEOFENCE.h, 2),
      terrain.project(GEOFENCE.x, GEOFENCE.y + GEOFENCE.h, 2)
    ];
    hudCtx.save();
    hudCtx.setLineDash([7, 6]);
    hudCtx.strokeStyle = $('#rule-geofence').checked ? 'rgba(46, 229, 157, 0.38)' : 'rgba(255,255,255,0.14)';
    hudCtx.lineWidth = 1.4;
    hudCtx.beginPath();
    gf.forEach((p, i) => (i === 0 ? hudCtx.moveTo(p.sx, p.sy) : hudCtx.lineTo(p.sx, p.sy)));
    hudCtx.closePath();
    hudCtx.stroke();
    hudCtx.restore();

    // Regional Hub network arcs (Slide 5 inspired!)
    if (s.hubs && s.hubs.length >= 2) {
      const hPts = s.hubs.map((hb) => ({ ...hb, pt: terrain.project(hb.x, hb.y, 12) }));
      hudCtx.save();
      hudCtx.strokeStyle = terrain.theme === 'relief' ? 'rgba(25, 227, 255, 0.42)' : 'rgba(46, 229, 157, 0.25)';
      hudCtx.lineWidth = 1.2;
      for (let i = 0; i < hPts.length - 1; i++) {
        const a = hPts[i].pt, b = hPts[i + 1].pt;
        hudCtx.beginPath();
        hudCtx.moveTo(a.sx, a.sy);
        hudCtx.quadraticCurveTo((a.sx + b.sx) / 2, Math.min(a.sy, b.sy) - 38, b.sx, b.sy);
        hudCtx.stroke();
      }
      hPts.forEach((hb) => {
        const base = terrain.project(hb.x, hb.y, 0);
        hudCtx.beginPath();
        hudCtx.moveTo(base.sx, base.sy);
        hudCtx.lineTo(hb.pt.sx, hb.pt.sy);
        hudCtx.strokeStyle = 'rgba(25, 227, 255, 0.55)';
        hudCtx.stroke();
        hudCtx.beginPath();
        hudCtx.arc(hb.pt.sx, hb.pt.sy, 3.5, 0, Math.PI * 2);
        hudCtx.fillStyle = '#ffffff';
        hudCtx.fill();
        hudCtx.font = '700 9px "JetBrains Mono", monospace';
        hudCtx.fillStyle = 'rgba(25, 227, 255, 0.9)';
        hudCtx.textAlign = 'center';
        hudCtx.fillText(hb.label, hb.pt.sx, hb.pt.sy - 8);
      });
      hudCtx.restore();
    }

    // Villages subtle labels
    s.villages.forEach((v) => {
      const p = terrain.project(v.x, v.y, 0);
      if (!p.visible) return;
      hudCtx.font = '600 9.5px "Plus Jakarta Sans", sans-serif';
      hudCtx.fillStyle = 'rgba(234, 241, 252, 0.6)';
      hudCtx.textAlign = 'center';
      hudCtx.fillText(v.label, p.sx, p.sy + 14);
    });

    // Home Base beacon
    const hp = terrain.project(HOME_BASE.x, HOME_BASE.y, 0);
    hudCtx.beginPath();
    hudCtx.arc(hp.sx, hp.sy, 7, 0, Math.PI * 2);
    hudCtx.strokeStyle = '#2ee59d';
    hudCtx.lineWidth = 1.6;
    hudCtx.stroke();

    // Hazards (3D vertical beacon + pulsing ring)
    hazards.forEach((hz) => {
      if (hz.status === 'DISMISSED') return;
      const g = terrain.project(hz.x, hz.y, 0);
      const top = terrain.project(hz.x, hz.y, 46);
      if (!g.visible) return;
      const isWater = hz.type.toLowerCase().includes('water');
      const col = hz.status === 'VERIFIED' ? '#2ee59d' : isWater ? '#19e3ff' : '#ef4444';
      const pulse = 1 + Math.sin(clockTick * 4) * 0.16;

      hudCtx.beginPath();
      hudCtx.ellipse(g.sx, g.sy, 22 * pulse, 11 * pulse, 0, 0, Math.PI * 2);
      hudCtx.strokeStyle = col;
      hudCtx.lineWidth = 1.6;
      hudCtx.stroke();

      hudCtx.beginPath();
      hudCtx.moveTo(g.sx, g.sy);
      hudCtx.lineTo(top.sx, top.sy);
      hudCtx.strokeStyle = col;
      hudCtx.lineWidth = 1.4;
      hudCtx.stroke();

      hudCtx.beginPath();
      hudCtx.arc(top.sx, top.sy, 6, 0, Math.PI * 2);
      hudCtx.fillStyle = col;
      hudCtx.fill();
      hudCtx.strokeStyle = '#fff';
      hudCtx.lineWidth = 1.5;
      hudCtx.stroke();

      hudCtx.font = '700 9.5px "JetBrains Mono", monospace';
      hudCtx.fillStyle = '#fff';
      hudCtx.textAlign = 'center';
      hudCtx.fillText(`${hz.id} · ${hz.detected ? hz.status : 'SCAN'}`, top.sx, top.sy - 11);
    });

    // Drones (depth-sorted back to front)
    const sorted = [...drones].map((d) => ({ d, air: terrain.project(d.x, d.y, d.alt), ground: terrain.project(d.x, d.y, 0) }))
      .sort((a, b) => b.air.depth - a.air.depth);

    sorted.forEach(({ d, air, ground }) => {
      if (!air.visible) return;
      const isSel = d.id === selectedDroneId;
      const col = estopActive ? '#ef4444' : d.mode === 'MANUAL' ? '#f59e0b' : d.mode === 'RTH' ? '#2ee59d' : d.color;

      // Planned waypoints for selected drone
      if (isSel && d.waypoints.length > 0) {
        hudCtx.save();
        hudCtx.setLineDash([4, 4]);
        hudCtx.strokeStyle = 'rgba(25, 227, 255, 0.55)';
        hudCtx.lineWidth = 1.4;
        hudCtx.beginPath();
        d.waypoints.forEach((wp, i) => {
          const p = terrain.project(wp.x, wp.y, wp.alt || 90);
          if (i === 0) hudCtx.moveTo(p.sx, p.sy); else hudCtx.lineTo(p.sx, p.sy);
        });
        if (d.waypoints.length > 2) hudCtx.closePath();
        hudCtx.stroke();
        hudCtx.restore();

        d.waypoints.forEach((wp, i) => {
          const p = terrain.project(wp.x, wp.y, wp.alt || 90);
          hudCtx.beginPath();
          hudCtx.arc(p.sx, p.sy, i === (d.wpIndex % d.waypoints.length) ? 5 : 3.5, 0, Math.PI * 2);
          hudCtx.fillStyle = i === (d.wpIndex % d.waypoints.length) ? '#19e3ff' : '#050b1f';
          hudCtx.fill();
          hudCtx.strokeStyle = '#19e3ff';
          hudCtx.stroke();
        });
      }

      // 3D Flight trail
      if (d.trail.length > 1) {
        hudCtx.beginPath();
        d.trail.forEach((tr, i) => {
          const p = terrain.project(tr.x, tr.y, d.alt);
          if (i === 0) hudCtx.moveTo(p.sx, p.sy); else hudCtx.lineTo(p.sx, p.sy);
        });
        hudCtx.strokeStyle = d.mode === 'MANUAL' ? 'rgba(245, 158, 11, 0.65)' : `${col}88`;
        hudCtx.lineWidth = isSel ? 2 : 1.2;
        hudCtx.stroke();
      }

      // Vertical altitude light beam + scan footprint ring
      if (d.alt > 2) {
        hudCtx.beginPath();
        hudCtx.moveTo(ground.sx, ground.sy);
        hudCtx.lineTo(air.sx, air.sy);
        hudCtx.strokeStyle = isSel ? `${col}cc` : `${col}66`;
        hudCtx.lineWidth = 1.2;
        hudCtx.stroke();

        hudCtx.beginPath();
        hudCtx.ellipse(ground.sx, ground.sy, 26, 13, 0, 0, Math.PI * 2);
        hudCtx.strokeStyle = isSel ? 'rgba(25, 227, 255, 0.48)' : 'rgba(255, 255, 255, 0.16)';
        hudCtx.lineWidth = 1;
        hudCtx.stroke();
      }

      // Drone crisp quadcopter glyph
      hudCtx.save();
      hudCtx.translate(air.sx, air.sy);
      if (isSel) {
        hudCtx.beginPath();
        hudCtx.arc(0, 0, 15, 0, Math.PI * 2);
        hudCtx.strokeStyle = '#ffffff';
        hudCtx.lineWidth = 1.3;
        hudCtx.stroke();
      }
      hudCtx.strokeStyle = '#fff';
      hudCtx.lineWidth = 1.6;
      hudCtx.beginPath();
      hudCtx.moveTo(-6, -6); hudCtx.lineTo(6, 6);
      hudCtx.moveTo(-6, 6); hudCtx.lineTo(6, -6);
      hudCtx.stroke();
      const spin = d.alt > 2 && !simPaused ? clockTick * 18 : 0;
      [[-6, -6], [6, -6], [-6, 6], [6, 6]].forEach(([rx, ry]) => {
        hudCtx.beginPath();
        hudCtx.arc(rx, ry, 3.8, spin, spin + Math.PI * 1.4);
        hudCtx.strokeStyle = col;
        hudCtx.stroke();
      });
      hudCtx.beginPath();
      hudCtx.arc(0, 0, 3, 0, Math.PI * 2);
      hudCtx.fillStyle = col;
      hudCtx.fill();
      hudCtx.restore();

      // Label pill
      hudCtx.font = '700 10px "JetBrains Mono", monospace';
      hudCtx.textAlign = 'center';
      hudCtx.fillStyle = isSel ? '#fff' : '#cbd5e1';
      hudCtx.fillText(`${d.id} · ${Math.round(d.alt)}m`, air.sx, air.sy - 19);
    });
  }

  // --------------------------------------------------------------------------
  // Live Synthetic Camera Feed (RGB / THERMAL)
  // --------------------------------------------------------------------------
  function renderCamera() {
    const d = getSelectedDrone();
    const cw = camCanvas.width, ch = camCanvas.height;
    const isThermal = camMode === 'thermal';

    camCtx.save();
    camCtx.fillStyle = isThermal ? '#0b0e2e' : '#050b1f';
    camCtx.fillRect(0, 0, cw, ch);

    if (camFeedLoaded) {
      // Dynamic crop/pan/zoom driven by selected drone position, altitude & gimbal pitch
      const zoomF = Math.max(1.06, Math.min(1.65, 1.58 - (d.alt / 260)));
      const dw = cw * zoomF;
      const dh = ch * zoomF;
      const normX = d.x / WORLD_W; // 0..1
      const normY = d.y / WORLD_H; // 0..1
      const gimbalBias = ((gimbalPitch + 45) / 90) * 18;
      const maxPanX = dw - cw;
      const maxPanY = dh - ch;
      const drawX = -normX * maxPanX;
      const drawY = -Math.max(0, Math.min(maxPanY, normY * maxPanY + gimbalBias));

      if (isThermal) {
        camCtx.filter = 'contrast(1.45) saturate(3.2) hue-rotate(192deg) brightness(0.95)';
      } else {
        camCtx.filter = 'contrast(1.08) saturate(1.12)';
      }
      camCtx.drawImage(camFeedImg, drawX, drawY, dw, dh);
      camCtx.filter = 'none';

      // Subtle atmospheric thermal false-color wash when in THERMAL mode
      if (isThermal) {
        camCtx.fillStyle = 'rgba(22, 10, 75, 0.24)';
        camCtx.fillRect(0, 0, cw, ch);
      }

      // Live flickering hotspot glow near fire/smoke plume in image upper-right
      const fireX = drawX + dw * 0.748;
      const fireY = drawY + dh * 0.285;
      const heat = Math.min(1, d.sensors.smoke / 70);
      const pulse = 0.88 + Math.sin(clockTick * 7) * 0.12;
      const r = (isThermal ? 42 : 24) * (0.7 + heat * 0.6) * pulse;
      const g = camCtx.createRadialGradient(fireX, fireY, 2, fireX, fireY, r);
      if (isThermal) {
        g.addColorStop(0, 'rgba(255, 255, 240, 0.96)');
        g.addColorStop(0.28, 'rgba(255, 230, 40, 0.82)');
        g.addColorStop(0.62, 'rgba(255, 70, 0, 0.45)');
        g.addColorStop(1, 'rgba(110, 0, 90, 0)');
      } else {
        g.addColorStop(0, `rgba(255, 180, 50, ${0.42 + heat * 0.35})`);
        g.addColorStop(1, 'rgba(230, 80, 20, 0)');
      }
      camCtx.fillStyle = g;
      camCtx.beginPath();
      camCtx.arc(fireX, fireY, r, 0, Math.PI * 2);
      camCtx.fill();

      // Highlight smoke detection box when drone senses elevated heat/smoke
      if (d.sensors.flame !== 'None' || d.sensors.smoke > 25) {
        camCtx.strokeStyle = isThermal ? '#ffee32' : '#f59e0b';
        camCtx.lineWidth = 1.4;
        camCtx.strokeRect(fireX - 20, fireY - 22, 40, 34);
        camCtx.font = '700 8.5px "JetBrains Mono", monospace';
        camCtx.fillStyle = isThermal ? '#ffee32' : '#fbbf24';
        camCtx.textAlign = 'center';
        camCtx.fillText('SMOKE / HEAT', fireX, fireY - 26);
      }
    }
    camCtx.restore();

    // Crosshair + telemetry strip
    const cx = cw / 2, cy = ch / 2;
    camCtx.strokeStyle = isThermal ? 'rgba(255,230,80,0.55)' : 'rgba(25,227,255,0.55)';
    camCtx.beginPath();
    camCtx.moveTo(cx - 14, cy); camCtx.lineTo(cx - 4, cy);
    camCtx.moveTo(cx + 4, cy); camCtx.lineTo(cx + 14, cy);
    camCtx.moveTo(cx, cy - 14); camCtx.lineTo(cx, cy - 4);
    camCtx.moveTo(cx, cy + 4); camCtx.lineTo(cx, cy + 14);
    camCtx.stroke();

    camCtx.fillStyle = 'rgba(3,7,20,0.72)';
    camCtx.fillRect(0, ch - 20, cw, 20);
    camCtx.font = '600 9.5px "JetBrains Mono", monospace';
    camCtx.fillStyle = '#e6eefc';
    camCtx.textAlign = 'left';
    const hdgDeg = ((Math.round((d.heading * 180) / Math.PI) + 90) % 360 + 360) % 360;
    camCtx.fillText(`HDG ${String(hdgDeg).padStart(3, '0')}°  ALT ${Math.round(d.alt)}m  GIM ${gimbalPitch}°`, 8, ch - 6);
    camCtx.textAlign = 'right';
    camCtx.fillStyle = d.sensors.flame !== 'None' ? '#fbbf24' : '#2ee59d';
    camCtx.fillText(d.sensors.flame !== 'None' ? 'HOTSPOT' : 'CLEAR', cw - 8, ch - 6);
  }

  // --------------------------------------------------------------------------
  // UI Render & Sync
  // --------------------------------------------------------------------------
  function renderFleetList() {
    $('#fleet-list').innerHTML = drones.map((d) => {
      const battClass = d.battery < 20 ? 'is-low' : d.battery < 40 ? 'is-warn' : '';
      const modeClass = estopActive ? 'mode-estop' : d.mode === 'MANUAL' ? 'mode-manual' : d.mode === 'RTH' ? 'mode-rth' : d.mode === 'LANDED' ? 'mode-landed' : 'mode-auto';
      return `
        <button type="button" class="drone-card ${d.id === selectedDroneId ? 'is-selected' : ''}" data-select-drone="${d.id}" role="option" aria-selected="${d.id === selectedDroneId}">
          <div class="drone-card-top">
            <span class="drone-card-id">${d.id}</span>
            <span class="mode-chip ${modeClass}">${estopActive ? 'ESTOP' : d.mode}</span>
          </div>
          <span class="drone-card-role">${d.role}</span>
          <div class="drone-card-stats"><span>ALT ${Math.round(d.alt)}m</span><span>${d.speed.toFixed(1)} m/s</span><span>${Math.round(d.battery)}%</span></div>
          <div class="batt-track"><div class="batt-fill ${battClass}" style="width:${d.battery}%"></div></div>
        </button>
      `;
    }).join('');

    $$('[data-select-drone]').forEach((btn) => btn.addEventListener('click', () => {
      selectedDroneId = btn.dataset.selectDrone;
      syncUI();
    }));
    $('#fleet-online-count').textContent = `${drones.filter((d) => d.mode !== 'LANDED').length} / ${drones.length} Airborne`;
  }

  function renderWaypoints() {
    const d = getSelectedDrone();
    $('#wp-count-label').textContent = `${d.waypoints.length} WPs`;
    $('#wp-list').innerHTML = d.waypoints.length === 0
      ? `<li class="wp-item"><span>No waypoints queued.</span></li>`
      : d.waypoints.map((wp, i) => {
          const ll = worldToLatLon(wp.x, wp.y);
          const isT = d.mode === 'AUTO' && i === (d.wpIndex % d.waypoints.length);
          return `<li class="wp-item ${isT ? 'is-target' : ''}"><span>WP-${i + 1}${isT ? ' →' : ''}</span><span>${ll.lat.toFixed(4)}, ${ll.lon.toFixed(4)}</span></li>`;
        }).join('');
  }

  function renderAlerts() {
    const pending = hazards.filter((h) => h.detected && h.status === 'PENDING').length;
    $('#alerts-count-badge').textContent = String(pending);
    const visible = hazards.filter((h) => h.detected);
    $('#alerts-list').innerHTML = visible.length === 0
      ? `<p class="muted-xs">No detected hazards yet.</p>`
      : visible.map((hz) => {
          const ll = worldToLatLon(hz.x, hz.y);
          const cls = hz.status === 'VERIFIED' ? 'is-verified' : hz.status === 'DISMISSED' ? 'is-dismissed' : '';
          return `
            <div class="alert-card ${cls}">
              <div class="alert-card-head"><span>${hz.type}</span><span class="alert-badge">${hz.status}</span></div>
              <div class="alert-card-meta">${hz.id} · ${hz.detectedBy} · ${ll.lat.toFixed(4)}, ${ll.lon.toFixed(4)}</div>
              <div class="alert-actions">
                <button type="button" class="cmd-btn cmd-btn-xs ${isAuth() ? '' : 'is-locked'}" data-inspect-hz="${hz.id}">Inspect</button>
                <button type="button" class="cmd-btn cmd-btn-xs cmd-btn-cyan ${isAuth() ? '' : 'is-locked'}" data-verify-hz="${hz.id}" ${hz.status === 'VERIFIED' ? 'disabled' : ''}>Verify</button>
                <button type="button" class="cmd-btn cmd-btn-xs ${isAuth() ? '' : 'is-locked'}" data-dismiss-hz="${hz.id}" ${hz.status === 'DISMISSED' ? 'disabled' : ''}>Dismiss</button>
              </div>
            </div>
          `;
        }).join('');

    $$('[data-inspect-hz]').forEach((b) => b.addEventListener('click', () => {
      if (!requireAuth('op', () => b.click())) return;
      const hz = hazards.find((h) => h.id === b.dataset.inspectHz);
      if (!hz) return;
      const d = getSelectedDrone();
      d.mode = 'AUTO'; d.alt = Math.max(d.alt, 78);
      d.waypoints = [{ x: hz.x, y: hz.y, alt: 76 }, { x: hz.x + 52, y: hz.y + 42, alt: 80 }, { x: hz.x - 52, y: hz.y + 42, alt: 80 }];
      d.wpIndex = 0;
      addLog('DISPATCH', `${operator.id} dispatched ${d.id} to inspect ${hz.id}.`);
      syncUI();
    }));

    $$('[data-verify-hz]').forEach((b) => b.addEventListener('click', () => {
      if (!requireAuth('op', () => b.click())) return;
      const hz = hazards.find((h) => h.id === b.dataset.verifyHz);
      if (!hz) return;
      hz.status = 'VERIFIED';
      addLog('VERIFY', `${operator.id} verified ${hz.id} for response team.`);
      renderAlerts();
    }));

    $$('[data-dismiss-hz]').forEach((b) => b.addEventListener('click', () => {
      if (!requireAuth('op', () => b.click())) return;
      const hz = hazards.find((h) => h.id === b.dataset.dismissHz);
      if (!hz) return;
      hz.status = 'DISMISSED';
      addLog('DISMISS', `${operator.id} dismissed ${hz.id}.`);
      renderAlerts();
    }));
  }

  function renderLogs() {
    $('#log-list').innerHTML = logs.slice(0, 35).map((l) => `
      <div class="log-entry ${l.level === 'warn' ? 'log-warn' : l.level === 'danger' ? 'log-danger' : ''}">
        <strong>[${l.time}] ${l.tag}:</strong> ${l.msg}
      </div>
    `).join('');
  }

  function syncTelemetryDOM() {
    const d = getSelectedDrone();
    const ll = worldToLatLon(d.x, d.y);
    const hdgDeg = ((Math.round((d.heading * 180) / Math.PI) + 90) % 360 + 360) % 360;

    $('#top-active-unit').textContent = d.id;
    const chip = $('#top-mode-chip');
    chip.textContent = estopActive ? 'ESTOP' : d.mode;
    chip.className = `mode-chip ${estopActive ? 'mode-estop' : d.mode === 'MANUAL' ? 'mode-manual' : d.mode === 'RTH' ? 'mode-rth' : d.mode === 'LANDED' ? 'mode-landed' : 'mode-auto'}`;
    $('#top-telemetry-mini').textContent = `ALT ${Math.round(d.alt)}m · ${d.speed.toFixed(1)} m/s · ${Math.round(d.battery)}%`;

    $('#telem-gps').textContent = `${ll.lat.toFixed(4)}, ${ll.lon.toFixed(4)}`;
    $('#t-alt').textContent = `${Math.round(d.alt)} m`;
    $('#t-spd').textContent = `${d.speed.toFixed(1)} m/s`;
    $('#t-hdg').textContent = `${String(hdgDeg).padStart(3, '0')}°`;

    const battEl = $('#t-batt'); battEl.textContent = `${Math.round(d.battery)}%`;
    battEl.className = d.battery < 20 ? 'is-danger' : d.battery < 40 ? 'is-alert' : 'is-ok';

    const tempEl = $('#t-temp'); tempEl.textContent = `${d.sensors.temp.toFixed(1)} °C`;
    tempEl.className = d.sensors.temp > 42 ? 'is-danger' : d.sensors.temp > 36 ? 'is-alert' : '';

    const smokeEl = $('#t-smoke'); smokeEl.textContent = `${d.sensors.smoke}%`;
    smokeEl.className = d.sensors.smoke > 60 ? 'is-danger' : d.sensors.smoke > 30 ? 'is-alert' : 'is-ok';

    const gasEl = $('#t-gas'); gasEl.textContent = d.sensors.gas;
    gasEl.className = d.sensors.gas === 'CO Spike' ? 'is-danger' : d.sensors.gas === 'Trace' ? 'is-alert' : 'is-ok';

    const flameEl = $('#t-flame'); flameEl.textContent = d.sensors.flame;
    flameEl.className = d.sensors.flame === 'High' ? 'is-danger' : d.sensors.flame === 'Watch' ? 'is-alert' : 'is-ok';

    if (isAuth() && sessionExpiresAt > 0) {
      const rem = Math.max(0, Math.floor((sessionExpiresAt - Date.now()) / 1000));
      $('#session-timer').textContent = `${Math.floor(rem / 60)}:${String(rem % 60).padStart(2, '0')}`;
    } else {
      $('#session-timer').textContent = 'Read-Only';
    }
  }

  function syncUI() {
    const auth = isAuth();
    const d = getSelectedDrone();

    // Update topbar operator button
    $('#operator-auth-btn').classList.toggle('is-auth', auth);
    $('#op-lock-icon').textContent = auth ? '✓' : '🔒';
    $('#op-role-label').textContent = auth ? `${operator.id} (${operator.role === 'Admin' ? 'Admin' : 'Op'})` : 'Locked · Read-Only';
    $('#op-action-tag').textContent = auth ? 'Switch' : 'Sign In';
    $('#signout-btn').hidden = !auth;

    // Lock badges on control buttons
    $('#control-lock-badge').textContent = auth ? `UNLOCKED · ${operator.id}` : '🔒 AUTH REQUIRED';
    $('#control-lock-badge').classList.toggle('is-open', auth);
    $$('[data-requires-auth], .seg-btn').forEach((el) => el.classList.toggle('is-locked', !auth));

    $$('.seg-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.mode === d.mode));
    $('#manual-dock').hidden = !(auth && d.mode === 'MANUAL');
    $('#map-viewport').classList.toggle('has-manual', auth && d.mode === 'MANUAL');
    $('#manual-lock-badge').textContent = `MANUAL · ${operator.id} (${operator.role})`;

    renderFleetList();
    renderWaypoints();
    renderAlerts();
    syncTelemetryDOM();
  }

  // --------------------------------------------------------------------------
  // Flight Control Handlers (ALL Strictly Authenticated!)
  // --------------------------------------------------------------------------
  function activateMode(mode) {
    if (!requireAuth('op', () => activateMode(mode))) return;
    const d = getSelectedDrone();
    estopActive = false;
    if (mode === 'MANUAL') {
      if (d.alt < 12) d.alt = 45;
      d.mode = 'MANUAL'; d.orbitCenter = null;
      addLog('MODE', `${operator.id} unlocked MANUAL on ${d.id}.`, 'warn');
      showToast(`${d.id} MANUAL — WASD/Arrows or joysticks`);
    } else if (mode === 'RTH') {
      d.mode = 'RTH'; d.orbitCenter = null;
      addLog('MODE', `${operator.id} commanded RTH on ${d.id}.`);
      showToast(`${d.id} returning to Home Base`);
    } else {
      if (d.alt < 12) d.alt = 85;
      d.mode = 'AUTO'; d.orbitCenter = null;
      addLog('MODE', `${operator.id} set ${d.id} to AUTO patrol.`);
    }
    emitCommand({ type: 'COMMAND', droneId: d.id, mode: d.mode });
    syncUI();
  }

  $$('.seg-btn').forEach((b) => b.addEventListener('click', () => activateMode(b.dataset.mode)));
  $('#exit-manual-btn').addEventListener('click', () => activateMode('AUTO'));

  $('#cmd-takeoff').addEventListener('click', () => {
    if (!requireAuth('op', () => $('#cmd-takeoff').click())) return;
    const d = getSelectedDrone(); estopActive = false; d.alt = Math.max(d.alt, 68); d.mode = 'AUTO';
    addLog('FLIGHT', `${operator.id} commanded ${d.id} Takeoff.`); syncUI();
  });
  $('#cmd-hover').addEventListener('click', () => {
    if (!requireAuth('op', () => $('#cmd-hover').click())) return;
    getSelectedDrone().mode = 'HOVER'; addLog('FLIGHT', `${operator.id} held ${selectedDroneId} in Hover.`); syncUI();
  });
  $('#cmd-land').addEventListener('click', () => {
    if (!requireAuth('op', () => $('#cmd-land').click())) return;
    getSelectedDrone().mode = 'LAND'; addLog('FLIGHT', `${operator.id} commanded ${selectedDroneId} Land.`); syncUI();
  });
  $('#cmd-resume').addEventListener('click', () => {
    if (!requireAuth('op', () => $('#cmd-resume').click())) return;
    const d = getSelectedDrone(); estopActive = false;
    if (!d.waypoints.length) d.waypoints = cloneWaypoints(DEFAULT_PATROLS[d.id]);
    d.alt = Math.max(d.alt, 85); d.mode = 'AUTO';
    addLog('MISSION', `${operator.id} resumed ${d.id} patrol.`); syncUI();
  });
  $('#cmd-recharge').addEventListener('click', () => {
    if (!requireAuth('op', () => $('#cmd-recharge').click())) return;
    const d = getSelectedDrone(); d.battery = 100; d.alt = 85; d.mode = 'AUTO'; estopActive = false;
    addLog('MAINT', `${operator.id} recharged ${d.id} to 100%.`); syncUI();
  });
  $('#btn-default-patrol').addEventListener('click', () => {
    if (!requireAuth('op', () => $('#btn-default-patrol').click())) return;
    const d = getSelectedDrone(); d.waypoints = cloneWaypoints(DEFAULT_PATROLS[d.id]); d.wpIndex = 0; d.mode = 'AUTO';
    addLog('MISSION', `${operator.id} loaded default patrol on ${d.id}.`); syncUI();
  });
  $('#btn-orbit-mode').addEventListener('click', () => {
    if (!requireAuth('op', () => $('#btn-orbit-mode').click())) return;
    const d = getSelectedDrone(); d.orbitCenter = { x: d.x, y: d.y }; d.orbitAngle = 0; d.alt = Math.max(d.alt, 75); d.mode = 'ORBIT';
    addLog('MISSION', `${operator.id} set ${d.id} to Orbit.`); syncUI();
  });
  $('#btn-clear-wp').addEventListener('click', () => {
    if (!requireAuth('op', () => $('#btn-clear-wp').click())) return;
    getSelectedDrone().waypoints = []; addLog('MISSION', `${operator.id} cleared waypoints on ${selectedDroneId}.`); syncUI();
  });
  $('#sim-pause-btn').addEventListener('click', (e) => {
    if (!requireAuth('op', () => $('#sim-pause-btn').click())) return;
    simPaused = !simPaused; e.currentTarget.textContent = simPaused ? 'Resume' : 'Pause';
    addLog('SIM', `${operator.id} ${simPaused ? 'paused' : 'resumed'} simulation.`);
  });
  $('#estop-btn').addEventListener('click', () => {
    if (!requireAuth('op', () => $('#estop-btn').click())) return;
    estopActive = !estopActive;
    if (estopActive) { drones.forEach((d) => { d.vx = 0; d.vy = 0; }); addLog('E-STOP', `${operator.id} engaged E-STOP ALL!`, 'danger'); showToast('E-STOP ACTIVE'); }
    else { addLog('E-STOP', `${operator.id} cleared E-STOP.`); showToast('E-STOP cleared'); }
    syncUI();
  });

  // --------------------------------------------------------------------------
  // 3D Terrain Camera Controls (Drag Orbit, Wheel Zoom, Themes & 4K/8K)
  // --------------------------------------------------------------------------
  function setTheme(theme) {
    terrain.setTheme(theme);
    $$('[data-theme]').forEach((b) => b.classList.toggle('is-active', b.dataset.theme === theme));
  }

  function setQuality(q) {
    terrain.setQuality(q);
    resizeViewports();
    $$('[data-quality]').forEach((b) => b.classList.toggle('is-active', b.dataset.quality === q));
    showToast(`Render target: ${terrain.getResolutionLabel()}`);
  }

  function setCamMode(m) {
    camMode = m;
    $$('[data-cam]').forEach((c) => c.classList.toggle('is-active', c.dataset.cam === m));
    $('#cam-status-tag').textContent = `SYNTHETIC FEED · ${m.toUpperCase()}`;
  }

  $$('[data-theme]').forEach((b) => b.addEventListener('click', () => setTheme(b.dataset.theme)));
  $$('[data-quality]').forEach((b) => b.addEventListener('click', () => setQuality(b.dataset.quality)));
  $$('[data-sector]').forEach((b) => b.addEventListener('click', () => initSector(b.dataset.sector)));
  $$('[data-cam]').forEach((b) => b.addEventListener('click', () => setCamMode(b.dataset.cam)));

  $('#view-3d-btn').addEventListener('click', () => {
    terrain.cameraPitch = 0.14; terrain.cameraYaw = -0.06; terrain.cameraDist = 8.4;
    $('#view-3d-btn').classList.add('is-active'); $('#view-2d-btn').classList.remove('is-active');
  });
  $('#view-2d-btn').addEventListener('click', () => {
    terrain.cameraPitch = 0.0; terrain.cameraYaw = 0.0; terrain.cameraDist = 9.0;
    $('#view-2d-btn').classList.add('is-active'); $('#view-3d-btn').classList.remove('is-active');
  });
  $('#zoom-in-btn').addEventListener('click', () => { terrain.cameraDist = Math.max(4.6, terrain.cameraDist - 1.1); });
  $('#zoom-out-btn').addEventListener('click', () => { terrain.cameraDist = Math.min(13.5, terrain.cameraDist + 1.1); });
  $('#zoom-reset-btn').addEventListener('click', () => { terrain.cameraPitch = 0.04; terrain.cameraYaw = 0.0; terrain.cameraDist = 8.4; });

  $('#snapshot-btn').addEventListener('click', () => {
    const targetW = terrain.quality === '8k' ? 7680 : terrain.quality === '2k' ? 2560 : terrain.quality === 'hd' ? 1920 : 3840;
    const snap = terrain.captureHighResPNG(targetW, Math.round(targetW * 0.5625), hudCanvas, clockTick);
    const a = document.createElement('a');
    a.href = snap.dataUrl;
    a.download = `skyhelp-3d-${sectorKey}-${snap.width}x${snap.height}.png`;
    a.click();
    showToast(`Exported PNG (${snap.width}×${snap.height})`);
    addLog('EXPORT', `Saved 3D terrain snapshot (${snap.width}×${snap.height}).`);
  });

  $$('[data-tool]').forEach((b) => b.addEventListener('click', () => {
    activeTool = b.dataset.tool;
    $$('[data-tool]').forEach((t) => t.classList.toggle('is-active', t === b));
    hudCanvas.classList.toggle('mode-crosshair', activeTool !== 'goto');
  }));

  // Drag to orbit 3D map, click to interact
  let dragStart = null;
  let dragged = false;
  hudCanvas.addEventListener('pointerdown', (e) => {
    dragStart = { x: e.clientX, y: e.clientY, yaw: terrain.cameraYaw, pitch: terrain.cameraPitch };
    dragged = false;
  });
  hudCanvas.addEventListener('pointermove', (e) => {
    const rect = hudCanvas.getBoundingClientRect();
    const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
    const hit = terrain.pickWorld(sx, sy);
    const ll = worldToLatLon(hit.wx, hit.wy);
    $('#cursor-latlon').textContent = `${ll.lat.toFixed(4)}° N, ${ll.lon.toFixed(4)}° E`;

    if (dragStart) {
      const dx = e.clientX - dragStart.x;
      const dy = e.clientY - dragStart.y;
      if (Math.hypot(dx, dy) > 5) dragged = true;
      if (dragged) {
        terrain.cameraYaw = Math.max(-0.46, Math.min(0.46, dragStart.yaw - dx * 0.004));
        terrain.cameraPitch = Math.max(-0.32, Math.min(0.42, dragStart.pitch + dy * 0.004));
      }
    }
  });
  window.addEventListener('pointerup', (e) => {
    if (!dragStart) return;
    const wasDrag = dragged;
    dragStart = null;
    if (wasDrag) return;
    if (e.target !== hudCanvas) return;

    const rect = hudCanvas.getBoundingClientRect();
    const sx = e.clientX - rect.left, sy = e.clientY - rect.top;

    // Allow selecting any drone read-only
    const clickedDrone = drones.find((d) => {
      const p = terrain.project(d.x, d.y, d.alt);
      return p.visible && Math.hypot(sx - p.sx, sy - p.sy) < 22;
    });
    if (clickedDrone && activeTool === 'goto') {
      selectedDroneId = clickedDrone.id; syncUI(); return;
    }

    // Mutating map actions strictly require Auth
    if (!requireAuth('op')) return;

    const hit = terrain.pickWorld(sx, sy);
    const cx = Math.max(GEOFENCE.x, Math.min(GEOFENCE.x + GEOFENCE.w, hit.wx));
    const cy = Math.max(GEOFENCE.y, Math.min(GEOFENCE.y + GEOFENCE.h, hit.wy));

    if (activeTool === 'hazard') {
      nextHazardSeq += 1;
      hazards.push({ id: `HZ-${nextHazardSeq}`, type: 'Smoke / Fire Signal', x: cx, y: cy, radius: 78, intensity: 0.92, status: 'PENDING', detected: false, detectedBy: 'Unscanned', aiAssigned: false });
      addLog('SIM', `${operator.id} placed test hazard HZ-${nextHazardSeq}.`, 'warn');
      showToast(`Test hazard HZ-${nextHazardSeq} spawned`);
      return;
    }
    const d = getSelectedDrone();
    if (activeTool === 'waypoint') {
      d.waypoints.push({ x: cx, y: cy, alt: Math.max(85, Math.round(d.alt || 95)) });
      addLog('WP', `${operator.id} added WP-${d.waypoints.length} to ${d.id}.`);
      renderWaypoints();
      return;
    }
    d.waypoints = [{ x: cx, y: cy, alt: Math.max(85, Math.round(d.alt || 95)) }];
    d.wpIndex = 0; d.mode = 'AUTO'; d.orbitCenter = null;
    addLog('GOTO', `${operator.id} sent ${d.id} to coordinates.`);
    syncUI();
  });

  hudCanvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    terrain.cameraDist = Math.max(5.5, Math.min(20, terrain.cameraDist + e.deltaY * 0.008));
  }, { passive: false });

  // --------------------------------------------------------------------------
  // Manual Flight Keyboard & Dual Virtual Joysticks
  // --------------------------------------------------------------------------
  window.addEventListener('keydown', (e) => {
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
    const d = getSelectedDrone();
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) && d.mode === 'MANUAL' && isAuth()) e.preventDefault();
    if (e.code === 'Space' && d.mode === 'MANUAL' && isAuth()) { d.vx = 0; d.vy = 0; showToast(`${d.id}: Hover hold`); return; }
    keys.add(e.code);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));

  function bindJoystick(padId, knobId, targetObj) {
    const pad = $(padId), knob = $(knobId); let dragging = false;
    function move(cx, cy) {
      const rect = pad.getBoundingClientRect();
      const maxR = rect.width * 0.34;
      let dx = cx - (rect.left + rect.width / 2), dy = cy - (rect.top + rect.height / 2);
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) { dx = (dx / dist) * maxR; dy = (dy / dist) * maxR; }
      targetObj.x = dx / maxR; targetObj.y = dy / maxR;
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    }
    function stop() { dragging = false; targetObj.x = 0; targetObj.y = 0; knob.style.transform = 'translate(-50%, -50%)'; }
    pad.addEventListener('pointerdown', (e) => { dragging = true; pad.setPointerCapture(e.pointerId); move(e.clientX, e.clientY); });
    pad.addEventListener('pointermove', (e) => { if (dragging) move(e.clientX, e.clientY); });
    pad.addEventListener('pointerup', stop); pad.addEventListener('pointercancel', stop);
  }
  bindJoystick('#joy-left', '#joy-left-knob', leftStick);
  bindJoystick('#joy-right', '#joy-right-knob', rightStick);

  $('#speed-limit-slider').addEventListener('input', (e) => { manualSpeedLimit = Number(e.target.value); $('#speed-limit-val').textContent = `${manualSpeedLimit} m/s`; });
  $('#gimbal-pitch-slider').addEventListener('input', (e) => { gimbalPitch = Number(e.target.value); $('#gimbal-pitch-val').textContent = `${gimbalPitch}°`; });
  $$('[data-nudge]').forEach((b) => b.addEventListener('click', () => {
    const d = getSelectedDrone();
    if (b.dataset.nudge === 'alt-up') d.alt = Math.min(180, d.alt + 10);
    if (b.dataset.nudge === 'alt-down') d.alt = Math.max(10, d.alt - 10);
    if (b.dataset.nudge === 'hover') { d.vx = 0; d.vy = 0; }
    syncTelemetryDOM();
  }));

  // --------------------------------------------------------------------------
  // Drawer Tabs, Audit Export & Hardware Link
  // --------------------------------------------------------------------------
  function openDrawerTab(tabId) {
    $$('.drawer-tab').forEach((t) => {
      const active = t.id === tabId;
      t.classList.toggle('is-active', active);
      t.setAttribute('aria-selected', String(active));
      const p = $(`#${t.getAttribute('aria-controls')}`);
      p.hidden = !active; p.classList.toggle('is-active', active);
    });
  }
  $$('.drawer-tab').forEach((t) => t.addEventListener('click', () => openDrawerTab(t.id)));
  $('#open-link-btn').addEventListener('click', () => openDrawerTab('dtab-admin'));

  $('#export-log-btn').addEventListener('click', () => {
    const payload = { app: 'SKYHELP AI · 3D GCS', sector: sectorKey, resolution: terrain.getResolutionLabel(), operator, drones, hazards, logs };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = `skyhelp-audit-${sectorKey}.json`; a.click(); URL.revokeObjectURL(url);
  });

  $('#hw-connect-btn').addEventListener('click', () => {
    const url = $('#hw-ws-url').value.trim();
    if (wsClient) { wsClient.close(); wsClient = null; }
    $('#hw-status-msg').textContent = `Connecting to ${url} ...`;
    try {
      wsClient = new WebSocket(url);
      wsClient.onopen = () => { linkMode = 'WS'; $('#conn-status-text').textContent = 'LIVE WS'; $('#hw-status-msg').textContent = `Connected to ${url}.`; addLog('LINK', `Hardware gateway connected: ${url}`); };
      wsClient.onerror = () => { linkMode = 'SIM'; $('#conn-status-text').textContent = 'SIM'; $('#hw-status-msg').textContent = 'Unreachable — remaining on SimulationAdapter.'; };
    } catch {
      linkMode = 'SIM'; $('#hw-status-msg').textContent = 'Invalid WebSocket URL.';
    }
  });
  $('#hw-sim-btn').addEventListener('click', () => {
    if (wsClient) { wsClient.close(); wsClient = null; }
    linkMode = 'SIM'; $('#conn-status-text').textContent = 'SIM';
    $('#hw-status-msg').textContent = 'Status: Simulator active (no real hardware linked).';
  });

  // --------------------------------------------------------------------------
  // Render Loop
  // --------------------------------------------------------------------------
  let lastTs = performance.now();
  let domAcc = 0;

  function frame(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    stepPhysics(dt);
    terrain.render(clockTick);
    renderHudOverlay();
    renderCamera();

    domAcc += dt;
    if (domAcc >= 0.22) {
      domAcc = 0;
      syncTelemetryDOM();
      renderFleetList();
      renderWaypoints();
    }

    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', resizeViewports);
  seedUsers();
  initSector('patna');
  resizeViewports();
  appendAiMessage('bot', 'SKYHELP AI Commander ready. I orchestrate patrol coverage, assign thermal units to hazards, and respond in English or Hinglish. Sign in to unlock drone control.');
  requestAnimationFrame(frame);
})();
