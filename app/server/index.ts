/** The editor without Vite: `npm run build`, then `npm start`. */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { addressOf, Hub, isLocal } from './hub.ts';
import { Store } from './store.ts';

const root = path.resolve(import.meta.dirname, '../dist');
const port = Number(process.env.PORT ?? 5190);
const store = new Store(process.env.STORYBOARD_DIR ?? path.resolve(import.meta.dirname, '../../workspace'));
store.watch();
const open = process.env.STORYBOARD_OPEN === '1';
const hub = new Hub(store, { open });

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf', '.svg': 'image/svg+xml' };
const server = createServer((req, res) => {
  if (hub.handle(req, res)) return;
  if (!open && !isLocal(req)) return void res.writeHead(403).end();
  const name = addressOf(req)!.path;
  const file = path.join(root, name === '/' ? 'index.html' : path.normalize(name));
  if (!file.startsWith(root + path.sep) || !existsSync(file) || !statSync(file).isFile()) return void res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'x-content-type-options': 'nosniff' });
  createReadStream(file).pipe(res);
});
server.on('upgrade', (req, socket, head) => {
  if (!hub.upgrade(req, socket, head)) socket.destroy();
});
server.listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}\n프로젝트 폴더: ${store.dir}`));
