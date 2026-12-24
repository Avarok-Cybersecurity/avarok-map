// Typed access to GitHub, crates.io, npm, PyPI and project sites over an
// injected fetcher. 404 means "absent" (null); any other failure throws, so a
// broken collection never silently writes a smaller portfolio.
import { parseRepo, parseCommit, parseRelease, parseCrate, parseNpm, parsePypi } from './parse.mjs';

const GH = 'https://api.github.com';
const JSON_ACCEPT = 'application/json';
const GH_JSON = 'application/vnd.github+json';
const GH_RAW = 'application/vnd.github.raw+json';

export function makeSources(fetcher) {
  async function get(url, accept, { absentOn = [404] } = {}) {
    const res = await fetcher.get(url, { accept });
    if (absentOn.includes(res.status)) return null;
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`GET ${url} -> ${res.status} ${res.body.toString('utf8').slice(0, 200)}`);
    }
    return res.body;
  }
  const json = async (url, accept = JSON_ACCEPT, opts) => {
    const body = await get(url, accept, opts);
    return body === null ? null : JSON.parse(body.toString('utf8'));
  };
  const enc = encodeURIComponent;
  const contentsUrl = (repo, path, sha) => `${GH}/repos/${repo}/contents/${path.split('/').map(enc).join('/')}?ref=${sha}`;

  return {
    async repo(repo) {
      const j = await json(`${GH}/repos/${repo}`, GH_JSON);
      if (j === null) throw new Error(`${repo}: repository not found or not public`);
      return parseRepo(j);
    },
    async headCommit(repo, branch) {
      const list = await json(`${GH}/repos/${repo}/commits?sha=${enc(branch)}&per_page=1`, GH_JSON);
      if (!Array.isArray(list) || list.length === 0) throw new Error(`${repo}: no commits on ${branch}`);
      return parseCommit(list[0]);
    },
    async latestRelease(repo) {
      const j = await json(`${GH}/repos/${repo}/releases/latest`, GH_JSON);
      return j === null ? null : parseRelease(j);
    },
    async readme(repo, sha) {
      const body = await get(`${GH}/repos/${repo}/readme?ref=${sha}`, GH_RAW);
      return body === null ? null : body.toString('utf8');
    },
    async file(repo, path, sha) {
      return get(contentsUrl(repo, path, sha), GH_RAW);
    },
    async list(repo, path, sha) {
      const j = await json(contentsUrl(repo, path, sha), GH_JSON);
      return Array.isArray(j) ? j.map((e) => ({ path: e.path, type: e.type, size: e.size })).sort((a, b) => cmp(a.path, b.path)) : [];
    },
    async crate(name) {
      const j = await json(`https://crates.io/api/v1/crates/${enc(name)}`);
      return j === null ? null : parseCrate(j);
    },
    async npm(name) {
      const j = await json(`https://registry.npmjs.org/${name.startsWith('@') ? `@${enc(name.slice(1))}` : enc(name)}`);
      return j === null ? null : parseNpm(j);
    },
    async pypi(name) {
      const j = await json(`https://pypi.org/pypi/${enc(name)}/json`);
      return j === null ? null : parsePypi(j);
    },
    // A site is deployed when one GET answers 2xx or 3xx (redirects are followed).
    async siteUp(url) {
      const status = await fetcher.status(url);
      return status >= 200 && status < 400;
    },
    // Docker Hub has no repository field to verify against, so it is only
    // consulted for names listed in city.yaml.
    async docker(name) {
      const j = await json(`https://hub.docker.com/v2/repositories/${name.split('/').map(enc).join('/')}/tags?page_size=1&ordering=last_updated`);
      const tag = j?.results?.[0];
      return tag ? { version: tag.name, date: tag.last_updated?.slice(0, 10) ?? null, repository: null } : null;
    },
  };
}

export const REGISTRY_URL = Object.freeze({
  'crates.io': (n) => `https://crates.io/crates/${n}`,
  npm: (n) => `https://www.npmjs.com/package/${n}`,
  pypi: (n) => `https://pypi.org/project/${n}/`,
  docker: (n) => `https://hub.docker.com/r/${n}`,
});

function cmp(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}
