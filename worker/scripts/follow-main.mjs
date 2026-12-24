#!/usr/bin/env node
// node scripts/follow-main.mjs <commit-sha> <projects.json> <portfolio.json>
// Moves the Worker's AVAROK_MAP_REF in wrangler.base.json to <commit-sha>, but
// only if the data files taken from that commit pass the Worker's own parsers.
// Exits non-zero, leaving the pin untouched, if they do not.
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { portfolioPresentation, projectsFile } from '../src/parse.mjs';

const PIN = /("AVAROK_MAP_REF":\s*")([0-9a-f]{40})(")/;

// The wrangler.base.json text with the pin moved to `sha`, after checking the
// data at that commit. Throws, changing nothing, on a bad SHA or bad data.
export function pinTo(baseText, sha, projectsJson, portfolioJson) {
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error('the pin must be a full commit SHA');
  const { projects } = projectsFile(projectsJson);
  portfolioPresentation(portfolioJson);
  if (!PIN.test(baseText)) throw new Error('wrangler.base.json has no AVAROK_MAP_REF pin');
  return { text: baseText.replace(PIN, `$1${sha}$3`), projects: projects.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const [sha, projectsPath, portfolioPath] = process.argv.slice(2);
  if (!sha || !projectsPath || !portfolioPath) {
    process.stderr.write('usage: follow-main.mjs <commit-sha> <projects.json> <portfolio.json>\n');
    process.exit(2);
  }
  const basePath = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'wrangler.base.json');
  const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
  const { text, projects } = pinTo(readFileSync(basePath, 'utf8'), sha, read(projectsPath), read(portfolioPath));
  writeFileSync(basePath, text);
  process.stdout.write(`AVAROK_MAP_REF -> ${sha} (${projects} projects)\n`);
}
