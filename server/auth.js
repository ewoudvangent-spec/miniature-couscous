import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';

const SESSION_DURATION = 7 * 24 * 60 * 60 * 1000;

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

export function createUser(storage, { email, password, name, role = 'admin' }) {
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedName = name.trim() || normalizedEmail;
  const id = `user-${randomUUID()}`;
  storage.db.prepare('INSERT INTO users (id, email, name, password_hash, role) VALUES (?, ?, ?, ?, ?)')
    .run(id, normalizedEmail, normalizedName, hashPassword(password), role);
  return { id, email: normalizedEmail, name: normalizedName, role };
}

export function findUserByEmail(storage, email) {
  return storage.db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase()) || null;
}

export function verifyUser(storage, email, password) {
  const user = findUserByEmail(storage, email);
  if (!user || !verifyPassword(password, user.password_hash)) return null;
  return { id: user.id, email: user.email, name: user.name, role: user.role };
}

export function countUsers(storage) {
  return storage.db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
}

export function createSession(storage, userId) {
  const token = randomBytes(32).toString('hex');
  const expiresAt = Date.now() + SESSION_DURATION;
  storage.db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)')
    .run(token, userId, expiresAt);
  return { token, expiresAt };
}

export function getSessionToken(req) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const [name, ...value] = part.trim().split('=');
    if (name === 'cousmetrics_session') return value.join('=');
  }
  return null;
}

export function getSessionUser(storage, req) {
  const token = getSessionToken(req);
  if (!token) return null;
  const row = storage.db.prepare(`SELECT u.id, u.email, u.name, u.role, s.expires_at
    FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`).get(token);
  if (!row) return null;
  if (row.expires_at <= Date.now()) {
    deleteSession(storage, token);
    return null;
  }
  return { id: row.id, email: row.email, name: row.name, role: row.role };
}

export function deleteSession(storage, token) {
  if (token) storage.db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}
