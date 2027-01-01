#!/usr/bin/env node
// Counts the dependencies of every published project that replaces a package,
// and of what it replaces, the same way on the same platform and day, into
// data/dependencies.json.
//   node scripts/count-dependencies.mjs              measure every project
//   node scripts/count-dependencies.mjs --only a,b   measure these, keep the rest
//   node scripts/count-dependencies.mjs --package crates.io:inferno@0.12.8
//                                                    print one count, write nothing
// Needs cargo, git, npm, python3 with pip, unzip and tar. No downloaded code is run.
import { existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCity } from '../lib/city/load.mjs';
import { canonicalJson } from '../lib/canonical-json.mjs';
import { packageTools } from '../lib/io/package-tools.mjs';
import { PLATFORM, countPackage, meetsRule, ourPackageFor, targetOf, withStableDate } from '../lib/deps/measure.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const outPath = resolve(root, 'data/dependencies.json');
const workDir = mkdtempSync(join(tmpdir(), 'count-dependencies-'));
const tools = packageTools({ workDir, python: 'python3', timeoutMs: 180_000 });

try {
  const single = option('--package');
  if (single) {
    const [, registry, name, version] = /^([^:]+):(.+)@([^@]+)$/.exec(single);
    process.stdout.write(`${JSON.stringify(await countPackage({ registry, name, version }, tools), null, 2)}\n`);
  } else {
    await measureAll(option('--only')?.split(',') ?? null);
  }
} finally {
  rmSync(workDir, { recursive: true, force: true });
}

async function measureAll(only) {
  const city = loadCity(readFileSync(resolve(root, 'city.yaml'), 'utf8'));
  const collected = JSON.parse(readFileSync(resolve(root, 'data/collected.json'), 'utf8'));
  const previous = existsSync(outPath) ? JSON.parse(readFileSync(outPath, 'utf8')).projects : {};
  const measuredAt = new Date().toISOString().slice(0, 10);
  const projects = {};
  for (const spec of city.projects.filter((p) => p.replaces.length > 0)) {
    if (only && !only.includes(spec.id)) {
      if (previous[spec.id]) projects[spec.id] = previous[spec.id];
      continue;
    }
    const published = collected.projects[spec.id].packages;
    const comparisons = [];
    for (const replaced of spec.replaces) {
      const target = targetOf(replaced);
      const ours = ourPackageFor(published, target.registry);
      if (ours === null) continue;
      comparisons.push({ ours: await countPackage(ours, tools), target: await countPackage(target, tools) });
    }
    if (comparisons.length === 0) {
      process.stdout.write(`${spec.id}: not published, not counted\n`);
      continue;
    }
    for (const c of comparisons) {
      process.stdout.write(`${spec.id}: ${describe(c.ours)} | ${describe(c.target)} | ${{ true: 'ok', false: 'NOT LOWER', null: 'not known' }[meetsRule(c)]}\n`);
    }
    const [{ ours, target }, ...others] = comparisons;
    projects[spec.id] = withStableDate(previous[spec.id], { ours, target, other_targets: others.map((o) => o.target), platform: PLATFORM.triple, measured_at: measuredAt });
  }
  writeFileSync(outPath, canonicalJson({ schema_version: 1, projects }));
}

function describe(c) {
  const inside = c.registry === 'pypi' || c.registry === 'npm' ? ` (installed ${c.installed}, compiled in ${c.compiled_in ?? 'not known'})` : '';
  return `${c.registry}:${c.name} ${c.version} = ${c.total ?? 'not known'}${inside}`;
}
