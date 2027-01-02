// The skyline, the table of every building, and one building in detail.
import { compact, lineChart, sparkline, table } from './charts.js';
import { pieces } from './schedule.js';
import { S, $, DAYS, LAST, END, REG, STATUS, statusIcon, window7, window30, live, delta, depCount, logo, starsOf, esc, full, dayLabel, dateLabel } from './view.js';

const byDownloads = live.filter((p) => p.daily).sort((a, b) => window30(b.daily) - window30(a.daily));
let selected = (byDownloads[0] || live[0])?.id ?? null;

// ---------- skyline ----------
// The lit windows of a building, as one shape: a tall building costs no more to lay out than a low one.
const windows = (x, top, ground) => {
  let d = '';
  for (let y = top + 6; y + 4 < ground - 3; y += 9) for (let k = 0; k < 3; k++) d += `M${x + 5 + k * 8},${y}h3a1,1 0 0 1 1,1v2a1,1 0 0 1 -1,1h-3a1,1 0 0 1 -1,-1v-2a1,1 0 0 1 1,-1z`;
  return `<path class="win" d="${d}"/>`;
};
export function drawSkyline() {
  const bw = 30, gap = 12, dgap = 34, left = 54, scale = (v) => 12 + 34 * Math.log10(v + 1);
  const need = (p) => { const has = p.status !== 'pending' && p.total != null; const tail = !has && p.status !== 'pending' && p.stars ? ` · ${full(p.stars)} stars` : ''; return (has ? scale(p.total) + 22 : 20) + (p.name.length + tail.length) * 6.9; };
  const ground = Math.ceil(Math.max(...S.projects.map(need))) + 14;
  let x = left, g = '';
  const items = [];
  for (const c of S.categories) {
    const ps = S.projects.filter((p) => p.cat === c.id), x0 = x;
    if (!ps.length) continue;
    for (const p of ps) { items.push({ p, x }); x += bw + gap; }
    g += `<text class="district" x="${(x0 + x - gap) / 2}" y="${ground + 44}" text-anchor="middle">${esc(c.title.replace(/^[^:]*: /, ''))}</text><line class="ground" x1="${x0 - 6}" x2="${x - gap + 6}" y1="${ground + 28}" y2="${ground + 28}" opacity=".5"/>`;
    x += dgap - gap;
  }
  const W = x - dgap + gap + 16;
  for (const t of [10, 1000, 100000]) g = `<line class="tick" x1="${left - 8}" x2="${W}" y1="${ground - scale(t)}" y2="${ground - scale(t)}"/><text x="${left - 12}" y="${ground - scale(t) + 4}" text-anchor="end">${compact(t)}</text>` + g;
  g += `<line class="ground" x1="${left - 8}" x2="${W}" y1="${ground}" y2="${ground}"/>`;
  for (const { p, x: bx } of items) {
    const pending = p.status === 'pending', has = !pending && p.total != null;
    const h = has ? scale(p.total) : 12, top = ground - h;
    let body = `<rect class="body" x="${bx}" y="${top}" width="${bw}" height="${h}" rx="3"/>`;
    if (has) body += windows(bx, top, ground);
    const tail = pending || has ? '' : p.stars ? ` · ${full(p.stars)} stars` : '';
    const label = `${p.name}: ${STATUS[p.status]}${has ? `, ${full(p.total)} downloads and pulls` : pending ? '' : ', no download counts'}${p.stars ? `, ${full(p.stars)} stars` : ''}`;
    g += `<g class="b ${pending ? 'lot' : has ? '' : 'plaza'}" ${pending ? '' : `tabindex="0" role="button" aria-pressed="${p.id === selected}" data-id="${p.id}"`} aria-label="${esc(label)}"><title>${esc(label)}</title>${body}
      ${has ? `<text class="bval" x="${bx + bw / 2}" y="${top - 6}" text-anchor="middle">${compact(p.total)}</text>` : ''}
      <text class="bname" transform="translate(${bx + bw / 2 + 4},${top - (has ? 22 : 8)}) rotate(-90)">${esc(p.name)}<tspan style="font-weight:400;fill:var(--ink-2)">${tail}</tspan></text>
      <use href="#i-${p.status}" class="st-${p.status}" x="${bx + bw / 2 - 8}" y="${ground + 6}" width="16" height="16"/></g>`;
  }
  const sky = $('sky');
  sky.setAttribute('viewBox', `0 0 ${W} ${ground + 52}`);
  sky.innerHTML = g;
  sky.parentElement.style.setProperty('--sky-ratio', (ground + 52) / W);
}
$('sky').addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) select(b.dataset.id, true); });
$('sky').addEventListener('keydown', (e) => { const b = e.target.closest('[data-id]'); if (b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); select(b.dataset.id, true); } });

// ---------- projects table ----------
const NA = '<span class="dim">n/a</span>';
const relDate = (iso) => (iso.slice(0, 4) === END.slice(0, 4) ? dayLabel(iso) : dateLabel(iso));
const ownDeps = (p) => depCount(p.dependencies?.ours) ?? '<abbr class="dim" title="Not counted: no package on crates.io, npm or PyPI">n/a</abbr>';
// What it replaces, with the same count; nothing where it replaces nothing.
const replacedDeps = (p) => S.replaces.filter((l) => l.project === p.id).map((l) => `<span class="old"><b>${depCount(l.dependencies) ?? '<abbr class="dim" title="Not counted">n/a</abbr>'}</b> ${esc(l.name)}</span>`).join('');
const PROJECT_HEAD = `<thead><tr><th scope="col">Project</th><th scope="col">Packages</th><th scope="col" class="r">Dependencies</th><th scope="col">In what it replaces</th><th scope="col">90 days</th><th scope="col" class="r">30 days</th><th scope="col" class="r c-d7">7-day change</th><th scope="col" class="r">All time</th><th scope="col" class="r c-stars">Stars</th><th scope="col" class="r c-deps">Dependents</th><th scope="col" class="c-rel">Latest release</th></tr></thead><tbody></tbody>`;
const categoryRow = (c) => `<tr class="cat"><td colspan="11">${esc(c.title)}<small>${esc(c.subtitle)}</small></td></tr>`;
function projectRow(p) {
  if (p.status === 'pending') return `<tr class="pend"><td class="c-name"><div class="pname">${logo(p)}<span>${esc(p.name)}</span>${statusIcon(p.status)}</div></td><td colspan="10" class="c-pk">In development. No public statistics.</td></tr>`;
  const m30 = p.daily ? window30(p.daily) : null, cur = p.daily ? window7(p.daily) : 0, prev = p.daily ? window7(p.daily, LAST - 7) : 0;
  const deps = p.dependents ? p.dependents.length : null, rel = p.marks[p.marks.length - 1];
  const color = REG[(p.packages.find((k) => k.daily) || {}).reg]?.color || '--c-neutral';
  const chips = p.packages.length ? p.packages.map((k) => `<span class="chip"><i style="background:var(${REG[k.reg].color})"></i>${REG[k.reg].label}</span>`).join('') : '<span class="chip">GitHub only</span>';
  const change = !p.daily ? NA : prev === 0 ? (cur ? '<span class="badge">new</span>' : '0') : delta(cur, prev);
  const depCell = deps == null ? '<abbr class="dim" title="Not available: npm and PyPI publish no dependents API, and this project has no crate">n/a</abbr>' : full(deps);
  return `<tr data-id="${p.id}" aria-selected="${p.id === selected}"><td class="c-name"><div class="pname">${logo(p)}<button type="button">${esc(p.name)}</button>${statusIcon(p.status)}</div></td>
    <td class="c-pk"><div class="chips">${chips}</div></td>
    <td class="r c-own">${ownDeps(p)}</td><td class="c-old">${replacedDeps(p)}</td>
    <td class="c-spark">${p.daily ? sparkline(p.daily, color, 110, 30, `${p.name} daily downloads, 90 days`) : '<span class="badge">no daily series</span>'}</td>
    <td class="r c-d30">${m30 == null ? NA : full(m30)}</td><td class="r c-d7">${change}</td><td class="r c-all">${p.total == null ? NA : full(p.total)}</td>
    <td class="r c-stars">${starsOf(p)}</td><td class="r c-deps">${depCell}</td><td class="c-rel">${rel ? `${esc(rel.tag)} <span style="color:var(--ink-3)">${relDate(rel.date)}</span>` : 'none'}</td>
    <td class="c-stats">${p.dependencies ? `<span class="c-cmp">${esc(p.dependencies.summary)}</span>` : ''}<span>${p.total == null ? 'No download counts' : `${compact(p.total)} all time`}</span><span>${starsOf(p)} ${p.stars === 1 ? 'star' : 'stars'}</span>${deps ? `<span>${deps} ${deps === 1 ? 'dependent' : 'dependents'}</span>` : ''}${rel ? `<span>${esc(rel.tag)}, ${relDate(rel.date)}</span>` : ''}</td></tr>`;
}
const projectRows = S.categories.flatMap((c) => {
  const ps = S.projects.filter((q) => q.cat === c.id);
  return ps.length ? [() => categoryRow(c), ...ps.map((p) => () => projectRow(p))] : [];
});
export const projectsSteps = [
  () => {
    $('ptable').innerHTML = PROJECT_HEAD;
    $('ptable').parentElement.style.setProperty('--rows', projectRows.length);
  },
  ...pieces(projectRows, 8).map((rows) => () => $('ptable').tBodies[0].insertAdjacentHTML('beforeend', rows.map((r) => r()).join(''))),
];
$('ptable').addEventListener('click', (e) => { const r = e.target.closest('tr[data-id]'); if (r) select(r.dataset.id, true); });

// ---------- one project ----------
const dateRange = (from, to) => { const out = []; for (let d = new Date(from + 'T00:00:00Z'), e = new Date(to + 'T00:00:00Z'); d <= e; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10)); return out; };
const marksOn = (p, dates) => p.marks.map((r) => ({ i: dates.indexOf(r.date), label: r.tag })).filter((m) => m.i >= 0);
$('project-select').innerHTML = S.categories.map((c) => `<optgroup label="${esc(c.title)}">${live.filter((p) => p.cat === c.id).map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</optgroup>`).join('');
$('project-select').addEventListener('change', (e) => select(e.target.value, false));

// How one count is made up; what is not known is said, never shown as zero.
const makeUp = (c) => (c.total === null ? 'not a registry package, so not counted'
  : c.compiled_in === null ? `${c.installed} installed${c.total > c.installed ? `, ${c.total - c.installed} more named as built in` : ''}; the full list of what is built in is not published`
  : c.compiled_in ? `${c.installed} installed, ${c.compiled_in} built into the package` : '');
function dependencyPanel(d) {
  if (!d) return '';
  const row = (c) => `<dt>${esc(c.name)} ${esc(c.version)}</dt><dd class="n">${depCount(c) ?? '—'}</dd><dd>${makeUp(c)}</dd>`;
  return `<div class="panel" style="grid-column:span 12"><h4>Dependencies</h4><p>Every other package that reaches the user's machine: all levels, run-time and build-time, default features. Counted the same way for each, ${esc(d.platform)}, ${dateLabel(d.measured_at)}.</p><dl class="counts">${[d.ours, d.target, ...d.other_targets].filter(Boolean).map(row).join('')}</dl></div>`;
}

function drawProject() {
  const p = live.find((q) => q.id === selected);
  const m30 = p.daily ? window30(p.daily) : null, peak = p.daily ? Math.max(...p.daily) : null;
  const first = p.packages.flatMap((k) => (k.versions || []).map((v) => v.date)).sort()[0];
  const links = [p.site && `<a href="${esc(p.site)}">${esc(p.site.replace(/^https?:\/\/|\/$/g, ''))}</a>`, p.repo && `<a href="${esc(p.repo)}">GitHub</a>`, ...p.packages.filter((k) => k.url).map((k) => `<a href="${esc(k.url)}">${REG[k.reg].label}${k.version ? ` ${esc(k.version)}` : ''}</a>`)].filter(Boolean).join('');
  const gaps = p.packages.filter((k) => k.gap).map((k) => `${REG[k.reg].label}: ${k.gap}.`);
  $('pdetail').innerHTML = `
    <div class="phead"><div class="who">${logo(p)}<div><h3>${esc(p.name)} ${statusIcon(p.status)} <span class="badge">${STATUS[p.status]}</span></h3><p>${esc(p.headline || '')}</p></div></div><div class="plinks">${links}</div></div>
    <div class="mini">
      <div><b>${p.total == null ? 'n/a' : compact(p.total)}</b><span>downloads, all time</span></div>
      <div><b>${m30 == null ? 'n/a' : compact(m30)}</b><span>last 30 days</span></div>
      <div><b>${peak == null ? 'n/a' : compact(peak)}</b><span>busiest day, 90 days</span></div>
      <div><b>${starsOf(p)}</b><span>GitHub stars</span></div>
      <div><b>${p.dependents ? p.dependents.length : 'n/a'}</b><span>dependents on crates.io</span></div>
      <div><b>${p.marks.length}${p.marks.length >= 100 ? '+' : ''}</b><span>release days${first ? `, first package ${dayLabel(first)} ${first.slice(0, 4)}` : ''}</span></div>
    </div>
    <div class="pcharts">
      ${dependencyPanel(p.dependencies)}
      <div class="panel" style="grid-column:span 12"><h4>Downloads per day</h4><p>Last 90 complete days, by registry. Diamonds mark releases. ${esc(gaps.join(' '))}</p><div class="legend" id="pd-legend"></div><div class="chart" id="pd-chart"></div><details class="table"><summary>Show as a table</summary><div class="tablewrap" id="pd-table"></div></details></div>
      <div class="panel" style="grid-column:span 6"><h4>GitHub stars</h4><p>Running total since the first star. Diamonds mark releases.</p><div class="chart" id="ps-chart"></div><details class="table"><summary>Show as a table</summary><div class="tablewrap" id="ps-table"></div></details></div>
      <div class="panel" style="grid-column:span 6"><h4>Crates that depend on it</h4><p id="pr-note"></p><div class="chart" id="pr-chart"></div><ul class="deps" id="pr-list"></ul></div>
    </div>`;
  const ks = p.packages.filter((k) => k.daily);
  if (ks.length) {
    const series = ks.map((k) => ({ name: `${REG[k.reg].label} · ${k.name}`, color: REG[k.reg].color, values: k.daily }));
    if (series.length > 1) $('pd-legend').innerHTML = series.map((s) => `<span><i class="sw" style="background:var(${s.color})"></i>${esc(s.name)}</span>`).join('');
    lineChart($('pd-chart'), { dates: DAYS, series, height: 260, markers: marksOn(p, DAYS), endLabels: true, label: `${p.name} downloads per day, last 90 days` });
    $('pd-table').innerHTML = table(['Date', ...series.map((s) => s.name)], DAYS.map((d, i) => [dateLabel(d), ...series.map((s) => full(s.values[i]))]).reverse());
  } else {
    $('pd-chart').innerHTML = `<div class="empty">${p.packages.length ? esc(gaps.join(' ') || 'No download counts yet.') : 'This project is distributed from GitHub and has no registry package, so there are no download counts.'}</div>`;
    $('pd-chart').nextElementSibling.hidden = true;
  }
  if (p.starred.length) {
    const dates = dateRange(p.starred[0], END), counts = {};
    p.starred.forEach((d) => (counts[d] = (counts[d] || 0) + 1));
    let run = 0; const values = dates.map((d) => (run += counts[d] || 0));
    lineChart($('ps-chart'), { dates, series: [{ name: 'Stars', color: '--c-stars', values }], height: 220, step: true, longRange: dates.length > 200, markers: marksOn(p, dates), endLabels: true, label: `${p.name} GitHub stars over time` });
    $('ps-table').innerHTML = table(['Date', 'Stars'], dates.map((d, i) => [d, values[i]]).filter(([d]) => counts[d]).map(([d, v]) => [dateLabel(d), full(v)]).reverse());
  } else {
    $('ps-chart').innerHTML = `<div class="empty">${p.stars ? `${full(p.stars)} stars. The history by day is not collected yet.` : 'No stars yet.'}</div>`; $('ps-chart').nextElementSibling.hidden = true;
  }
  const crate = p.packages.find((k) => k.reg === 'crates.io');
  if (!crate) {
    $('pr-note').textContent = '';
    $('pr-chart').innerHTML = `<div class="empty"><span><b class="na-tag">Not available.</b><br>${p.packages.length ? 'npm and PyPI publish no dependents API, and this project has no crate.' : 'This project has no registry package.'}</span></div>`;
  } else if (!p.dependents || !p.dependents.length) {
    $('pr-note').textContent = 'From crates.io reverse dependencies.';
    $('pr-chart').innerHTML = `<div class="empty">${p.dependents ? 'No crate on crates.io depends on it yet.' : 'Not collected yet.'}</div>`;
  } else {
    const start = [crate.created || p.dependents[0].date, p.dependents[0].date].sort()[0], dates = dateRange(start, END);
    const values = dates.map((d) => p.dependents.filter((x) => x.date <= d).length);
    $('pr-note').textContent = 'A lower bound: each dependent is counted from the date of its latest release. Exact history builds up from each collection.';
    lineChart($('pr-chart'), { dates, series: [{ name: 'Dependents (at least)', color: '--c-crates', values }], height: 180, step: true, endLabels: true, label: `${p.name} dependents on crates.io over time, lower bound` });
    $('pr-list').innerHTML = p.dependents.map((d) => `<li class="chip"><a href="https://crates.io/crates/${encodeURIComponent(d.name)}" style="color:inherit">${esc(d.name)}</a> ${esc(d.version)}</li>`).join('');
  }
}
export function select(id, scroll) {
  selected = id;
  $('project-select').value = id;
  document.querySelectorAll('#sky [data-id]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.id === id));
  document.querySelectorAll('#ptable tr[data-id]').forEach((r) => r.setAttribute('aria-selected', r.dataset.id === id));
  drawProject();
  if (scroll) $('project').scrollIntoView({ block: 'start' });
}
export const drawFirstProject = () => { if (selected !== null) select(selected, false); };
