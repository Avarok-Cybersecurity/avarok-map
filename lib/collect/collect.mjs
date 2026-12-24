import { makeSources } from './sources.mjs';
import { collectProject } from './project.mjs';
import { figures, parsePinnedSource, sourcedTexts } from '../city/figures.mjs';
import { parseAuthor } from './parse.mjs';

export const COLLECTED_SCHEMA_VERSION = 1;

// city (from loadCity) + fetcher -> { collected, warnings }. `collected` is
// data/collected.json: live facts per project and the figures found in every
// pinned source city.yaml cites. No wall-clock time is recorded.
export async function collect(city, fetcher, { concurrency }) {
  if (!Number.isInteger(concurrency) || concurrency < 1) throw new Error('collect: concurrency is required');
  const sources = makeSources(fetcher);
  const projects = {};
  const warnings = [];
  const queue = [...city.projects];
  async function worker() {
    for (let spec = queue.shift(); spec; spec = queue.shift()) {
      const record = await collectProject(spec, sources, { siteCheck: city.config.siteCheck });
      warnings.push(...record.warnings.map((w) => `${spec.id}: ${w}`));
      const { warnings: _omit, ...facts } = record;
      projects[spec.id] = facts;
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));

  const cited = {};
  const urls = [...new Set(sourcedTexts(city).map((t) => t.source).filter((u) => parsePinnedSource(u) !== null))].sort();
  for (const url of urls) {
    const { repo, sha, path } = parsePinnedSource(url);
    const body = await sources.file(repo, path, sha);
    if (body === null) throw new Error(`cited source not found: ${url}`);
    cited[url] = { figures: figures(body.toString('utf8')) };
  }
  const author = await collectAuthor(city.author, sources);
  const liveStatsUp = city.config.siteCheck ? await sources.siteUp(city.liveStats) : false;
  return { collected: { schema_version: COLLECTED_SCHEMA_VERSION, author, live_stats_up: liveStatsUp, projects, sources: cited }, warnings: warnings.sort() };
}

// The author's public profile links, from their career file at its newest commit.
async function collectAuthor({ name, career }, sources) {
  const info = await sources.repo(career.repo);
  const head = await sources.headCommit(career.repo, info.defaultBranch);
  const body = await sources.file(career.repo, career.path, head.sha);
  if (body === null) throw new Error(`author career file not found: ${career.repo}/${career.path}`);
  return { name, ...parseAuthor(body.toString('utf8')), source: `https://github.com/${career.repo}/blob/${head.sha}/${career.path}` };
}
