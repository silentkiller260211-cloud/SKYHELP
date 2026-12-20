'use strict';

const crypto = require('node:crypto');
const { db, logAudit } = require('./db');

const COOKIE_NAME = 'skyhelp_sid';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const COOKIE_SECURE = process.env.COOKIE_SECURE === 'true';

// Simple per-IP login rate limiter (5 attempts / 5 min)
const loginAttempts = new Map();
const RATE_WINDOW_MS = 5 * 60 * 1000;
const RATE_MAX = 5;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt:${salt}:${key}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.startsWith('scrypt:')) return false;
  const [, salt, originalHex] = storedHash.split(':');
  if (!salt || !originalHex) return false;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const map = {};
  header.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx === -1) return;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    map[k] = decodeURIComponent(v);
  });
  return map;
}

function createSession(userId) {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = sha256(rawToken);
  const expiresAt = Date.now() + SESSION_TTL_MS;
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
    .run(tokenHash, userId, expiresAt, new Date().toISOString());
  return { rawToken, expiresAt };
}

function deleteSession(rawToken) {
  if (!rawToken) return;
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(rawToken));
}

function getSessionCookieHeader(rawToken, clear = false) {
  const parts = [
    `${COOKIE_NAME}=${clear ? '' : encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    clear ? 'Max-Age=0' : `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`
  ];
  if (COOKIE_SECURE) parts.push('Secure');
  return parts.join('; ');
}

function getSessionUser(req) {
  const cookies = parseCookies(req);
  const rawToken = cookies[COOKIE_NAME];
  if (!rawToken) return null;
  const tokenHash = sha256(rawToken);
  const row = db.prepare(`
    SELECT u.id, u.name, u.email, u.role, u.active, s.expires_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?
  `).get(tokenHash);
  if (!row) return null;
  if (!row.active || row.expires_at < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  return { id: row.id, name: row.name, email: row.email, role: row.role, token: rawToken };
}

function checkRateLimit(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip) || { count: 0, resetAt: now + RATE_WINDOW_MS };
  if (now > entry.resetAt) {
    entry.count = 0;
    entry.resetAt = now + RATE_WINDOW_MS;
  }
  loginAttempts.set(ip, entry);
  return { allowed: entry.count < RATE_MAX, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000), entry };
}

function recordFailedLogin(ip) {
  const state = checkRateLimit(ip);
  state.entry.count += 1;
  loginAttempts.set(ip, state.entry);
}

function clearLoginAttempts(ip) {
  loginAttempts.delete(ip);
}

function generateDeviceToken(aircraftId, label, createdBy) {
  const raw = `sk_drone_${crypto.randomBytes(24).toString('hex')}`;
  const prefix = raw.slice(0, 16) + '...';
  const hash = sha256(raw);
  const info = db.prepare(`
    INSERT INTO device_tokens (aircraft_id, label, token_hash, token_prefix, active, created_by, created_at)
    VALUES (?, ?, ?, ?, 1, ?, ?)
  `).run(aircraftId.toUpperCase(), label, hash, prefix, createdBy, new Date().toISOString());
  logAudit({ actor: createdBy, actorRole: 'admin', action: 'DEVICE_TOKEN_CREATE', target: aircraftId.toUpperCase(), details: { label, prefix } });
  return { id: info.lastInsertRowid, token: raw, prefix, aircraft_id: aircraftId.toUpperCase(), label };
}

function verifyDeviceToken(rawToken) {
  if (!rawToken || !rawToken.startsWith('sk_drone_')) return null;
  const hash = sha256(rawToken);
  const row = db.prepare('SELECT id, aircraft_id, label, active FROM device_tokens WHERE token_hash = ?').get(hash);
  if (!row || !row.active) return null;
  db.prepare('UPDATE device_tokens SET last_seen_at = ? WHERE id = ?').run(new Date().toISOString(), row.id);
  return row;
}

module.exports = {
  COOKIE_NAME,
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
};
