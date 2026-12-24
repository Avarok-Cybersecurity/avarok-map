// One project card: logo, name, status icon, registry line, two-line
// headline, what the project replaces, and the site (or repository) address.
import { THEME } from './theme.mjs';
import { ensureContrast } from './contrast.mjs';

const T = THEME.type;
const C = THEME.colors;
const REGISTRY_LABEL = { 'crates.io': 'crates.io', npm: 'npm', pypi: 'PyPI', docker: 'Docker Hub' };

export function cardNodes(p, x, y, measurer) {
  const { width: w, height: h, radius, padding: pad, logo: logoSize, icon } = THEME.card;
  const accent = p.accent ?? C.fallbackAccent;
  const readableAccent = ensureContrast(accent, C.card, 4.5);
  const nodes = [];
  const box = { x: x + pad, y, w: w - 2 * pad, h };
  const text = (t, tx, ty, style, fill, b) => nodes.push({ kind: 'text', text: t, x: tx, y: ty, style, fill, box: b, card: p.id });

  nodes.push({ kind: 'card', id: p.id, x, y, w, h, rx: radius, fill: C.card, stroke: C.cardBorder });
  nodes.push({ kind: 'rect', x: x + radius, y, w: w - 2 * radius, h: 3, rx: 1.5, fill: accent, opacity: 0.9 });

  const lx = x + pad;
  const ly = y + pad;
  nodes.push({ kind: 'rect', x: lx, y: ly, w: logoSize, h: logoSize, rx: 14, fill: C.logoTile, stroke: C.cardBorder });
  const inset = 9;
  if (p.logo) {
    nodes.push({ kind: 'image', x: lx + inset, y: ly + inset, w: logoSize - 2 * inset, h: logoSize - 2 * inset, svg: p.logo.svg ?? null, png: p.logo.base64 ?? null, label: p.name });
  } else {
    const initial = Array.from(p.name)[0].toUpperCase();
    const mono = { size: 28, weight: 700 };
    const mw = measurer.measure(initial, mono);
    text(initial, lx + (logoSize - mw) / 2, ly + logoSize / 2 + 10, mono, readableAccent, { x: lx, y: ly, w: logoSize, h: logoSize });
  }

  const tx = lx + logoSize + 18;
  nodes.push({ kind: 'icon', status: p.status, x: x + w - pad - icon, y: ly, size: icon, card: p.id });
  const nameBox = { x: tx, y, w: x + w - pad - icon - 12 - tx, h: 60 };
  text(measurer.fit(p.name, T.name, nameBox.w), tx, ly + 25, T.name, C.text, nameBox);

  const metaBox = { x: tx, y, w: x + w - pad - tx, h: 90 };
  text(measurer.fit(metaLine(p), T.meta, metaBox.w), tx, ly + 51, T.meta, C.muted, metaBox);

  const lines = measurer.wrap(p.headline, T.headline, box.w, 2);
  lines.forEach((line, i) => text(line, lx, y + 120 + i * 24, T.headline, C.text, box));

  if (p.replaces.length > 0) {
    text(measurer.fit(`Replaces ${replacedText(p.replaces)}`, T.meta, box.w), lx, y + h - 50, T.meta, C.muted, box);
  }

  const address = (p.site ?? p.repo ?? '').replace(/^https?:\/\//, '').replace(/\/$/, '');
  const url = address === '' ? 'Not yet public' : address;
  text(measurer.fit(url, T.url, box.w), lx, y + h - 22, T.url, address === '' ? C.faint : readableAccent, box);
  return nodes;
}

// "im 15.1.0, im-rc 15.1.0 · MPL-2.0+"
export function replacedText(replaces) {
  const names = replaces.map((r) => `${r.name} ${r.reference_version}`).join(', ');
  const licences = [...new Set(replaces.map((r) => r.license))].join('; ');
  return `${names} · ${licences}`;
}

function metaLine(p) {
  if (p.packages.length > 0) {
    return p.packages.map((k) => `${REGISTRY_LABEL[k.registry]} ${k.version}`).join(' · ');
  }
  if (p.latest_release) return `GitHub release ${p.latest_release.tag}`;
  if (p.repo) return p.status === 'pending' ? 'In development' : 'Open source on GitHub';
  return 'In development';
}
