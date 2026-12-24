// Refusals: no credential is ever sent when none is configured, and a rate
// limit pauses its source for the time the source names, keeps the last good
// values, and is retried once the wait is over.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readConfig, runCollection } from '../src/collect.mjs';
import * as store from '../src/store.mjs';
import { collectUntilIdle, d1, env, fakeFetch, httpError, routes, START as NOW } from './collect-fixtures.mjs';

const config = readConfig(env);
const city = async (db) => JSON.parse((await store.readDocument(db, '/api/city')).body);

test('without a GitHub token, no request carries an Authorization header, and nothing is asked that needs one', async () => {
  for (const GITHUB_TOKEN of [undefined, '']) {
    const { fetcher, calls } = fakeFetch(routes);
    await collectUntilIdle({ db: d1(), fetcher, config: readConfig({ ...env, GITHUB_TOKEN }) });
    assert.ok(calls.some((c) => c.url.startsWith('https://api.github.com/')));
    assert.ok(calls.every((c) => !Object.keys(c.headers).some((h) => h.toLowerCase() === 'authorization')));
    assert.ok(calls.every((c) => !c.url.includes('/stargazers')));
  }
});

test('a rate limit stops that source for the run, waits the time it names, keeps the last value, then retries', async () => {
  const db = d1();
  await collectUntilIdle({ db, fetcher: fakeFetch(routes).fetcher, config });
  const T = NOW + 7 * 3600_000; // github-repo and docker-pulls (6 h cadence) are due again
  const reset = T + 30 * 60_000;
  const limited = {
    ...routes,
    'https://api.github.com/repos/Avarok-Cybersecurity/perennial': httpError(403, { message: 'API rate limit exceeded' }, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset / 1000) }),
    'https://hub.docker.com/v2/repositories/avarok/dgx-vllm-nvfp4-kernel/': httpError(429, { message: 'Too Many Requests' }, { 'retry-after': '1800' }),
  };
  const first = await runCollection({ db, fetcher: fakeFetch(limited).fetcher, nowMs: T, config });
  const byTask = Object.fromEntries(first.ran.map((r) => [r.task, r]));
  assert.equal(byTask['github-repo:Avarok-Cybersecurity/perennial'].not_before, new Date(reset).toISOString());
  assert.equal(byTask['docker-pulls:avarok/dgx-vllm-nvfp4-kernel'].not_before, new Date(reset).toISOString());

  const limitedDoc = await city(db);
  assert.equal(limitedDoc.projects.find((p) => p.id === 'perennial').stars, 1, 'the last good count stays');
  assert.equal(limitedDoc.projects.find((p) => p.id === 'dgx-vllm').packages[0].total, 59577);
  const gh = limitedDoc.sources.find((s) => s.source === 'GitHub API');
  // The other repositories have no recorded answer (404, never answered); perennial is the one rate-limited.
  const repo = gh.kinds['github-repo'];
  assert.equal(repo.rate_limited, 1);
  assert.equal(repo.failing - repo.never_answered, 1);
  assert.ok(repo.oldest_ok >= new Date(NOW).toISOString() && repo.oldest_ok < new Date(T).toISOString(), 'the age of the value still shown');
  assert.equal(gh.failing.find((f) => f.task === 'github-repo:Avarok-Cybersecurity/perennial').not_before, new Date(reset).toISOString());

  const during = fakeFetch(routes);
  await runCollection({ db, fetcher: during.fetcher, nowMs: T + 15 * 60_000, config });
  assert.ok(!during.calls.some((c) => /api\.github\.com|hub\.docker\.com/.test(c.url)), 'nothing is asked while the source waits');

  const after = await runCollection({ db, fetcher: fakeFetch(routes).fetcher, nowMs: reset + 60_000, config });
  const retried = Object.fromEntries(after.ran.map((r) => [r.task, r]));
  assert.equal(retried['github-repo:Avarok-Cybersecurity/perennial']?.ok, true);
  assert.equal(retried['docker-pulls:avarok/dgx-vllm-nvfp4-kernel']?.ok, true);
  assert.equal((await city(db)).sources.find((s) => s.source === 'GitHub API').kinds['github-repo'].rate_limited, 0);
});

test('a source stops being asked within the run that hit its rate limit', async () => {
  // Every GitHub request is refused with a rate limit; the rest answer as recorded.
  const { fetcher: recorded } = fakeFetch(routes);
  const asked = [];
  const fetcher = async (url, init) => {
    if (!url.startsWith('https://api.github.com/')) return recorded(url, init);
    asked.push(url);
    return new Response('{}', { status: 429, headers: { 'retry-after': '600' } });
  };
  const run = await runCollection({ db: d1(), fetcher, nowMs: NOW, config });
  assert.equal(config.budget.perSource > 1, true, 'more than one GitHub task was planned for this run');
  assert.equal(asked.length, 1, 'no GitHub request after the first rate limit');
  assert.ok(run.ran.some((r) => r.ok), 'other sources still collect');
});
