import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Storage } from '../server/storage.js';
import { countUsers, createSession, createUser, getSessionUser, verifyUser } from '../server/auth.js';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));

function createStorage(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cousmetrics-'));
  fs.copyFileSync(path.join(projectRoot, 'kader.json'), path.join(root, 'kader.json'));
  fs.mkdirSync(path.join(root, 'data'));
  fs.copyFileSync(path.join(projectRoot, 'data', 'data.json'), path.join(root, 'data', 'data.json'));
  const storage = new Storage(root, { databaseFile: ':memory:' });
  t.after(() => {
    storage.close();
    fs.rmSync(root, { recursive: true, force: true });
  });
  return storage;
}

test('SQLite migreert JSON-gegevens en bewaart undo', (t) => {
  const storage = createStorage(t);
  assert.equal(storage.data.groups.length, 2);
  assert.equal(storage.db.prepare('SELECT COUNT(*) AS count FROM groups').get().count, 2);
  storage.updateData((state) => {
    state.groups.push({ id: 'test-group', name: 'Test', build: '5/6', schoolYear: '2026-2027' });
  });
  assert.equal(storage.db.prepare('SELECT COUNT(*) AS count FROM groups').get().count, 3);
  assert.equal(storage.canUndo(), true);
  assert.equal(storage.undo(), true);
  assert.equal(storage.data.groups.length, 2);
});

test('wachtwoorden en sessies beveiligen de online API', (t) => {
  const storage = createStorage(t);
  assert.equal(countUsers(storage), 0);
  const user = createUser(storage, {
    email: 'Docent@Example.com',
    password: 'test-password-123',
    name: 'Test docent'
  });
  assert.equal(user.email, 'docent@example.com');
  assert.equal(verifyUser(storage, 'docent@example.com', 'test-password-123').id, user.id);
  assert.equal(verifyUser(storage, 'docent@example.com', 'wrong-password'), null);
  const session = createSession(storage, user.id);
  const request = { headers: { cookie: `cousmetrics_session=${session.token}` } };
  assert.equal(getSessionUser(storage, request).id, user.id);
});
