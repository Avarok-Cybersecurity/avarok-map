// Layout nodes -> one standalone SVG document. Logos are embedded as data
// URIs (already sanitised by the collector), so nothing is fetched at render.
import { THEME } from './theme.mjs';
import { statusIconSvg } from './icons.mjs';

const f = (n) => Number(n.toFixed(2));

export function escapeXml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function node(n) {
  switch (n.kind) {
    case 'text':
      return `<text x="${f(n.x)}" y="${f(n.y)}" font-family="${THEME.font.family}" font-size="${n.style.size}" font-weight="${n.style.weight}" fill="${n.fill}">${escapeXml(n.text)}</text>`;
    case 'rect':
    case 'card': {
      const rx = n.rx ? ` rx="${n.rx}"` : '';
      const stroke = n.stroke ? ` stroke="${n.stroke}" stroke-width="1"` : '';
      const opacity = n.opacity !== undefined ? ` fill-opacity="${n.opacity}"` : '';
      return `<rect x="${f(n.x)}" y="${f(n.y)}" width="${f(n.w)}" height="${f(n.h)}"${rx} fill="${n.fill}"${opacity}${stroke}/>`;
    }
    case 'image': {
      const href = n.svg !== null && n.svg !== undefined
        ? `data:image/svg+xml;base64,${Buffer.from(n.svg).toString('base64')}`
        : `data:image/png;base64,${n.png}`;
      return `<image x="${f(n.x)}" y="${f(n.y)}" width="${f(n.w)}" height="${f(n.h)}" preserveAspectRatio="xMidYMid meet" href="${href}"><title>${escapeXml(n.label)}</title></image>`;
    }
    case 'icon':
      return statusIconSvg(n.status, n.x, n.y, n.size);
    default:
      throw new Error(`unknown node kind ${n.kind}`);
  }
}

export function layoutToSvg(layout, { title }) {
  const { width, height } = layout;
  const c = THEME.colors;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(title)}">`,
    `<title>${escapeXml(title)}</title>`,
    '<defs>',
    `<radialGradient id="glow" cx="0.12" cy="0" r="0.9"><stop offset="0" stop-color="${c.bgGlow}"/><stop offset="1" stop-color="${c.bg}" stop-opacity="0"/></radialGradient>`,
    '</defs>',
    `<rect width="${width}" height="${height}" fill="${layout.background}"/>`,
    `<rect width="${width}" height="${Math.min(height, 900)}" fill="url(#glow)"/>`,
    ...layout.nodes.map(node),
    '</svg>',
    '',
  ].join('\n');
}
