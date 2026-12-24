import test from 'node:test';
import assert from 'node:assert/strict';
import { KINDS, plan, retryAt, tasksFor, trackedPackages } from '../src/tasks.mjs';

const projects = [
  { id: 'a', status: 'active', repo: 'o/a', packages: [{ registry: 'crates.io', name: 'a' }, { registry: 'npm', name: '@o/a' }], replaces: [{ registry: 'crates.io', package: 'old-a' }, { registry: 'npm', package: '@o/a' }] },
  { id: 'b', status: 'launched', repo: null, packages: [{ registry: 'docker', name: 'o/b' }, { registry: 'pypi', name: 'B-Pkg' }], replaces: [] },
  { id: 'c', status: 'pending', repo: 'o/c', packages: [], replaces: [{ registry: 'pypi', package: 'old-c' }, { registry: 'github', package: 'x/old-repo' }] },
];
const NOW = Date.parse('2026-12-24T12:00:00Z');
const hoursAgo = (h) => new Date(NOW - h * 3600_000).toISOString();
const all = () => tasksFor(projects, trackedPackages(projects), { authenticated: true });

test('own packages first; a replaced package that is also our own stays ours', () => {
  assert.deepEqual(trackedPackages(projects), [
    { registry: 'crates.io', name: 'a', project_id: 'a', role: 'own' },
    { registry: 'npm', name: '@o/a', project_id: 'a', role: 'own' },
    { registry: 'docker', name: 'o/b', project_id: 'b', role: 'own' },
    { registry: 'pypi', name: 'B-Pkg', project_id: 'b', role: 'own' },
    { registry: 'crates.io', name: 'old-a', project_id: 'a', role: 'replaces' },
    { registry: 'pypi', name: 'old-c', project_id: 'c', role: 'replaces' },
  ]);
});

test('every tracked repo and package gets its tasks; a project in development gets none for its repo', () => {
  assert.deepEqual(all().map((t) => t.id), [
    'github-repo:o/a', 'github-releases:o/a', 'github-stargazers:o/a',
    'crates-daily:a', 'crates-meta:a', 'crates-dependents:a',
    'npm-range:@o/a', 'npm-meta:@o/a',
    'docker-pulls:o/b', 'docker-tags:o/b',
    'pypi-overall:B-Pkg', 'pypi-meta:B-Pkg',
    'crates-daily:old-a', 'crates-meta:old-a',
    'pypi-overall:old-c',
  ]);
});

test('URLs: npm seeds a year first, then 30 days; names are encoded', () => {
  assert.equal(KINDS['npm-range'].url('@o/a', NOW, false), 'https://api.npmjs.org/downloads/range/2025-12-24:2026-12-23/%40o/a');
  assert.equal(KINDS['npm-range'].url('@o/a', NOW, true), 'https://api.npmjs.org/downloads/range/2026-11-24:2026-12-23/%40o/a');
  assert.equal(KINDS['npm-meta'].url('@o/a'), 'https://registry.npmjs.org/@o%2Fa');
  assert.equal(KINDS['npm-meta'].url('axe-core'), 'https://registry.npmjs.org/axe-core');
  assert.equal(KINDS['pypi-overall'].url('B-Pkg'), 'https://pypistats.org/api/packages/b-pkg/overall?mirrors=false');
  assert.equal(KINDS['docker-pulls'].url('nginx'), 'https://hub.docker.com/v2/repositories/library/nginx/');
  assert.equal(KINDS['crates-dependents'].url('a'), 'https://crates.io/api/v1/crates/a/reverse_dependencies?per_page=100');
  assert.equal(KINDS['github-stargazers'].url('o/a', NOW, true, 3), 'https://api.github.com/repos/o/a/stargazers?per_page=100&page=3');
});

test('plan runs never-run tasks first, then the longest-waiting, within both budgets', () => {
  const tasks = all().filter((t) => t.key === 'a' || t.key === 'o/a');
  const states = new Map([
    ['github-repo:o/a', { last_attempt: hoursAgo(7) }], // due (6 h cadence)
    ['crates-meta:a', { last_attempt: hoursAgo(5) }], // not due
    ['github-releases:o/a', { last_attempt: hoursAgo(30) }], // due (24 h), waiting longest
    ['crates-daily:a', { last_attempt: hoursAgo(23) }], // not due
  ]);
  const run = plan(tasks, states, NOW, { subrequests: 100, tasks: 100, perSource: 100 }).map((t) => t.id);
  assert.deepEqual(run, ['crates-dependents:a', 'github-stargazers:o/a', 'github-releases:o/a', 'github-repo:o/a']);
  assert.deepEqual(plan(tasks, states, NOW, { subrequests: 100, tasks: 2, perSource: 100 }).map((t) => t.id), run.slice(0, 2));
  // The stargazers task may follow 10 pages, so 5 subrequests skip it for cheaper tasks.
  assert.deepEqual(plan(tasks, states, NOW, { subrequests: 5, tasks: 100, perSource: 100 }).map((t) => t.id), ['crates-dependents:a', 'github-releases:o/a', 'github-repo:o/a']);
  assert.deepEqual(plan(tasks, states, NOW, { subrequests: 0, tasks: 100, perSource: 100 }), []);
  assert.throws(() => plan(tasks, states, NOW, { subrequests: 10, perSource: 1 }), /tasks must be/);
  assert.throws(() => plan(tasks, states, NOW, { subrequests: 10, tasks: 1 }), /perSource must be/);
});

test('over successive runs every task is reached (rotation)', () => {
  const tasks = all();
  const states = new Map();
  const seen = new Set();
  for (let run = 0; run < 6; run++) {
    const now = NOW + run * 15 * 60_000;
    for (const t of plan(tasks, states, now, { subrequests: 12, tasks: 3, perSource: 2 })) {
      seen.add(t.id);
      states.set(t.id, { last_attempt: new Date(now).toISOString() });
    }
  }
  assert.equal(seen.size, tasks.length);
});

test('without a credential, the kind GitHub answers only when signed in is not planned', () => {
  const ids = tasksFor(projects, trackedPackages(projects), { authenticated: false }).map((t) => t.id);
  assert.deepEqual(ids.filter((id) => id.startsWith('github-')), ['github-repo:o/a', 'github-releases:o/a']);
  assert.throws(() => tasksFor(projects, trackedPackages(projects), {}), /authenticated must be a boolean/);
});

test('plan gives one source at most perSource tasks a run, and none while it waits out a rate limit', () => {
  const tasks = all();
  const gh = (run) => run.filter((t) => KINDS[t.kind].source === 'GitHub API').length;
  assert.equal(gh(plan(tasks, new Map(), NOW, { subrequests: 100, tasks: 100, perSource: 1 })), 1);
  const waiting = new Map([['github-repo:o/a', { source: 'GitHub API', last_attempt: hoursAgo(1), not_before: new Date(NOW + 60_000).toISOString() }]]);
  const run = plan(tasks, waiting, NOW, { subrequests: 100, tasks: 100, perSource: 100 });
  assert.equal(gh(run), 0);
  assert.ok(run.length > 0);
  // Once the time it named has passed, the source is planned again.
  assert.ok(gh(plan(tasks, waiting, NOW + 120_000, { subrequests: 100, tasks: 100, perSource: 100 })) > 0);
});

test('retryAt: which refusals are rate limits, and when to try again', () => {
  const h = (o) => (name) => o[name] ?? null;
  const MIN = 60_000;
  assert.equal(retryAt(429, h({ 'retry-after': '120' }), NOW), NOW + 120_000);
  assert.equal(retryAt(429, h({ 'retry-after': new Date(NOW + 300_000).toUTCString() }), NOW), NOW + 300_000);
  assert.equal(retryAt(403, h({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String((NOW + 900_000) / 1000) }), NOW), NOW + 900_000);
  // Retry-After wins over the reset time.
  assert.equal(retryAt(403, h({ 'retry-after': '60', 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String((NOW + 900_000) / 1000) }), NOW), NOW + MIN);
  // No hint: an hour. A reset in the past still waits a minute; one days away waits a day at most.
  assert.equal(retryAt(429, h({}), NOW), NOW + 60 * MIN);
  assert.equal(retryAt(429, h({ 'x-ratelimit-reset': String((NOW - 5000) / 1000) }), NOW), NOW + MIN);
  assert.equal(retryAt(429, h({ 'retry-after': String(7 * 86400) }), NOW), NOW + 24 * 60 * MIN);
  // Not rate limits: a plain 403, a 401, a 404.
  assert.equal(retryAt(403, h({ 'x-ratelimit-remaining': '57' }), NOW), null);
  assert.equal(retryAt(401, h({ 'retry-after': '60' }), NOW), null);
  assert.equal(retryAt(404, h({}), NOW), null);
});
