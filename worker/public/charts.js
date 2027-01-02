// Hand-drawn SVG charts: a line/area chart with a crosshair, a column chart and a sparkline.
// Colours are CSS custom properties, so a theme change needs no redraw.

export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const full = (n) => Math.round(n).toLocaleString('en-US');
export function compact(n) {
  if (n == null) return 'n/a';
  const a = Math.abs(n);
  const f = (v, big, unit) => v.toFixed(big ? 0 : 1).replace(/\.0$/, '') + unit;
  if (a >= 1e9) return f(n / 1e9, a >= 1e10, 'B');
  if (a >= 1e6) return f(n / 1e6, a >= 1e7, 'M');
  if (a >= 1e4) return f(n / 1e3, a >= 1e5, 'K');
  return full(n);
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const dayLabel = (iso) => `${+iso.slice(8, 10)} ${MONTHS[+iso.slice(5, 7) - 1]}`;
export const dateLabel = (iso) => `${dayLabel(iso)} ${iso.slice(0, 4)}`;
export const monthLabel = (iso) => `${MONTHS[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`;

function niceScale(max) {
  if (max <= 0) return { top: 1, ticks: [0, 1] };
  if (max <= 4) { const top = Math.max(1, Math.ceil(max)); return { top, ticks: Array.from({ length: top + 1 }, (_, i) => i) }; }
  const raw = max / 4, pow = 10 ** Math.floor(Math.log10(raw));
  const step = (pow >= 10 ? [1, 2, 2.5, 5, 10] : [1, 2, 5, 10]).map((m) => m * pow).find((s) => s >= raw);
  const top = Math.ceil(max / step) * step, ticks = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(v);
  return { top, ticks };
}
const tickLabel = (v, top) => (top >= 10000 ? compact(v) : full(v));

// Draws at the host's width, and again when that changes. The host must be laid out.
function onResize(host, draw) {
  let w = host.clientWidth;
  draw();
  new ResizeObserver(() => { const n = host.clientWidth; if (n && Math.abs(n - w) > 1) { w = n; draw(); } }).observe(host);
}

/** cfg: { dates, series:[{name,color,values}], stacked, step, height, markers:[{i,label}], longRange, endLabels, label } */
export function lineChart(host, cfg) {
  const draw = () => {
    const W = Math.max(host.clientWidth, 220), H = cfg.height;
    const m = { l: 46, r: cfg.endLabels ? 56 : 14, t: cfg.markers?.length ? 26 : 12, b: 24 };
    const n = cfg.dates.length, pw = W - m.l - m.r, ph = H - m.t - m.b;
    const x = (i) => m.l + (n === 1 ? 0.5 : i / (n - 1)) * pw;
    let acc = new Array(n).fill(0);
    const layers = cfg.series.map((s) => {
      const lo = acc.slice();
      const hi = cfg.stacked ? s.values.map((v, i) => v + lo[i]) : s.values;
      if (cfg.stacked) acc = hi;
      return { ...s, lo: cfg.stacked ? lo : null, hi };
    });
    const { top, ticks } = niceScale(Math.max(...layers.flatMap((l) => l.hi)));
    const y = (v) => m.t + (1 - v / top) * ph;
    const path = (vals) => vals.map((v, i) => (i === 0 ? `M${x(i).toFixed(1)},${y(v).toFixed(1)}` : cfg.step ? `H${x(i).toFixed(1)}V${y(v).toFixed(1)}` : `L${x(i).toFixed(1)},${y(v).toFixed(1)}`)).join('');
    let g = '';
    for (const t of ticks) g += `<line class="${t === 0 ? 'axisline' : 'gridline'}" x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}"/><text x="${m.l - 8}" y="${y(t) + 4}" text-anchor="end">${tickLabel(t, top)}</text>`;
    const xt = W < 520 ? 3 : 5, fmt = cfg.longRange ? monthLabel : dayLabel;
    for (let k = 0; k < xt; k++) {
      const i = Math.round((k / (xt - 1)) * (n - 1));
      g += `<text x="${x(i)}" y="${H - 6}" text-anchor="${k === 0 ? 'start' : k === xt - 1 ? 'end' : 'middle'}">${fmt(cfg.dates[i])}</text>`;
    }
    const dense = (cfg.markers?.length || 0) > 14;
    (cfg.markers || []).forEach((mk, k, all) => {
      const mx = x(mk.i);
      g += `<line class="rel" x1="${mx}" x2="${mx}" y1="${m.t - 8}" y2="${dense ? m.t - 2 : m.t + ph}" opacity="${dense ? 0.9 : 0.5}"/><path d="M${mx},${m.t - 13}l4,4l-4,4l-4,-4z" style="fill:var(--ink-2)"/>`;
      if (k === all.length - 1) g += `<text class="reltag" x="${Math.min(mx + 7, W - 4)}" y="${m.t - 6}" text-anchor="${mx > W - 90 ? 'end' : 'start'}" ${mx > W - 90 ? `dx="-14"` : ''}>${esc(mk.label)}</text>`;
    });
    for (const l of layers) {
      const base = l.lo ? l.lo.map((v, i) => `L${x(n - 1 - i).toFixed(1)},${y(l.lo[n - 1 - i]).toFixed(1)}`).join('') : `L${x(n - 1)},${y(0)}L${x(0)},${y(0)}`;
      g += `<path d="${path(l.hi)}${base}Z" style="fill:var(${l.color})" opacity="${cfg.stacked ? 0.42 : 0.14}"/>`;
    }
    for (const l of layers) {
      g += `<path d="${path(l.hi)}" fill="none" style="stroke:var(${l.color})" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
      g += `<circle class="ring" cx="${x(n - 1)}" cy="${y(l.hi[n - 1])}" r="4" style="fill:var(${l.color})"/>`;
    }
    if (cfg.endLabels) {
      const last = layers[layers.length - 1];
      g += `<text class="endlabel" x="${x(n - 1) + 9}" y="${y(last.hi[n - 1]) + 4}">${compact(last.hi[n - 1])}</text>`;
    }
    g += `<g class="hover" visibility="hidden"><line class="cross" y1="${m.t}" y2="${m.t + ph}"/>${layers.map((l) => `<circle class="ring" r="4.5" style="fill:var(${l.color})"/>`).join('')}</g>`;
    g += `<rect class="hit" x="${m.l}" y="0" width="${pw}" height="${H}" fill="transparent"/>`;
    host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" tabindex="0" aria-label="${esc(cfg.label)}. Use the left and right arrow keys to read values.">${g}</svg><div class="tip" hidden></div>`;
    const svg = host.firstChild, tip = host.lastChild, hov = svg.querySelector('.hover');
    const byIndex = new Map();
    (cfg.markers || []).forEach((mk) => byIndex.set(mk.i, [...(byIndex.get(mk.i) || []), mk.label]));
    let cur = n - 1;
    const show = (i) => {
      cur = Math.max(0, Math.min(n - 1, i));
      hov.setAttribute('visibility', 'visible');
      hov.firstChild.setAttribute('x1', x(cur)); hov.firstChild.setAttribute('x2', x(cur));
      layers.forEach((l, k) => { const c = hov.children[k + 1]; c.setAttribute('cx', x(cur)); c.setAttribute('cy', y(l.hi[cur])); });
      const rows = layers.slice().reverse().map((l) => `<div class="row"><span><i class="sw" style="background:var(${l.color})"></i>${esc(l.name)}</span><span>${full(l.values[cur])}</span></div>`).join('');
      const total = cfg.stacked && layers.length > 1 ? `<div class="row"><span>Total</span><span>${full(layers[layers.length - 1].hi[cur])}</span></div>` : '';
      const rel = byIndex.has(cur) ? `<small>Released: ${esc(byIndex.get(cur).join(', '))}</small>` : '';
      const note = cfg.note?.(cur) ? `<small>${esc(cfg.note(cur))}</small>` : '';
      tip.innerHTML = `<b>${dateLabel(cfg.dates[cur])}</b>${rows}${total}${rel}${note}`;
      tip.hidden = false;
      const tw = tip.offsetWidth, left = x(cur) + 14 + tw > W ? x(cur) - 14 - tw : x(cur) + 14;
      tip.style.left = Math.max(0, left) + 'px'; tip.style.top = m.t + 'px';
    };
    const hide = () => { hov.setAttribute('visibility', 'hidden'); tip.hidden = true; };
    svg.addEventListener('pointermove', (e) => { const r = svg.getBoundingClientRect(); show(Math.round(((e.clientX - r.left) * (W / r.width) - m.l) / pw * (n - 1))); });
    svg.addEventListener('pointerleave', hide);
    svg.addEventListener('focus', () => show(cur));
    svg.addEventListener('blur', hide);
    svg.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (d) { e.preventDefault(); show(cur + d); } else if (e.key === 'Home') show(0); else if (e.key === 'End') show(n - 1);
    });
  };
  onResize(host, draw);
}

/** cfg: { bars:[{label,value,sub}], color, emphasis:index, height, label } */
export function columnChart(host, cfg) {
  const draw = () => {
    const W = Math.max(host.clientWidth, 220), H = cfg.height, m = { l: 46, r: 10, t: 20, b: 24 };
    const n = cfg.bars.length, pw = W - m.l - m.r, ph = H - m.t - m.b, band = pw / n, bw = Math.min(24, band - 2);
    const { top, ticks } = niceScale(Math.max(...cfg.bars.map((b) => b.value)));
    const y = (v) => m.t + (1 - v / top) * ph;
    let g = '';
    for (const t of ticks) g += `<line class="${t === 0 ? 'axisline' : 'gridline'}" x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}"/><text x="${m.l - 8}" y="${y(t) + 4}" text-anchor="end">${tickLabel(t, top)}</text>`;
    const maxI = cfg.bars.reduce((a, b, i, all) => (b.value > all[a].value ? i : a), 0);
    cfg.bars.forEach((b, i) => {
      const cx = m.l + band * (i + 0.5), h = Math.max(b.value > 0 ? 2 : 0, y(0) - y(b.value)), r = Math.min(4, h);
      const emph = i === cfg.emphasis;
      g += `<path data-i="${i}" d="M${cx - bw / 2},${y(0)}v${-(h - r)}q0,${-r} ${r},${-r}h${bw - 2 * r}q${r},0 ${r},${r}v${h - r}z" style="fill:var(${emph ? '--ink' : '--c-neutral'})"/>`;
      if (emph || i === maxI) g += `<text class="endlabel" x="${cx}" y="${y(b.value) - 6}" text-anchor="${i === n - 1 ? 'end' : 'middle'}" ${i === n - 1 ? `dx="${bw / 2}"` : ''}>${compact(b.value)}</text>`;
      if (i % 3 === (n - 1) % 3) g += `<text x="${cx}" y="${H - 6}" text-anchor="${i === n - 1 ? 'end' : 'middle'}" ${i === n - 1 ? `dx="${bw / 2}"` : ''}>${esc(b.label)}</text>`;
      g += `<rect class="hit" data-i="${i}" x="${m.l + band * i}" y="${m.t}" width="${band}" height="${ph}" fill="transparent"/>`;
    });
    host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(cfg.label)}">${g}</svg><div class="tip" hidden></div>`;
    const svg = host.firstChild, tip = host.lastChild;
    svg.addEventListener('pointermove', (e) => {
      const i = e.target.dataset?.i; if (i == null) { tip.hidden = true; return; }
      const b = cfg.bars[i];
      tip.innerHTML = `<b>${esc(b.sub)}</b><div class="row"><span>Downloads</span><span>${full(b.value)}</span></div>${b.change != null ? `<small>${b.change >= 0 ? '+' : ''}${b.change.toFixed(1)}% on the week before</small>` : ''}`;
      tip.hidden = false;
      const cx = m.l + band * (+i + 0.5), tw = tip.offsetWidth;
      tip.style.left = Math.max(0, cx + 16 + tw > W ? cx - 16 - tw : cx + 16) + 'px'; tip.style.top = m.t + 'px';
    });
    svg.addEventListener('pointerleave', () => { tip.hidden = true; });
  };
  onResize(host, draw);
}

export function sparkline(values, color, w = 120, h = 32, label = '') {
  const max = Math.max(...values, 1), n = values.length, p = 4;
  const x = (i) => p + (i / (n - 1)) * (w - 2 * p), y = (v) => h - p - (v / max) * (h - 2 * p);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(label)}"><path d="${d}L${x(n - 1)},${h - p}L${x(0)},${h - p}Z" style="fill:var(${color})" opacity=".16"/><path d="${d}" fill="none" style="stroke:var(${color})" stroke-width="1.6" stroke-linejoin="round"/><circle cx="${x(n - 1)}" cy="${y(values[n - 1])}" r="3" style="fill:var(${color});stroke:var(--surface-ring)" stroke-width="1.5"/></svg>`;
}

export function table(head, rows) {
  return `<table><thead><tr>${head.map((h, i) => `<th${i ? ' class="r"' : ''} scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td${i ? ' class="r"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
