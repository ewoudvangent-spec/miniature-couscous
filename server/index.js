import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './app.js';
import { Storage } from './storage.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const storage = new Storage(root);
const server = createServer(storage);
const port = Number(process.env.PORT || 3000);

server.listen(port, '127.0.0.1', () => {
  console.log(`CousMetrics draait op http://127.0.0.1:${port}`);
});
