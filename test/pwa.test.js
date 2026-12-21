import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const publicDir = fileURLToPath(new URL('../public/', import.meta.url));

test('offline PWA-assets en portretmanifest zijn aanwezig', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(publicDir, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.orientation, 'portrait');
  const assets = [
    'index.html',
    'app.js',
    'offline-api.js',
    'domain.js',
    'csv.js',
    'seed.js',
    'styles.css',
    'kader.json',
    'data.json',
    'manifest.webmanifest',
    'icon.svg'
  ];
  for (const asset of assets) {
    assert.ok(fs.existsSync(path.join(publicDir, asset)), `${asset} ontbreekt`);
  }
  const serviceWorker = fs.readFileSync(path.join(publicDir, 'sw.js'), 'utf8');
  for (const asset of assets) {
    assert.ok(serviceWorker.includes(`'./${asset}'`), `${asset} ontbreekt in de service worker-cache`);
  }
});
