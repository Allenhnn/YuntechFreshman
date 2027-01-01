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

/**
 * The physics engine's package has its 3 MB .wasm written into the script as text (two thirds of the game's code). Fetched as
 * the file it is, it comes in beside the script, compiles while it downloads and stays cached when only the game changes.
 */
const rapierWasmFile = (): Plugin => ({
  name: 'rapier-wasm-file',
  enforce: 'pre',
  transform(code, id) {
    if (!/rapier3d-compat\/dist\/rapier\.mjs/.test(id)) return null;
    const out = code.replace(/\w+\.toByteArray\("AGFz[\w+/=]+"\)\.buffer/, '__rapierWasm');
    if (out === code) { this.warn('no embedded wasm found in rapier3d-compat: left as it is'); return null; }
    return { code: `import __rapierWasm from './rapier_wasm3d_bg.wasm?url';\n${out}`, map: null };
  },
});

/** What start-up reads, asked for with the page instead of one after the other once the script runs. */
const PRELOAD = [
  'data/campus.json', 'data/buildings/library.json', 'data/buildings/ma.json', 'data/buildings/mb.json',
  'data/facades.json', 'data/buildings/traced.json', 'models/mascot.glb',
];
const preloadStart = (): Plugin => ({
  name: 'preload-start',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: (_html, ctx) => {
      if (ctx.path.endsWith('/admin.html')) return []; // the report dashboard loads none of the game
      const built = Object.keys(ctx.bundle ?? {}).filter((f) => /rapier_wasm3d_bg.*\.wasm$|activity-centre\.source.*\.json$/.test(f));
      return [...built, ...PRELOAD].map((f) => ({ tag: 'link', attrs: { rel: 'preload', as: 'fetch', href: `/${f}`, crossorigin: true }, injectTo: 'head' as const }));
    },
  },
});

export default defineConfig({
  plugins: [rapierWasmFile(), glsl(), facadeToolPlugin(), phonesKeepPlaying(), preloadStart()],
  optimizeDeps: { exclude: ['@dimforge/rapier3d-compat'] }, // or the dev server bundles it past rapierWasmFile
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
  build: {
    target: 'es2022',
    // Libraries apart from the game's own code: they stay cached when only the game changes.
    // React has a file of its own, so the report dashboard (admin.html) does not pull in three.js with it.
    rolldownOptions: {
      input: ['index.html', 'admin.html'],
      output: { codeSplitting: { groups: [
        { name: 'react', test: /node_modules\/(react|react-dom|scheduler)\//, priority: 1 },
        // react-markdown and what it is made of: the dashboard's preview needs it too.
        { name: 'markdown', test: /node_modules\/(react-markdown|remark-|rehype-|micromark|mdast-|hast-|unist-|unified|vfile|property-information|space-separated|comma-separated|html-url|estree-util|style-to|inline-style|decode-named|character-entities|devlop|extend|bail|trough|is-plain-obj|trim-lines|zwitch|ccount|ms\/|debug)/, priority: 1 },
        { name: 'vendor', test: /node_modules/ },
      ] } },
    },
  },
});
