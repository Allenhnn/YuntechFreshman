import { defineConfig, type Plugin } from 'vite';
import glsl from 'vite-plugin-glsl';
import { facadeToolPlugin } from './scripts/photos/devPlugin.ts';

/**
 * Dev server only: a phone or tablet playing over Wi-Fi is left out of live reload (使用者 2026-12-22：玩到一半一直 reload).
 * Vite reloads a page whenever a source file changes, and again when the phone wakes up and finds its connection gone.
 * Its socket is swapped for one that stays quiet; reload the phone by hand to see changes.
 */
const phonesKeepPlaying = (): Plugin => ({
  name: 'phones-keep-playing',
  apply: 'serve',
  transformIndexHtml: () => [{
    tag: 'script',
    injectTo: 'head-prepend',
    children: `if (matchMedia('(pointer: coarse)').matches) {
  const Real = WebSocket;
  window.WebSocket = class extends Real {
    constructor(url, protocols) {
      if (protocols !== 'vite-hmr') { super(url, protocols); return; }
      const quiet = new EventTarget();
      return Object.assign(quiet, { OPEN: 1, readyState: 1, send() {}, close() {} });
    }
  };
}`,
  }],
});

export default defineConfig({
  plugins: [glsl(), facadeToolPlugin(), phonesKeepPlaying()],
  server: {
    port: 5173,
    // The account API (backend/, FastAPI on :8000) is reached through /api so it shares the game's origin.
    proxy: {
      '/api': {
        target: process.env.API_TARGET ?? 'http://127.0.0.1:8000',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api/, ''),
      },
    },
  },
  build: { target: 'es2022' },
});
