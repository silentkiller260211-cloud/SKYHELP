'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_PATH = process.env.SKYHELP_DB_PATH || path.join(DATA_DIR, 'skyhelp.db');
const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin', 'operator', 'viewer')),
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    last_login_at TEXT
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS device_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    aircraft_id TEXT NOT NULL,
    label TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    token_prefix TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_seen_at TEXT
  );

  CREATE TABLE IF NOT EXISTS missions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    aircraft_id TEXT,
    default_alt_m REAL NOT NULL DEFAULT 60,
    cruise_speed_ms REAL NOT NULL DEFAULT 10,
    waypoints_json TEXT NOT NULL,
    notes TEXT DEFAULT '',
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS geofences (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    zone_type TEXT NOT NULL CHECK(zone_type IN ('include', 'nfz')),
    max_alt_m REAL NOT NULL DEFAULT 120,
    geojson_json TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS incidents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    category TEXT NOT NULL CHECK(category IN ('fire', 'smoke', 'flood', 'medical', 'survey', 'security')),
    severity TEXT NOT NULL CHECK(severity IN ('low', 'medium', 'high', 'critical')),
    status TEXT NOT NULL CHECK(status IN ('open', 'dispatched', 'verified', 'resolved', 'dismissed')) DEFAULT 'open',
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    assigned_aircraft_id TEXT,
    description TEXT DEFAULT '',
    created_by TEXT NOT NULL,
    verified_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL,
    actor TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    target TEXT,
    details_json TEXT,
    ip TEXT
  );

  CREATE TABLE IF NOT EXISTS fleet_registry (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    aircraft_id TEXT NOT NULL UNIQUE,
    model TEXT NOT NULL,
    uin TEXT DEFAULT '',
    role TEXT DEFAULT 'Monitoring',
    status TEXT NOT NULL CHECK(status IN ('active', 'maintenance', 'standby', 'offline')) DEFAULT 'standby',
    flight_hours REAL NOT NULL DEFAULT 0,
    notes TEXT DEFAULT '',
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS maintenance_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    aircraft_id TEXT NOT NULL,
    task TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('scheduled', 'due_soon', 'completed')) DEFAULT 'scheduled',
    due_date TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS comms_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sender_email TEXT NOT NULL,
    sender_name TEXT NOT NULL,
    sender_role TEXT NOT NULL,
    channel TEXT NOT NULL DEFAULT 'ops',
    message TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

function logAudit({ actor, actorRole, action, target = '', details = {}, ip = '' }) {
  const stmt = db.prepare(
    'INSERT INTO audit_logs (ts, actor, actor_role, action, target, details_json, ip) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  stmt.run(new Date().toISOString(), String(actor), String(actorRole), String(action), String(target), JSON.stringify(details), String(ip));
}

function userCount() {
  return db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
}

module.exports = { db, DB_PATH, logAudit, userCount };
