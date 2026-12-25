import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const lock = JSON.parse(readFileSync(new URL('package-lock.json', root), 'utf8'));
const packages = new Map();
for (const [path, pkg] of Object.entries(lock.packages)) {
  const name = path.split('node_modules/').at(-1);
  if (!name) continue;
  if (!pkg.license) throw new Error(`Missing license for ${name}@${pkg.version}`);
  packages.set(`${name}@${pkg.version}`, pkg.license);
}
const rows = [...packages].sort(([a], [b]) => a < b ? -1 : a === b ? 0 : 1)
  .map(([name, license]) => `| ${name} | ${license} |`).join('\n');
const output = `# Third-party licenses\n\nThe table covers npm packages in the pinned lockfile, including development and platform-specific packages.\n\n| Package | License |\n| --- | --- |\n${rows}\n\n## Character assets\n\nThe two people in \`public/figure\` are derived from MakeHuman (http://www.makehumancommunity.org), released under CC0 1.0 by Data Collection AB, Joel Palmius and Jonas Hauquier, with clothes and hair from community asset packs, also CC0 1.0, by Margaret Toigo, Elvaerwyn, culturalibre, RehmanPolanski, aethelraed, mindfront and wdg. Taken from the npm package ara3d-data 1.4.0. The dead skin is our own work. \`art/person\` rebuilds them.\n\n## Copied code\n\n\`src/worker/colyseus/Query.ts\` and the flow of \`src/worker/matchmaker.ts\` come from [Colyseus](https://github.com/colyseus/colyseus) (@colyseus/core 0.18.30), copyright Endel Dreyer, MIT; the license is in that folder.\n\n## Fonts\n\nBarlow and Barlow Condensed, copyright 2017 The Barlow Project Authors, SIL Open Font License 1.1.\n`;
const file = new URL('THIRD_PARTY.md', root);
if (!process.argv.includes('--check')) writeFileSync(file, output);
else if (readFileSync(file, 'utf8').replaceAll('\r\n', '\n') !== output) throw new Error('Regenerate THIRD_PARTY.md with node scripts/third-party.mjs');
