'use strict';

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { URL } = require('node:url');
const { WebSocketServer } = require('ws');

// Minimal zero-dep .env loader
const ENV_PATH = path.join(__dirname, '..', '.env');
if (fs.existsSync(ENV_PATH)) {
  fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return;
    const eq = trimmed.indexOf('=');
    if (eq === -1) return;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (!(key in process.env)) process.env[key] = val;
  });
}

const { db, logAudit, userCount } = require('./db');
const {
  hashPassword,
  verifyPassword,
  createSession,
  deleteSession,
  getSessionCookieHeader,
  getSessionUser,
  checkRateLimit,
  recordFailedLogin,
  clearLoginAttempts,
  generateDeviceToken,
  verifyDeviceToken
} = require('./auth');
const { runAiCommand, runVoiceAssistant } = require('./ai');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon'
};

// In-memory live aircraft telemetry & control locks (sourced strictly from real uplinks)
const aircraftMap = new Map(); // id -> telemetry object
const aircraftSockets = new Map(); // id -> WebSocket
const aircraftLocks = new Map(); // id -> { userId, email, name, lockedAt }
const clientSockets = new Set();

// Short-lived caches for weather & geocoding
const weatherCache = new Map();

function broadcastToClients(type, payload) {
  const msg = JSON.stringify({ type, payload, ts: Date.now() });
  for (const ws of clientSockets) {
    if (ws.readyState === 1) ws.send(msg);
  }
}

function getOnlineAircraftList() {
  return Array.from(aircraftMap.values()).map((a) => ({
    ...a,
    lock: aircraftLocks.get(a.id) || null
  }));
}

function getClientIp(req) {
  return (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || 'unknown';
}

function sendJson(res, status, data, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(JSON.stringify(data));
}

function readJsonBody(req, limitBytes = 1024 * 512) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limitBytes) {
        reject(Object.assign(new Error('Payload too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('Invalid JSON body'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function requireUser(req, res, roles = null) {
  const user = getSessionUser(req);
  if (!user) {
    sendJson(res, 401, { error: 'Authentication required.' });
    return null;
  }
  if (roles && !roles.includes(user.role)) {
    sendJson(res, 403, { error: `Forbidden: requires ${roles.join(' or ')} role.` });
    return null;
  }
  return user;
}

// Mission format exporters (QGC WPL 110, .plan, GeoJSON)
function exportMission(mission, format) {
  const wps = JSON.parse(mission.waypoints_json || '[]');
  if (format === 'qgc') {
    const lines = ['QGC WPL 110'];
    wps.forEach((wp, idx) => {
      const isHome = idx === 0 ? 1 : 0;
      const frame = idx === 0 ? 0 : 3; // MAV_FRAME_GLOBAL_RELATIVE_ALT
      const cmd = idx === 0 ? 16 : (wp.action === 'TAKEOFF' ? 22 : wp.action === 'LAND' ? 21 : wp.action === 'RTL' ? 20 : 16);
      const alt = Number(wp.alt_m ?? mission.default_alt_m ?? 60).toFixed(2);
      lines.push(`${idx}\t${isHome}\t${frame}\t${cmd}\t0\t0\t0\t0\t${Number(wp.lat).toFixed(7)}\t${Number(wp.lon).toFixed(7)}\t${alt}\t1`);
    });
    return { ext: 'waypoints', mime: 'text/plain; charset=utf-8', body: lines.join('\n') + '\n' };
  }
  if (format === 'plan') {
    const plan = {
      fileType: 'Plan',
      groundStation: 'SKYHELP GCS',
      version: 1,
      mission: {
        firmwareType: 3,
        vehicleType: 2,
        cruiseSpeed: mission.cruise_speed_ms,
        hoverSpeed: 5,
        plannedHomePosition: wps[0] ? [wps[0].lat, wps[0].lon, wps[0].alt_m || 0] : [25.5941, 85.1376, 0],
        items: wps.map((wp, idx) => ({
          autoContinue: true,
          command: wp.action === 'TAKEOFF' ? 22 : wp.action === 'LAND' ? 21 : wp.action === 'RTL' ? 20 : 16,
          doJumpId: idx + 1,
          frame: 3,
          params: [0, 0, 0, null, wp.lat, wp.lon, wp.alt_m ?? mission.default_alt_m],
          type: 'SimpleItem'
        })),
        version: 2
      },
      geoFence: { circles: [], polygons: [], version: 2 },
      rallyPoints: { points: [], version: 2 }
    };
    return { ext: 'plan', mime: 'application/json; charset=utf-8', body: JSON.stringify(plan, null, 2) };
  }
  const geo = {
    type: 'FeatureCollection',
    properties: { name: mission.name, default_alt_m: mission.default_alt_m, cruise_speed_ms: mission.cruise_speed_ms },
    features: [
      {
        type: 'Feature',
        properties: { role: 'path' },
        geometry: { type: 'LineString', coordinates: wps.map((w) => [w.lon, w.lat, w.alt_m ?? mission.default_alt_m]) }
      },
      ...wps.map((w, idx) => ({
        type: 'Feature',
        properties: { seq: idx + 1, action: w.action || 'WAYPOINT', alt_m: w.alt_m ?? mission.default_alt_m },
        geometry: { type: 'Point', coordinates: [w.lon, w.lat, w.alt_m ?? mission.default_alt_m] }
      }))
    ]
  };
  return { ext: 'geojson', mime: 'application/geo+json; charset=utf-8', body: JSON.stringify(geo, null, 2) };
}

function serveStatic(req, res, pathname) {
  const safePath = pathname === '/' ? '/index.html' : pathname;
  const resolved = path.normalize(path.join(PUBLIC_DIR, safePath));
  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  fs.readFile(resolved, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not found');
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin'
    });
    res.end(data);
  });
}

// ----------------------------------------------------------------------------
// HTTP Request Router
// ----------------------------------------------------------------------------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  const method = req.method;
  const ip = getClientIp(req);

  try {
    if (!pathname.startsWith('/api/')) {
      return serveStatic(req, res, pathname);
    }

    // Health
    if (pathname === '/api/health' && method === 'GET') {
      return sendJson(res, 200, {
        status: 'ok',
        time: new Date().toISOString(),
        onlineAircraft: aircraftMap.size,
        setupRequired: userCount() === 0,
        aiProvider: process.env.GEMINI_API_KEY ? 'gemini' : process.env.OPENAI_API_KEY ? 'openai' : 'local-ops'
      });
    }

    // Auth status
    if (pathname === '/api/auth/status' && method === 'GET') {
      const user = getSessionUser(req);
      return sendJson(res, 200, {
        setupRequired: userCount() === 0,
        user: user ? { id: user.id, name: user.name, email: user.email, role: user.role } : null
      });
    }

    // One-time initial Admin setup (permanently disabled once 1 user exists!)
    if (pathname === '/api/auth/setup' && method === 'POST') {
      if (userCount() > 0) {
        return sendJson(res, 403, { error: 'Initial setup already completed. Sign in as Admin.' });
      }
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (name.length < 2 || !email.includes('@') || password.length < 10) {
        return sendJson(res, 400, { error: 'Provide a valid name, email, and password (minimum 10 characters).' });
      }
      const info = db.prepare(
        'INSERT INTO users (name, email, password_hash, role, active, created_at) VALUES (?, ?, ?, ?, 1, ?)'
      ).run(name, email, hashPassword(password), 'admin', new Date().toISOString());
      const { rawToken } = createSession(info.lastInsertRowid);
      logAudit({ actor: email, actorRole: 'admin', action: 'INITIAL_ADMIN_SETUP', target: email, ip });
      return sendJson(
        res,
        201,
        { user: { id: info.lastInsertRowid, name, email, role: 'admin' } },
        { 'Set-Cookie': getSessionCookieHeader(rawToken) }
      );
    }

    // Login
    if (pathname === '/api/auth/login' && method === 'POST') {
      const rl = checkRateLimit(ip);
      if (!rl.allowed) {
        return sendJson(res, 429, { error: `Too many login attempts. Retry in ${rl.retryAfterSec}s.` });
      }
      const body = await readJsonBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const row = db.prepare('SELECT id, name, email, password_hash, role, active FROM users WHERE email = ?').get(email);
      if (!row || !row.active || !verifyPassword(password, row.password_hash)) {
        recordFailedLogin(ip);
        logAudit({ actor: email || 'unknown', actorRole: 'anonymous', action: 'LOGIN_FAILED', target: email, ip });
        return sendJson(res, 401, { error: 'Invalid email or password.' });
      }
      clearLoginAttempts(ip);
      db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(new Date().toISOString(), row.id);
      const { rawToken } = createSession(row.id);
      logAudit({ actor: row.email, actorRole: row.role, action: 'LOGIN_OK', target: row.email, ip });
      return sendJson(
        res,
        200,
        { user: { id: row.id, name: row.name, email: row.email, role: row.role } },
        { 'Set-Cookie': getSessionCookieHeader(rawToken) }
      );
    }

    // Logout
    if (pathname === '/api/auth/logout' && method === 'POST') {
      const user = getSessionUser(req);
      if (user) {
        deleteSession(user.token);
        // Release any aircraft locks held by this operator
        for (const [aid, lock] of aircraftLocks.entries()) {
          if (lock.userId === user.id) {
            aircraftLocks.delete(aid);
            broadcastToClients('LOCK_UPDATE', { aircraftId: aid, lock: null });
          }
        }
        logAudit({ actor: user.email, actorRole: user.role, action: 'LOGOUT', ip });
      }
      return sendJson(res, 200, { ok: true }, { 'Set-Cookie': getSessionCookieHeader('', true) });
    }

    // Snapshot state
    if (pathname === '/api/state' && method === 'GET') {
      const missions = db.prepare('SELECT * FROM missions ORDER BY updated_at DESC').all();
      const geofences = db.prepare('SELECT * FROM geofences ORDER BY created_at DESC').all();
      const incidents = db.prepare('SELECT * FROM incidents ORDER BY created_at DESC').all();
      const fleet = db.prepare('SELECT * FROM fleet_registry ORDER BY aircraft_id ASC').all();
      const maintenance = db.prepare('SELECT * FROM maintenance_items ORDER BY id DESC').all();
      const comms = db.prepare('SELECT * FROM comms_messages ORDER BY id DESC LIMIT 50').all().reverse();
      return sendJson(res, 200, {
        aircraft: getOnlineAircraftList(),
        missions,
        geofences,
        incidents,
        fleet,
        maintenance,
        comms,
        setupRequired: userCount() === 0,
        aiProvider: process.env.GEMINI_API_KEY ? 'gemini' : process.env.OPENAI_API_KEY ? 'openai' : 'local-ops'
      });
    }

    // Admin Users CRUD
    if (pathname === '/api/admin/users' && method === 'GET') {
      if (!requireUser(req, res, ['admin'])) return;
      const rows = db.prepare('SELECT id, name, email, role, active, created_at, last_login_at FROM users ORDER BY id ASC').all();
      return sendJson(res, 200, { users: rows });
    }

    if (pathname === '/api/admin/users' && method === 'POST') {
      const admin = requireUser(req, res, ['admin']);
      if (!admin) return;
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const role = ['admin', 'operator', 'viewer'].includes(body.role) ? body.role : 'operator';
      if (name.length < 2 || !email.includes('@') || password.length < 8) {
        return sendJson(res, 400, { error: 'Valid name, email, and password (min 8 chars) required.' });
      }
      try {
        const info = db.prepare(
          'INSERT INTO users (name, email, password_hash, role, active, created_at) VALUES (?, ?, ?, ?, 1, ?)'
        ).run(name, email, hashPassword(password), role, new Date().toISOString());
        logAudit({ actor: admin.email, actorRole: admin.role, action: 'USER_CREATE', target: email, details: { role }, ip });
        return sendJson(res, 201, { id: info.lastInsertRowid, name, email, role, active: 1 });
      } catch (err) {
        if (String(err.message).includes('UNIQUE')) {
          return sendJson(res, 409, { error: 'A user with that email already exists.' });
        }
        throw err;
      }
    }

    const userMatch = pathname.match(/^\/api\/admin\/users\/(\d+)$/);
    if (userMatch && method === 'DELETE') {
      const admin = requireUser(req, res, ['admin']);
      if (!admin) return;
      const targetId = Number(userMatch[1]);
      if (targetId === admin.id) {
        return sendJson(res, 400, { error: 'Cannot delete your own active Admin account.' });
      }
      const target = db.prepare('SELECT email FROM users WHERE id = ?').get(targetId);
      if (!target) return sendJson(res, 404, { error: 'User not found.' });
      db.prepare('DELETE FROM users WHERE id = ?').run(targetId);
      logAudit({ actor: admin.email, actorRole: admin.role, action: 'USER_DELETE', target: target.email, ip });
      return sendJson(res, 200, { ok: true });
    }

    // Device API tokens (for real MAVLink/ESP32/MQTT hardware)
    if (pathname === '/api/admin/device-tokens' && method === 'GET') {
      if (!requireUser(req, res, ['admin'])) return;
      const tokens = db.prepare('SELECT id, aircraft_id, label, token_prefix, active, created_by, created_at, last_seen_at FROM device_tokens ORDER BY id DESC').all();
      return sendJson(res, 200, { tokens });
    }

    if (pathname === '/api/admin/device-tokens' && method === 'POST') {
      const admin = requireUser(req, res, ['admin']);
      if (!admin) return;
      const body = await readJsonBody(req);
      const aircraftId = String(body.aircraft_id || '').trim();
      const label = String(body.label || aircraftId).trim();
      if (!aircraftId) return sendJson(res, 400, { error: 'aircraft_id is required.' });
      const created = generateDeviceToken(aircraftId, label, admin.email);
      return sendJson(res, 201, created);
    }

    const tokenMatch = pathname.match(/^\/api\/admin\/device-tokens\/(\d+)$/);
    if (tokenMatch && method === 'DELETE') {
      const admin = requireUser(req, res, ['admin']);
      if (!admin) return;
      const tid = Number(tokenMatch[1]);
      db.prepare('UPDATE device_tokens SET active = 0 WHERE id = ?').run(tid);
      logAudit({ actor: admin.email, actorRole: admin.role, action: 'DEVICE_TOKEN_REVOKE', target: String(tid), ip });
      return sendJson(res, 200, { ok: true });
    }

    // Admin force-release lock
    const forceMatch = pathname.match(/^\/api\/admin\/force-release\/([^/]+)$/);
    if (forceMatch && method === 'POST') {
      const admin = requireUser(req, res, ['admin']);
      if (!admin) return;
      const aid = decodeURIComponent(forceMatch[1]).toUpperCase();
      aircraftLocks.delete(aid);
      const ws = aircraftSockets.get(aid);
      if (ws && ws.readyState === 1) {
        ws.send(JSON.stringify({ type: 'COMMAND', aircraftId: aid, command: 'HOLD', by: admin.email, ts: Date.now() }));
      }
      broadcastToClients('LOCK_UPDATE', { aircraftId: aid, lock: null });
      logAudit({ actor: admin.email, actorRole: admin.role, action: 'ADMIN_FORCE_RELEASE', target: aid, ip });
      return sendJson(res, 200, { ok: true });
    }

    // Missions CRUD & Export
    if (pathname === '/api/missions' && method === 'GET') {
      return sendJson(res, 200, { missions: db.prepare('SELECT * FROM missions ORDER BY updated_at DESC').all() });
    }

    if (pathname === '/api/missions' && method === 'POST') {
      const user = requireUser(req, res, ['admin', 'operator']);
      if (!user) return;
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      const waypoints = Array.isArray(body.waypoints) ? body.waypoints : [];
      if (!name || waypoints.length === 0) {
        return sendJson(res, 400, { error: 'Mission name and at least 1 waypoint are required.' });
      }
      const cleanWps = waypoints.map((wp) => ({
        lat: Number(wp.lat),
        lon: Number(wp.lon),
        alt_m: Math.max(5, Math.min(500, Number(wp.alt_m ?? body.default_alt_m ?? 60))),
        action: ['WAYPOINT', 'TAKEOFF', 'LAND', 'RTL', 'LOITER'].includes(wp.action) ? wp.action : 'WAYPOINT'
      })).filter((wp) => Number.isFinite(wp.lat) && Number.isFinite(wp.lon));

      const now = new Date().toISOString();
      const info = db.prepare(`
        INSERT INTO missions (name, aircraft_id, default_alt_m, cruise_speed_ms, waypoints_json, notes, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        name,
        body.aircraft_id ? String(body.aircraft_id).toUpperCase() : null,
        Number(body.default_alt_m || 60),
        Number(body.cruise_speed_ms || 10),
        JSON.stringify(cleanWps),
        String(body.notes || ''),
        user.email,
        now,
        now
      );
      const created = db.prepare('SELECT * FROM missions WHERE id = ?').get(info.lastInsertRowid);
      logAudit({ actor: user.email, actorRole: user.role, action: 'MISSION_CREATE', target: name, details: { waypoints: cleanWps.length }, ip });
      broadcastToClients('MISSION_UPDATE', { mission: created });
      return sendJson(res, 201, { mission: created });
    }

    const missionExportMatch = pathname.match(/^\/api\/missions\/(\d+)\/export$/);
    if (missionExportMatch && method === 'GET') {
      const m = db.prepare('SELECT * FROM missions WHERE id = ?').get(Number(missionExportMatch[1]));
      if (!m) return sendJson(res, 404, { error: 'Mission not found.' });
      const fmt = url.searchParams.get('format') || 'qgc';
      const out = exportMission(m, fmt);
      const safeName = m.name.toLowerCase().replace(/[^a-z0-9-_]+/g, '-');
      res.writeHead(200, {
        'Content-Type': out.mime,
        'Content-Disposition': `attachment; filename="${safeName}.${out.ext}"`,
        'X-Content-Type-Options': 'nosniff'
      });
      return res.end(out.body);
    }

    const missionDelMatch = pathname.match(/^\/api\/missions\/(\d+)$/);
    if (missionDelMatch && method === 'DELETE') {
      const user = requireUser(req, res, ['admin', 'operator']);
      if (!user) return;
      const mid = Number(missionDelMatch[1]);
      db.prepare('DELETE FROM missions WHERE id = ?').run(mid);
      logAudit({ actor: user.email, actorRole: user.role, action: 'MISSION_DELETE', target: String(mid), ip });
      return sendJson(res, 200, { ok: true });
    }

    // Geofences
    if (pathname === '/api/geofences' && method === 'GET') {
      return sendJson(res, 200, { geofences: db.prepare('SELECT * FROM geofences ORDER BY created_at DESC').all() });
    }

    if (pathname === '/api/geofences' && method === 'POST') {
      const user = requireUser(req, res, ['admin', 'operator']);
      if (!user) return;
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      const zoneType = body.zone_type === 'include' ? 'include' : 'nfz';
      if (!name || !body.geojson) return sendJson(res, 400, { error: 'name and geojson are required.' });
      const info = db.prepare(
        'INSERT INTO geofences (name, zone_type, max_alt_m, geojson_json, active, created_by, created_at) VALUES (?, ?, ?, ?, 1, ?, ?)'
      ).run(name, zoneType, Number(body.max_alt_m || 120), JSON.stringify(body.geojson), user.email, new Date().toISOString());
      const created = db.prepare('SELECT * FROM geofences WHERE id = ?').get(info.lastInsertRowid);
      logAudit({ actor: user.email, actorRole: user.role, action: 'GEOFENCE_CREATE', target: name, details: { zoneType }, ip });
      broadcastToClients('GEOFENCE_UPDATE', { geofence: created });
      return sendJson(res, 201, { geofence: created });
    }

    const gfDelMatch = pathname.match(/^\/api\/geofences\/(\d+)$/);
    if (gfDelMatch && method === 'DELETE') {
      const user = requireUser(req, res, ['admin', 'operator']);
      if (!user) return;
      db.prepare('DELETE FROM geofences WHERE id = ?').run(Number(gfDelMatch[1]));
      logAudit({ actor: user.email, actorRole: user.role, action: 'GEOFENCE_DELETE', target: gfDelMatch[1], ip });
      return sendJson(res, 200, { ok: true });
    }

    // Incidents CRUD
    if (pathname === '/api/incidents' && method === 'GET') {
      return sendJson(res, 200, { incidents: db.prepare('SELECT * FROM incidents ORDER BY created_at DESC').all() });
    }

    if (pathname === '/api/incidents' && method === 'POST') {
      const user = requireUser(req, res, ['admin', 'operator']);
      if (!user) return;
      const body = await readJsonBody(req);
      const title = String(body.title || '').trim();
      const lat = Number(body.lat), lon = Number(body.lon);
      if (!title || !Number.isFinite(lat) || !Number.isFinite(lon)) {
        return sendJson(res, 400, { error: 'Valid title, lat, and lon are required.' });
      }
      const category = ['fire', 'smoke', 'flood', 'medical', 'survey', 'security'].includes(body.category) ? body.category : 'survey';
      const severity = ['low', 'medium', 'high', 'critical'].includes(body.severity) ? body.severity : 'medium';
      const now = new Date().toISOString();
      const info = db.prepare(`
        INSERT INTO incidents (title, category, severity, status, lat, lon, assigned_aircraft_id, description, created_by, created_at, updated_at)
        VALUES (?, ?, ?, 'open', ?, ?, ?, ?, ?, ?, ?)
      `).run(title, category, severity, lat, lon, body.assigned_aircraft_id || null, String(body.description || ''), user.email, now, now);
      const created = db.prepare('SELECT * FROM incidents WHERE id = ?').get(info.lastInsertRowid);
      logAudit({ actor: user.email, actorRole: user.role, action: 'INCIDENT_CREATE', target: `#${created.id} ${title}`, details: { category, severity, lat, lon }, ip });
      broadcastToClients('INCIDENT_UPDATE', { incident: created });
      return sendJson(res, 201, { incident: created });
    }

    const incPatchMatch = pathname.match(/^\/api\/incidents\/(\d+)$/);
    if (incPatchMatch && method === 'PATCH') {
      const user = requireUser(req, res, ['admin', 'operator']);
      if (!user) return;
      const id = Number(incPatchMatch[1]);
      const existing = db.prepare('SELECT * FROM incidents WHERE id = ?').get(id);
      if (!existing) return sendJson(res, 404, { error: 'Incident not found.' });
      const body = await readJsonBody(req);
      const status = ['open', 'dispatched', 'verified', 'resolved', 'dismissed'].includes(body.status) ? body.status : existing.status;
      const verifiedBy = status === 'verified' ? user.email : existing.verified_by;
      db.prepare('UPDATE incidents SET status = ?, assigned_aircraft_id = ?, verified_by = ?, updated_at = ? WHERE id = ?')
        .run(status, body.assigned_aircraft_id ?? existing.assigned_aircraft_id, verifiedBy, new Date().toISOString(), id);
      const updated = db.prepare('SELECT * FROM incidents WHERE id = ?').get(id);
      logAudit({ actor: user.email, actorRole: user.role, action: 'INCIDENT_UPDATE', target: `#${id}`, details: { status }, ip });
      broadcastToClients('INCIDENT_UPDATE', { incident: updated });
      return sendJson(res, 200, { incident: updated });
    }

    // Aircraft Single-Operator Lock & Real Command Dispatch
    const lockMatch = pathname.match(/^\/api\/aircraft\/([^/]+)\/lock$/);
    if (lockMatch && method === 'POST') {
      const user = requireUser(req, res, ['admin', 'operator']);
      if (!user) return;
      const aid = decodeURIComponent(lockMatch[1]).toUpperCase();
      const existing = aircraftLocks.get(aid);
      if (existing && existing.userId !== user.id && user.role !== 'admin') {
        return sendJson(res, 409, { error: `Aircraft ${aid} is locked by ${existing.email}.` });
      }
      const lock = { userId: user.id, email: user.email, name: user.name, lockedAt: new Date().toISOString() };
      aircraftLocks.set(aid, lock);
      logAudit({ actor: user.email, actorRole: user.role, action: 'LOCK_ACQUIRE', target: aid, ip });
      broadcastToClients('LOCK_UPDATE', { aircraftId: aid, lock });
      return sendJson(res, 200, { lock });
    }

    if (lockMatch && method === 'DELETE') {
      const user = requireUser(req, res, ['admin', 'operator']);
      if (!user) return;
      const aid = decodeURIComponent(lockMatch[1]).toUpperCase();
      const existing = aircraftLocks.get(aid);
      if (existing && existing.userId !== user.id && user.role !== 'admin') {
        return sendJson(res, 403, { error: 'Only the lock holder or Admin can release this lock.' });
      }
      aircraftLocks.delete(aid);
      logAudit({ actor: user.email, actorRole: user.role, action: 'LOCK_RELEASE', target: aid, ip });
      broadcastToClients('LOCK_UPDATE', { aircraftId: aid, lock: null });
      return sendJson(res, 200, { ok: true });
    }

    const cmdMatch = pathname.match(/^\/api\/aircraft\/([^/]+)\/command$/);
    if (cmdMatch && method === 'POST') {
      const user = requireUser(req, res, ['admin', 'operator']);
      if (!user) return;
      const aid = decodeURIComponent(cmdMatch[1]).toUpperCase();
      const lock = aircraftLocks.get(aid);
      if (lock && lock.userId !== user.id && user.role !== 'admin') {
        return sendJson(res, 409, { error: `Locked by ${lock.email}. Release or ask Admin to override.` });
      }
      const body = await readJsonBody(req);
      const command = String(body.command || '').toUpperCase();
      const allowed = ['ARM', 'DISARM', 'TAKEOFF', 'LAND', 'RTL', 'HOLD', 'GOTO', 'SET_MODE', 'UPLOAD_MISSION', 'ESTOP'];
      if (!allowed.includes(command)) {
        return sendJson(res, 400, { error: `Unsupported command: ${command}` });
      }
      const ws = aircraftSockets.get(aid);
      const online = Boolean(ws && ws.readyState === 1);
      logAudit({ actor: user.email, actorRole: user.role, action: `CMD_${command}`, target: aid, details: { online, params: body.params || {} }, ip });

      if (!online) {
        return sendJson(res, 503, {
          error: `Aircraft ${aid} has no active hardware telemetry link. Connect bridge/mavlink_bridge.py or WebSocket device uplink first.`
        });
      }
      ws.send(JSON.stringify({ type: 'COMMAND', aircraftId: aid, command, params: body.params || {}, by: user.email, ts: Date.now() }));
      broadcastToClients('COMMAND_SENT', { aircraftId: aid, command, by: user.email });
      return sendJson(res, 200, { status: 'SENT', aircraftId: aid, command });
    }

    // Audit Logs
    if (pathname === '/api/audit' && method === 'GET') {
      if (!requireUser(req, res, ['admin', 'operator'])) return;
      const limit = Math.min(200, Math.max(10, Number(url.searchParams.get('limit') || 80)));
      const rows = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?').all(limit);
      return sendJson(res, 200, { logs: rows });
    }

    // AI Operations Copilot
    if (pathname === '/api/ai/command' && method === 'POST') {
      const user = requireUser(req, res, ['admin', 'operator', 'viewer']);
      if (!user) return;
      const body = await readJsonBody(req);
      const prompt = String(body.prompt || '').trim();
      if (!prompt) return sendJson(res, 400, { error: 'Prompt is required.' });
      const result = await runAiCommand({
        prompt,
        aircraft: getOnlineAircraftList(),
        incidents: db.prepare('SELECT * FROM incidents ORDER BY created_at DESC LIMIT 20').all(),
        missions: db.prepare('SELECT * FROM missions ORDER BY updated_at DESC LIMIT 15').all(),
        geofences: db.prepare('SELECT * FROM geofences ORDER BY created_at DESC LIMIT 15').all(),
        weather: body.weather || null
      });
      logAudit({ actor: user.email, actorRole: user.role, action: 'AI_QUERY', target: result.provider, details: { prompt: prompt.slice(0, 120) }, ip });
      return sendJson(res, 200, result);
    }

    // Dedicated Audio / Voice AI Assistant Chat
    if (pathname === '/api/ai/assistant' && method === 'POST') {
      const user = requireUser(req, res, ['admin', 'operator', 'viewer']);
      if (!user) return;
      const body = await readJsonBody(req);
      const prompt = String(body.prompt || '').trim();
      if (!prompt) return sendJson(res, 400, { error: 'Prompt is required.' });
      const result = await runVoiceAssistant({
        prompt,
        lang: body.lang === 'hi-IN' ? 'hi-IN' : 'en-IN',
        selectedAircraftId: body.selectedAircraftId || null,
        aircraft: getOnlineAircraftList(),
        fleet: db.prepare('SELECT * FROM fleet_registry ORDER BY aircraft_id ASC').all(),
        maintenance: db.prepare('SELECT * FROM maintenance_items ORDER BY id DESC').all(),
        incidents: db.prepare('SELECT * FROM incidents ORDER BY created_at DESC LIMIT 20').all(),
        missions: db.prepare('SELECT * FROM missions ORDER BY updated_at DESC LIMIT 15').all(),
        weather: body.weather || null
      });
      logAudit({ actor: user.email, actorRole: user.role, action: 'VOICE_AI_QUERY', target: result.provider, details: { lang: body.lang || 'en-IN', prompt: prompt.slice(0, 120) }, ip });
      return sendJson(res, 200, result);
    }

    // Fleet Registry CRUD (persistent SQLite aircraft inventory)
    if (pathname === '/api/fleet' && method === 'GET') {
      return sendJson(res, 200, { fleet: db.prepare('SELECT * FROM fleet_registry ORDER BY aircraft_id ASC').all() });
    }
    if (pathname === '/api/fleet' && method === 'POST') {
      const user = requireUser(req, res, ['admin', 'operator']);
      if (!user) return;
      const body = await readJsonBody(req);
      const aircraftId = String(body.aircraft_id || '').trim().toUpperCase();
      const model = String(body.model || '').trim();
      if (!aircraftId || !model) return sendJson(res, 400, { error: 'aircraft_id and model are required.' });
      const status = ['active', 'maintenance', 'standby', 'offline'].includes(body.status) ? body.status : 'standby';
      try {
        const info = db.prepare(`
          INSERT INTO fleet_registry (aircraft_id, model, uin, role, status, flight_hours, notes, created_by, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(aircraftId, model, String(body.uin || ''), String(body.role || 'Monitoring'), status, Number(body.flight_hours || 0), String(body.notes || ''), user.email, new Date().toISOString());
        const item = db.prepare('SELECT * FROM fleet_registry WHERE id = ?').get(info.lastInsertRowid);
        logAudit({ actor: user.email, actorRole: user.role, action: 'FLEET_ADD', target: aircraftId, details: { model, status }, ip });
        broadcastToClients('FLEET_UPDATE', { item });
        return sendJson(res, 201, { item });
      } catch (err) {
        if (String(err.message).includes('UNIQUE')) return sendJson(res, 409, { error: 'Aircraft ID already registered.' });
        throw err;
      }
    }
    const fleetDelMatch = pathname.match(/^\/api\/fleet\/(\d+)$/);
    if (fleetDelMatch && method === 'DELETE') {
      const user = requireUser(req, res, ['admin', 'operator']);
      if (!user) return;
      db.prepare('DELETE FROM fleet_registry WHERE id = ?').run(Number(fleetDelMatch[1]));
      logAudit({ actor: user.email, actorRole: user.role, action: 'FLEET_DELETE', target: fleetDelMatch[1], ip });
      return sendJson(res, 200, { ok: true });
    }

    // Maintenance Tracker CRUD
    if (pathname === '/api/maintenance' && method === 'GET') {
      return sendJson(res, 200, { maintenance: db.prepare('SELECT * FROM maintenance_items ORDER BY id DESC').all() });
    }
    if (pathname === '/api/maintenance' && method === 'POST') {
      const user = requireUser(req, res, ['admin', 'operator']);
      if (!user) return;
      const body = await readJsonBody(req);
      const aircraftId = String(body.aircraft_id || '').trim().toUpperCase();
      const task = String(body.task || '').trim();
      if (!aircraftId || !task) return sendJson(res, 400, { error: 'aircraft_id and task are required.' });
      const status = ['scheduled', 'due_soon', 'completed'].includes(body.status) ? body.status : 'scheduled';
      const info = db.prepare(`
        INSERT INTO maintenance_items (aircraft_id, task, status, due_date, notes, created_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(aircraftId, task, status, String(body.due_date || ''), String(body.notes || ''), user.email, new Date().toISOString());
      const item = db.prepare('SELECT * FROM maintenance_items WHERE id = ?').get(info.lastInsertRowid);
      logAudit({ actor: user.email, actorRole: user.role, action: 'MAINT_CREATE', target: `${aircraftId}: ${task}`, details: { status }, ip });
      return sendJson(res, 201, { item });
    }
    const maintPatchMatch = pathname.match(/^\/api\/maintenance\/(\d+)$/);
    if (maintPatchMatch && method === 'PATCH') {
      const user = requireUser(req, res, ['admin', 'operator']);
      if (!user) return;
      const body = await readJsonBody(req);
      const status = ['scheduled', 'due_soon', 'completed'].includes(body.status) ? body.status : 'completed';
      db.prepare('UPDATE maintenance_items SET status = ? WHERE id = ?').run(status, Number(maintPatchMatch[1]));
      const item = db.prepare('SELECT * FROM maintenance_items WHERE id = ?').get(Number(maintPatchMatch[1]));
      logAudit({ actor: user.email, actorRole: user.role, action: 'MAINT_UPDATE', target: maintPatchMatch[1], details: { status }, ip });
      return sendJson(res, 200, { item });
    }

    // Team Communication Centre (real-time persisted SQLite messages)
    if (pathname === '/api/comms' && method === 'GET') {
      const rows = db.prepare('SELECT * FROM comms_messages ORDER BY id DESC LIMIT 60').all().reverse();
      return sendJson(res, 200, { messages: rows });
    }
    if (pathname === '/api/comms' && method === 'POST') {
      const user = requireUser(req, res, ['admin', 'operator', 'viewer']);
      if (!user) return;
      const body = await readJsonBody(req);
      const message = String(body.message || '').trim();
      if (!message) return sendJson(res, 400, { error: 'Message cannot be empty.' });
      const channel = String(body.channel || 'ops').slice(0, 24);
      const info = db.prepare(`
        INSERT INTO comms_messages (sender_email, sender_name, sender_role, channel, message, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(user.email, user.name, user.role, channel, message.slice(0, 600), new Date().toISOString());
      const item = db.prepare('SELECT * FROM comms_messages WHERE id = ?').get(info.lastInsertRowid);
      broadcastToClients('COMMS_MESSAGE', { message: item });
      return sendJson(res, 201, { message: item });
    }

    // Real-World Elevation Profile Proxy (Open-Meteo Elevation API — no key!)
    if (pathname === '/api/elevation' && method === 'GET') {
      const raw = String(url.searchParams.get('points') || '').trim();
      if (!raw) return sendJson(res, 400, { error: 'points=lat,lon|lat,lon required.' });
      const pairs = raw.split('|').slice(0, 32).map((p) => p.split(',').map(Number)).filter(([la, lo]) => Number.isFinite(la) && Number.isFinite(lo));
      if (!pairs.length) return sendJson(res, 400, { error: 'No valid coordinates provided.' });
      const lats = pairs.map((p) => p[0].toFixed(5)).join(',');
      const lons = pairs.map((p) => p[1].toFixed(5)).join(',');
      const resp = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lons}`);
      if (!resp.ok) return sendJson(res, 502, { error: `Elevation upstream HTTP ${resp.status}` });
      const data = await resp.json();
      return sendJson(res, 200, {
        points: pairs.map(([lat, lon], idx) => ({ lat, lon, elevation_m: data.elevation?.[idx] ?? 0 }))
      });
    }

    // Live Real-World Weather Proxy (Open-Meteo — no API key!)
    if (pathname === '/api/weather' && method === 'GET') {
      const lat = Number(url.searchParams.get('lat') || 25.5941);
      const lon = Number(url.searchParams.get('lon') || 85.1376);
      const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
      const cached = weatherCache.get(key);
      if (cached && Date.now() - cached.ts < 120000) return sendJson(res, 200, cached.data);

      const apiUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,precipitation,cloud_cover,wind_speed_10m,wind_direction_10m,wind_gusts_10m,surface_pressure&wind_speed_unit=ms`;
      const resp = await fetch(apiUrl);
      if (!resp.ok) return sendJson(res, 502, { error: `Weather upstream HTTP ${resp.status}` });
      const raw = await resp.json();
      const cur = raw.current || {};
      const data = {
        lat, lon,
        observed_at: cur.time,
        temperature_c: cur.temperature_2m,
        humidity_pct: cur.relative_humidity_2m,
        precipitation_mm: cur.precipitation,
        cloud_cover_pct: cur.cloud_cover,
        wind_speed_ms: cur.wind_speed_10m,
        wind_dir_deg: cur.wind_direction_10m,
        wind_gusts_ms: cur.wind_gusts_10m,
        pressure_hpa: cur.surface_pressure
      };
      weatherCache.set(key, { ts: Date.now(), data });
      return sendJson(res, 200, data);
    }

    // Real-World Geocoding Proxy (OpenStreetMap Nominatim)
    if (pathname === '/api/geocode' && method === 'GET') {
      const q = String(url.searchParams.get('q') || '').trim();
      if (q.length < 2) return sendJson(res, 400, { error: 'Query too short.' });
      const apiUrl = `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`;
      const resp = await fetch(apiUrl, { headers: { 'User-Agent': 'SKYHELP-GCS/2.0 (Real-World Drone Operations)' } });
      if (!resp.ok) return sendJson(res, 502, { error: `Geocoder HTTP ${resp.status}` });
      const results = await resp.json();
      return sendJson(res, 200, {
        results: results.map((r) => ({
          display_name: r.display_name,
          lat: Number(r.lat),
          lon: Number(r.lon)
        }))
      });
    }

    return sendJson(res, 404, { error: 'API route not found.' });
  } catch (err) {
    console.error('API Error:', err);
    return sendJson(res, err.status || 500, { error: err.message || 'Internal server error' });
  }
});

// ----------------------------------------------------------------------------
// WebSocket Gateways (/ws/client and /ws/telemetry)
// ----------------------------------------------------------------------------
const wssClient = new WebSocketServer({ noServer: true });
const wssTelem = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname === '/ws/client') {
    wssClient.handleUpgrade(req, socket, head, (ws) => wssClient.emit('connection', ws, req));
    return;
  }
  if (url.pathname === '/ws/telemetry') {
    const authHdr = req.headers.authorization || '';
    const bearer = authHdr.startsWith('Bearer ') ? authHdr.slice(7).trim() : '';
    const queryTok = url.searchParams.get('token') || '';
    const dev = verifyDeviceToken(bearer || queryTok);
    const sessionUser = !dev ? getSessionUser(req) : null;

    if (!dev && (!sessionUser || !['admin', 'operator'].includes(sessionUser.role))) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }
    wssTelem.handleUpgrade(req, socket, head, (ws) => wssTelem.emit('connection', ws, req, dev, sessionUser));
    return;
  }
  socket.destroy();
});

wssClient.on('connection', (ws) => {
  clientSockets.add(ws);
  ws.send(JSON.stringify({ type: 'INIT', payload: { aircraft: getOnlineAircraftList() }, ts: Date.now() }));
  ws.on('close', () => clientSockets.delete(ws));
});

wssTelem.on('connection', (ws, _req, dev, sessionUser) => {
  let boundAircraftId = dev ? dev.aircraft_id : null;

  ws.on('message', (buf) => {
    let msg;
    try { msg = JSON.parse(buf.toString('utf8')); } catch { return; }

    if (msg.type === 'TELEMETRY') {
      const id = String(boundAircraftId || msg.aircraftId || `FIELD-${sessionUser?.id || 'DEV'}`).toUpperCase();
      const lat = Number(msg.lat), lon = Number(msg.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
      boundAircraftId = id;
      aircraftSockets.set(id, ws);
      const record = {
        id,
        source: dev ? 'hardware-bridge' : 'device-gps',
        label: dev ? dev.label : `${sessionUser?.name || 'Operator'} GPS`,
        lat, lon,
        alt_msl: Number(msg.alt_msl ?? 0),
        alt_agl: Number(msg.alt_agl ?? 0),
        heading: Number(msg.heading ?? 0),
        speed_ms: Number(msg.speed_ms ?? 0),
        battery_pct: msg.battery_pct == null ? null : Number(msg.battery_pct),
        satellites: msg.satellites == null ? null : Number(msg.satellites),
        mode: String(msg.mode || (dev ? 'UNKNOWN' : 'GPS_TRACK')),
        armed: Boolean(msg.armed),
        sensors: msg.sensors || {},
        lastSeen: Date.now()
      };
      aircraftMap.set(id, record);
      broadcastToClients('AIRCRAFT_UPDATE', { ...record, lock: aircraftLocks.get(id) || null });
    }

    if (msg.type === 'ACK' && boundAircraftId) {
      broadcastToClients('COMMAND_ACK', { aircraftId: boundAircraftId, ...msg });
    }
  });

  ws.on('close', () => {
    if (boundAircraftId && aircraftSockets.get(boundAircraftId) === ws) {
      aircraftSockets.delete(boundAircraftId);
      aircraftMap.delete(boundAircraftId);
      broadcastToClients('AIRCRAFT_OFFLINE', { aircraftId: boundAircraftId });
    }
  });
});

// Evict stale telemetry (> 20s silent)
setInterval(() => {
  const cutoff = Date.now() - 20000;
  for (const [id, rec] of aircraftMap.entries()) {
    if (rec.lastSeen < cutoff) {
      aircraftMap.delete(id);
      aircraftSockets.delete(id);
      broadcastToClients('AIRCRAFT_OFFLINE', { aircraftId: id });
    }
  }
}, 5000);

server.listen(PORT, HOST, () => {
  console.log(`SKYHELP Real-World 3D GCS listening on http://${HOST}:${PORT}`);
  console.log(`Setup required: ${userCount() === 0 ? 'YES — open web UI to create initial Admin account' : 'NO'}`);
});
