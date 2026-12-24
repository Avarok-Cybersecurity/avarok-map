// A scheduled collection end to end: recorded registry answers in, real
// SQLite, documents out, within the free-plan budgets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readConfig, runCollection } from '../src/collect.mjs';
import * as store from '../src/store.mjs';
import { collectUntilIdle, d1, env, fakeFetch, fixture, httpError, PROJECTS_URL, routes, START } from './collect-fixtures.mjs';

const NOW = START;
const config = readConfig(env);
const signedIn = readConfig({ ...env, GITHUB_TOKEN: 'tok' });

const collectAll = (db, fetcher, from = NOW) => collectUntilIdle({ db, fetcher, config, from });

test('configuration is explicit and the budgets come from the plan limits', () => {
  assert.deepEqual(config.budget, { subrequests: 48, tasks: 14, perSource: 4 });
  assert.throws(() => readConfig({ ...env, USER_AGENT: undefined }), /missing configuration: USER_AGENT/);
  assert.throws(() => readConfig({ ...env, D1_QUERY_LIMIT: '10' }), /no room for tasks/);
  assert.throws(() => readConfig({ ...env, SUBREQUEST_LIMIT: '2' }), /no room for tasks/);
  assert.equal(config.projectsUrl, PROJECTS_URL);
  assert.throws(() => readConfig({ ...env, AVAROK_MAP_REF: 'main' }), /full commit SHA/);
  assert.throws(() => readConfig({ ...env, AVAROK_MAP_REF: '../../evil/x' }), /full commit SHA/);
  assert.throws(() => readConfig({ ...env, AVAROK_MAP_REF: undefined }), /AVAROK_MAP_REF/);
});

test('every run stays within the free-plan budgets, and the runs together reach every task', async () => {
  const db = d1();
  let calls = 0;
  let queries = 0;
  const recorded = [];
  const counting = async (url, init) => {
    recorded.push({ url, headers: init.headers });
    return fakeFetch(routes).fetcher(url, init);
  };
  let before = 0;
  const runs = await collectUntilIdle({
    db, fetcher: counting, config,
    onRun: () => {
      calls = Math.max(calls, recorded.length);
      queries = Math.max(queries, db.counter.queries - before);
      assert.ok(recorded.every((x) => x.headers['user-agent'] === 'test-agent'));
      recorded.length = 0;
      before = db.counter.queries;
    },
  });
  assert.ok(calls <= 50, `${calls} subrequests in one run`);
  assert.ok(queries <= 50, `${queries} D1 queries in one run`);
  const ran = runs.flatMap((r) => r.ran);
  assert.equal(new Set(ran.map((r) => r.task)).size, ran.length, 'no task runs twice within its cadence');
  assert.equal(ran.length, 27); // no stargazer lists: they need a token, and this config has none
  // Answers the fixtures do not hold are 404s, recorded per task.
  assert.ok(ran.filter((r) => !r.ok).every((r) => r.error === `HTTP 404 from ${r.error.split(' from ')[1]}`));
});

test('the documents carry what each source said', async () => {
  const db = d1();
  await collectUntilIdle({ db, fetcher: fakeFetch(routes).fetcher, config: signedIn, from: NOW });
  const city = JSON.parse((await store.readDocument(db, '/api/city')).body);
  assert.equal(city.end_day, '2026-12-23');
  assert.equal(city.days.length, 90);
  assert.equal(city.days.at(-1), '2026-12-23');
  assert.deepEqual(city.totals, { projects: 6, active: 4, launched: 1, pending: 1 });
  assert.deepEqual(city.categories.map((c) => c.id), ['copyleft', 'ai', 'security']);

  const per = city.projects.find((p) => p.id === 'perennial');
  assert.equal(per.stars, 1);
  assert.deepEqual(per.starred, ['2026-12-21']);
  assert.equal(per.repo_created, '2026-12-01');
  assert.deepEqual(per.dependents, [{ name: 'perennial-rc', version: '0.1.0', date: '2026-12-02' }]);
  assert.equal(per.packages[0].total, 26);
  assert.deepEqual(per.packages[0].versions, [{ tag: '0.1.0', date: '2026-12-02' }]);
  assert.equal(per.packages[0].recent.length, 90);
  assert.equal(per.accent, '#fb7f91');
  assert.ok(per.logo.startsWith('<svg'));
  assert.deepEqual(per.replaces.map((r) => [r.name, r.gap === null]), [['im', true], ['im-rc', true]]);

  const glance = city.projects.find((p) => p.id === 'glance');
  assert.deepEqual(glance.packages[0].versions.map((v) => v.tag).slice(0, 2), ['0.1.0', '0.1.2']);
  assert.equal(glance.latest.reverse_dependencies, null);

  const scribal = city.projects.find((p) => p.id === 'scribal');
  assert.equal(scribal.replaces[0].name, 'html2text');
  assert.ok(scribal.replaces[0].downloads_30d > 0);
  assert.match(scribal.packages[0].gap, /^not available yet \(HTTP 404 from pypistats\.org\)$/);

  const dgx = city.projects.find((p) => p.id === 'dgx-vllm');
  assert.equal(dgx.packages[0].total, 59577);
  assert.equal(dgx.packages[0].recent, null);
  assert.match(dgx.packages[0].gap, /Docker Hub reports a running pull total only/);

  const avocet = city.projects.find((p) => p.id === 'avocet');
  assert.equal(avocet.status, 'pending');
  assert.equal(avocet.stars, null);

  assert.deepEqual(city.sources.map((s) => s.source), ['Docker Hub', 'GitHub API', 'PyPI', 'crates.io', 'npm', 'pypistats.org']);
  assert.match(city.not_available.npm_dependents, /not collected/);
  const series = JSON.parse((await store.readDocument(db, '/api/projects/perennial/series')).body);
  assert.equal(series.project.series.downloads_cumulative.at(-1).value, series.project.series.downloads.reduce((s, p) => s + p.value, 0));
});

test('Docker daily pulls appear once two days of collections exist, from their difference', async () => {
  const db = d1();
  const dgxUrl = 'https://hub.docker.com/v2/repositories/avarok/dgx-vllm-nvfp4-kernel/';
  const at = (n) => ({ ...routes, [dgxUrl]: { ...fixture('docker-dgx.json'), pull_count: n } });
  await collectAll(db, fakeFetch(at(59577)).fetcher, NOW);
  await collectAll(db, fakeFetch(at(59777)).fetcher, NOW + 24 * 3600_000);
  const day2 = JSON.parse((await store.readDocument(db, '/api/city')).body);
  // Day two's delta is for 2026-12-25, which is not complete until the 26th.
  assert.equal(day2.projects.find((p) => p.id === 'dgx-vllm').packages[0].recent, null);
  await collectAll(db, fakeFetch(at(60077)).fetcher, NOW + 48 * 3600_000);
  const day3 = JSON.parse((await store.readDocument(db, '/api/city')).body);
  const pkg = day3.projects.find((p) => p.id === 'dgx-vllm').packages[0];
  assert.equal(day3.end_day, '2026-12-25');
  assert.equal(pkg.gap, null);
  assert.equal(pkg.total, 60077);
  assert.deepEqual(pkg.recent.slice(-2), [0, 200]); // 12-24 has no earlier snapshot; 12-25 is 59777 - 59577
});

test('a GitHub token, when configured, goes to api.github.com and nowhere else', async () => {
  assert.equal(config.githubToken, null);
  const { fetcher, calls } = fakeFetch(routes);
  await runCollection({ db: d1(), fetcher, nowMs: NOW, config: readConfig({ ...env, GITHUB_TOKEN: 'tok' }) });
  const sent = calls.filter((c) => c.headers.authorization !== undefined);
  assert.ok(sent.length > 0);
  assert.ok(sent.every((c) => c.url.startsWith('https://api.github.com/') && c.headers.authorization === 'Bearer tok'));
  assert.ok(calls.filter((c) => !c.url.startsWith('https://api.github.com/')).every((c) => c.headers.authorization === undefined));
});

test('a failing source is recorded, others still collect, nothing is thrown', async () => {
  const db = d1();
  const { fetcher } = fakeFetch({ ...routes, 'https://api.github.com/repos/Avarok-Cybersecurity/perennial': httpError(403, { message: 'API rate limit exceeded' }) });
  const ran = (await collectAll(db, fetcher)).flatMap((r) => r.ran);
  assert.deepEqual(ran.filter((r) => r.task === 'github-repo:Avarok-Cybersecurity/perennial').map((r) => r.error), ['HTTP 403 from api.github.com']);
  assert.ok(ran.some((r) => r.task === 'crates-daily:perennial' && r.ok));
  const latest = JSON.parse((await store.readDocument(db, '/api/latest')).body);
  const per = latest.projects.find((p) => p.id === 'perennial');
  assert.equal(per.latest.stars, null);
  assert.ok(per.sources.some((s) => s.last_error === 'HTTP 403 from api.github.com'));
});

test('an unreadable projects.json keeps the last good catalog; with none yet the run fails loudly', async () => {
  const db = d1();
  await runCollection({ db, fetcher: fakeFetch(routes).fetcher, nowMs: NOW, config });
  const broken = fakeFetch({ ...routes, [PROJECTS_URL]: { schema_version: 99, projects: [] } });
  const result = await runCollection({ db, fetcher: broken.fetcher, nowMs: NOW + 15 * 60_000, config });
  assert.match(result.catalogError, /schema_version/);
  assert.equal((await store.readCatalog(db)).projects.length, 6);
  assert.ok(result.ran.length > 0);
  await assert.rejects(runCollection({ db: d1(), fetcher: broken.fetcher, nowMs: NOW, config }), /no catalog yet: .*schema_version/);
});

test('a project that leaves projects.json leaves the API', async () => {
  const db = d1();
  await runCollection({ db, fetcher: fakeFetch(routes).fetcher, nowMs: NOW, config });
  const fewer = { ...fixture('catalog-projects.json') };
  fewer.projects = fewer.projects.filter((p) => p.id !== 'glance');
  await runCollection({ db, fetcher: fakeFetch({ ...routes, [PROJECTS_URL]: fewer }).fetcher, nowMs: NOW + 15 * 60_000, config });
  assert.equal(await store.readDocument(db, '/api/projects/glance/series'), null);
  const city = JSON.parse((await store.readDocument(db, '/api/city')).body);
  assert.equal(city.projects.some((p) => p.id === 'glance'), false);
});
