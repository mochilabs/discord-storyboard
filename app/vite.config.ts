import path from 'node:path';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { Hub } from './server/hub.ts';
import { Store } from './server/store.ts';

/** Puts the project folder, the websocket and the MCP tools on the dev server's own port. */
const storyboard = (open: boolean): Plugin => ({
  name: 'storyboard',
  apply: 'serve',
  configureServer(server) {
    const store = new Store(process.env.STORYBOARD_DIR ?? path.resolve(import.meta.dirname, '../workspace'));
    const stop = store.watch();
    const hub = new Hub(store, { open });
    server.middlewares.use((req, res, next) => {
      if (!hub.handle(req, res)) next();
    });
    server.httpServer?.on('upgrade', (req, socket, head) => hub.upgrade(req, socket, head));
    server.httpServer?.on('close', stop);
  },
});

export default defineConfig(({ mode }) => {
  // STORYBOARD_OPEN=1, here or in app/.env.local, answers every address, so a tunnel works.
  // Anyone who has the address can then read and change the project.
  const open = loadEnv(mode, import.meta.dirname, 'STORYBOARD_').STORYBOARD_OPEN === '1';
  return {
    base: './',
    // The browser tests run a second server beside the one that is open.
    ...(process.env.STORYBOARD_CACHE ? { cacheDir: process.env.STORYBOARD_CACHE } : {}),
    plugins: [svelte(), storyboard(open)],
    server: {
      ...(open ? { allowedHosts: true as const } : {}),
      host: 'localhost',
      port: Number(process.env.PORT ?? 5190),
      strictPort: true,
      // The library lives next to the app, one folder up.
      fs: { allow: ['..'] },
    },
    worker: { format: 'es' },
    build: { chunkSizeWarningLimit: 8000 },
  };
});
