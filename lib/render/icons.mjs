// Vector status icons, drawn on a 24-unit grid and scaled to `size`.
// launched: check mark. active: two circling arrows. pending: clock.
import { THEME } from './theme.mjs';

const f = (n) => Number(n.toFixed(2));

function point(cx, cy, r, deg) {
  const t = (deg * Math.PI) / 180;
  return [cx + r * Math.cos(t), cy + r * Math.sin(t)];
}

// An arc from deg1 to deg2 (decreasing angle, i.e. counter-clockwise on
// screen) with an arrowhead at its end.
function arrowArc(cx, cy, r, deg1, deg2) {
  const [x1, y1] = point(cx, cy, r, deg1);
  const [x2, y2] = point(cx, cy, r, deg2);
  const t = (deg2 * Math.PI) / 180;
  const dir = [Math.sin(t), -Math.cos(t)]; // direction of travel at the end
  const head = 2.6;
  const back = [-dir[0], -dir[1]];
  const rot = (v, a) => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)];
  const l = rot(back, 0.65);
  const rr = rot(back, -0.65);
  const large = Math.abs(deg1 - deg2) > 180 ? 1 : 0;
  return [
    `M${f(x1)} ${f(y1)}A${r} ${r} 0 ${large} 0 ${f(x2)} ${f(y2)}`,
    `M${f(x2 + l[0] * head)} ${f(y2 + l[1] * head)}L${f(x2)} ${f(y2)}L${f(x2 + rr[0] * head)} ${f(y2 + rr[1] * head)}`,
  ].join('');
}

const GLYPH = {
  launched: 'M7.4 12.4l3.1 3.1 6.1-6.6',
  active: arrowArc(12, 12, 5.4, -25, -155) + arrowArc(12, 12, 5.4, 155, 25),
  pending: 'M12 7.6V12l2.9 1.9',
};

export function statusIconSvg(status, x, y, size) {
  const color = THEME.colors[status];
  if (!color || !GLYPH[status]) throw new Error(`unknown status ${status}`);
  const s = size / 24;
  const ring = status === 'pending' ? `<circle cx="12" cy="12" r="6.2" fill="none" stroke="${color}" stroke-width="1.9"/>` : '';
  return `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s)})">`
    + `<circle cx="12" cy="12" r="11.2" fill="${color}" fill-opacity="0.14" stroke="${color}" stroke-opacity="0.55" stroke-width="1"/>`
    + ring
    + `<path d="${GLYPH[status]}" fill="none" stroke="${color}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>`
    + '</g>';
}
