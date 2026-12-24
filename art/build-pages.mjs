// Builds the shareable single pages. Run: node art/build-pages.mjs
//   local-preview/look: the look preview; local-preview/solo: the game against bots
import { copyFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { build } from 'vite';

// The models travel as data, one script per person, so the page needs no other request.
const pack = (dir) => readdirSync(`public/figure/${dir}`).filter((n) => /\.(webp|bin)$/.test(n)).map((n) => [dir ? `${dir}/${n}` : n, `data:${n.endsWith('.webp') ? 'image/webp' : 'application/octet-stream'};base64,${readFileSync(`public/figure/${dir}/${n}`).toString('base64')}`]);
for (const [page, entry] of [['look', 'art/look.ts'], ['solo', 'art/solo.tsx']]) {
  const out = `local-preview/${page}`;
  await build({ configFile: false, publicDir: false, logLevel: 'warn', plugins: [react()], define: { 'process.env.NODE_ENV': '"production"' }, build: { outDir: out, emptyOutDir: true, chunkSizeWarningLimit: 3000, lib: { entry, formats: ['iife'], name: page, fileName: () => `${page}.js`, cssFileName: page } } });
  for (const k of ['f', 'm']) {
    writeFileSync(`${out}/figure-${k}.js`, `Object.assign(window.FILES??={},${JSON.stringify(Object.fromEntries([...pack(''), ...pack(k)]))});`);
    copyFileSync(`public/figure/${k}/portrait.jpg`, `${out}/${k}.jpg`);
  }
  copyFileSync(`art/${page}.html`, `${out}/index.html`);
}
