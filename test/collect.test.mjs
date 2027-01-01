import test from 'node:test';
import assert from 'node:assert/strict';
import { collect } from '../lib/collect/collect.mjs';
import { buildPortfolio } from '../lib/build/portfolio.mjs';
import { loadCity } from '../lib/city/load.mjs';
import { mapFetcher, careerRoutes } from './helpers.mjs';

const GH = 'https://api.github.com/repos/o/alpha';
const SHA = 'a'.repeat(40);
const PIN = `https://github.com/o/alpha/blob/${SHA}/README.md`;
const cityYaml = (status = 'null') => `
city: { title: T, subtitle: S, publisher: { name: P, url: "https://p.example" }, live_stats: "https://stats.example", author: { name: A, career: { repo: o/career, path: c.json } }, active_window_days: 14 }
collect: { site_check: true, user_agent: test }
categories:
  - { id: one, title: One, subtitle: first }
  - { id: two, title: Two, subtitle: second }
projects:
  - { id: zed, name: Zed, tagline: t, repo: o/zed, site: null, category: one, order: 2, status: pending, headline: { text: Soon, source: "https://github.com/o/zed" }, packages: [], replaces: [], site_design: null }
  - { id: alpha, name: Alpha, tagline: t, repo: o/alpha, site: null, category: one, order: 1, status: ${status}, headline: { text: "3× faster than the old one", source: "${PIN}" }, packages: [], replaces: [], site_design: null }
  - { id: beta, name: beta, tagline: t, repo: o/beta, site: null, category: two, order: 1, status: launched, headline: { text: H, source: "https://github.com/o/beta" }, packages: [], replaces: [], site_design: null }
  - { id: aardvark, name: Aardvark, tagline: t, repo: o/aardvark, site: null, category: two, order: 1, status: pending, headline: { text: H, source: "https://github.com/o/aardvark" }, packages: [], replaces: [], site_design: null }
`;

// A public repo with one old commit and nothing else: no release, assets or packages.
function quietRepo(name) {
  const api = `https://api.github.com/repos/o/${name}`;
  return {
    [api]: { body: { description: null, homepage: null, topics: [], default_branch: 'main', html_url: `https://github.com/o/${name}` } },
    [`${api}/commits?sha=main&per_page=1`]: { body: [{ sha: name[0].repeat(40), commit: { committer: { date: '2026-01-01T00:00:00Z' } } }] },
  };
}

function world({ crateRepo = 'https://github.com/o/alpha' } = {}) {
  return mapFetcher({
    ...careerRoutes(),
    ...quietRepo('zed'), ...quietRepo('beta'), ...quietRepo('aardvark'),
    [GH]: { body: { description: 'Alpha does things', homepage: 'https://alpha.example', topics: ['b', 'a'], default_branch: 'main', html_url: 'https://github.com/o/alpha' } },
    [`${GH}/commits?sha=main&per_page=1`]: { body: [{ sha: SHA, commit: { committer: { date: '2026-12-20T10:00:00Z' } } }] },
    [`${GH}/contents/README.md?ref=${SHA}`]: { body: 'It is **3× faster** than the old one.' },
    [`${GH}/contents/assets?ref=${SHA}`]: { body: [{ path: 'assets/mark.svg', type: 'file', size: 60 }, { path: 'assets/palette.json', type: 'file', size: 40 }] },
    [`${GH}/contents/assets/mark.svg?ref=${SHA}`]: { body: '<svg xmlns="http://www.w3.org/2000/svg"><script>x</script><rect/></svg>' },
    [`${GH}/contents/assets/palette.json?ref=${SHA}`]: { body: '{"accent":{"dark":"#22d3ee"}}' },
    'https://crates.io/api/v1/crates/alpha': { body: { crate: { max_stable_version: '1.0.0', repository: crateRepo }, versions: [{ num: '1.0.0', created_at: '2026-12-01T00:00:00Z' }] } },
    'https://alpha.example': { status: 200, body: '<html>' },
  });
}

test('collection records live facts per repo and the figures of every cited file', async () => {
  const city = loadCity(cityYaml());
  const { collected } = await collect(city, world(), { concurrency: 2 });
  const alpha = collected.projects.alpha;
  assert.deepEqual(Object.keys(collected.projects).sort(), ['aardvark', 'alpha', 'beta', 'zed']);
  assert.deepEqual(alpha.topics, ['a', 'b']);
  assert.equal(alpha.packages[0].version, '1.0.0');
  assert.equal(alpha.accent, '#22d3ee');
  assert.ok(!alpha.logo.svg.includes('script'));
  assert.deepEqual(collected.sources[PIN].figures, ['3x']);
  assert.equal(alpha.headline, undefined, 'headlines come from city.yaml, not collection');
  assert.deepEqual(collected.author.profiles, [{ label: 'GitHub', url: 'https://github.com/author' }], 'identity profiles only, from the career file');
  assert.match(collected.author.source, /^https:\/\/github\.com\/o\/career\/blob\/c{40}\/c\.json$/);
});

test('a package whose repository field names another repo is not counted', async () => {
  const { collected } = await collect(loadCity(cityYaml()), world({ crateRepo: 'https://github.com/else/alpha' }), { concurrency: 1 });
  assert.deepEqual(collected.projects.alpha.packages, []);
  assert.equal(collected.projects.alpha.evidence.published, false);
});

test('status, headline and order come from city.yaml; facts from collection', async () => {
  const city = loadCity(cityYaml());
  const { collected } = await collect(city, world(), { concurrency: 3 });
  const portfolio = buildPortfolio(city, collected, { projects: {} });
  assert.deepEqual(portfolio.projects.map((p) => p.id), ['alpha', 'zed', 'aardvark', 'beta']);
  const alpha = portfolio.projects[0];
  assert.equal(alpha.headline, '3× faster than the old one');
  assert.equal(alpha.headline_source, PIN);
  assert.equal(alpha.status, 'active');
  assert.deepEqual(portfolio.categories.map((c) => c.count), [2, 2]);
  assert.deepEqual(portfolio.totals, { projects: 4, active: 1, launched: 1, pending: 2 });
  assert.equal(portfolio.generated_from['o/alpha'], SHA);
  assert.equal(portfolio.as_of, '2026-12-20', 'the newest commit sets as_of');
});

test('a city.yaml status override wins over derivation', async () => {
  const city = loadCity(cityYaml('pending'));
  const { collected } = await collect(city, world(), { concurrency: 1 });
  const alpha = buildPortfolio(city, collected, { projects: {} }).projects.find((p) => p.id === 'alpha');
  assert.equal(alpha.status, 'pending');
  assert.equal(alpha.status_source, 'city');
});

test('a GitHub failure other than 404, or a missing cited file, stops the collection', async () => {
  const f = world();
  const failing = { ...f, get: async (url, o) => (url.includes('/assets?') ? { status: 500, contentType: '', body: Buffer.from('boom') } : f.get(url, o)) };
  await assert.rejects(collect(loadCity(cityYaml()), failing, { concurrency: 1 }), /500/);
  const noReadme = { ...f, get: async (url, o) => (url.includes('README.md') ? { status: 404, contentType: '', body: Buffer.from('') } : f.get(url, o)) };
  await assert.rejects(collect(loadCity(cityYaml()), noReadme, { concurrency: 1 }), /cited source not found/);
});

test('building refuses a repo project that was never collected', () => {
  assert.throws(() => buildPortfolio(loadCity(cityYaml()), { projects: {}, sources: {} }, { projects: {} }), /run npm run collect/);
});

test('a site that does not answer is not listed, but stays the deploy target', async () => {
  const city = loadCity(cityYaml());
  const f = world();
  const down = { ...f, status: async (url) => (url === 'https://alpha.example' ? 503 : f.status(url)) };
  const { collected } = await collect(city, down, { concurrency: 1 });
  const alpha = buildPortfolio(city, collected, { projects: {} }).projects.find((p) => p.id === 'alpha');
  assert.equal(alpha.site, null);
  assert.equal(alpha.site_target, 'https://alpha.example');
  const up = buildPortfolio(city, (await collect(city, f, { concurrency: 1 })).collected, { projects: {} }).projects.find((p) => p.id === 'alpha');
  assert.equal(up.site, 'https://alpha.example');
});

test('the live-stats link is published only once it answers', async () => {
  const city = loadCity(cityYaml());
  const f = world();
  const up = { ...f, status: async (url) => (url === 'https://stats.example' ? 200 : f.status(url)) };
  assert.equal(buildPortfolio(city, (await collect(city, f, { concurrency: 1 })).collected, { projects: {} }).live_stats, null);
  assert.equal(buildPortfolio(city, (await collect(city, up, { concurrency: 1 })).collected, { projects: {} }).live_stats, 'https://stats.example');
});
