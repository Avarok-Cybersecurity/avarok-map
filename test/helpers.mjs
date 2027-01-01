// Shared test setup. Paths are resolved from the repository root.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ourPackageFor, targetOf } from '../lib/deps/measure.mjs';
import { THEME } from '../lib/render/theme.mjs';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const fixturesDir = resolve(root, 'fixtures/http');
export const fontPaths = Object.fromEntries(Object.entries(THEME.font.files).map(([w, p]) => [w, resolve(root, p)]));
export const fontBuffers = Object.fromEntries(Object.entries(fontPaths).map(([w, p]) => [w, readFileSync(p)]));
export const brandLogoSvg = readFileSync(resolve(root, 'assets/avarok-logo.svg'), 'utf8');
export const cityText = readFileSync(resolve(root, 'city.yaml'), 'utf8');
export const assets = { fontBuffers, fontPaths, brandLogoSvg };

// An in-memory fetcher for unit tests: { url: { status, body, contentType } }.
// Unlisted URLs answer 404, the registries' and GitHub's "absent".
export function mapFetcher(map) {
  const get = async (url) => {
    const r = map[url];
    if (!r) return { status: 404, contentType: 'text/plain', body: Buffer.from('not found') };
    const body = Buffer.isBuffer(r.body) ? r.body : Buffer.from(typeof r.body === 'string' ? r.body : JSON.stringify(r.body));
    return { status: r.status ?? 200, contentType: r.contentType ?? 'application/json', body };
  };
  return { get, status: async (url) => (await get(url)).status };
}

// A minimal author career file at o/career (path c.json), for the collector.
export function careerRoutes() {
  const GH = 'https://api.github.com/repos/o/career';
  const sha = 'c'.repeat(40);
  const career = { person: { website: 'https://author.example', profiles: [
    { label: 'GitHub', url: 'https://github.com/author', kind: 'identity' },
    { label: 'Product', url: 'https://product.example', kind: 'product' },
  ] } };
  return {
    [GH]: { body: { description: null, homepage: null, topics: [], default_branch: 'main', html_url: 'https://github.com/o/career' } },
    [`${GH}/commits?sha=main&per_page=1`]: { body: [{ sha, commit: { committer: { date: '2026-01-01T00:00:00Z' } } }] },
    [`${GH}/contents/c.json?ref=${sha}`]: { body: JSON.stringify(career) },
  };
}

// Made-up counts in the shape of data/dependencies.json for whatever versions a
// recorded collection holds: one dependency of ours, two of each target.
export function countsFor(city, collected) {
  const count = (k, total) => ({ registry: k.registry, name: k.name, version: k.version, total, installed: total, compiled_in: 0, packages: [] });
  const projects = {};
  for (const p of city.projects) {
    const targets = p.replaces.map(targetOf).filter((t) => ourPackageFor(collected.projects[p.id]?.packages ?? [], t.registry));
    if (targets.length === 0) continue;
    const [target, ...others] = targets.map((t) => count(t, 2));
    projects[p.id] = { ours: count(ourPackageFor(collected.projects[p.id].packages, target.registry), 1), target, other_targets: others, platform: 'x86_64-unknown-linux-gnu', measured_at: '2026-12-31' };
  }
  return { schema_version: 1, projects };
}
