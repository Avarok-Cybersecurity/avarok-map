#!/usr/bin/env node
// Usage:
//   node scripts/collect.mjs                    live collection -> data/collected.json
//   node scripts/collect.mjs --record <dir>     live, and save every answer as a fixture
//   node scripts/collect.mjs --replay <dir>     offline, from saved fixtures only
// GITHUB_TOKEN (optional, read-only) lifts the GitHub API rate limit.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCity } from '../lib/city/load.mjs';
import { collect } from '../lib/collect/collect.mjs';
import { canonicalJson } from '../lib/canonical-json.mjs';
import { httpFetcher, recordingFetcher, replayFetcher } from '../lib/io/fetcher.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? null : resolve(root, args[i + 1] ?? '');
};
const recordDir = flag('--record');
const replayDir = flag('--replay');
const outPath = flag('--out') ?? resolve(root, 'data/collected.json');

const city = loadCity(readFileSync(resolve(root, 'city.yaml'), 'utf8'));
let fetcher;
if (replayDir) {
  fetcher = replayFetcher(replayDir);
} else {
  fetcher = httpFetcher({ userAgent: city.config.userAgent, githubToken: process.env.GITHUB_TOKEN ?? null, timeoutMs: 20_000 });
  if (recordDir) fetcher = recordingFetcher(fetcher, recordDir);
}

const { collected, warnings } = await collect(city, fetcher, { concurrency: replayDir ? 1 : 4 });
for (const w of warnings) process.stderr.write(`warning: ${w}\n`);
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, canonicalJson(collected));
process.stdout.write(`${outPath}: ${Object.keys(collected.projects).length} repositories, ${Object.keys(collected.sources).length} cited sources\n`);
