/* ============================================================================
   SKYHELP — Interactive Prototype Logic (Simulated Data Only)
   ============================================================================ */

(() => {
  'use strict';

  // --------------------------------------------------------------------------
  // Simulated Concept Data
  // --------------------------------------------------------------------------
  const PIPELINE_STAGES = [
    {
      title: 'Data Collection',
      text: 'Camera-equipped drones and multi-hazard sensors (RGB, thermal, flame, smoke, temperature, gas, water level) gather local observations safely from a distance.'
    },
    {
      title: 'GPS Location',
      text: 'Onboard GPS modules tag every image frame and sensor reading with approximate coordinates so remote villages and hazards are easier to pinpoint.'
    },
    {
      title: '3D Map',
      text: 'Incoming observations are projected onto an interactive 3D digital terrain view (Cesium + Unity roadmap) giving teams clearer spatial context.'
    },
    {
      title: 'AI Analysis',
      text: 'Python and OpenCV computer-vision models evaluate incoming imagery and multi-sensor readings to flag possible unusual situations — never acting alone on critical alerts.'
    },
    {
      title: 'Alert',
      text: 'When correlated indicators cross thresholds, the dashboard raises a clear hazard alert with coordinates, sensor values, and review status.'
    },
    {
      title: 'Human Verification',
      text: 'Authorised response personnel verify every important alert before any coordinated action is considered. AI supports — never replaces — human judgement.'
    }
  ];

  const SECTORS = {
    patna: {
      label: 'BIHAR · 3D VIEW · PATNA (DEMO)',
      sensorLabel: 'Sector: Patna (demo)',
      coords: '25.59° N · 85.14° E',
      temp: '34 °C',
      smoke: 'Low',
      smokeClass: 'metric-emerald',
      aqi: 'Moderate',
      aqiClass: 'metric-cyan',
      hazardTitle: 'Possible hazard · smoke signal',
      hazardSub: 'Awaiting human verification',
      drones: [
        { id: 'DRONE-1', role: 'Mapping & RGB', battery: '84%', alt: '112 m', gps: '25.5941, 85.1376', signal: 'Strong', status: 'Connected', x: '26%', y: '38%' },
        { id: 'DRONE-2', role: 'Thermal & Fire', battery: '79%', alt: '96 m', gps: '25.6120, 85.1642', signal: 'Good', status: 'Connected', x: '58%', y: '28%' },
        { id: 'DRONE-3', role: 'Env. Relay', battery: '91%', alt: '124 m', gps: '25.5784, 85.1890', signal: 'Strong', status: 'Standby', x: '74%', y: '58%' }
      ],
      sensors: [
        { name: 'Temperature', val: '34 °C', pct: 58, emerald: false },
        { name: 'Smoke Index', val: 'Low', pct: 24, emerald: true },
        { name: 'Thermal ΔT', val: '+4.2 °C', pct: 46, emerald: false },
        { name: 'Gas Monitor', val: 'Normal', pct: 18, emerald: true },
        { name: 'Flame Signal', val: 'None', pct: 10, emerald: true },
        { name: 'LiDAR Clear', val: '42 m', pct: 84, emerald: false },
        { name: 'Water Level', val: 'Stable', pct: 32, emerald: true },
        { name: 'Air Quality', val: 'Moderate', pct: 52, emerald: false }
      ]
    },
    gaya: {
      label: 'BIHAR · 3D VIEW · GAYA (DEMO)',
      sensorLabel: 'Sector: Gaya (demo)',
      coords: '24.80° N · 85.00° E',
      temp: '37 °C',
      smoke: 'Elevated',
      smokeClass: 'metric-cyan',
      aqi: 'Moderate',
      aqiClass: 'metric-cyan',
      hazardTitle: 'Possible hazard · heat spike',
      hazardSub: 'Awaiting human verification',
      drones: [
        { id: 'DRONE-1', role: 'Mapping & RGB', battery: '81%', alt: '118 m', gps: '24.7955, 84.9994', signal: 'Good', status: 'Connected', x: '32%', y: '44%' },
        { id: 'DRONE-2', role: 'Thermal & Fire', battery: '72%', alt: '88 m', gps: '24.8124, 85.0310', signal: 'Strong', status: 'Connected', x: '62%', y: '34%' },
        { id: 'DRONE-3', role: 'Env. Relay', battery: '88%', alt: '130 m', gps: '24.7791, 85.0185', signal: 'Good', status: 'Standby', x: '69%', y: '64%' }
      ],
      sensors: [
        { name: 'Temperature', val: '37 °C', pct: 74, emerald: false },
        { name: 'Smoke Index', val: 'Elevated', pct: 61, emerald: false },
        { name: 'Thermal ΔT', val: '+8.6 °C', pct: 72, emerald: false },
        { name: 'Gas Monitor', val: 'Trace CO', pct: 40, emerald: false },
        { name: 'Flame Signal', val: 'Low Watch', pct: 28, emerald: false },
        { name: 'LiDAR Clear', val: '39 m', pct: 78, emerald: true },
        { name: 'Water Level', val: 'Low', pct: 18, emerald: true },
        { name: 'Air Quality', val: 'Moderate', pct: 59, emerald: false }
      ]
    },
    muzaffarpur: {
      label: 'BIHAR · 3D VIEW · MUZAFFARPUR (DEMO)',
      sensorLabel: 'Sector: Muzaffarpur (demo)',
      coords: '26.12° N · 85.39° E',
      temp: '31 °C',
      smoke: 'Low',
      smokeClass: 'metric-emerald',
      aqi: 'Fair',
      aqiClass: 'metric-emerald',
      hazardTitle: 'Possible hazard · river watch',
      hazardSub: 'Awaiting human verification',
      drones: [
        { id: 'DRONE-1', role: 'Mapping & RGB', battery: '89%', alt: '105 m', gps: '26.1197, 85.3910', signal: 'Strong', status: 'Connected', x: '24%', y: '50%' },
        { id: 'DRONE-2', role: 'Thermal & Fire', battery: '86%', alt: '102 m', gps: '26.1402, 85.4125', signal: 'Good', status: 'Standby', x: '52%', y: '30%' },
        { id: 'DRONE-3', role: 'Env. Relay', battery: '94%', alt: '132 m', gps: '26.1055, 85.4301', signal: 'Strong', status: 'Connected', x: '77%', y: '48%' }
      ],
      sensors: [
        { name: 'Temperature', val: '31 °C', pct: 44, emerald: true },
        { name: 'Smoke Index', val: 'Low', pct: 16, emerald: true },
        { name: 'Thermal ΔT', val: '+1.8 °C', pct: 22, emerald: true },
        { name: 'Gas Monitor', val: 'Normal', pct: 14, emerald: true },
        { name: 'Flame Signal', val: 'None', pct: 8, emerald: true },
        { name: 'LiDAR Clear', val: '48 m', pct: 92, emerald: false },
        { name: 'Water Level', val: 'Watch', pct: 68, emerald: false },
        { name: 'Air Quality', val: 'Fair', pct: 34, emerald: true }
      ]
    }
  };

  const HUB_NOTES = {
    'Patna Central': 'Patna Central Hub — Conceptual coordination centre supporting mapping, command dashboard, and institutional partnerships across Bihar.',
    'North Bihar': 'North Bihar Sector — Conceptual focus on flood watch, river embankment visibility, and remote village monitoring.',
    'West Bihar': 'West Bihar Sector — Conceptual agricultural monitoring and rural emergency situational awareness corridor.',
    'South Bihar': 'South Bihar Sector — Conceptual dry-season fire, smoke, and temperature watch coverage near forested hills.',
    'East Bihar': 'East Bihar Sector — Conceptual river basin mapping and seasonal agricultural assessment network.'
  };

  const FLEET_NOTES = [
    '<strong>12 Mapping &amp; Monitoring (40%):</strong> Core aerial imaging and 3D terrain mapping units planned to keep geographical context up to date.',
    '<strong>6 Fire &amp; Emergency Monitoring (20%):</strong> Thermal and smoke-sensor units supporting early hazard assessment for authorised human review.',
    '<strong>6 Agricultural Monitoring (20%):</strong> Periodic field visibility and crop-health imagery for rural farming communities.',
    '<strong>3 Future Medical &amp; Logistics Pilot Concepts (10%):</strong> Exploratory, strictly supervised pilot studies subject to regulatory permissions.',
    '<strong>3 Training &amp; Backup (10%):</strong> Reserve airframes dedicated to qualified operator training, testing, and maintenance continuity.'
  ];

  const REPORT_BARS = [
    { label: 'Mapping Scans', count: 14, pct: 88, color: '#19e3ff' },
    { label: 'Agri Surveys', count: 9, pct: 58, color: '#f3f7fc' },
    { label: 'Smoke Checks', count: 5, pct: 34, color: '#2ee59d' },
    { label: 'Heat Watches', count: 3, pct: 22, color: '#8fb1d4' }
  ];

  const PITCH_SLIDES = [
    {
      full: true,
      img: 'assets/hero-drone.jpg',
      eyebrow: 'SLIDE 1 · COVER',
      title: 'SKYHELP',
      subtitle: 'Intelligent Assistance Through AI, Drones and 3D Technology — Concept Prototype (Not Yet Operational).'
    },
    {
      eyebrow: 'SLIDE 2 · THE CHALLENGE',
      title: 'Problem Identification',
      img: 'assets/problem-village.jpg',
      bullets: [
        'Delayed information during emergencies',
        'Difficulty identifying exact locations',
        'Limited monitoring of remote and rural areas',
        'Hard to assess fire, smoke and environmental hazards',
        'Lack of integrated monitoring and coordination'
      ],
      quote: '“Better situational awareness and timely information can support more informed decisions.”'
    },
    {
      eyebrow: 'SLIDE 3 · PROPOSED SOLUTION',
      title: 'Proposed Solution – SKYHELP',
      img: 'assets/bihar-3d-map.jpg',
      bullets: [
        'Workflow: Data Collection → GPS Location → 3D Map → AI Analysis → Alert → Human Verification',
        'Camera-equipped drones, GPS, fire/smoke, temperature & environmental sensors',
        'Interactive 3D geographical mapping and unified dashboard (sample data)',
        'AI assists monitoring — authorised humans verify every critical alert'
      ]
    },
    {
      eyebrow: 'SLIDE 4 · DIFFERENTIATION',
      title: 'What Makes SKYHELP Unique?',
      img: 'assets/unique-drone.jpg',
      bullets: [
        'Five Core Capabilities: 3D World Mapping, AI-Assisted Analysis, Smart Sensors, GPS Integration, Unified Dashboard',
        'Automatic Mode (Default): AI monitors & flags alerts; humans verify',
        'Manual Control Mode (Authorised Operators): ID verified, access logged, safety limits active',
        'Real drone ops require qualified operators, legal permissions & safety checks'
      ]
    },
    {
      eyebrow: 'SLIDE 5 · APPLICATIONS',
      title: 'Potential Impact & Beneficiaries',
      img: 'assets/impact-agriculture.jpg',
      bullets: [
        'Disaster Management & Government Response Agencies',
        'Fire Monitoring & Rural Communities',
        'Agriculture & Elderly / Persons with Disabilities assessment concepts',
        'App Features: Emergency Alert Centre, Multi-user access, History, Reports & Privacy'
      ]
    },
    {
      eyebrow: 'SLIDE 6 · ROADMAP & VISION',
      title: 'Feasibility & Future Scope',
      img: 'assets/bihar-network-map.jpg',
      bullets: [
        'Stage 1: Software Prototype (web dashboard, simulated 3D map, sample alerts)',
        'Stage 2: Technology Development (image analysis, dual modes, expert review)',
        'Stage 3 (Conceptual Vision): 30 Drones — 12 Mapping, 6 Fire, 6 Agri, 3 Medical Pilots, 3 Training & Backup',
        '“Building a smarter, safer and more connected future through intelligent technology.”'
      ]
    }
  ];

  // --------------------------------------------------------------------------
  // Application State
  // --------------------------------------------------------------------------
  let currentSector = 'patna';
  let operatingMode = 'auto'; // 'auto' | 'manual'
  let activeOperator = null;
  let hazardState = 'pending'; // 'pending' | 'verified' | 'dismissed'
  let verifiedCount = 0;
  let modeSwitches = 0;
  let currentPitchIdx = 0;
  let alertHistory = [
    {
      title: 'Possible hazard · smoke signal (Patna demo)',
      meta: 'AI-assisted suggestion · Awaiting human verification',
      tag: 'PENDING',
      tagClass: 'tag-pending'
    },
    {
      title: 'River embankment watch (Muzaffarpur demo)',
      meta: 'Water level sample sensor check · Logged earlier',
      tag: 'VERIFIED',
      tagClass: 'tag-verified'
    }
  ];

  // --------------------------------------------------------------------------
  // Helpers
  // --------------------------------------------------------------------------
  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

  function timestampNow() {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  // --------------------------------------------------------------------------
  // 1. Sticky Header, Mobile Menu & Active Nav Highlighting
  // --------------------------------------------------------------------------
  const header = $('#site-header');
  const menuToggle = $('#menu-toggle');
  const mobileNav = $('#mobile-nav');

  window.addEventListener('scroll', () => {
    header.classList.toggle('scrolled', window.scrollY > 24);
  }, { passive: true });

  menuToggle.addEventListener('click', () => {
    const isOpen = !mobileNav.hidden;
    mobileNav.hidden = isOpen;
    menuToggle.setAttribute('aria-expanded', String(!isOpen));
  });

  $$('.mobile-nav-link').forEach((link) => {
    link.addEventListener('click', () => {
      mobileNav.hidden = true;
      menuToggle.setAttribute('aria-expanded', 'false');
    });
  });

  const sections = $$('main section[id]');
  const navLinks = $$('.site-nav .nav-link');
  if ('IntersectionObserver' in window) {
    const spy = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          const id = entry.target.id;
          navLinks.forEach((a) => {
            a.classList.toggle('is-active', a.getAttribute('href') === `#${id}`);
          });
        }
      });
    }, { rootMargin: '-38% 0px -52% 0px' });
    sections.forEach((sec) => spy.observe(sec));
  }

  // --------------------------------------------------------------------------
  // 2. Section 1: Problem Item -> Callout Pin Spotlight
  // --------------------------------------------------------------------------
  const problemItems = $$('#problem-list .timeline-item');
  const pinSmoke = $('#pin-smoke');
  const pinVillage = $('#pin-village');

  function highlightPin(target) {
    pinSmoke.classList.toggle('is-active', target === 'smoke');
    pinVillage.classList.toggle('is-active', target === 'village');
  }

  problemItems.forEach((item) => {
    const target = item.dataset.pin;
    item.addEventListener('mouseenter', () => highlightPin(target));
    item.addEventListener('focus', () => highlightPin(target));
    item.addEventListener('mouseleave', () => highlightPin(null));
    item.addEventListener('blur', () => highlightPin(null));
  });

  // --------------------------------------------------------------------------
  // 3. Section 2: Interactive 6-Step Pipeline
  // --------------------------------------------------------------------------
  const pipelineBtns = $$('.pipeline-step');
  const pipelineCaption = $('#pipeline-caption');

  pipelineBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.stage);
      const data = PIPELINE_STAGES[idx];
      pipelineBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      pipelineCaption.innerHTML = `<strong>${data.title}:</strong> ${data.text}`;
    });
  });

  // --------------------------------------------------------------------------
  // 4. Section 2: Dashboard Tabs, Sector Switcher & Telemetry
  // --------------------------------------------------------------------------
  const dashNavBtns = $$('.dash-nav-btn');
  const dashPanels = $$('.dash-panel');

  dashNavBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.panel;
      dashNavBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      dashPanels.forEach((p) => {
        p.hidden = p.id !== targetId;
        p.classList.toggle('is-active', p.id === targetId);
      });
    });
  });

  function renderDronesTable() {
    const sector = SECTORS[currentSector];
    const tbody = $('#drones-table-body');
    const controlText = operatingMode === 'manual' ? `Manual (${activeOperator || 'Auth'})` : 'Automatic (AI-assist)';
    tbody.innerHTML = sector.drones.map((d) => `
      <tr>
        <td class="mono"><strong>${d.id}</strong></td>
        <td>${d.role}</td>
        <td class="mono">${d.battery}</td>
        <td>${d.signal}</td>
        <td>${controlText}</td>
        <td><span class="status-pill-inline ${d.status === 'Connected' ? 'pill-connected' : 'pill-standby'}">${d.status}</span></td>
      </tr>
    `).join('');
  }

  function renderSensors() {
    const sector = SECTORS[currentSector];
    $('#sensor-sector-tag').textContent = sector.sensorLabel;
    $('#sensor-grid').innerHTML = sector.sensors.map((s) => `
      <div class="sensor-tile">
        <div class="sensor-tile-top"><span>${s.name}</span></div>
        <div class="sensor-val">${s.val}</div>
        <div class="sensor-meter">
          <div class="sensor-meter-fill ${s.emerald ? 'is-emerald' : ''}" style="width: ${s.pct}%"></div>
        </div>
      </div>
    `).join('');
  }

  function renderAlerts() {
    const list = $('#alert-log-list');
    list.innerHTML = alertHistory.map((item) => `
      <div class="alert-item">
        <div>
          <p class="alert-item-title">${item.title}</p>
          <p class="alert-item-meta">${item.meta}</p>
        </div>
        <span class="alert-tag ${item.tagClass}">${item.tag}</span>
      </div>
    `).join('');

    const pendingCount = hazardState === 'pending' ? 1 : 0;
    const badge = $('#alert-badge-count');
    badge.textContent = String(pendingCount);
    badge.hidden = pendingCount === 0;
  }

  function renderReports() {
    $('#report-bars').innerHTML = REPORT_BARS.map((b) => `
      <div class="mini-bar-row">
        <span>${b.label}</span>
        <div class="mini-bar-track">
          <div class="mini-bar-fill" style="width: ${b.pct}%; background: ${b.color}"></div>
        </div>
        <span class="mono">${b.count}</span>
      </div>
    `).join('');
    $('#report-verified-count').textContent = String(verifiedCount);
    $('#report-mode-switches').textContent = String(modeSwitches);
  }

  function applyHazardUI() {
    const sector = SECTORS[currentSector];
    const beacon = $('#hazard-beacon');
    const indicator = $('#hazard-indicator');
    const kicker = $('#hazard-kicker');
    const title = $('#hazard-title');
    const sub = $('#hazard-sub');
    const verifyBtn = $('#verify-alert-btn');
    const dismissBtn = $('#dismiss-alert-btn');
    const resetBtn = $('#reset-alert-btn');

    beacon.classList.remove('is-verified', 'is-dismissed');
    indicator.classList.remove('is-verified', 'is-dismissed');

    if (hazardState === 'pending') {
      kicker.textContent = 'UNVERIFIED SIGNAL · SAMPLE';
      title.textContent = sector.hazardTitle;
      sub.textContent = sector.hazardSub;
      verifyBtn.hidden = false;
      dismissBtn.hidden = false;
      resetBtn.hidden = true;
    } else if (hazardState === 'verified') {
      beacon.classList.add('is-verified');
      indicator.classList.add('is-verified');
      kicker.textContent = 'VERIFIED · HUMAN CONFIRMED';
      title.textContent = sector.hazardTitle;
      sub.textContent = 'Logged for authorised response team review';
      verifyBtn.hidden = true;
      dismissBtn.hidden = true;
      resetBtn.hidden = false;
    } else {
      beacon.classList.add('is-dismissed');
      indicator.classList.add('is-dismissed');
      kicker.textContent = 'DISMISSED · SAMPLE EVENT';
      title.textContent = 'Signal cleared after review';
      sub.textContent = 'Monitoring continues in background';
      verifyBtn.hidden = true;
      dismissBtn.hidden = true;
      resetBtn.hidden = false;
    }
  }

  function applySector(sectorKey) {
    currentSector = sectorKey;
    const sector = SECTORS[sectorKey];

    $$('.sector-btn').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.sector === sectorKey);
    });

    $('#map-sector-label').textContent = sector.label;
    $('#feed-coords').textContent = sector.coords;
    $('#metric-temp').textContent = sector.temp;

    const smokeEl = $('#metric-smoke');
    smokeEl.textContent = sector.smoke;
    smokeEl.className = `metric-value ${sector.smokeClass}`;

    const aqiEl = $('#metric-aqi');
    aqiEl.textContent = sector.aqi;
    aqiEl.className = `metric-value ${sector.aqiClass}`;

    sector.drones.forEach((d, idx) => {
      const marker = $(`#marker-drone-${idx + 1}`);
      if (marker) {
        marker.style.left = d.x;
        marker.style.top = d.y;
      }
    });

    $('#drone-tooltip').hidden = true;
    $$('.drone-pin').forEach((p) => p.classList.remove('is-selected'));

    applyHazardUI();
    renderDronesTable();
    renderSensors();
  }

  $$('.sector-btn').forEach((btn) => {
    btn.addEventListener('click', () => applySector(btn.dataset.sector));
  });

  // Drone marker click -> telemetry popover
  $$('.drone-pin').forEach((pin) => {
    pin.addEventListener('click', () => {
      const id = pin.dataset.drone;
      const drone = SECTORS[currentSector].drones.find((d) => d.id === id);
      if (!drone) return;

      $$('.drone-pin').forEach((p) => p.classList.toggle('is-selected', p === pin));
      $('#tooltip-drone-id').textContent = drone.id;
      $('#tooltip-role').textContent = drone.role;
      $('#tooltip-battery').textContent = drone.battery;
      $('#tooltip-alt').textContent = drone.alt;
      $('#tooltip-gps').textContent = drone.gps;
      $('#tooltip-status').textContent = drone.status;
      $('#drone-tooltip').hidden = false;
    });
  });

  $('#tooltip-close').addEventListener('click', () => {
    $('#drone-tooltip').hidden = true;
    $$('.drone-pin').forEach((p) => p.classList.remove('is-selected'));
  });

  // Hazard verification actions
  $('#verify-alert-btn').addEventListener('click', () => {
    hazardState = 'verified';
    verifiedCount += 1;
    const secName = currentSector.charAt(0).toUpperCase() + currentSector.slice(1);
    alertHistory.unshift({
      title: `Verified: ${SECTORS[currentSector].hazardTitle} (${secName})`,
      meta: `Confirmed by ${activeOperator || 'Demo Reviewer'} at ${timestampNow()} · Logged for response team`,
      tag: 'VERIFIED',
      tagClass: 'tag-verified'
    });
    applyHazardUI();
    renderAlerts();
    renderReports();
  });

  $('#dismiss-alert-btn').addEventListener('click', () => {
    hazardState = 'dismissed';
    const secName = currentSector.charAt(0).toUpperCase() + currentSector.slice(1);
    alertHistory.unshift({
      title: `Dismissed: ${SECTORS[currentSector].hazardTitle} (${secName})`,
      meta: `Cleared as non-hazard at ${timestampNow()} · Monitoring active`,
      tag: 'AUDIT',
      tagClass: 'tag-audit'
    });
    applyHazardUI();
    renderAlerts();
  });

  $('#reset-alert-btn').addEventListener('click', () => {
    hazardState = 'pending';
    applyHazardUI();
    renderAlerts();
  });

  // Export simulated report JSON
  $('#export-report-btn').addEventListener('click', () => {
    const payload = {
      project: 'SKYHELP (Concept Prototype — Simulated Data Only)',
      exportedAt: new Date().toISOString(),
      activeSector: currentSector,
      operatingMode,
      verifiedEventsThisSession: verifiedCount,
      modeSwitchesThisSession: modeSwitches,
      note: 'All coordinates, sensor values, and alerts are simulated demonstration records.',
      auditLog: alertHistory
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `skyhelp-demo-report-${currentSector}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  });

  // --------------------------------------------------------------------------
  // 5. Operating Modes & Simulated Manual Control Authorisation Gate
  // --------------------------------------------------------------------------
  const manualModal = $('#manual-modal');
  const dashModeBadge = $('#dash-mode-badge');
  const autoCard = $('#card-auto-mode');
  const manualCard = $('#card-manual-mode');
  const autoStatusLbl = $('#auto-status-label');
  const manualStatusLbl = $('#manual-status-label');
  const activateAutoBtn = $('#activate-auto-btn');
  const requestManualBtn = $('#request-manual-btn');
  const authForm = $('#manual-auth-form');
  const authError = $('#manual-auth-error');

  function updateModeUI() {
    const isManual = operatingMode === 'manual';

    dashModeBadge.textContent = isManual ? 'MANUAL CONTROL' : 'AUTOMATIC MODE';
    dashModeBadge.className = `mode-badge ${isManual ? 'mode-badge-manual' : 'mode-badge-auto'}`;

    autoCard.classList.toggle('is-selected', !isManual);
    manualCard.classList.toggle('is-selected', isManual);

    autoStatusLbl.textContent = isManual ? 'STANDBY' : 'ACTIVE';
    manualStatusLbl.textContent = isManual ? 'UNLOCKED' : 'LOCKED';

    activateAutoBtn.disabled = !isManual;
    activateAutoBtn.textContent = isManual ? 'Return to Automatic Mode' : 'Active Default Mode';
    requestManualBtn.disabled = isManual;
    requestManualBtn.textContent = isManual
      ? `Active (${activeOperator || 'Authorised'})`
      : 'Request Manual Control (Demo)';

    renderDronesTable();
    renderReports();
  }

  function openManualModal() {
    authError.hidden = true;
    manualModal.hidden = false;
    $('#operator-id-input').focus();
  }

  function closeManualModal() {
    manualModal.hidden = true;
  }

  requestManualBtn.addEventListener('click', openManualModal);
  dashModeBadge.addEventListener('click', () => {
    if (operatingMode === 'auto') {
      openManualModal();
    } else {
      operatingMode = 'auto';
      modeSwitches += 1;
      alertHistory.unshift({
        title: 'Mode returned to Automatic Mode',
        meta: `Handover logged at ${timestampNow()} · AI-assisted monitoring resumed`,
        tag: 'AUDIT',
        tagClass: 'tag-audit'
      });
      activeOperator = null;
      updateModeUI();
      renderAlerts();
    }
  });

  activateAutoBtn.addEventListener('click', () => {
    if (operatingMode === 'manual') {
      operatingMode = 'auto';
      modeSwitches += 1;
      alertHistory.unshift({
        title: 'Mode returned to Automatic Mode',
        meta: `Handover logged at ${timestampNow()} · Default AI-assisted mode active`,
        tag: 'AUDIT',
        tagClass: 'tag-audit'
      });
      activeOperator = null;
      updateModeUI();
      renderAlerts();
    }
  });

  $('#manual-modal-close').addEventListener('click', closeManualModal);
  $('#manual-modal-cancel').addEventListener('click', closeManualModal);
  manualModal.addEventListener('click', (e) => {
    if (e.target === manualModal) closeManualModal();
  });

  authForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = $('#operator-id-input').value.trim();
    const role = $('#operator-role-select').value;

    if (role === 'Viewer') {
      authError.textContent = 'Access denied: Viewer accounts are read-only and cannot unlock Manual Control Mode.';
      authError.hidden = false;
      alertHistory.unshift({
        title: `Blocked manual request (${id || 'Unknown'})`,
        meta: `Viewer role rejected at ${timestampNow()} · Permissions enforced`,
        tag: 'PENDING',
        tagClass: 'tag-pending'
      });
      renderAlerts();
      return;
    }

    operatingMode = 'manual';
    activeOperator = `${id} · ${role}`;
    modeSwitches += 1;
    alertHistory.unshift({
      title: `Manual Control unlocked (${id})`,
      meta: `${role} verified at ${timestampNow()} · Safety restrictions remain active`,
      tag: 'AUDIT',
      tagClass: 'tag-audit'
    });

    closeManualModal();
    updateModeUI();
    renderAlerts();
  });

  // --------------------------------------------------------------------------
  // 6. Section 5: Bihar Regional Hubs & 30-Drone Fleet Chart
  // --------------------------------------------------------------------------
  const hubPins = $$('.hub-pin');
  const hubInfoBar = $('#hub-info-bar');

  hubPins.forEach((pin) => {
    pin.addEventListener('click', () => {
      const hub = pin.dataset.hub;
      hubPins.forEach((p) => p.classList.toggle('is-active', p === pin));
      hubInfoBar.textContent = HUB_NOTES[hub] || '';
    });
  });

  const barSegs = $$('.bar-seg');
  const legendRows = $$('.legend-row');
  const fleetDetailNote = $('#fleet-detail-note');

  function selectFleetCategory(idx) {
    barSegs.forEach((s) => s.classList.toggle('is-active', Number(s.dataset.fleet) === idx));
    legendRows.forEach((r) => r.classList.toggle('is-active', Number(r.dataset.fleet) === idx));
    fleetDetailNote.innerHTML = FLEET_NOTES[idx] || '';
  }

  [...barSegs, ...legendRows].forEach((el) => {
    const idx = Number(el.dataset.fleet);
    el.addEventListener('mouseenter', () => selectFleetCategory(idx));
    el.addEventListener('click', () => selectFleetCategory(idx));
    el.addEventListener('focus', () => selectFleetCategory(idx));
  });

  // --------------------------------------------------------------------------
  // 7. Section 6: Technical Blueprint Tabs
  // --------------------------------------------------------------------------
  const specsTabs = $$('.specs-tab');
  const specsPanels = $$('.specs-panel');

  specsTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const targetId = tab.getAttribute('aria-controls');
      specsTabs.forEach((t) => {
        const active = t === tab;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', String(active));
      });
      specsPanels.forEach((p) => {
        const active = p.id === targetId;
        p.hidden = !active;
        p.classList.toggle('is-active', active);
      });
    });
  });

  // --------------------------------------------------------------------------
  // 8. Interactive 6-Slide Pitch Deck Overlay
  // --------------------------------------------------------------------------
  const pitchOverlay = $('#pitch-overlay');
  const pitchStage = $('#pitch-stage');
  const pitchCounter = $('#pitch-counter');
  const pitchDots = $('#pitch-dots');
  const pitchPrev = $('#pitch-prev-btn');
  const pitchNext = $('#pitch-next-btn');

  function renderPitchSlide(idx) {
    currentPitchIdx = (idx + PITCH_SLIDES.length) % PITCH_SLIDES.length;
    const s = PITCH_SLIDES[currentPitchIdx];
    pitchCounter.textContent = `${currentPitchIdx + 1} / ${PITCH_SLIDES.length}`;

    if (s.full) {
      pitchStage.innerHTML = `
        <article class="pitch-slide pitch-slide-full">
          <img src="${s.img}" alt="${s.title}" />
          <div class="pitch-full-caption">
            <p class="eyebrow">${s.eyebrow}</p>
            <h3 style="font-size: clamp(2.4rem, 5vw, 4rem); margin: 0 0 10px;">SKY<span style="color:#19e3ff;">HELP</span></h3>
            <p style="margin:0; max-width:60ch; color:#e6eefc; font-size:clamp(1rem, 1.4vw, 1.2rem);">${s.subtitle}</p>
          </div>
        </article>
      `;
    } else {
      pitchStage.innerHTML = `
        <article class="pitch-slide">
          <div class="pitch-slide-text">
            <p class="eyebrow" style="margin:0;">${s.eyebrow}</p>
            <h3>${s.title}</h3>
            <ul>${s.bullets.map((b) => `<li>${b}</li>`).join('')}</ul>
            ${s.quote ? `<p style="margin:8px 0 0; font-size:0.9rem; color:#2ee59d; font-weight:600;">${s.quote}</p>` : ''}
          </div>
          <div class="pitch-slide-media">
            <img src="${s.img}" alt="${s.title}" />
          </div>
        </article>
      `;
    }

    pitchDots.innerHTML = PITCH_SLIDES.map((_, i) => `
      <button type="button" class="pitch-dot ${i === currentPitchIdx ? 'is-active' : ''}" role="tab" aria-selected="${i === currentPitchIdx}" aria-label="Slide ${i + 1}" data-slide="${i}"></button>
    `).join('');

    $$('.pitch-dot', pitchDots).forEach((dot) => {
      dot.addEventListener('click', () => renderPitchSlide(Number(dot.dataset.slide)));
    });
  }

  function openPitchDeck() {
    pitchOverlay.hidden = false;
    document.body.style.overflow = 'hidden';
    renderPitchSlide(0);
    mobileNav.hidden = true;
    menuToggle.setAttribute('aria-expanded', 'false');
  }

  function closePitchDeck() {
    pitchOverlay.hidden = true;
    document.body.style.overflow = '';
  }

  $('#open-pitch-deck-btn').addEventListener('click', openPitchDeck);
  $('#mobile-pitch-btn').addEventListener('click', openPitchDeck);
  $('#close-pitch-btn').addEventListener('click', closePitchDeck);
  pitchPrev.addEventListener('click', () => renderPitchSlide(currentPitchIdx - 1));
  pitchNext.addEventListener('click', () => renderPitchSlide(currentPitchIdx + 1));

  document.addEventListener('keydown', (e) => {
    if (!manualModal.hidden && e.key === 'Escape') {
      closeManualModal();
      return;
    }
    if (!pitchOverlay.hidden) {
      if (e.key === 'Escape') closePitchDeck();
      if (e.key === 'ArrowRight') renderPitchSlide(currentPitchIdx + 1);
      if (e.key === 'ArrowLeft') renderPitchSlide(currentPitchIdx - 1);
    }
  });

  // --------------------------------------------------------------------------
  // 9. Subtle Scroll Reveal
  // --------------------------------------------------------------------------
  const revealTargets = $$('.beneficiary-card, .spec-card, .mode-card, .side-panel, .fleet-card');
  if ('IntersectionObserver' in window && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    revealTargets.forEach((el) => el.classList.add('reveal'));
    const io = new IntersectionObserver((entries, obs) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          obs.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1 });
    revealTargets.forEach((el) => io.observe(el));
  }

  // Initial render
  applySector('patna');
  renderAlerts();
  renderReports();
  updateModeUI();
})();
