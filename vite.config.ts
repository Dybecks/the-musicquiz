/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

/**
 * Tells the service worker (public/sw.js) which files this build has, so it
 * can keep them all for offline play and throw away the previous build's.
 */
function serviceWorkerFiles(): Plugin {
  return {
    name: 'service-worker-files',
    apply: 'build',
    writeBundle(options, bundle) {
      const file = join(options.dir!, 'sw.js');
      const files = Object.keys(bundle).filter((f) => /\.(js|css|woff2)$/.test(f)).sort();
      const build = createHash('sha256').update(files.join('\n')).digest('hex').slice(0, 10);
      const source = readFileSync(file, 'utf8');
      const filled = source.replace("const BUILD = 'dev';", `const BUILD = '${build}';`).replace('const FILES = [];', `const FILES = ${JSON.stringify(files)};`);
      if (!filled.includes(build) || filled.includes('const FILES = [];')) throw new Error('public/sw.js: BUILD or FILES not found');
      writeFileSync(file, filled);
    },
  };
}

// Spotify no longer accepts "localhost" redirect URIs, so the dev server runs on
// the loopback IP. Register http://127.0.0.1:5173/ as a redirect URI in your Spotify app.
export default defineConfig({
  plugins: [react(), serviceWorkerFiles()],
  build: {
    // The song catalogue is big and has a file of its own, so a returning player only
    // fetches it again when the songs changed. (How often they've been played changes more: only the streaming duel needs that.) It never loads with the first page.
    chunkSizeWarningLimit: 900,
    rollupOptions: { output: { manualChunks: (id) => (id.includes('/data/catalog/') && !id.includes('plays.json') ? 'catalogue' : undefined) } },
  },
  base: process.env.VITE_BASE_PATH ?? '/',
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
  test: { include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'] },
});
