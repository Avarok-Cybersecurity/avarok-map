// The recorded answers a collection over the test catalog receives. A URL
// not listed here answers 404, as a source with no data for a package does.
export { d1, fakeFetch, fixture, httpError } from './helpers.mjs';
import { fixture } from './helpers.mjs';
import { runCollection } from '../src/collect.mjs';

export const START = Date.parse('2026-12-24T12:00:00Z');
const RUN_EVERY = 15 * 60_000;
// A cap well above what the test catalog needs, so a planner that never
// settles fails the test instead of hanging it.
const MAX_RUNS = 40;

// Scheduled runs 15 minutes apart until one has nothing due; returns the runs that did something.
export async function collectUntilIdle({ db, fetcher, config, from = START, onRun = () => {} }) {
  const runs = [];
  for (let i = 0, t = from; i < MAX_RUNS; i++, t += RUN_EVERY) {
    const r = await runCollection({ db, fetcher, nowMs: t, config });
    onRun(r);
    if (r.ran.length === 0) return runs;
    runs.push(r);
  }
  throw new Error(`collection never settled within ${MAX_RUNS} runs`);
}

export const REF = '2e52d96a96497d164cb1cea27bd3793d7f6e83d8';
const MAP = `https://raw.githubusercontent.com/Avarok-Cybersecurity/avarok-map/${REF}/data/`;
export const PROJECTS_URL = `${MAP}projects.json`;
export const PORTFOLIO_URL = `${MAP}portfolio.json`;
export const env = {
  AVAROK_MAP_REF: REF, USER_AGENT: 'test-agent', SUBREQUEST_LIMIT: '50', D1_QUERY_LIMIT: '50',
};

const gh = 'https://api.github.com/repos/Avarok-Cybersecurity';
export const routes = {
  [PROJECTS_URL]: fixture('catalog-projects.json'),
  [PORTFOLIO_URL]: fixture('catalog-portfolio.json'),
  [`${gh}/perennial`]: fixture('gh-repo-perennial.json'),
  [`${gh}/perennial/releases?per_page=100`]: fixture('gh-releases-citadel.json'),
  [`${gh}/perennial/stargazers?per_page=100&page=1`]: fixture('gh-stargazers-perennial.json'),
  'https://crates.io/api/v1/crates/perennial/downloads': fixture('crates-downloads-perennial.json'),
  'https://crates.io/api/v1/crates/perennial': fixture('crates-crate-perennial.json'),
  'https://crates.io/api/v1/crates/perennial/reverse_dependencies?per_page=100': fixture('crates-revdeps-perennial.json'),
  'https://crates.io/api/v1/crates/im/downloads': fixture('crates-downloads-perennial.json'),
  'https://crates.io/api/v1/crates/im-rc/downloads': fixture('crates-downloads-perennial.json'),
  'https://api.npmjs.org/downloads/range/2025-12-24:2026-12-23/%40avarok/glance': fixture('npm-range-glance.json'),
  'https://registry.npmjs.org/@avarok%2Fglance': fixture('npm-meta-glance.json'),
  'https://pypistats.org/api/packages/html2text/overall?mirrors=false': fixture('pypistats-html2text.json'),
  'https://pypi.org/pypi/scribal-md/json': fixture('pypi-meta-leafmark.json'),
  'https://hub.docker.com/v2/repositories/avarok/dgx-vllm-nvfp4-kernel/': fixture('docker-dgx.json'),
  'https://hub.docker.com/v2/repositories/avarok/dgx-vllm-nvfp4-kernel/tags?page_size=25&ordering=last_updated': fixture('docker-tags-dgx.json'),
};
