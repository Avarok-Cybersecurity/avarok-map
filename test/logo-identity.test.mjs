// Each card's logo is its own repository's file. Two projects may carry the
// same logo bytes only when their repositories serve byte-identical files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { collect } from '../lib/collect/collect.mjs';
import { loadCity } from '../lib/city/load.mjs';
import { buildPortfolio } from '../lib/build/portfolio.mjs';
import { replayFetcher } from '../lib/io/fetcher.mjs';
import { makeSources } from '../lib/collect/sources.mjs';
import { sanitizeSvg, checkPng } from '../lib/collect/sanitize.mjs';
import { countsFor, fixturesDir, cityText, mapFetcher, careerRoutes } from './helpers.mjs';

const hash = (s) => createHash('sha256').update(s).digest('hex');
const payload = (logo) => logo.svg ?? logo.base64;

test('recorded portfolio: equal logo bytes only where the repos serve identical files', async () => {
  const city = loadCity(cityText);
  const { collected } = await collect(city, replayFetcher(fixturesDir), { concurrency: 1 });
  const portfolio = buildPortfolio(city, collected, countsFor(city, collected));
  const sources = makeSources(replayFetcher(fixturesDir));
  const withLogo = portfolio.projects.filter((p) => p.logo);
  for (const p of withLogo) {
    const repo = p.repo.replace('https://github.com/', '');
    const raw = await sources.file(repo, p.logo.path, p.last_commit.sha);
    const own = p.logo.media_type === 'image/svg+xml' ? sanitizeSvg(raw.toString('utf8')) : checkPng(raw);
    assert.equal(payload(p.logo), own, `${p.id}: logo is not its own repo's ${p.logo.path}`);
  }
  for (let i = 0; i < withLogo.length; i += 1) {
    for (let j = i + 1; j < withLogo.length; j += 1) {
      const a = withLogo[i];
      const b = withLogo[j];
      if (hash(payload(a.logo)) !== hash(payload(b.logo))) continue;
      const ra = await sources.file(a.repo.replace('https://github.com/', ''), a.logo.path, a.last_commit.sha);
      const rb = await sources.file(b.repo.replace('https://github.com/', ''), b.logo.path, b.last_commit.sha);
      assert.ok(ra.equals(rb), `${a.id} and ${b.id} share logo bytes but their repos serve different files`);
    }
  }
});

function repo(owner, name, svgBody) {
  const GH = `https://api.github.com/repos/${owner}/${name}`;
  const sha = createHash('sha1').update(`${owner}/${name}`).digest('hex');
  return {
    [GH]: { body: { description: `${name} d`, homepage: null, topics: [], default_branch: 'main', html_url: `https://github.com/${owner}/${name}` } },
    [`${GH}/commits?sha=main&per_page=1`]: { body: [{ sha, commit: { committer: { date: '2026-12-20T00:00:00Z' } } }] },
    [`${GH}/contents/assets?ref=${sha}`]: { body: [{ path: 'assets/mark-ondark.svg', type: 'file', size: svgBody.length }] },
    [`${GH}/contents/assets/mark-ondark.svg?ref=${sha}`]: { body: svgBody },
  };
}

test('same owner, different logo files: each project keeps its own', async () => {
  const entry = (id, repo, order) => `  - { id: ${id}, name: ${id}, tagline: t, repo: ${repo}, site: null, category: c, order: ${order}, status: null, headline: { text: H, source: "https://github.com/${repo}" }, packages: [], replaces: [], site_design: null }`;
  const yaml = `city: { title: T, subtitle: S, publisher: { name: P, url: "https://p.example" }, live_stats: "https://stats.example", author: { name: A, career: { repo: o/career, path: c.json } }, active_window_days: 14 }
collect: { site_check: false, user_agent: t }
categories: [{ id: c, title: C, subtitle: s }]
projects:
${entry('one', 'o/one', 1)}
${entry('two', 'o/two', 2)}
${entry('three', 'p/three', 3)}
`;
  const svg = (fill) => `<svg xmlns="http://www.w3.org/2000/svg"><rect fill="${fill}"/></svg>`;
  const fetcher = mapFetcher({ ...careerRoutes(), ...repo('o', 'one', svg('#111111')), ...repo('o', 'two', svg('#222222')), ...repo('p', 'three', svg('#111111')) });
  const { collected } = await collect(loadCity(yaml), fetcher, { concurrency: 1 }); // sequential, so any cache would be hit
  const logo = (id) => collected.projects[id].logo.svg;
  assert.ok(logo('one').includes('#111111'));
  assert.ok(logo('two').includes('#222222'), 'a second repo of the same owner must not reuse the first one\'s logo');
  assert.equal(logo('three'), logo('one'), 'identical files in different repos give identical bytes');
});
