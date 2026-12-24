// Builds the shareable look preview into local-preview/look. Run: node art/build-look.mjs
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'vite';
const out = 'local-preview/look';
await build({ configFile: false, publicDir: false, logLevel: 'warn', build: { outDir: out, emptyOutDir: true, lib: { entry: 'art/look.ts', formats: ['iife'], name: 'look', fileName: () => 'look.js' } } });
// The model travels inside the script, so the page needs no other request.
const bin = readFileSync('public/figure.bin').toString('base64');
const js = readFileSync(`${out}/look.js`, 'utf8');
writeFileSync(`${out}/look.js`, `{const d=Uint8Array.from(atob("${bin}"),c=>c.charCodeAt(0)),f=window.fetch;window.fetch=(u,o)=>u==="/figure.bin"?Promise.resolve(new Response(d)):f(u,o)}\n${js}`);
copyFileSync('art/look.html', `${out}/index.html`);
