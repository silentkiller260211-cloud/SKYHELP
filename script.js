/* ============================================================================
   SKYHELP GCS — Autonomous & Manual Drone Control Engine (Browser Simulation)
   Modular TelemetryAdapter included for future WebSocket / MAVLink hardware.
   ============================================================================ */

(() => {
  'use strict';

  const WORLD_W = 1000;
  const WORLD_H = 640;
  const GEOFENCE = { x: 45, y: 45, w: 910, h: 550 };
  const HOME_BASE = { x: 500, y: 330 };

  const SECTORS = {
    patna: {
      name: 'Patna Sector',
      baseLat: 25.5941,
      baseLon: 85.1376,
      wind: '4.2 m/s NE',
      riverPts: [[0, 290], [180, 250], [360, 310], [540, 290], [740, 355], [1000, 325]],
      villages: [
        { x: 245, y: 415, r: 44, label: 'Danapur Village' },
        { x: 530, y: 385, r: 38, label: 'Patna East' },
        { x: 755, y: 215, r: 34, label: 'River North' }
      ],
      fields: [
        { x: 110, y: 120, w: 150, h: 90 },
        { x: 320, y: 110, w: 170, h: 85 },
        { x: 600, y: 430, w: 200, h: 110 },
        { x: 140, y: 490, w: 185, h: 80 }
      ],
      initialHazards: [
        { id: 'HZ-101', type: 'Smoke / Fire Signal', x: 735, y: 185, radius: 75, intensity: 0.9, status: 'PENDING', detected: true, detectedBy: 'DRONE-2' }
      ]
    },
    gaya: {
      name: 'Gaya Sector',
      baseLat: 24.7955,
      baseLon: 84.9994,
      wind: '5.8 m/s W',
      riverPts: [[140, 0], [260, 180], [420, 310], [460, 480], [540, 640]],
      villages: [
        { x: 500, y: 330, r: 46, label: 'Gaya Hub' },
        { x: 260, y: 470, r: 32, label: 'Bodh South' },
        { x: 790, y: 175, r: 34, label: 'Hillside Outpost' }
      ],
      fields: [
        { x: 90, y: 200, w: 140, h: 120 },
        { x: 620, y: 360, w: 210, h: 140 },
        { x: 320, y: 80, w: 160, h: 80 }
      ],
      initialHazards: [
        { id: 'HZ-201', type: 'High Heat Spike', x: 795, y: 195, radius: 82, intensity: 0.95, status: 'PENDING', detected: true, detectedBy: 'DRONE-2' }
      ]
    },
    muzaffarpur: {
      name: 'Muzaffarpur Sector',
      baseLat: 26.1197,
      baseLon: 85.3910,
      wind: '3.1 m/s SE',
      riverPts: [[0, 185], [220, 240], [440, 195], [690, 265], [1000, 215]],
      villages: [
        { x: 485, y: 350, r: 42, label: 'Muz. Central' },
        { x: 210, y: 145, r: 36, label: 'Embankment N' },
        { x: 745, y: 465, r: 38, label: 'Orchard Belt' }
      ],
      fields: [
        { x: 100, y: 340, w: 190, h: 130 },
        { x: 620, y: 90, w: 220, h: 90 },
        { x: 350, y: 470, w: 190, h: 95 }
      ],
      initialHazards: [
        { id: 'HZ-301', type: 'Water Level Watch', x: 235, y: 235, radius: 78, intensity: 0.72, status: 'PENDING', detected: true, detectedBy: 'DRONE-3' }
      ]
    }
  };

  // Default autonomous patrol patterns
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
  // State
  // --------------------------------------------------------------------------
  let sectorKey = 'patna';
  let view3D = false;
  let camMode = 'rgb';
  let activeTool = 'goto'; // 'goto' | 'waypoint' | 'hazard'
  let simPaused = false;
  let estopActive = false;
  let zoom = 1;
  let manualSpeedLimit = 14;
  let gimbalPitch = -45;
  let clockTick = 0;

  let operator = { id: 'GUEST', role: 'Viewer' }; // 'Viewer' | 'Authorised Operator' | 'Admin'
  let pendingManualDroneId = null;

  let drones = [];
  let hazards = [];
  let logs = [];
  let nextHazardSeq = 400;

  let selectedDroneId = 'DRONE-1';
  let keys = new Set();
  let leftStick = { x: 0, y: 0 };   // x=yaw, y=alt (up negative on screen)
  let rightStick = { x: 0, y: 0 };  // x=east/west, y=north/south

  // Hardware Link Adapter (Simulation active by default; WebSocket ready)
  let wsClient = null;
  let linkMode = 'SIM'; // 'SIM' | 'WS'

  // DOM helpers
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  const mapCanvas = $('#tactical-canvas');
  const mapCtx = mapCanvas.getContext('2d');
  const camCanvas = $('#camera-canvas');
  const camCtx = camCanvas.getContext('2d');

  // --------------------------------------------------------------------------
  // Helpers & Logging
  // --------------------------------------------------------------------------
  function nowTime() {
    return new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  function addLog(tag, msg, level = 'info') {
    logs.unshift({ time: nowTime(), tag, msg, level });
    if (logs.length > 80) logs.pop();
    renderLogs();
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $('#map-toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2800);
  }

  function worldToLatLon(wx, wy) {
    const s = SECTORS[sectorKey];
    const lat = s.baseLat + ((HOME_BASE.y - wy) / 640) * 0.085;
    const lon = s.baseLon + ((wx - HOME_BASE.x) / 1000) * 0.145;
    return { lat, lon };
  }

  function getSelectedDrone() {
    return drones.find((d) => d.id === selectedDroneId) || drones[0];
  }

  function cloneWaypoints(list) {
    return list.map((w) => ({ x: w.x, y: w.y, alt: w.alt || 95 }));
  }

  function hasControlPermission() {
    return operator.role === 'Authorised Operator' || operator.role === 'Admin';
  }

  function normalizeAngle(rad) {
    while (rad > Math.PI) rad -= Math.PI * 2;
    while (rad < -Math.PI) rad += Math.PI * 2;
    return rad;
  }

  // Forward telemetry/command hook (MAVLink / WebSocket adapter ready)
  function emitCommand(payload) {
    if (linkMode === 'WS' && wsClient && wsClient.readyState === WebSocket.OPEN) {
      wsClient.send(JSON.stringify({ ...payload, operatorId: operator.id, ts: Date.now() }));
    }
  }

  // --------------------------------------------------------------------------
  // Initialization
  // --------------------------------------------------------------------------
  function initSector(key) {
    sectorKey = key;
    const s = SECTORS[key];
    hazards = s.initialHazards.map((h) => ({ ...h }));
    drones = [
      {
        id: 'DRONE-1',
        role: 'Mapping & RGB',
        color: '#19e3ff',
        x: 240, y: 195, alt: 95, targetAlt: 95,
        vx: 0, vy: 0, speed: 0, heading: 0.4,
        battery: 88, mode: 'AUTO',
        wpIndex: 1,
        waypoints: cloneWaypoints(DEFAULT_PATROLS['DRONE-1']),
        trail: [],
        sensors: { temp: 31, smoke: 10, gas: 'Normal', flame: 'None', water: 'Stable' },
        orbitCenter: null, orbitAngle: 0, fenceWarnCooldown: 0
      },
      {
        id: 'DRONE-2',
        role: 'Thermal & Fire',
        color: '#2ee59d',
        x: 685, y: 195, alt: 88, targetAlt: 88,
        vx: 0, vy: 0, speed: 0, heading: 2.1,
        battery: 81, mode: 'AUTO',
        wpIndex: 1,
        waypoints: cloneWaypoints(DEFAULT_PATROLS['DRONE-2']),
        trail: [],
        sensors: { temp: 36, smoke: 28, gas: 'Normal', flame: 'Low', water: 'Stable' },
        orbitCenter: null, orbitAngle: 0, fenceWarnCooldown: 0
      },
      {
        id: 'DRONE-3',
        role: 'Env. Relay',
        color: '#8fb1d4',
        x: 345, y: 310, alt: 115, targetAlt: 115,
        vx: 0, vy: 0, speed: 0, heading: -0.5,
        battery: 94, mode: 'AUTO',
        wpIndex: 1,
        waypoints: cloneWaypoints(DEFAULT_PATROLS['DRONE-3']),
        trail: [],
        sensors: { temp: 29, smoke: 8, gas: 'Normal', flame: 'None', water: 'Stable' },
        orbitCenter: null, orbitAngle: 0, fenceWarnCooldown: 0
      }
    ];
    estopActive = false;
    $('#map-coords-readout').firstElementChild.textContent = `${s.baseLat.toFixed(4)}° N, ${s.baseLon.toFixed(4)}° E`;
    $('#wind-readout').textContent = `WIND ${s.wind}`;
    $$('[data-sector]').forEach((b) => b.classList.toggle('is-active', b.dataset.sector === key));
    addLog('SECTOR', `Loaded ${s.name} — 3 units running Autonomous Patrol.`);
    syncUI();
  }

  // --------------------------------------------------------------------------
  // Projection (2D Top-Down & 3D Isometric Tilt)
  // --------------------------------------------------------------------------
  let mapTransform = { scale: 1, ox: 0, oy: 0, w: 800, h: 520 };

  function resizeMapCanvas() {
    const rect = mapCanvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    mapCanvas.width = Math.max(300, Math.floor(rect.width * dpr));
    mapCanvas.height = Math.max(300, Math.floor(rect.height * dpr));
    mapCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    mapTransform.w = rect.width;
    mapTransform.h = rect.height;
    const baseScale = Math.min(rect.width / (WORLD_W + 40), rect.height / (WORLD_H + 40));
    mapTransform.scale = baseScale * zoom;
    mapTransform.ox = rect.width / 2;
    mapTransform.oy = rect.height / 2 + (view3D ? 18 : 0);
  }

  function worldToScreen(wx, wy, wz = 0) {
    const dx = wx - WORLD_W / 2;
    const dy = wy - WORLD_H / 2;
    const s = mapTransform.scale;
    if (!view3D) {
      return {
        sx: mapTransform.ox + dx * s,
        sy: mapTransform.oy + dy * s
      };
    }
    // Clean isometric-perspective tilt so altitude lifts drones visually off the map
    const tiltY = 0.62;
    const persp = 1 + (dy / 900) * 0.22;
    return {
      sx: mapTransform.ox + dx * s * persp,
      sy: mapTransform.oy + dy * s * tiltY - wz * s * 0.72
    };
  }

  function screenToWorld(sx, sy) {
    const s = mapTransform.scale;
    if (!view3D) {
      return {
        wx: WORLD_W / 2 + (sx - mapTransform.ox) / s,
        wy: WORLD_H / 2 + (sy - mapTransform.oy) / s
      };
    }
    const tiltY = 0.62;
    const dyApprox = (sy - mapTransform.oy) / (s * tiltY);
    const persp = 1 + (dyApprox / 900) * 0.22;
    const dx = (sx - mapTransform.ox) / (s * persp);
    return {
      wx: WORLD_W / 2 + dx,
      wy: WORLD_H / 2 + dyApprox
    };
  }

  // --------------------------------------------------------------------------
  // Physics Loop (Autonomous Patrol + Manual Controls + Sensor Fusion)
  // --------------------------------------------------------------------------
  function stepPhysics(dt) {
    if (simPaused) return;
    clockTick += dt;

    const autoRthOn = $('#rule-auto-rth').checked;
    const geofenceOn = $('#rule-geofence').checked;
    const humanReviewOn = $('#rule-human-review').checked;

    drones.forEach((d) => {
      if (d.fenceWarnCooldown > 0) d.fenceWarnCooldown -= dt;

      if (d.mode === 'LANDED') {
        d.speed = 0;
        d.vx = 0;
        d.vy = 0;
        d.alt = 0;
        return;
      }

      if (estopActive || d.mode === 'HOVER') {
        d.vx *= 0.85;
        d.vy *= 0.85;
        d.speed = Math.hypot(d.vx, d.vy) * 0.22;
        d.battery = Math.max(0, d.battery - dt * 0.08);
        return;
      }

      // Battery drain
      const drain = d.mode === 'MANUAL' ? 0.24 : 0.14;
      d.battery = Math.max(0, d.battery - dt * drain);

      // Auto-RTH safety interlock
      if (autoRthOn && d.battery <= 20 && d.mode !== 'RTH' && d.mode !== 'LAND') {
        d.mode = 'RTH';
        d.targetAlt = 110;
        addLog('SAFETY', `${d.id} battery below 20% — automatic RTH triggered.`, 'warn');
        showToast(`${d.id}: Low battery — Auto-RTH engaged`);
      }

      if (d.battery <= 0.2 && d.mode !== 'LAND') {
        d.mode = 'LAND';
        addLog('SAFETY', `${d.id} battery critical — initiating emergency landing.`, 'danger');
      }

      // Flight behavior by mode
      if (d.mode === 'LAND') {
        d.vx *= 0.82;
        d.vy *= 0.82;
        d.alt = Math.max(0, d.alt - dt * 22);
        d.speed = Math.hypot(d.vx, d.vy) * 0.2;
        if (d.alt <= 0.2) {
          d.alt = 0;
          d.mode = 'LANDED';
          addLog('FLIGHT', `${d.id} landed safely at home/sector ground.`);
        }
      } else if (d.mode === 'MANUAL' && d.id === selectedDroneId) {
        // Combine keyboard + virtual joysticks
        let mx = rightStick.x;
        let my = rightStick.y;
        let yawIn = leftStick.x;
        let altIn = -leftStick.y;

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

        const worldSpeed = manualSpeedLimit * 4.4; // visual speed scaling
        const targetVx = mx * worldSpeed;
        const targetVy = my * worldSpeed;
        d.vx += (targetVx - d.vx) * Math.min(1, dt * 6);
        d.vy += (targetVy - d.vy) * Math.min(1, dt * 6);

        if (Math.abs(yawIn) > 0.05) {
          d.heading = normalizeAngle(d.heading + yawIn * dt * 2.4);
        } else if (Math.hypot(d.vx, d.vy) > 6) {
          const moveHdg = Math.atan2(d.vy, d.vx);
          d.heading = normalizeAngle(d.heading + normalizeAngle(moveHdg - d.heading) * dt * 3.5);
        }

        d.alt = Math.max(10, Math.min(180, d.alt + altIn * dt * 36));
        d.targetAlt = d.alt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.speed = Math.hypot(d.vx, d.vy) / 4.4;
      } else if (d.mode === 'RTH') {
        const dx = HOME_BASE.x - d.x;
        const dy = HOME_BASE.y - d.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 10) {
          d.mode = 'LAND';
          addLog('RTH', `${d.id} reached Home Base — descending to land.`);
        } else {
          const spd = 66;
          d.vx = (dx / dist) * spd;
          d.vy = (dy / dist) * spd;
          d.x += d.vx * dt;
          d.y += d.vy * dt;
          d.alt += (110 - d.alt) * dt * 1.4;
          d.heading = Math.atan2(d.vy, d.vx);
          d.speed = spd / 4.4;
        }
      } else if (d.mode === 'ORBIT' && d.orbitCenter) {
        d.orbitAngle += dt * 0.72;
        const r = 68;
        const tx = d.orbitCenter.x + Math.cos(d.orbitAngle) * r;
        const ty = d.orbitCenter.y + Math.sin(d.orbitAngle) * r;
        const dx = tx - d.x;
        const dy = ty - d.y;
        d.vx = dx * 2.5;
        d.vy = dy * 2.5;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.heading = Math.atan2(d.vy, d.vx);
        d.speed = Math.min(15, Math.hypot(d.vx, d.vy) / 4.4);
      } else {
        // AUTO waypoint patrol
        if (d.waypoints.length === 0) {
          d.vx *= 0.85;
          d.vy *= 0.85;
          d.speed = Math.hypot(d.vx, d.vy) / 4.4;
        } else {
          const wp = d.waypoints[d.wpIndex % d.waypoints.length];
          const dx = wp.x - d.x;
          const dy = wp.y - d.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 14) {
            d.wpIndex = (d.wpIndex + 1) % d.waypoints.length;
          } else {
            const cruise = 52;
            const desiredVx = (dx / dist) * cruise;
            const desiredVy = (dy / dist) * cruise;
            d.vx += (desiredVx - d.vx) * Math.min(1, dt * 4);
            d.vy += (desiredVy - d.vy) * Math.min(1, dt * 4);
            const desiredHdg = Math.atan2(d.vy, d.vx);
            d.heading = normalizeAngle(d.heading + normalizeAngle(desiredHdg - d.heading) * dt * 4.5);
            d.x += d.vx * dt;
            d.y += d.vy * dt;
            d.alt += ((wp.alt || 95) - d.alt) * dt * 1.2;
            d.speed = Math.hypot(d.vx, d.vy) / 4.4;
          }
        }
      }

      // Geofence enforcement
      if (geofenceOn) {
        let clamped = false;
        if (d.x < GEOFENCE.x) { d.x = GEOFENCE.x; d.vx = Math.max(0, d.vx); clamped = true; }
        if (d.x > GEOFENCE.x + GEOFENCE.w) { d.x = GEOFENCE.x + GEOFENCE.w; d.vx = Math.min(0, d.vx); clamped = true; }
        if (d.y < GEOFENCE.y) { d.y = GEOFENCE.y; d.vy = Math.max(0, d.vy); clamped = true; }
        if (d.y > GEOFENCE.y + GEOFENCE.h) { d.y = GEOFENCE.y + GEOFENCE.h; d.vy = Math.min(0, d.vy); clamped = true; }
        if (clamped && d.fenceWarnCooldown <= 0) {
          d.fenceWarnCooldown = 4;
          addLog('GEOFENCE', `${d.id} held inside safe operational boundary.`, 'warn');
        }
      }

      // Trail ring buffer
      if (d.trail.length === 0 || Math.hypot(d.trail[d.trail.length - 1].x - d.x, d.trail[d.trail.length - 1].y - d.y) > 8) {
        d.trail.push({ x: d.x, y: d.y });
        if (d.trail.length > 42) d.trail.shift();
      }

      // Sensor fusion calculation from distance to active hazards
      let maxHeat = 0;
      let nearestHz = null;
      hazards.forEach((h) => {
        if (h.status === 'DISMISSED') return;
        const dist = Math.hypot(d.x - h.x, d.y - h.y);
        const prox = Math.exp(-Math.pow(dist / (h.radius * 1.35), 2)) * h.intensity;
        if (prox > maxHeat) {
          maxHeat = prox;
          nearestHz = h;
        }
        // Autonomous detection scan
        if (!h.detected && dist < 135) {
          h.detected = true;
          h.detectedBy = d.id;
          h.status = humanReviewOn ? 'PENDING' : 'VERIFIED';
          addLog('AI-DETECT', `${d.id} detected ${h.type} (${h.id}) — ${humanReviewOn ? 'awaiting human review' : 'auto-flagged'}.`, 'warn');
          showToast(`${d.id} detected ${h.type}!`);
          renderAlerts();
        }
      });

      const isWater = nearestHz && nearestHz.type.toLowerCase().includes('water');
      const tempVal = isWater ? 29.2 + maxHeat * 2 : 30.8 + maxHeat * 34;
      const smokeVal = isWater ? 8 + maxHeat * 6 : Math.round(9 + maxHeat * 86);
      d.sensors = {
        temp: tempVal,
        smoke: smokeVal,
        gas: isWater ? 'Normal' : maxHeat > 0.55 ? 'CO Spike' : maxHeat > 0.25 ? 'Trace' : 'Normal',
        flame: isWater ? 'None' : maxHeat > 0.62 ? 'High' : maxHeat > 0.28 ? 'Watch' : 'None',
        water: isWater && maxHeat > 0.35 ? 'Elevated' : 'Stable'
      };
    });
  }

  // --------------------------------------------------------------------------
  // Render Tactical Map Canvas (2D & 3D Tilt)
  // --------------------------------------------------------------------------
  function renderMap() {
    const { w, h } = mapTransform;
    const s = SECTORS[sectorKey];
    mapCtx.clearRect(0, 0, w, h);

    // Subtle deep aerospace radial backdrop
    const bgGrad = mapCtx.createRadialGradient(w * 0.5, h * 0.45, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    bgGrad.addColorStop(0, '#0a1936');
    bgGrad.addColorStop(1, '#040917');
    mapCtx.fillStyle = bgGrad;
    mapCtx.fillRect(0, 0, w, h);

    // Draw world map plane border + subtle terrain contours
    const p1 = worldToScreen(0, 0);
    const p2 = worldToScreen(WORLD_W, 0);
    const p3 = worldToScreen(WORLD_W, WORLD_H);
    const p4 = worldToScreen(0, WORLD_H);
    mapCtx.beginPath();
    mapCtx.moveTo(p1.sx, p1.sy);
    mapCtx.lineTo(p2.sx, p2.sy);
    mapCtx.lineTo(p3.sx, p3.sy);
    mapCtx.lineTo(p4.sx, p4.sy);
    mapCtx.closePath();
    mapCtx.fillStyle = 'rgba(10, 26, 54, 0.55)';
    mapCtx.fill();
    mapCtx.strokeStyle = 'rgba(25, 227, 255, 0.16)';
    mapCtx.lineWidth = 1;
    mapCtx.stroke();

    // Subtle coordinate grid lines on map plane
    mapCtx.strokeStyle = 'rgba(25, 227, 255, 0.06)';
    mapCtx.lineWidth = 1;
    for (let x = 100; x < WORLD_W; x += 100) {
      const a = worldToScreen(x, 0);
      const b = worldToScreen(x, WORLD_H);
      mapCtx.beginPath();
      mapCtx.moveTo(a.sx, a.sy);
      mapCtx.lineTo(b.sx, b.sy);
      mapCtx.stroke();
    }
    for (let y = 80; y < WORLD_H; y += 80) {
      const a = worldToScreen(0, y);
      const b = worldToScreen(WORLD_W, y);
      mapCtx.beginPath();
      mapCtx.moveTo(a.sx, a.sy);
      mapCtx.lineTo(b.sx, b.sy);
      mapCtx.stroke();
    }

    // Geofence safe zone rectangle
    const gf1 = worldToScreen(GEOFENCE.x, GEOFENCE.y);
    const gf2 = worldToScreen(GEOFENCE.x + GEOFENCE.w, GEOFENCE.y);
    const gf3 = worldToScreen(GEOFENCE.x + GEOFENCE.w, GEOFENCE.y + GEOFENCE.h);
    const gf4 = worldToScreen(GEOFENCE.x, GEOFENCE.y + GEOFENCE.h);
    mapCtx.save();
    mapCtx.setLineDash([7, 6]);
    mapCtx.beginPath();
    mapCtx.moveTo(gf1.sx, gf1.sy);
    mapCtx.lineTo(gf2.sx, gf2.sy);
    mapCtx.lineTo(gf3.sx, gf3.sy);
    mapCtx.lineTo(gf4.sx, gf4.sy);
    mapCtx.closePath();
    mapCtx.strokeStyle = $('#rule-geofence').checked ? 'rgba(46, 229, 157, 0.35)' : 'rgba(255,255,255,0.12)';
    mapCtx.lineWidth = 1.4;
    mapCtx.stroke();
    mapCtx.restore();

    // Agricultural fields
    s.fields.forEach((f) => {
      const a = worldToScreen(f.x, f.y);
      const b = worldToScreen(f.x + f.w, f.y);
      const c = worldToScreen(f.x + f.w, f.y + f.h);
      const d = worldToScreen(f.x, f.y + f.h);
      mapCtx.beginPath();
      mapCtx.moveTo(a.sx, a.sy);
      mapCtx.lineTo(b.sx, b.sy);
      mapCtx.lineTo(c.sx, c.sy);
      mapCtx.lineTo(d.sx, d.sy);
      mapCtx.closePath();
      mapCtx.fillStyle = 'rgba(46, 229, 157, 0.07)';
      mapCtx.fill();
      mapCtx.strokeStyle = 'rgba(46, 229, 157, 0.16)';
      mapCtx.stroke();
    });

    // River curve
    mapCtx.save();
    mapCtx.beginPath();
    s.riverPts.forEach(([rx, ry], idx) => {
      const pt = worldToScreen(rx, ry);
      if (idx === 0) mapCtx.moveTo(pt.sx, pt.sy);
      else mapCtx.lineTo(pt.sx, pt.sy);
    });
    mapCtx.strokeStyle = 'rgba(25, 227, 255, 0.24)';
    mapCtx.lineWidth = 24 * mapTransform.scale;
    mapCtx.lineCap = 'round';
    mapCtx.lineJoin = 'round';
    mapCtx.stroke();
    mapCtx.strokeStyle = 'rgba(25, 227, 255, 0.55)';
    mapCtx.lineWidth = 2.5 * mapTransform.scale;
    mapCtx.stroke();
    mapCtx.restore();

    // Villages
    s.villages.forEach((v) => {
      const pt = worldToScreen(v.x, v.y);
      mapCtx.beginPath();
      mapCtx.ellipse(pt.sx, pt.sy, v.r * mapTransform.scale, v.r * mapTransform.scale * (view3D ? 0.62 : 1), 0, 0, Math.PI * 2);
      mapCtx.fillStyle = 'rgba(255, 200, 120, 0.06)';
      mapCtx.fill();
      mapCtx.strokeStyle = 'rgba(255, 200, 120, 0.22)';
      mapCtx.lineWidth = 1;
      mapCtx.stroke();

      mapCtx.font = '600 10px "Plus Jakarta Sans", sans-serif';
      mapCtx.fillStyle = 'rgba(220, 232, 248, 0.62)';
      mapCtx.textAlign = 'center';
      mapCtx.fillText(v.label, pt.sx, pt.sy + 4);
    });

    // Home Base Hub
    const hp = worldToScreen(HOME_BASE.x, HOME_BASE.y);
    mapCtx.beginPath();
    mapCtx.arc(hp.sx, hp.sy, 11 * Math.max(0.75, mapTransform.scale), 0, Math.PI * 2);
    mapCtx.fillStyle = 'rgba(46, 229, 157, 0.14)';
    mapCtx.fill();
    mapCtx.strokeStyle = '#2ee59d';
    mapCtx.lineWidth = 1.6;
    mapCtx.stroke();
    mapCtx.font = '700 10px "JetBrains Mono", monospace';
    mapCtx.fillStyle = '#2ee59d';
    mapCtx.textAlign = 'center';
    mapCtx.fillText('H · BASE', hp.sx, hp.sy + 23);

    // Hazards
    hazards.forEach((hz) => {
      if (hz.status === 'DISMISSED') return;
      const pt = worldToScreen(hz.x, hz.y);
      const pulse = 0.88 + Math.sin(clockTick * 3.8) * 0.12;
      const isWater = hz.type.toLowerCase().includes('water');
      const col = hz.status === 'VERIFIED' ? '46, 229, 157' : isWater ? '25, 227, 255' : '239, 68, 68';
      const grad = mapCtx.createRadialGradient(pt.sx, pt.sy, 4, pt.sx, pt.sy, hz.radius * mapTransform.scale * pulse);
      grad.addColorStop(0, `rgba(${col}, 0.42)`);
      grad.addColorStop(1, `rgba(${col}, 0)`);
      mapCtx.fillStyle = grad;
      mapCtx.beginPath();
      mapCtx.ellipse(pt.sx, pt.sy, hz.radius * mapTransform.scale * pulse, hz.radius * mapTransform.scale * pulse * (view3D ? 0.62 : 1), 0, 0, Math.PI * 2);
      mapCtx.fill();

      mapCtx.beginPath();
      mapCtx.arc(pt.sx, pt.sy, 6, 0, Math.PI * 2);
      mapCtx.fillStyle = hz.status === 'VERIFIED' ? '#2ee59d' : isWater ? '#19e3ff' : '#ef4444';
      mapCtx.fill();
      mapCtx.strokeStyle = '#ffffff';
      mapCtx.lineWidth = 1.5;
      mapCtx.stroke();

      mapCtx.font = '700 10px "JetBrains Mono", monospace';
      mapCtx.fillStyle = '#ffffff';
      mapCtx.textAlign = 'center';
      mapCtx.fillText(hz.detected ? `${hz.id} · ${hz.status}` : `${hz.id} (UNSCANNED)`, pt.sx, pt.sy - 12);
    });

    // Drone paths, waypoints, shadows, and bodies
    drones.forEach((d) => {
      const isSel = d.id === selectedDroneId;

      // Planned waypoints for AUTO mode
      if (d.waypoints.length > 0 && (isSel || d.mode === 'AUTO')) {
        mapCtx.save();
        mapCtx.setLineDash([4, 5]);
        mapCtx.strokeStyle = isSel ? 'rgba(25, 227, 255, 0.5)' : 'rgba(255, 255, 255, 0.14)';
        mapCtx.lineWidth = isSel ? 1.5 : 1;
        mapCtx.beginPath();
        d.waypoints.forEach((wp, i) => {
          const pt = worldToScreen(wp.x, wp.y);
          if (i === 0) mapCtx.moveTo(pt.sx, pt.sy);
          else mapCtx.lineTo(pt.sx, pt.sy);
        });
        if (d.waypoints.length > 2) mapCtx.closePath();
        mapCtx.stroke();
        mapCtx.restore();

        if (isSel) {
          d.waypoints.forEach((wp, i) => {
            const pt = worldToScreen(wp.x, wp.y);
            const activeWp = i === (d.wpIndex % d.waypoints.length);
            mapCtx.beginPath();
            mapCtx.arc(pt.sx, pt.sy, activeWp ? 6 : 4, 0, Math.PI * 2);
            mapCtx.fillStyle = activeWp ? '#19e3ff' : '#081229';
            mapCtx.fill();
            mapCtx.strokeStyle = '#19e3ff';
            mapCtx.lineWidth = 1.4;
            mapCtx.stroke();
            mapCtx.font = '700 9px "JetBrains Mono", monospace';
            mapCtx.fillStyle = '#a6b7d1';
            mapCtx.textAlign = 'center';
            mapCtx.fillText(`W${i + 1}`, pt.sx, pt.sy - 9);
          });
        }
      }

      // Flight trail
      if (d.trail.length > 1) {
        mapCtx.beginPath();
        d.trail.forEach((tr, i) => {
          const pt = worldToScreen(tr.x, tr.y);
          if (i === 0) mapCtx.moveTo(pt.sx, pt.sy);
          else mapCtx.lineTo(pt.sx, pt.sy);
        });
        mapCtx.strokeStyle = d.mode === 'MANUAL' ? 'rgba(245, 158, 11, 0.55)' : `${d.color}66`;
        mapCtx.lineWidth = isSel ? 2 : 1.2;
        mapCtx.stroke();
      }

      const ground = worldToScreen(d.x, d.y, 0);
      const air = worldToScreen(d.x, d.y, d.alt);

      // Scan footprint ring on ground
      if (d.alt > 2) {
        mapCtx.beginPath();
        mapCtx.ellipse(ground.sx, ground.sy, (44 + d.alt * 0.35) * mapTransform.scale, (44 + d.alt * 0.35) * mapTransform.scale * (view3D ? 0.62 : 1), 0, 0, Math.PI * 2);
        mapCtx.strokeStyle = isSel ? 'rgba(25, 227, 255, 0.28)' : 'rgba(255, 255, 255, 0.08)';
        mapCtx.lineWidth = 1;
        mapCtx.stroke();
      }

      // Altitude drop line in 3D view
      if (view3D && d.alt > 2) {
        mapCtx.beginPath();
        mapCtx.moveTo(ground.sx, ground.sy);
        mapCtx.lineTo(air.sx, air.sy);
        mapCtx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
        mapCtx.lineWidth = 1;
        mapCtx.stroke();

        mapCtx.beginPath();
        mapCtx.arc(ground.sx, ground.sy, 3, 0, Math.PI * 2);
        mapCtx.fillStyle = 'rgba(255, 255, 255, 0.35)';
        mapCtx.fill();
      }

      // Heading cone
      if (d.alt > 2) {
        mapCtx.save();
        mapCtx.translate(air.sx, air.sy);
        mapCtx.rotate(d.heading);
        mapCtx.beginPath();
        mapCtx.moveTo(0, 0);
        mapCtx.arc(0, 0, 42 * Math.max(0.7, mapTransform.scale), -0.38, 0.38);
        mapCtx.closePath();
        mapCtx.fillStyle = d.mode === 'MANUAL' ? 'rgba(245, 158, 11, 0.16)' : 'rgba(25, 227, 255, 0.14)';
        mapCtx.fill();
        mapCtx.restore();
      }

      // Drone body marker
      const bodyColor = estopActive ? '#ef4444' : d.mode === 'MANUAL' ? '#f59e0b' : d.mode === 'RTH' ? '#2ee59d' : d.color;
      mapCtx.save();
      mapCtx.translate(air.sx, air.sy);
      mapCtx.rotate(d.heading);

      if (isSel) {
        mapCtx.beginPath();
        mapCtx.arc(0, 0, 16, 0, Math.PI * 2);
        mapCtx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
        mapCtx.lineWidth = 1.4;
        mapCtx.stroke();
      }

      // 4 rotor arms
      mapCtx.strokeStyle = '#ffffff';
      mapCtx.lineWidth = 1.8;
      mapCtx.beginPath();
      mapCtx.moveTo(-7, -7); mapCtx.lineTo(7, 7);
      mapCtx.moveTo(-7, 7); mapCtx.lineTo(7, -7);
      mapCtx.stroke();

      // Rotor rings
      const spin = d.alt > 2 && !simPaused ? clockTick * 18 : 0;
      [[-7, -7], [7, -7], [-7, 7], [7, 7]].forEach(([rx, ry]) => {
        mapCtx.beginPath();
        mapCtx.arc(rx, ry, 4.2, spin, spin + Math.PI * 1.4);
        mapCtx.strokeStyle = bodyColor;
        mapCtx.lineWidth = 1.5;
        mapCtx.stroke();
      });

      // Nose pointer triangle
      mapCtx.beginPath();
      mapCtx.moveTo(10, 0);
      mapCtx.lineTo(-4, -4.5);
      mapCtx.lineTo(-4, 4.5);
      mapCtx.closePath();
      mapCtx.fillStyle = bodyColor;
      mapCtx.fill();
      mapCtx.restore();

      // Drone label pill
      mapCtx.font = '700 10px "JetBrains Mono", monospace';
      mapCtx.textAlign = 'center';
      mapCtx.fillStyle = isSel ? '#ffffff' : '#b4c2d8';
      mapCtx.fillText(`${d.id} · ${Math.round(d.alt)}m`, air.sx, air.sy - 20);
    });
  }

  // --------------------------------------------------------------------------
  // Render Live Synthetic Drone Camera Feed (RGB / THERMAL)
  // --------------------------------------------------------------------------
  function renderCamera() {
    const d = getSelectedDrone();
    const s = SECTORS[sectorKey];
    const cw = camCanvas.width;
    const ch = camCanvas.height;
    const isThermal = camMode === 'thermal';

    // Background terrain tone
    camCtx.fillStyle = isThermal ? '#0b0e2e' : '#0b1824';
    camCtx.fillRect(0, 0, cw, ch);

    const viewScale = Math.max(0.9, 2.3 - (d.alt / 130)); // lower altitude zooms in
    const pitchShift = (gimbalPitch + 90) * 0.45;

    camCtx.save();
    camCtx.translate(cw / 2, ch / 2 + pitchShift * 0.35);
    camCtx.rotate(-d.heading - Math.PI / 2);
    camCtx.scale(viewScale, viewScale);
    camCtx.translate(-d.x, -d.y);

    // Fields
    s.fields.forEach((f) => {
      camCtx.fillStyle = isThermal ? '#16204f' : '#122c24';
      camCtx.fillRect(f.x, f.y, f.w, f.h);
      camCtx.strokeStyle = isThermal ? 'rgba(90, 120, 220, 0.25)' : 'rgba(46, 229, 157, 0.14)';
      camCtx.strokeRect(f.x, f.y, f.w, f.h);
    });

    // River
    camCtx.beginPath();
    s.riverPts.forEach(([rx, ry], i) => {
      if (i === 0) camCtx.moveTo(rx, ry);
      else camCtx.lineTo(rx, ry);
    });
    camCtx.strokeStyle = isThermal ? '#041d4a' : '#0a334e';
    camCtx.lineWidth = 28;
    camCtx.lineCap = 'round';
    camCtx.stroke();

    // Village buildings
    s.villages.forEach((v) => {
      for (let i = 0; i < 9; i++) {
        const ang = i * 0.72;
        const dist = (i % 3) * 12;
        const bx = v.x + Math.cos(ang) * dist;
        const by = v.y + Math.sin(ang) * dist;
        camCtx.fillStyle = isThermal ? '#2d2d6b' : '#2c3642';
        camCtx.fillRect(bx - 5, by - 4, 10, 8);
        if (!isThermal && i % 2 === 0) {
          camCtx.fillStyle = 'rgba(255, 195, 95, 0.75)';
          camCtx.fillRect(bx - 1, by - 1, 2.2, 2.2);
        }
      }
    });

    // Hazards (glowing fire / smoke or water plume)
    hazards.forEach((hz) => {
      if (hz.status === 'DISMISSED') return;
      const isWater = hz.type.toLowerCase().includes('water');
      const r = hz.radius * 0.55 * (0.94 + Math.sin(clockTick * 6) * 0.06);
      const grad = camCtx.createRadialGradient(hz.x, hz.y, 2, hz.x, hz.y, r);
      if (isThermal) {
        if (isWater) {
          grad.addColorStop(0, '#00e5ff');
          grad.addColorStop(0.5, 'rgba(0, 120, 255, 0.6)');
          grad.addColorStop(1, 'rgba(0, 0, 80, 0)');
        } else {
          grad.addColorStop(0, '#ffffff');
          grad.addColorStop(0.25, '#ffee32');
          grad.addColorStop(0.55, '#ff4d00');
          grad.addColorStop(1, 'rgba(120, 0, 90, 0)');
        }
      } else {
        if (isWater) {
          grad.addColorStop(0, 'rgba(25, 227, 255, 0.55)');
          grad.addColorStop(1, 'rgba(10, 50, 80, 0)');
        } else {
          grad.addColorStop(0, 'rgba(255, 175, 45, 0.95)');
          grad.addColorStop(0.4, 'rgba(230, 80, 20, 0.65)');
          grad.addColorStop(1, 'rgba(30, 35, 45, 0)');
        }
      }
      camCtx.fillStyle = grad;
      camCtx.beginPath();
      camCtx.arc(hz.x, hz.y, r, 0, Math.PI * 2);
      camCtx.fill();

      // Smoke plume drifting NE
      if (!isThermal && !isWater) {
        camCtx.fillStyle = 'rgba(25, 30, 38, 0.5)';
        for (let i = 1; i <= 4; i++) {
          camCtx.beginPath();
          camCtx.arc(hz.x + i * 10 + Math.sin(clockTick + i) * 3, hz.y - i * 8, 8 + i * 4, 0, Math.PI * 2);
          camCtx.fill();
        }
      }
    });

    camCtx.restore();

    // Subtle scanline vignette + aviation crosshair HUD
    camCtx.strokeStyle = isThermal ? 'rgba(255, 230, 80, 0.55)' : 'rgba(25, 227, 255, 0.55)';
    camCtx.lineWidth = 1;
    const cx = cw / 2;
    const cy = ch / 2;
    camCtx.beginPath();
    camCtx.moveTo(cx - 16, cy); camCtx.lineTo(cx - 5, cy);
    camCtx.moveTo(cx + 5, cy); camCtx.lineTo(cx + 16, cy);
    camCtx.moveTo(cx, cy - 16); camCtx.lineTo(cx, cy - 5);
    camCtx.moveTo(cx, cy + 5); camCtx.lineTo(cx, cy + 16);
    camCtx.stroke();

    // Bottom HUD bar inside camera viewport
    camCtx.fillStyle = 'rgba(3, 7, 20, 0.72)';
    camCtx.fillRect(0, ch - 22, cw, 22);
    camCtx.font = '600 10px "JetBrains Mono", monospace';
    camCtx.fillStyle = '#e6eefc';
    camCtx.textAlign = 'left';
    const hdgDeg = ((Math.round((d.heading * 180) / Math.PI) + 90) % 360 + 360) % 360;
    camCtx.fillText(`HDG ${String(hdgDeg).padStart(3, '0')}°  ALT ${Math.round(d.alt)}m  GIM ${gimbalPitch}°`, 8, ch - 7);
    camCtx.textAlign = 'right';
    camCtx.fillStyle = isThermal ? '#fbbf24' : '#2ee59d';
    camCtx.fillText(d.sensors.flame !== 'None' ? 'HOTSPOT' : 'CLEAR', cw - 8, ch - 7);
  }

  // --------------------------------------------------------------------------
  // UI Sync & Lists
  // --------------------------------------------------------------------------
  function renderFleetList() {
    $('#fleet-list').innerHTML = drones.map((d) => {
      const battClass = d.battery < 20 ? 'is-low' : d.battery < 40 ? 'is-warn' : '';
      const modeClass = estopActive ? 'mode-estop' : d.mode === 'MANUAL' ? 'mode-manual' : d.mode === 'RTH' ? 'mode-rth' : d.mode === 'LANDED' ? 'mode-landed' : 'mode-auto';
      const modeText = estopActive ? 'ESTOP' : d.mode;
      return `
        <button type="button" class="drone-card ${d.id === selectedDroneId ? 'is-selected' : ''}" data-select-drone="${d.id}" role="option" aria-selected="${d.id === selectedDroneId}">
          <div class="drone-card-top">
            <span class="drone-card-id">${d.id}</span>
            <span class="mode-chip ${modeClass}">${modeText}</span>
          </div>
          <span class="drone-card-role">${d.role}</span>
          <div class="drone-card-stats">
            <span>ALT ${Math.round(d.alt)}m</span>
            <span>${d.speed.toFixed(1)} m/s</span>
            <span>${Math.round(d.battery)}%</span>
          </div>
          <div class="batt-track"><div class="batt-fill ${battClass}" style="width:${d.battery}%"></div></div>
        </button>
      `;
    }).join('');

    $$('[data-select-drone]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedDroneId = btn.dataset.selectDrone;
        syncUI();
      });
    });

    const onlineCount = drones.filter((d) => d.mode !== 'LANDED').length;
    $('#fleet-online-count').textContent = `${onlineCount} / ${drones.length} Airborne`;
  }

  function renderWaypoints() {
    const d = getSelectedDrone();
    $('#wp-count-label').textContent = `${d.waypoints.length} WPs`;
    if (d.waypoints.length === 0) {
      $('#wp-list').innerHTML = `<li class="wp-item"><span>No waypoints queued. Click "+ Waypoint" on map.</span></li>`;
      return;
    }
    $('#wp-list').innerHTML = d.waypoints.map((wp, i) => {
      const ll = worldToLatLon(wp.x, wp.y);
      const isTarget = d.mode === 'AUTO' && i === (d.wpIndex % d.waypoints.length);
      return `<li class="wp-item ${isTarget ? 'is-target' : ''}"><span>WP-${i + 1}${isTarget ? ' →' : ''}</span><span>${ll.lat.toFixed(4)}, ${ll.lon.toFixed(4)}</span></li>`;
    }).join('');
  }

  function renderAlerts() {
    const pending = hazards.filter((h) => h.detected && h.status === 'PENDING').length;
    $('#alerts-count-badge').textContent = String(pending);

    const visible = hazards.filter((h) => h.detected);
    if (visible.length === 0) {
      $('#alerts-list').innerHTML = `<p class="muted-xs">No detected hazards yet. Click <strong>+ Test Hazard</strong> on the map to test autonomous detection.</p>`;
      return;
    }

    $('#alerts-list').innerHTML = visible.map((hz) => {
      const ll = worldToLatLon(hz.x, hz.y);
      const cls = hz.status === 'VERIFIED' ? 'is-verified' : hz.status === 'DISMISSED' ? 'is-dismissed' : '';
      return `
        <div class="alert-card ${cls}">
          <div class="alert-card-head">
            <span>${hz.type}</span>
            <span class="alert-badge">${hz.status}</span>
          </div>
          <div class="alert-card-meta">${hz.id} · By ${hz.detectedBy} · ${ll.lat.toFixed(4)}, ${ll.lon.toFixed(4)}</div>
          <div class="alert-actions">
            <button type="button" class="cmd-btn cmd-btn-xs" data-inspect-hz="${hz.id}">Inspect</button>
            <button type="button" class="cmd-btn cmd-btn-xs cmd-btn-cyan" data-verify-hz="${hz.id}" ${hz.status === 'VERIFIED' ? 'disabled' : ''}>Verify</button>
            <button type="button" class="cmd-btn cmd-btn-xs" data-dismiss-hz="${hz.id}" ${hz.status === 'DISMISSED' ? 'disabled' : ''}>Dismiss</button>
          </div>
        </div>
      `;
    }).join('');

    $$('[data-inspect-hz]').forEach((b) => {
      b.addEventListener('click', () => {
        const hz = hazards.find((h) => h.id === b.dataset.inspectHz);
        if (!hz) return;
        const d = getSelectedDrone();
        if (d.mode === 'LANDED') { d.alt = 40; }
        d.mode = 'AUTO';
        d.waypoints = [{ x: hz.x, y: hz.y, alt: 78 }, { x: hz.x + 55, y: hz.y + 45, alt: 82 }, { x: hz.x - 55, y: hz.y + 45, alt: 82 }];
        d.wpIndex = 0;
        addLog('DISPATCH', `${d.id} dispatched autonomously to inspect ${hz.id}.`);
        showToast(`${d.id} heading to inspect ${hz.id}`);
        syncUI();
      });
    });

    $$('[data-verify-hz]').forEach((b) => {
      b.addEventListener('click', () => {
        if (!requireAuth(() => b.click())) return;
        const hz = hazards.find((h) => h.id === b.dataset.verifyHz);
        if (!hz) return;
        hz.status = 'VERIFIED';
        addLog('VERIFY', `${operator.id} confirmed ${hz.id} (${hz.type}) for response team.`);
        renderAlerts();
      });
    });

    $$('[data-dismiss-hz]').forEach((b) => {
      b.addEventListener('click', () => {
        if (!requireAuth(() => b.click())) return;
        const hz = hazards.find((h) => h.id === b.dataset.dismissHz);
        if (!hz) return;
        hz.status = 'DISMISSED';
        addLog('DISMISS', `${operator.id} dismissed ${hz.id} as cleared.`);
        renderAlerts();
      });
    });
  }

  function renderLogs() {
    $('#log-list').innerHTML = logs.slice(0, 30).map((l) => `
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

    const battEl = $('#t-batt');
    battEl.textContent = `${Math.round(d.battery)}%`;
    battEl.className = d.battery < 20 ? 'is-danger' : d.battery < 40 ? 'is-alert' : 'is-ok';

    const tempEl = $('#t-temp');
    tempEl.textContent = `${d.sensors.temp.toFixed(1)} °C`;
    tempEl.className = d.sensors.temp > 42 ? 'is-danger' : d.sensors.temp > 36 ? 'is-alert' : '';

    const smokeEl = $('#t-smoke');
    smokeEl.textContent = `${d.sensors.smoke}%`;
    smokeEl.className = d.sensors.smoke > 60 ? 'is-danger' : d.sensors.smoke > 30 ? 'is-alert' : 'is-ok';

    const gasEl = $('#t-gas');
    gasEl.textContent = d.sensors.gas;
    gasEl.className = d.sensors.gas === 'CO Spike' ? 'is-danger' : d.sensors.gas === 'Trace' ? 'is-alert' : 'is-ok';

    const flameEl = $('#t-flame');
    flameEl.textContent = d.sensors.flame;
    flameEl.className = d.sensors.flame === 'High' ? 'is-danger' : d.sensors.flame === 'Watch' ? 'is-alert' : 'is-ok';
  }

  function syncUI() {
    const d = getSelectedDrone();
    $('#selected-drone-tag').textContent = d.id;
    $$('.seg-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.mode === d.mode));
    $('#manual-dock').hidden = d.mode !== 'MANUAL';
    $('.map-viewport').classList.toggle('has-manual', d.mode === 'MANUAL');
    $('#manual-lock-badge').textContent = `MANUAL ACTIVE · ${operator.id} (${operator.role})`;
    $('#op-role-label').textContent = operator.role === 'Viewer' ? 'Viewer (Read-Only)' : `${operator.id} · ${operator.role}`;
    $('#op-action-tag').textContent = operator.role === 'Viewer' ? 'Sign In' : 'Switch';
    $('#cam-status-tag').textContent = `SYNTHETIC FEED · ${camMode.toUpperCase()}`;
    renderFleetList();
    renderWaypoints();
    renderAlerts();
    syncTelemetryDOM();
  }

  // --------------------------------------------------------------------------
  // Authentication Gate
  // --------------------------------------------------------------------------
  const authModal = $('#auth-modal');
  let afterAuthAction = null;

  function requireAuth(callback) {
    if (hasControlPermission()) return true;
    afterAuthAction = callback || null;
    $('#auth-error').hidden = true;
    authModal.hidden = false;
    $('#auth-operator-id').focus();
    return false;
  }

  $('#operator-auth-btn').addEventListener('click', () => {
    afterAuthAction = null;
    $('#auth-error').hidden = true;
    authModal.hidden = false;
  });

  function closeAuthModal() {
    authModal.hidden = true;
    pendingManualDroneId = null;
  }

  $('#auth-modal-close').addEventListener('click', closeAuthModal);
  $('#auth-cancel-btn').addEventListener('click', closeAuthModal);
  authModal.addEventListener('click', (e) => {
    if (e.target === authModal) closeAuthModal();
  });

  $('#auth-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = $('#auth-operator-id').value.trim() || 'OP-01';
    const role = $('#auth-role-select').value;

    if (role === 'Viewer') {
      operator = { id, role };
      $('#auth-error').textContent = 'Viewer role is read-only. Select Authorised Operator or Admin to control drones.';
      $('#auth-error').hidden = false;
      addLog('AUTH', `Read-only session (${id}) blocked from flight control.`, 'warn');
      syncUI();
      return;
    }

    operator = { id, role };
    addLog('AUTH', `${id} authenticated as ${role}. Single-operator control enabled.`);
    const cb = afterAuthAction;
    const manualId = pendingManualDroneId;
    afterAuthAction = null;
    pendingManualDroneId = null;
    authModal.hidden = true;

    if (manualId) {
      selectedDroneId = manualId;
      activateMode('MANUAL');
    } else if (cb) {
      cb();
    }
    syncUI();
  });

  // --------------------------------------------------------------------------
  // Mode & Flight Commands
  // --------------------------------------------------------------------------
  function activateMode(mode) {
    const d = getSelectedDrone();
    if (mode === 'MANUAL') {
      if (!hasControlPermission()) {
        pendingManualDroneId = d.id;
        requireAuth();
        return;
      }
      estopActive = false;
      if (d.alt < 12) d.alt = 45;
      d.mode = 'MANUAL';
      d.orbitCenter = null;
      addLog('MODE', `${d.id} switched to MANUAL by ${operator.id}.`, 'warn');
      showToast(`${d.id} MANUAL — Use WASD / Arrows or joysticks`);
    } else if (mode === 'RTH') {
      if (!requireAuth(() => activateMode('RTH'))) return;
      estopActive = false;
      d.mode = 'RTH';
      d.orbitCenter = null;
      addLog('MODE', `${d.id} returning to Home Base (RTH).`);
      showToast(`${d.id}: Returning to Home Base`);
    } else {
      estopActive = false;
      if (d.alt < 12) d.alt = 85;
      d.mode = 'AUTO';
      d.orbitCenter = null;
      addLog('MODE', `${d.id} switched to AUTO autonomous patrol.`);
      showToast(`${d.id}: Autonomous Patrol Active`);
    }
    emitCommand({ type: 'COMMAND', droneId: d.id, mode: d.mode });
    syncUI();
  }

  $$('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => activateMode(btn.dataset.mode));
  });

  $('#exit-manual-btn').addEventListener('click', () => activateMode('AUTO'));

  $('#cmd-takeoff').addEventListener('click', () => {
    if (!requireAuth(() => $('#cmd-takeoff').click())) return;
    const d = getSelectedDrone();
    estopActive = false;
    d.alt = Math.max(d.alt, 65);
    d.mode = 'AUTO';
    addLog('FLIGHT', `${d.id} takeoff commanded — climbing to ${Math.round(d.alt)}m.`);
    syncUI();
  });

  $('#cmd-hover').addEventListener('click', () => {
    if (!requireAuth(() => $('#cmd-hover').click())) return;
    const d = getSelectedDrone();
    d.mode = 'HOVER';
    addLog('FLIGHT', `${d.id} holding GPS hover position.`);
    syncUI();
  });

  $('#cmd-land').addEventListener('click', () => {
    if (!requireAuth(() => $('#cmd-land').click())) return;
    const d = getSelectedDrone();
    d.mode = 'LAND';
    addLog('FLIGHT', `${d.id} landing sequence started.`);
    syncUI();
  });

  $('#cmd-resume').addEventListener('click', () => {
    estopActive = false;
    const d = getSelectedDrone();
    if (d.waypoints.length === 0) d.waypoints = cloneWaypoints(DEFAULT_PATROLS[d.id]);
    d.alt = Math.max(d.alt, 85);
    d.mode = 'AUTO';
    addLog('MISSION', `${d.id} resumed autonomous patrol.`);
    syncUI();
  });

  $('#cmd-recharge').addEventListener('click', () => {
    const d = getSelectedDrone();
    d.battery = 100;
    d.alt = 85;
    d.mode = 'AUTO';
    estopActive = false;
    addLog('MAINT', `${d.id} battery reset to 100% (simulation).`);
    showToast(`${d.id} recharged to 100%`);
    syncUI();
  });

  $('#btn-default-patrol').addEventListener('click', () => {
    const d = getSelectedDrone();
    d.waypoints = cloneWaypoints(DEFAULT_PATROLS[d.id]);
    d.wpIndex = 0;
    d.mode = 'AUTO';
    d.alt = Math.max(d.alt, 85);
    addLog('MISSION', `${d.id} loaded default sector patrol route.`);
    syncUI();
  });

  $('#btn-orbit-mode').addEventListener('click', () => {
    const d = getSelectedDrone();
    d.orbitCenter = { x: d.x, y: d.y };
    d.orbitAngle = 0;
    d.alt = Math.max(d.alt, 75);
    d.mode = 'ORBIT';
    addLog('MISSION', `${d.id} orbiting current position.`);
    syncUI();
  });

  $('#btn-clear-wp').addEventListener('click', () => {
    const d = getSelectedDrone();
    d.waypoints = [];
    addLog('MISSION', `${d.id} waypoint queue cleared.`);
    syncUI();
  });

  $('#sim-pause-btn').addEventListener('click', (e) => {
    simPaused = !simPaused;
    e.currentTarget.textContent = simPaused ? 'Resume' : 'Pause';
    e.currentTarget.setAttribute('aria-pressed', String(simPaused));
    addLog('SIM', simPaused ? 'Simulation paused.' : 'Simulation resumed.');
  });

  $('#estop-btn').addEventListener('click', () => {
    estopActive = !estopActive;
    if (estopActive) {
      drones.forEach((d) => { d.vx = 0; d.vy = 0; });
      addLog('E-STOP', 'EMERGENCY STOP ACTIVE — All units holding position!', 'danger');
      showToast('E-STOP ACTIVE — Click E-STOP ALL again to clear');
    } else {
      addLog('E-STOP', 'Emergency Stop cleared. Units resuming assigned mode.');
      showToast('E-STOP cleared');
    }
    syncUI();
  });

  // --------------------------------------------------------------------------
  // Map Interactions (Click to Select / Go-To / Add Waypoint / Spawn Hazard)
  // --------------------------------------------------------------------------
  $$('[data-sector]').forEach((b) => b.addEventListener('click', () => initSector(b.dataset.sector)));

  $('#view-2d-btn').addEventListener('click', () => {
    view3D = false;
    $('#view-2d-btn').classList.add('is-active');
    $('#view-3d-btn').classList.remove('is-active');
    resizeMapCanvas();
  });

  $('#view-3d-btn').addEventListener('click', () => {
    view3D = true;
    $('#view-3d-btn').classList.add('is-active');
    $('#view-2d-btn').classList.remove('is-active');
    resizeMapCanvas();
  });

  $$('[data-tool]').forEach((b) => {
    b.addEventListener('click', () => {
      activeTool = b.dataset.tool;
      $$('[data-tool]').forEach((t) => t.classList.toggle('is-active', t === b));
      showToast(
        activeTool === 'waypoint' ? 'Click anywhere on map to append a waypoint' :
        activeTool === 'hazard' ? 'Click map to spawn a test fire/smoke hazard' :
        'Click a drone to select, or map to fly Go-To'
      );
    });
  });

  $('#zoom-in-btn').addEventListener('click', () => { zoom = Math.min(2.2, zoom * 1.18); resizeMapCanvas(); });
  $('#zoom-out-btn').addEventListener('click', () => { zoom = Math.max(0.75, zoom / 1.18); resizeMapCanvas(); });
  $('#zoom-reset-btn').addEventListener('click', () => { zoom = 1; resizeMapCanvas(); });

  mapCanvas.addEventListener('mousemove', (e) => {
    const rect = mapCanvas.getBoundingClientRect();
    const { wx, wy } = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
    const ll = worldToLatLon(wx, wy);
    $('#map-coords-readout').firstElementChild.textContent = `${ll.lat.toFixed(4)}° N, ${ll.lon.toFixed(4)}° E`;
  });

  mapCanvas.addEventListener('click', (e) => {
    const rect = mapCanvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const { wx, wy } = screenToWorld(sx, sy);

    const clampedX = Math.max(GEOFENCE.x, Math.min(GEOFENCE.x + GEOFENCE.w, wx));
    const clampedY = Math.max(GEOFENCE.y, Math.min(GEOFENCE.y + GEOFENCE.h, wy));

    // Select drone if clicked directly near it
    const clickedDrone = drones.find((d) => {
      const air = worldToScreen(d.x, d.y, d.alt);
      return Math.hypot(sx - air.sx, sy - air.sy) < 22;
    });
    if (clickedDrone && activeTool === 'goto') {
      selectedDroneId = clickedDrone.id;
      syncUI();
      return;
    }

    if (activeTool === 'hazard') {
      nextHazardSeq += 1;
      const hz = {
        id: `HZ-${nextHazardSeq}`,
        type: 'Smoke / Fire Signal',
        x: clampedX,
        y: clampedY,
        radius: 78,
        intensity: 0.92,
        status: 'PENDING',
        detected: false,
        detectedBy: 'Unscanned'
      };
      hazards.push(hz);
      addLog('SIM', `Test hazard ${hz.id} placed — waiting for autonomous drone scan.`, 'warn');
      showToast(`Test hazard ${hz.id} placed — fly a drone near it!`);
      return;
    }

    const d = getSelectedDrone();
    if (activeTool === 'waypoint') {
      d.waypoints.push({ x: clampedX, y: clampedY, alt: Math.max(85, Math.round(d.alt || 95)) });
      addLog('WAYPOINT', `Added WP-${d.waypoints.length} to ${d.id}.`);
      renderWaypoints();
      return;
    }

    // Default: Go-To target point
    d.waypoints = [{ x: clampedX, y: clampedY, alt: Math.max(85, Math.round(d.alt || 95)) }];
    d.wpIndex = 0;
    d.mode = 'AUTO';
    d.orbitCenter = null;
    addLog('GOTO', `${d.id} commanded to Go-To target coordinates.`);
    syncUI();
  });

  // --------------------------------------------------------------------------
  // Keyboard & Dual Virtual Joysticks (Manual Flight)
  // --------------------------------------------------------------------------
  window.addEventListener('keydown', (e) => {
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
    const d = getSelectedDrone();
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) && d.mode === 'MANUAL') {
      e.preventDefault();
    }
    if (e.code === 'Space' && d.mode === 'MANUAL') {
      d.vx = 0;
      d.vy = 0;
      showToast(`${d.id}: Hover hold`);
      return;
    }
    keys.add(e.code);
  });

  window.addEventListener('keyup', (e) => keys.delete(e.code));

  function bindJoystick(padId, knobId, targetObj) {
    const pad = $(padId);
    const knob = $(knobId);
    let dragging = false;

    function updateStick(clientX, clientY) {
      const rect = pad.getBoundingClientRect();
      const maxR = rect.width * 0.34;
      let dx = clientX - (rect.left + rect.width / 2);
      let dy = clientY - (rect.top + rect.height / 2);
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      targetObj.x = dx / maxR;
      targetObj.y = dy / maxR;
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    }

    function release() {
      dragging = false;
      targetObj.x = 0;
      targetObj.y = 0;
      knob.style.transform = 'translate(-50%, -50%)';
    }

    pad.addEventListener('pointerdown', (e) => {
      dragging = true;
      pad.setPointerCapture(e.pointerId);
      updateStick(e.clientX, e.clientY);
    });
    pad.addEventListener('pointermove', (e) => {
      if (dragging) updateStick(e.clientX, e.clientY);
    });
    pad.addEventListener('pointerup', release);
    pad.addEventListener('pointercancel', release);
  }

  bindJoystick('#joy-left', '#joy-left-knob', leftStick);
  bindJoystick('#joy-right', '#joy-right-knob', rightStick);

  $('#speed-limit-slider').addEventListener('input', (e) => {
    manualSpeedLimit = Number(e.target.value);
    $('#speed-limit-val').textContent = `${manualSpeedLimit} m/s`;
  });

  $('#gimbal-pitch-slider').addEventListener('input', (e) => {
    gimbalPitch = Number(e.target.value);
    $('#gimbal-pitch-val').textContent = `${gimbalPitch}°`;
  });

  $$('[data-nudge]').forEach((b) => {
    b.addEventListener('click', () => {
      const d = getSelectedDrone();
      if (b.dataset.nudge === 'alt-up') d.alt = Math.min(180, d.alt + 10);
      if (b.dataset.nudge === 'alt-down') d.alt = Math.max(10, d.alt - 10);
      if (b.dataset.nudge === 'hover') { d.vx = 0; d.vy = 0; }
      syncTelemetryDOM();
    });
  });

  // Camera toggle
  $$('[data-cam]').forEach((b) => {
    b.addEventListener('click', () => {
      camMode = b.dataset.cam;
      $$('[data-cam]').forEach((c) => c.classList.toggle('is-active', c === b));
      $('#cam-status-tag').textContent = `SYNTHETIC FEED · ${camMode.toUpperCase()}`;
    });
  });

  // Drawer tabs
  function openDrawerTab(tabId) {
    $$('.drawer-tab').forEach((t) => {
      const active = t.id === tabId;
      t.classList.toggle('is-active', active);
      t.setAttribute('aria-selected', String(active));
      const panel = $(`#${t.getAttribute('aria-controls')}`);
      panel.hidden = !active;
      panel.classList.toggle('is-active', active);
    });
  }

  $$('.drawer-tab').forEach((t) => t.addEventListener('click', () => openDrawerTab(t.id)));
  $('#open-link-tab-btn').addEventListener('click', () => openDrawerTab('dtab-link'));

  // Export Audit JSON
  $('#export-log-btn').addEventListener('click', () => {
    const payload = {
      app: 'SKYHELP Ground Control Station (Simulation)',
      sector: sectorKey,
      exportedAt: new Date().toISOString(),
      operator,
      drones: drones.map((d) => ({ id: d.id, mode: d.mode, alt: Math.round(d.alt), battery: Math.round(d.battery), ...worldToLatLon(d.x, d.y) })),
      hazards,
      logs
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `skyhelp-gcs-log-${sectorKey}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  // Hardware Link WebSocket Adapter Hook
  $('#hw-connect-btn').addEventListener('click', () => {
    const url = $('#hw-ws-url').value.trim();
    const statusEl = $('#hw-status-msg');
    if (wsClient) { wsClient.close(); wsClient = null; }
    statusEl.textContent = `Connecting to ${url} ...`;
    try {
      wsClient = new WebSocket(url);
      wsClient.onopen = () => {
        linkMode = 'WS';
        $('#conn-status-text').textContent = 'LIVE HARDWARE LINK';
        statusEl.textContent = `Connected to ${url}. Streaming live telemetry/commands.`;
        addLog('LINK', `Hardware WebSocket bridge connected: ${url}`);
      };
      wsClient.onerror = () => {
        linkMode = 'SIM';
        $('#conn-status-text').textContent = 'SIMULATION ENGINE';
        statusEl.textContent = 'No live bridge reachable at that URL — staying safely on SimulationAdapter.';
        addLog('LINK', `Bridge unreachable (${url}); using SimulationAdapter.`, 'warn');
      };
    } catch {
      linkMode = 'SIM';
      statusEl.textContent = 'Invalid WebSocket URL. Staying on SimulationAdapter.';
    }
  });

  $('#hw-sim-btn').addEventListener('click', () => {
    if (wsClient) { wsClient.close(); wsClient = null; }
    linkMode = 'SIM';
    $('#conn-status-text').textContent = 'SIMULATION ENGINE';
    $('#hw-status-msg').textContent = 'Status: Simulator active (no physical drone connected).';
    addLog('LINK', 'Switched back to built-in SimulationAdapter.');
  });

  // --------------------------------------------------------------------------
  // Main Loop
  // --------------------------------------------------------------------------
  let lastTs = performance.now();
  let domSyncAcc = 0;

  function frame(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    stepPhysics(dt);
    renderMap();
    renderCamera();

    domSyncAcc += dt;
    if (domSyncAcc >= 0.2) {
      domSyncAcc = 0;
      syncTelemetryDOM();
      renderFleetList();
      renderWaypoints();
    }

    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', resizeMapCanvas);
  initSector('patna');
  resizeMapCanvas();
  requestAnimationFrame(frame);
})();
