// portfolio.json -> a flat list of positioned nodes. Pure: the measurer and
// brand logo are passed in. Every text node carries the box it must stay in,
// which the geometry tests check against the measured and rendered width.
import { THEME, STATUS_LABEL } from './theme.mjs';
import { ensureContrast } from './contrast.mjs';
import { cardNodes } from './card.mjs';

const T = THEME.type;
const C = THEME.colors;

export function computeLayout(portfolio, { measurer, brandLogoSvg }) {
  const { width, margin, columns, gap, card } = THEME;
  const inner = width - 2 * margin;
  if (columns * card.width + (columns - 1) * gap !== inner) throw new Error('theme: cards do not fill the width');
  const nodes = [];
  const text = (t, x, y, style, fill, box, extra = {}) => nodes.push({ kind: 'text', text: t, x, y, style, fill, box, ...extra });

  // Header: brand, title, subtitle, legend.
  nodes.push({ kind: 'image', x: margin, y: 56, w: 189, h: 48, svg: brandLogoSvg, label: 'Avarok' });
  const headBox = { x: margin, y: 112, w: inner * 0.55, h: 120 };
  text(measurer.fit(portfolio.title, T.title, headBox.w), margin, 176, T.title, C.text, headBox);
  const t = portfolio.totals;
  const sub = `${portfolio.subtitle} · ${t.projects} projects · as of ${longDate(portfolio.as_of)}`;
  text(measurer.fit(sub, T.subtitle, headBox.w), margin, 214, T.subtitle, C.muted, headBox);
  legend(nodes, measurer, t, width - margin, 160);
  nodes.push({ kind: 'rect', x: margin, y: 252, w: inner, h: 1, fill: C.rule });

  let y = 300;
  for (const category of portfolio.categories) {
    const projects = portfolio.projects.filter((p) => p.category === category.id);
    if (projects.length === 0) continue;
    const titleBox = { x: margin, y, w: inner - 180, h: 40 };
    const title = measurer.fit(category.title, T.section, titleBox.w);
    text(title, margin, y + 30, T.section, C.text, titleBox, { role: 'section' });
    const pillLabel = `${projects.length} ${projects.length === 1 ? 'project' : 'projects'}`;
    const pillW = Math.ceil(measurer.measure(pillLabel, T.pill)) + 24;
    const pillX = margin + Math.ceil(measurer.measure(title, T.section)) + 16;
    nodes.push({ kind: 'rect', x: pillX, y: y + 9, w: pillW, h: 28, rx: 14, fill: C.brand, opacity: 0.16 });
    text(pillLabel, pillX + 12, y + 28, T.pill, ensureContrast(C.brand, C.bg, 4.5), { x: pillX, y: y + 9, w: pillW, h: 28 });
    const subBox = { x: margin, y: y + 40, w: inner, h: 28 };
    text(measurer.fit(category.subtitle, T.sectionSub, inner), margin, y + 62, T.sectionSub, C.muted, subBox);

    y += 88;
    projects.forEach((p, i) => {
      const col = i % columns;
      const row = Math.floor(i / columns);
      const x = margin + col * (card.width + gap);
      const cy = y + row * (card.height + gap);
      nodes.push(...cardNodes(p, x, cy, measurer));
    });
    const rows = Math.ceil(projects.length / columns);
    y += rows * card.height + (rows - 1) * gap + 64;
  }

  nodes.push({ kind: 'rect', x: margin, y, w: inner, h: 1, fill: C.rule });
  const sources = Object.keys(portfolio.generated_from).length;
  const foot = `Generated from data/portfolio.json (${sources} source repositories at fixed commits) · github.com/Avarok-Cybersecurity/avarok-map`;
  const footBox = { x: margin, y: y + 16, w: inner - 160, h: 30 };
  text(measurer.fit(foot, T.footer, footBox.w), margin, y + 40, T.footer, C.faint, footBox);
  const site = 'avarok.net';
  const siteW = measurer.measure(site, T.url);
  text(site, width - margin - siteW, y + 40, T.url, ensureContrast(C.brand, C.bg, 4.5), { x: width - margin - 160, y: y + 16, w: 160, h: 30 });

  return { width, height: y + 80, background: C.bg, nodes };
}

function legend(nodes, measurer, totals, right, cy) {
  const items = ['active', 'launched', 'pending'].map((status) => ({ status, label: `${STATUS_LABEL[status]} (${totals[status]})` }));
  const icon = 26;
  const spacing = 28;
  const widths = items.map((it) => icon + 10 + Math.ceil(measurer.measure(it.label, T.legend)));
  let x = right - widths.reduce((a, b) => a + b, 0) - spacing * (items.length - 1);
  items.forEach((it, i) => {
    nodes.push({ kind: 'icon', status: it.status, x, y: cy - icon / 2, size: icon });
    const box = { x, y: cy - icon / 2, w: widths[i], h: icon };
    nodes.push({ kind: 'text', text: it.label, x: x + icon + 10, y: cy + 6, style: T.legend, fill: THEME.colors.muted, box });
    x += widths[i] + spacing;
  });
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function longDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}
