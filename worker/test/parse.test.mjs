import test from 'node:test';
import assert from 'node:assert/strict';
import * as parse from '../src/parse.mjs';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fixture, root } from './helpers.mjs';

test('crates.io daily downloads sum versions per day, sorted', () => {
  const rows = parse.cratesDaily(fixture('crates-downloads-perennial.json'));
  assert.deepEqual(rows.slice(0, 2), [{ day: '2026-12-02', value: 6 }, { day: '2026-12-03', value: 11 }]);
  assert.equal(rows.reduce((s, r) => s + r.value, 0), 26);
  const merged = parse.cratesDaily({
    version_downloads: [{ date: '2026-01-02', downloads: 1 }, { date: '2026-01-01', downloads: 2 }, { date: '2026-01-02', downloads: 3 }],
    meta: { extra_downloads: [{ date: '2026-01-01', downloads: 5 }] },
  });
  assert.deepEqual(merged, [{ day: '2026-01-01', value: 7 }, { day: '2026-01-02', value: 4 }]);
});

test('crates.io totals and reverse dependencies', () => {
  assert.equal(parse.cratesTotal(fixture('crates-crate-perennial.json')), 26);
  assert.equal(parse.cratesReverseDependencies(fixture('crates-revdeps-perennial.json')), 1);
  assert.equal(parse.cratesReverseDependencies(fixture('crates-revdeps-citadel_sdk.json')), 0);
});

test('npm range, pypistats (without mirrors only), Docker pulls, GitHub stars', () => {
  const npm = parse.npmRange(fixture('npm-range-glance.json'));
  assert.equal(npm[0].day, '2026-06-01');
  assert.equal(npm.at(-1).day, '2026-12-23');
  const pypi = parse.pypiOverall(fixture('pypistats-html2text.json'));
  assert.equal(pypi[0].day, '2026-06-26');
  assert.equal(pypi[0].value, 510404);
  assert.ok(pypi.length >= 180);
  const mixed = parse.pypiOverall({ data: [{ category: 'with_mirrors', date: '2026-01-01', downloads: 9 }, { category: 'without_mirrors', date: '2026-01-01', downloads: 4 }] });
  assert.deepEqual(mixed, [{ day: '2026-01-01', value: 4 }]);
  assert.equal(parse.dockerPulls(fixture('docker-dgx.json')), 59577);
  assert.equal(parse.githubStars(fixture('gh-repo-perennial.json')), 1);
});

test('GitHub releases: non-draft only, published day and URL', () => {
  const rel = parse.githubReleases(fixture('gh-releases-citadel.json'));
  assert.deepEqual(rel[0], { tag: 'ts-v0.15.7', published: '2026-12-16', url: rel[0].url });
  assert.ok(rel[0].url.startsWith('https://github.com/'));
  assert.deepEqual(parse.githubReleases([{ tag_name: 'v1', published_at: null, draft: true, html_url: 'https://github.com/o/r' }]), []);
});

test('a changed or broken answer throws instead of becoming zero', () => {
  assert.throws(() => parse.cratesTotal({ crate: {} }), /non-negative integer/);
  assert.throws(() => parse.cratesDaily({ version_downloads: [{ date: 'yesterday', downloads: 1 }], meta: { extra_downloads: [] } }), /YYYY-MM-DD/);
  assert.throws(() => parse.npmRange({ error: 'package not found' }), /not a list/);
  assert.throws(() => parse.dockerPulls({ pull_count: -1 }), /non-negative/);
  assert.throws(() => parse.githubStars({ message: 'API rate limit exceeded' }), /stargazers_count/);
});

test('projects.json: what to track and how to describe it, validated', () => {
  const file = fixture('catalog-projects.json');
  const { as_of, projects } = parse.projectsFile(file);
  assert.equal(as_of, file.as_of);
  assert.deepEqual(projects.map((p) => [p.id, p.status, p.position]), file.projects.map((p, i) => [p.id, p.status, i]));
  const per = projects.find((p) => p.id === 'perennial');
  assert.equal(per.repo, 'Avarok-Cybersecurity/perennial');
  assert.deepEqual(per.packages, [{ registry: 'crates.io', name: 'perennial', version: '0.1.0', url: 'https://crates.io/crates/perennial' }]);
  assert.deepEqual(per.replaces.map((r) => [r.registry, r.package, r.name]), [['crates.io', 'im', 'im'], ['crates.io', 'im-rc', 'im-rc']]);
  assert.ok(per.replaces[0].reasons.length > 0 && per.replaces[0].reasons.every((r) => r.kind && r.text));
  const one = file.projects.find((p) => p.id === 'perennial');
  const only = (p) => ({ ...file, projects: [p] });
  assert.throws(() => parse.projectsFile({ ...file, schema_version: 2 }), /schema_version/);
  assert.throws(() => parse.projectsFile({ ...file, projects: [one, one] }), /duplicate/);
  assert.throws(() => parse.projectsFile(only({ ...one, repo: 'https://evil.example/o/a' })), /GitHub/);
  assert.throws(() => parse.projectsFile(only({ ...one, packages: [{ registry: 'cpan', name: 'x' }] })), /registry/);
  assert.throws(() => parse.projectsFile(only({ ...one, status: 'secret' })), /status/);
  assert.throws(() => parse.projectsFile(only({ ...one, replaces: [{ ...one.replaces[0], registry: 'im' }] })), /replaces/);
  const repo = parse.projectsFile(only({ ...one, replaces: [{ ...one.replaces[0], registry: 'github:facebook/zstd' }] })).projects[0].replaces[0];
  assert.deepEqual([repo.registry, repo.package], ['github', 'facebook/zstd']);
  assert.throws(() => parse.projectsFile(only({ ...one, replaces: [{ ...one.replaces[0], registry: 'github:../x' }] })), /replaces/);
});

test('projects.json: measured dependency counts pass through; absent is null, and a number that is none is refused', () => {
  const file = fixture('catalog-projects.json');
  const one = file.projects.find((p) => p.id === 'perennial');
  const read = (dependencies) => parse.projectsFile({ ...file, projects: [{ ...one, dependencies }] }).projects[0].dependencies;
  assert.deepEqual([read(one.dependencies).ours.total, read(one.dependencies).target.total, read(one.dependencies).other_targets.length], [0, 6, 1]);
  assert.equal(read(one.dependencies).summary, 'dependencies: 0, im 6');
  assert.equal(read(undefined), null);
  assert.equal(read({ ...one.dependencies, target: { ...one.dependencies.target, total: null } }).target.total, null);
  assert.equal(read({ ...one.dependencies, target: null }).target, null);
  for (const bad of [-1, 1.5, '3', undefined]) assert.throws(() => read({ ...one.dependencies, ours: { ...one.dependencies.ours, total: bad } }), /bad dependency count/);
});

test('portfolio.json: category titles, accents and logos only', () => {
  const { categories, looks } = parse.portfolioPresentation(fixture('catalog-portfolio.json'));
  assert.deepEqual(categories.map((c) => c.id), ['copyleft', 'ai', 'security']);
  assert.equal(looks.perennial.accent, '#fb7f91');
  assert.ok(looks.perennial.logo.startsWith('<svg'));
  assert.deepEqual(looks['dgx-vllm'], { accent: null, logo: null });
  const bad = parse.portfolioPresentation({ categories: [], projects: [{ id: 'x', accent: 'red;', logo: { svg: '<script>' } }] });
  assert.deepEqual(bad.looks.x, { accent: null, logo: null });
});

test('versions, dependents and star days', () => {
  assert.deepEqual(parse.cratesMeta(fixture('crates-crate-perennial.json')), { total: 26, created: '2026-12-02', versions: [{ tag: '0.1.0', date: '2026-12-02' }] });
  const deps = parse.cratesDependents(fixture('crates-revdeps-heic-rs.json'));
  assert.equal(deps.total, 3);
  assert.deepEqual(deps.dependents[0], { name: 'bic', version: '0.2.0', date: '2026-10-21' });
  assert.deepEqual(parse.npmVersions(fixture('npm-meta-glance.json')).slice(0, 1), [{ tag: '0.1.0', date: '2026-12-02' }]);
  assert.deepEqual(parse.pypiVersions(fixture('pypi-meta-leafmark.json')), [{ tag: '0.1.1', date: '2026-12-24' }]);
  assert.deepEqual(parse.dockerTags(fixture('docker-tags-dgx.json')).slice(0, 2), [{ tag: 'v23', date: '2026-02-21' }, { tag: 'v22', date: '2026-02-20' }]);
  const days = parse.githubStarDays(fixture('gh-stargazers-dgx-p2.json'));
  assert.equal(days.length, 29);
  assert.deepEqual(days, days.slice().sort());
  assert.deepEqual(parse.githubRepoFacts(fixture('gh-repo-perennial.json')), { stars: 1, created: '2026-12-01' });
  assert.throws(() => parse.githubStarDays({ message: 'Not Found' }), /not a list/);
  assert.throws(() => parse.npmVersions({}), /time/);
});

test("avarok-map's own data/ parses: the Worker reads these files", () => {
  const read = (f) => JSON.parse(readFileSync(resolve(root, '..', 'data', f), 'utf8'));
  assert.ok(parse.projectsFile(read('projects.json')).projects.length > 0);
  assert.ok(parse.portfolioPresentation(read('portfolio.json')).categories.length > 0);
});
