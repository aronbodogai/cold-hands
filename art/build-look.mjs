// Builds the shareable look preview into local-preview/look. Run: node art/build-look.mjs
import { copyFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'vite';
const out = 'local-preview/look';
await build({ configFile: false, publicDir: false, logLevel: 'warn', build: { outDir: out, emptyOutDir: true, chunkSizeWarningLimit: 2000, lib: { entry: 'art/look.ts', formats: ['iife'], name: 'look', fileName: () => 'look.js' } } });
// The models travel as data, one script per person, so the page needs no other request.
const pack = (dir) => readdirSync(`public/figure/${dir}`).filter((n) => /\.(webp|bin)$/.test(n)).map((n) => [dir ? `${dir}/${n}` : n, `data:${n.endsWith('.webp') ? 'image/webp' : 'application/octet-stream'};base64,${readFileSync(`public/figure/${dir}/${n}`).toString('base64')}`]);
for (const k of ['f', 'm']) {
  writeFileSync(`${out}/figure-${k}.js`, `Object.assign(window.FILES??={},${JSON.stringify(Object.fromEntries([...pack(''), ...pack(k)]))});`);
  copyFileSync(`public/figure/${k}/portrait.jpg`, `${out}/${k}.jpg`);
}
copyFileSync('art/look.html', `${out}/index.html`);
