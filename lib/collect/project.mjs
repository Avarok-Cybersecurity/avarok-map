import { packageGuesses, parsePalette, pickLogo, repoUrlMatches, uniquePackages } from './parse.mjs';
import { sanitizeSvg, checkPng, MAX_LOGO_BYTES } from './sanitize.mjs';
import { REGISTRY_URL } from './sources.mjs';

// Repository and registry pages are shown as the repo and packages, not as a site.
const NOT_A_SITE = /^https?:\/\/([a-z0-9-]+\.)?(github\.com|crates\.io|docs\.rs|npmjs\.com|pypi\.org)(\/|$)/i;

// Collected facts for one project: what GitHub, the registries and the site
// say now. Identity, category and headline come from city.yaml, not from here.
export async function collectProject(spec, sources, { siteCheck }) {

  const info = await sources.repo(spec.repo);
  if (info.archived || info.fork || info.private) {
    throw new Error(`${spec.id}: ${spec.repo} is archived, a fork or private; remove it from city.yaml`);
  }
  const head = await sources.headCommit(spec.repo, info.defaultBranch);
  const release = await sources.latestRelease(spec.repo);
  const packages = await findPackages(spec, head.sha, sources);
  const { logo, accent, warnings } = await findBrand(spec.repo, head.sha, sources);
  const site = spec.site ?? (info.homepage && !NOT_A_SITE.test(info.homepage) ? info.homepage : null);
  const deployed = siteCheck && site !== null ? await sources.siteUp(site) : false;

  return {
    repo: info.htmlUrl,
    site,
    description: info.description,
    topics: info.topics,
    latest_release: release,
    last_commit: head,
    packages,
    logo,
    accent,
    evidence: { published: packages.length > 0, deployed, released: release !== null },
    warnings,
  };
}

async function findPackages(spec, sha, sources) {
  const [cargoToml, packageJson, pyproject] = await Promise.all(
    ['Cargo.toml', 'package.json', 'pyproject.toml'].map(async (p) => (await sources.file(spec.repo, p, sha))?.toString('utf8') ?? null),
  );
  const trusted = uniquePackages(spec.packages);
  const trustedKeys = new Set(trusted.map((p) => `${p.registry}\u0000${p.name}`));
  const candidates = uniquePackages([...trusted, ...packageGuesses({ id: spec.id, cargoToml, packageJson, pyproject })]);
  const lookup = { 'crates.io': sources.crate, npm: sources.npm, pypi: sources.pypi, docker: sources.docker };

  const found = [];
  for (const c of candidates) {
    const meta = await lookup[c.registry](c.name);
    if (meta === null) continue;
    const isTrusted = trustedKeys.has(`${c.registry}\u0000${c.name}`);
    if (!isTrusted && !repoUrlMatches(meta.repository, spec.repo)) continue;
    found.push({ registry: c.registry, name: c.name, version: meta.version, date: meta.date, url: REGISTRY_URL[c.registry](c.name) });
  }
  const order = { 'crates.io': 0, npm: 1, pypi: 2, docker: 3 };
  return found.sort((a, b) => order[a.registry] - order[b.registry] || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

async function findBrand(repo, sha, sources) {
  const assets = await sources.list(repo, 'assets', sha);
  if (assets.some((e) => e.path === 'assets/brand' && e.type === 'dir')) {
    assets.push(...(await sources.list(repo, 'assets/brand', sha)));
  }
  const paths = assets.map((e) => e.path);
  const sizes = new Map(assets.map((e) => [e.path, e.size]));
  let logoPath = pickLogo(paths);
  let logo = null;
  const warnings = [];
  if (logoPath && (sizes.get(logoPath) ?? 0) > MAX_LOGO_BYTES) {
    warnings.push(`logo ${logoPath} is over ${MAX_LOGO_BYTES} bytes; a monogram is drawn instead`);
    logoPath = null;
  }
  if (logoPath) {
    const body = await sources.file(repo, logoPath, sha);
    if (body === null) throw new Error(`${repo}: logo ${logoPath} not found at ${sha}`);
    if (logoPath.endsWith('.svg')) {
      const svg = sanitizeSvg(body.toString('utf8'));
      logo = svg === null ? null : { media_type: 'image/svg+xml', path: logoPath, svg };
    } else {
      const b64 = checkPng(body);
      logo = b64 === null ? null : { media_type: 'image/png', path: logoPath, base64: b64 };
    }
  }
  const paletteBody = paths.includes('assets/palette.json') ? await sources.file(repo, 'assets/palette.json', sha) : null;
  if (logoPath && logo === null) warnings.push(`logo ${logoPath} refused by the sanitiser; a monogram is drawn instead`);
  return { logo, warnings, accent: paletteBody === null ? null : parsePalette(paletteBody.toString('utf8')) };
}
