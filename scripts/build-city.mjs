#!/usr/bin/env node
// Generates every derived file from city.yaml, data/collected.json and data/dependencies.json.
//   npm run build-city              write the files
//   npm run build-city -- --check   write nothing; fail if any file differs
//   npm run build-city -- --sync-repos --dry-run|--apply [--only a,b]
//                                   mirror site inputs and footers into project repos
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCity } from '../lib/city/load.mjs';
import { buildOutputs, staleGenerated } from '../lib/build/outputs.mjs';
import { THEME } from '../lib/render/theme.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const check = process.argv.includes('--check');
if (process.argv.includes('--sync-repos')) {
  const { syncRepos } = await import('./sync-repos.mjs');
  const workDir = process.env.CITY_SYNC_DIR;
  if (!workDir) throw new Error('set CITY_SYNC_DIR to an empty scratch directory for the clones');
  syncRepos({ root, workDir, argv: process.argv });
  process.exit(0);
}
const fontPaths = Object.fromEntries(Object.entries(THEME.font.files).map(([w, p]) => [w, resolve(root, p)]));
const assets = {
  fontPaths,
  fontBuffers: Object.fromEntries(Object.entries(fontPaths).map(([w, p]) => [w, readFileSync(p)])),
  brandLogoSvg: readFileSync(resolve(root, 'assets/avarok-logo.svg'), 'utf8'),
};
const city = loadCity(readFileSync(resolve(root, 'city.yaml'), 'utf8'));
const collected = JSON.parse(readFileSync(resolve(root, 'data/collected.json'), 'utf8'));
const measured = JSON.parse(readFileSync(resolve(root, 'data/dependencies.json'), 'utf8'));
const outputs = buildOutputs(city, collected, measured, assets);

const drifted = [];
for (const { path, bytes } of outputs) {
  const file = resolve(root, path);
  const same = existsSync(file) && readFileSync(file).equals(bytes);
  if (check) { if (!same) drifted.push(path); continue; }
  if (!same) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, bytes); }
}
// A file in a wholly generated directory that the build no longer produces is stale.
const listDir = (dir) => (existsSync(resolve(root, dir)) ? readdirSync(resolve(root, dir)) : []);
for (const path of staleGenerated(listDir, outputs)) {
  if (check) drifted.push(`${path} (no longer generated)`);
  else rmSync(resolve(root, path));
}
if (check && drifted.length) {
  process.stderr.write(`generated files differ from city.yaml + data/collected.json + data/dependencies.json:\n  ${drifted.join('\n  ')}\nrun: npm run build-city\n`);
  process.exit(1);
}
process.stdout.write(`${check ? 'checked' : 'built'} ${outputs.length} files\n`);
