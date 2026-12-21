import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './app.js';
import { Storage } from './storage.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const storage = new Storage(root, { databaseFile: process.env.DATABASE_FILE });
const server = createServer(storage);
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';

server.listen(port, host, () => {
  console.log(`CousMetrics draait op http://${host}:${port}`);
});
