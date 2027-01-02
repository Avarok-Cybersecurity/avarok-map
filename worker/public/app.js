// city.avarok.net: the summary, city totals and trends. The buildings and the
// roads are drawn by their own modules; every number comes from /api/city.
import { compact, lineChart, columnChart, sparkline, table } from './charts.js';
import {
  S, $, sum, DAYS, N, LAST, REG, STATUS, statusIcon, window7, window30, live, packages, regDaily, regTotal, regCount,
  cityDaily, cityTotal, allStars, starsTotal, starHistory, dependents, pct, delta, takenLabel, age, counted, src, esc, full, dayLabel, dateLabel,
} from './view.js';
import { stepper } from './schedule.js';
import { drawSkyline, projectsSteps, drawFirstProject } from './buildings.js';
import { roadsSteps, drawSources } from './roads.js';

// ---------- header ----------
$('fresh-text').innerHTML = `Updated <span class="long">${age()}</span>`;
$('fresh-text').parentElement.title = `Data rebuilt ${takenLabel}`;
$('status-legend').innerHTML = ['active', 'launched', 'pending'].map((s) => `<span class="pill">${statusIcon(s)}${STATUS[s]} <b class="num">${S.totals[s]}</b></span>`).join('');
const drawFooter = () => { $('foot-left').textContent = `Project list as of ${dateLabel(S.portfolio_as_of)}. Data rebuilt ${takenLabel}.`; };
$('theme').addEventListener('click', () => {
  const root = document.documentElement;
  const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  root.dataset.theme = dark ? 'light' : 'dark';
});

// ---------- summary tiles ----------
const c30 = window30(cityDaily), p30 = window30(cityDaily, LAST - 30), c7 = window7(cityDaily), p7 = window7(cityDaily, LAST - 7);
const cutoff30 = DAYS[LAST - 29];
const stars30 = allStars.filter((d) => d >= cutoff30).length;
const daily = Object.keys(REG).filter((r) => regDaily[r]);
const noCounts = Object.keys(REG).filter((r) => regCount[r] && regTotal[r] == null).map((r) => REG[r].label);
function drawKpis() {
  $('kpis').innerHTML = `
    <div class="glass kpi hero"><span class="label">Downloads and pulls, all time</span><span class="value">${compact(cityTotal)}</span>
      <span class="sub">${full(cityTotal)} across ${packages.length} packages in ${Object.keys(REG).filter((r) => regCount[r]).length} registries</span>
      <span class="src">${src(counted(Object.keys(REG)))}.${noCounts.length ? ` ${noCounts.join(', ')}: no counts yet.` : ''}</span></div>
    <div class="glass kpi"><span class="label">Last 30 days</span><span class="value">${compact(c30)}</span>
      <span class="sub">${delta(c30, p30)} on the 30 days before</span>${sparkline(cityDaily.slice(LAST - 29, LAST + 1), '--c-crates', 150, 34, 'Daily downloads, last 30 days')}
      <span class="src">${src(daily.map((r) => REG[r].label).join(', ') || 'none yet')}</span></div>
    <div class="glass kpi"><span class="label">Last 7 days</span><span class="value">${compact(c7)}</span>
      <span class="sub">${delta(c7, p7)} on the 7 days before</span>${sparkline(cityDaily.slice(LAST - 6, LAST + 1), '--c-crates', 150, 34, 'Daily downloads, last 7 days')}
      <span class="src">${src(daily.map((r) => REG[r].label).join(', ') || 'none yet')}</span></div>
    <div class="glass kpi"><span class="label">GitHub stars</span><span class="value">${starsTotal == null ? '—' : full(starsTotal)}</span>
      <span class="sub">${starHistory ? `<span class="delta up"><svg aria-hidden="true"><use href="#i-up"/></svg>+${stars30}</span> in 30 days, ` : ''}${live.filter((p) => p.stars != null).length} repositories</span>
      <span class="src">${src('GitHub')}</span></div>
    <div class="glass kpi"><span class="label">Crates that depend on the city</span><span class="value">${dependents.length}</span>
      <span class="sub">on ${new Set(dependents.map((d) => d.project.id)).size} buildings</span>
      <span class="src">${src('crates.io')}. npm and PyPI: not available.</span></div>`;
}

// ---------- city totals ----------
const state = { cum: true, range: 90 };
function drawTotals() {
  const from = N - state.range, dates = DAYS.slice(from);
  const series = daily.map((r) => {
    let vals = regDaily[r];
    if (state.cum) { let run = regTotal[r] - sum(regDaily[r]); vals = regDaily[r].map((v) => (run += v)); }
    return { name: REG[r].label, color: REG[r].color, values: vals.slice(from) };
  });
  const uncharted = Object.keys(REG).filter((r) => regCount[r] && !regDaily[r]);
  $('totals-sub').textContent = state.cum
    ? `Running total of downloads from registries with a daily series.${regTotal.docker != null && !regDaily.docker ? ` The Docker Hub pull total (${full(regTotal.docker)}) has no daily history yet, so it is left out of this chart.` : ''}`
    : `Downloads per day, stacked by registry. Complete days up to ${dayLabel(DAYS[LAST])}.`;
  $('totals-legend').innerHTML = Object.keys(REG).filter((r) => regCount[r]).map((r) => `<span><i class="sw" style="background:var(${REG[r].color})"></i>${REG[r].label}${uncharted.includes(r) ? ` <em>${r === 'docker' && regTotal.docker != null ? '(total only, not charted)' : '(no counts yet)'}</em>` : ''}</span>`).join('');
  lineChart($('totals-chart'), { dates, series, stacked: true, height: 390, endLabels: true, label: `${state.cum ? 'Cumulative' : 'Daily'} downloads by registry, last ${state.range} days` });
  $('totals-table').innerHTML = table(['Date', ...series.map((s) => s.name), 'Total'], dates.map((d, i) => [dateLabel(d), ...series.map((s) => full(s.values[i])), full(sum(series.map((s) => s.values[i])))]).reverse());
}
for (const [id, fn] of [['m-cum', () => (state.cum = true)], ['m-day', () => (state.cum = false)], ['r-30', () => (state.range = 30)], ['r-90', () => (state.range = 90)]]) {
  $(id).addEventListener('click', () => {
    fn();
    $('m-cum').setAttribute('aria-pressed', state.cum); $('m-day').setAttribute('aria-pressed', !state.cum);
    $('r-30').setAttribute('aria-pressed', state.range === 30); $('r-90').setAttribute('aria-pressed', state.range === 90);
    drawTotals();
  });
}

// registry breakdown
function drawRegistries() {
  const regOrder = Object.keys(REG).filter((r) => regTotal[r] != null).sort((a, b) => regTotal[b] - regTotal[a]);
  $('regbar').innerHTML = regOrder.map((r) => {
    const share = cityTotal ? regTotal[r] / cityTotal : 0;
    return `<div style="flex:${Math.max(share, 0.004)};background:var(${REG[r].color})" title="${REG[r].label}: ${full(regTotal[r])} (${(share * 100).toFixed(1)}%)">${share > 0.12 ? (share * 100).toFixed(0) + '%' : ''}</div>`;
  }).join('');
  $('regbar').setAttribute('aria-label', 'Share of all-time downloads and pulls: ' + regOrder.map((r) => `${REG[r].label} ${cityTotal ? ((regTotal[r] / cityTotal) * 100).toFixed(1) : 0}%`).join(', '));
  const regNote = {
    'crates.io': () => 'Daily series and an all-time total for each crate.',
    npm: () => 'Daily series; counts arrive about a day late.',
    pypi: () => (regDaily.pypi ? 'Daily series from pypistats.org, without mirrors.' : 'pypistats.org has no data for these packages yet.'),
    docker: () => (regDaily.docker ? 'Daily pulls are the difference between collections on successive days.' : 'A running pull total only. Daily pulls appear once collections on two days are complete.'),
  };
  $('regs').innerHTML = Object.keys(REG).filter((r) => regCount[r]).map((r) => `
    <div class="reg"><div><div class="name"><i class="sw" style="background:var(${REG[r].color})"></i>${REG[r].label} <span class="badge">${regCount[r]} ${regCount[r] === 1 ? 'package' : 'packages'}</span></div>
      <div class="big">${regTotal[r] == null ? '<span class="na-tag">No counts yet</span>' : full(regTotal[r])}</div></div>
      ${regDaily[r] ? sparkline(regDaily[r], REG[r].color, 120, 40, `${REG[r].label} daily downloads, 90 days`) : `<div class="na">${r === 'docker' ? 'No daily series yet' : 'No series yet'}</div>`}
      <div class="meta">${regNote[r]()} Collected ${age()}.</div></div>`).join('');
}

// ---------- trends ----------
function drawTrends() {
  $('trends-sub').innerHTML = `Complete days up to ${dayLabel(DAYS[LAST])}. 7 days: <b class="num">${full(c7)}</b> ${delta(c7, p7)} &nbsp; 30 days: <b class="num">${full(c30)}</b> ${delta(c30, p30)}`;
  const weeks = Array.from({ length: 12 }, (_, k) => { const end = LAST - 7 * (11 - k); return { end, value: window7(cityDaily, end) }; });
  const bars = weeks.map((w, k) => ({ label: dayLabel(DAYS[w.end]), sub: `Week ending ${dateLabel(DAYS[w.end])}`, value: w.value, change: k ? pct(w.value, weeks[k - 1].value) : null }));
  columnChart($('wow-chart'), { bars, emphasis: 11, height: 380, label: 'City downloads per week, last 12 complete weeks' });
  $('wow-table').innerHTML = table(['Week ending', 'Downloads', 'Change'], bars.map((b) => [b.sub.replace('Week ending ', ''), full(b.value), b.change == null ? '' : `${b.change >= 0 ? '+' : ''}${b.change.toFixed(1)}%`]).reverse());

  const movers = live.filter((p) => p.daily).map((p) => ({ p, cur: window7(p.daily), prev: window7(p.daily, LAST - 7) })).filter((m) => m.cur || m.prev).sort((a, b) => Math.abs(b.cur - b.prev) - Math.abs(a.cur - a.prev)).slice(0, 7);
  $('movers').innerHTML = `<thead><tr><th scope="col">Project</th><th scope="col" class="r">7 days</th><th scope="col" class="r">Before</th><th scope="col" class="r">Change</th></tr></thead><tbody>${movers.map((m) => {
    const d = m.cur - m.prev, isNew = m.prev === 0;
    return `<tr><td>${esc(m.p.name)}</td><td class="r">${full(m.cur)}</td><td class="r">${full(m.prev)}</td><td class="r">${isNew ? '<span class="badge">new</span>' : `<span class="delta ${d > 0 ? 'up' : d < 0 ? 'down' : 'flat'}">${d ? `<svg aria-hidden="true"><use href="#i-${d > 0 ? 'up' : 'down'}"/></svg>` : ''}${d > 0 ? '+' : ''}${full(d)} <small>${pct(m.cur, m.prev).toFixed(0)}%</small></span>`}</td></tr>`;
  }).join('') || '<tr><td colspan="4">No downloads in the last two weeks.</td></tr>'}</tbody>`;

  const d30 = cityDaily.slice(LAST - 29, LAST + 1), sorted = d30.slice().sort((a, b) => a - b);
  const peakI = cityDaily.indexOf(Math.max(...cityDaily));
  const top = live.filter((p) => p.daily).map((p) => ({ p, v: window30(p.daily) })).sort((a, b) => b.v - a.v)[0];
  const recentReleases = live.flatMap((p) => p.marks.filter((r) => r.date >= cutoff30)).length;
  const newPk = packages.filter((k) => (k.versions || []).length && k.versions.map((v) => v.date).sort()[0] >= DAYS[LAST - 6]).length;
  $('summary').innerHTML = [
    ['Projects', `${S.totals.projects}<small>${S.totals.active} active, ${S.totals.launched} launched, ${S.totals.pending} in development</small>`],
    ['Packages', `${packages.length}<small>${Object.keys(REG).filter((r) => regCount[r]).map((r) => `${regCount[r]} ${REG[r].label}`).join(', ')}</small>`],
    ['Mean per day, 30 days', full(sum(d30) / 30)],
    ['Median per day, 30 days', full((sorted[14] + sorted[15]) / 2)],
    ['Busiest day, 90 days', `${full(cityDaily[peakI])}<small>${dateLabel(DAYS[peakI])}</small>`],
    ['Largest building, 30 days', top && c30 ? `${esc(top.p.name)}<small>${((top.v / c30) * 100).toFixed(1)}% of downloads</small>` : 'n/a'],
    ['Release days, last 30 days', String(recentReleases)],
    ['Packages first published in the last 7 days', String(newPk)],
  ].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
}

// ---------- drawing ----------
// A section is laid out in the step that completes it, in page order, so drawing
// it moves nothing already shown. A chart needs its section laid out to know its
// width, so a section with charts is laid out and drawn in one step.
const show = (id, draw = () => {}) => () => { $(id).classList.add('drawn'); draw(); };
const page = stepper(() => new Promise((done) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); done(); };
  port2.postMessage(null);
}));
page.add(
  drawKpis, show('kpis'),
  drawRegistries, show('totals', drawTotals),
  show('trends', drawTrends),
  drawSkyline, show('skyline'),
  ...projectsSteps, show('projects'),
  show('project', drawFirstProject),
  ...roadsSteps, show('roads'),
  drawSources, show('sources'),
  drawFooter, show('footer'),
);
// What a click or a key does may be further down the page, and a print needs all of it.
for (const event of ['click', 'keydown', 'beforeprint']) addEventListener(event, () => page.flush(), true);
document.documentElement.classList.add('ready');
await page.run();
if (location.hash && scrollY === 0) document.getElementById(location.hash.slice(1))?.scrollIntoView();
