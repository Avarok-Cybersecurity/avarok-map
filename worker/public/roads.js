// The roads into the city (what each building replaces) and where every number comes from.
import { compact } from './charts.js';
import { pieces } from './schedule.js';
import { S, $, sum, REG, live, depCount, statusIcon, logo, esc } from './view.js';
import { ageOf, sourceStatus } from './adapt.js';
import { select } from './buildings.js';

// ---------- roads ----------
const KIND = { license: 'Licence', speed: 'Speed', 'api-compat': 'Drop-in API', wasm: 'WebAssembly', no_std: 'no_std', 'pure-rust': 'Pure Rust', 'no-c-toolchain': 'No C toolchain', maintenance: 'Maintained', 'supply-chain': 'Fewer dependencies' };
const byId = Object.fromEntries(S.projects.map((p) => [p.id, p]));
const regOf = (r) => REG[r] ?? { label: 'GitHub', color: '--c-neutral' };
const counted = S.replaces.filter((l) => l.d30 > 0);
const maxLog = counted.length ? Math.log10(Math.max(...counted.map((l) => l.d30))) : 1;
const seen = new Set();
const rows = S.replaces.slice().sort((a, b) => (b.d30 ?? -1) - (a.d30 ?? -1)).map((l) => ({ l, p: byId[l.project] }));
for (const p of live) if (p.dependents?.length && !S.replaces.some((l) => l.project === p.id)) rows.push({ l: null, p });
const depNode = (p, firstRow) => {
  if (p.status === 'pending') return ['empty', '<div class="node none">In development</div>'];
  if (!firstRow) return ['empty', '<div class="node none">Dependents listed above</div>'];
  if (!p.dependents) return ['empty', '<div class="node none">Dependents: not available for npm and PyPI</div>'];
  if (!p.dependents.length) return ['empty', '<div class="node none">No dependents on crates.io yet</div>'];
  return ['', `<div class="node"><div class="t">${p.dependents.length} ${p.dependents.length === 1 ? 'crate depends' : 'crates depend'} on it</div><div class="chips">${p.dependents.map((d) => `<span class="chip">${esc(d.name)}</span>`).join('')}</div></div>`];
};
const deps = (c) => { const n = depCount(c); return n === null ? '' : `<small class="ndeps"><b>${n}</b> ${n === '1' ? 'dependency' : 'dependencies'}</small>`; };
const demand = (l) => (l.d30 > 0
  ? `<div class="demand"><div class="track"><i style="width:${((Math.log10(l.d30) / maxLog) * 100).toFixed(1)}%"></i></div><b>${compact(l.d30)}</b></div>`
  : `<div class="demand"><span class="na-tag">${l.registry === 'github' ? 'No registry counts' : 'No counts yet'}</span></div>`);
const ROADS_HEAD = `<div class="road head"><span>Replaced package · downloads in the last 30 days (bar on a log scale)</span><span style="text-align:center">Why switch</span><span>Building</span><span></span><span>Depended on by</span></div>`;
function roadRow({ l, p }) {
  const pending = p.status === 'pending', firstRow = !seen.has(p.id); seen.add(p.id);
  const [laneCls, dep] = depNode(p, firstRow);
  const old = l ? `<div class="node old"><div class="t"><a href="${esc(l.url)}">${esc(l.name)}</a> <span class="chip"><i style="background:var(${regOf(l.registry).color})"></i>${regOf(l.registry).label}</span></div>
      <small>${esc(l.license)} · compared at ${esc(l.ref)}</small>${deps(l.dependencies)}${demand(l)}</div>` : '<div class="node none">Replaces nothing listed</div>';
  const lane = l ? `<div class="lane ${pending ? 'planned' : ''}">${pending ? '<span class="lic">Road under construction</span>' : `<span class="lic">to MIT OR Apache-2.0</span><div class="why">${l.reasons.filter((r) => r.kind !== 'license').map((r) => `<span class="chip" title="${esc(r.text)}">${KIND[r.kind] || esc(r.kind)}</span>`).join('')}</div>`}</div>` : '<div class="lane empty"></div>';
  const node = `<div class="node"><div class="t">${logo(p)}${pending ? esc(p.name) : `<a href="#project" data-go="${p.id}">${esc(p.name)}</a>`} ${statusIcon(p.status)}</div>${pending ? '<small>In development</small>' : `<small>${esc(l?.bench || p.headline || '')}</small>${deps(p.dependencies?.ours)}`}</div>`;
  return `<div class="road">${old}${lane}${node}<div class="lane ${laneCls}"></div>${dep}</div>`;
}
export const roadsSteps = [
  () => {
    $('roadmap').innerHTML = ROADS_HEAD;
    $('roadmap').style.setProperty('--rows', rows.length);
  },
  ...pieces(rows, 8).map((part) => () => $('roadmap').insertAdjacentHTML('beforeend', part.map(roadRow).join(''))),
  () => { $('roadnote').textContent = ROADNOTE; },
];
$('roadmap').addEventListener('click', (e) => { const a = e.target.closest('[data-go]'); if (a) select(a.dataset.go, false); });
const ROADNOTE = `${S.replaces.length} roads from ${new Set(S.replaces.map((l) => l.name)).size} packages. Together those packages were downloaded ${compact(sum(counted.map((l) => l.d30)))} times in the last 30 complete days, as counted by crates.io, npm and pypistats.org.`;

// ---------- sources ----------
// [source label in the API, task kind prefix, name, endpoint, what it gives,
// what it does not, how its status sentence names things]
const SRC = [
  ['crates.io', 'crates-daily', 'crates.io downloads', '/api/v1/crates/{name}/downloads', 'Daily downloads for the last 90 days, and an all-time total', 'Days older than 90 are not served. The collector keeps them from its first run.', { what: 'Downloads', noun: 'crates', limiter: 'crates.io' }],
  ['crates.io', 'crates-dependents', 'crates.io dependents', '/api/v1/crates/{name}/reverse_dependencies', 'The crates that depend on it today', 'No history. Shown as a lower bound until collections build one up.', { what: 'Dependents', noun: 'crates', limiter: 'crates.io' }],
  ['npm', 'npm-range', 'npm downloads', 'api.npmjs.org/downloads/range/{period}/{name}', 'Daily downloads, about a day late', 'A package published today has no counts until its first full day.', { what: 'Downloads', noun: 'packages', limiter: 'npm' }],
  [null, null, 'npm dependents', null, '<span class="na-tag">Not available</span>', esc(S.not_available.npm_dependents) + '.'],
  ['pypistats.org', 'pypi-overall', 'PyPI downloads', 'pypistats.org/api/packages/{name}/overall', 'Daily downloads for 180 days, without mirrors', 'New packages have no data for their first days.', { what: 'Downloads', noun: 'packages', limiter: 'pypistats.org' }],
  [null, null, 'PyPI dependents', null, '<span class="na-tag">Not available</span>', esc(S.not_available.pypi_dependents) + '.'],
  ['Docker Hub', 'docker-pulls', 'Docker Hub pulls', 'hub.docker.com/v2/repositories/{owner}/{name}', 'A running pull total', 'No daily series. Daily pulls are the difference between collections on successive days.', { what: 'Pulls', noun: 'images', limiter: 'Docker Hub' }],
  ['GitHub API', 'github-repo', 'GitHub stars', 'api.github.com/repos/{owner}/{repo}', 'The star count of each repository', 'One count a day from the first collection. GitHub gives the date of each star only to a signed-in request.', { what: 'Stars', noun: 'repositories', limiter: 'GitHub' }],
  ['GitHub API', 'github-releases', 'GitHub releases', 'api.github.com/repos/{owner}/{repo}/releases', 'Tag and date of each release', 'The latest 100 per repository.', { what: 'Releases', noun: 'repositories', limiter: 'GitHub' }],
];
const now = Date.now();
const bySource = Object.fromEntries(S.sources.map((s) => [s.source, s]));
// Breaks an endpoint only after a slash.
const endpointHtml = (e) => (e === null ? '' : `<code class="ep">${esc(e).replaceAll('/', '/<wbr>')}</code>`);
export const drawSources = () => { $('srcs').innerHTML = `<thead><tr><th scope="col">Source</th><th scope="col">What it gives</th><th scope="col">Gap</th><th scope="col">Age</th></tr></thead><tbody>${SRC.map(([label, kind, name, endpoint, gives, gap, names]) => {
  const status = label ? sourceStatus(bySource[label]?.kinds?.[kind], names, now) : '';
  const last = label ? bySource[label]?.last_ok : null;
  return `<tr><td><span class="src-name">${name}</span>${endpointHtml(endpoint)}</td><td data-l="Gives">${gives}</td><td data-l="Gap">${gap}${status ? ` <span class="src-status">${esc(status)}</span>` : ''}</td><td data-l="Age" class="num">${last ? ageOf(last, now) : label ? '—' : ''}</td></tr>`;
}).join('')}</tbody>`; };
