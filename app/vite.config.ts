import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { folders } from './server/folders.ts';
import { Projects } from './server/projects.ts';

/** Puts the projects, the websocket and the MCP tools on the dev server's own port. */
const storyboard = (open: boolean): Plugin => ({
  name: 'storyboard',
  apply: 'serve',
  configureServer(server) {
    const projects = new Projects(...folders(open));
    server.middlewares.use((req, res, next) => {
      if (!projects.handle(req, res)) next();
    });
    server.httpServer?.on('upgrade', (req, socket, head) => projects.upgrade(req, socket, head));
    server.httpServer?.on('close', () => projects.stop());
  },
});

export default defineConfig(({ mode }) => {
  // STORYBOARD_OPEN=1, here or in app/.env.local, answers every address, so a tunnel works.
  // Anyone who has the address can then read and change the projects.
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
