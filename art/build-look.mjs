// Builds the shareable look preview into local-preview/look. Run: node art/build-look.mjs
import { copyFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'vite';
const out = 'local-preview/look';
await build({ configFile: false, publicDir: false, logLevel: 'warn', build: { outDir: out, emptyOutDir: true, chunkSizeWarningLimit: 2000, lib: { entry: 'art/look.ts', formats: ['iife'], name: 'look', fileName: () => 'look.js' } } });
// The model and textures travel as data, so the page needs no other request.
const files = readdirSync('public/figure').map((n) => [n, `data:${n.endsWith('.webp') ? 'image/webp' : 'application/octet-stream'};base64,${readFileSync(`public/figure/${n}`).toString('base64')}`]);
writeFileSync(`${out}/figure.js`, `const FILES=${JSON.stringify(Object.fromEntries(files))};`);
copyFileSync('art/look.html', `${out}/index.html`);
