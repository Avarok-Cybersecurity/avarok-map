// WCAG 2.x relative luminance and contrast ratio, and a deterministic way to
// lift a project's accent until it reads on the card background.

export function hexToRgb(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`not a #rrggbb colour: ${hex}`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex([r, g, b]) {
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
}

export function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// Mixes `hex` toward white in 5% steps until it reaches `min` against `bg`.
export function ensureContrast(hex, bg, min) {
  const base = hexToRgb(hex);
  for (let step = 0; step <= 20; step += 1) {
    const t = step / 20;
    const candidate = rgbToHex(base.map((v) => v + (255 - v) * t));
    if (contrastRatio(candidate, bg) >= min) return candidate;
  }
  throw new Error(`ensureContrast: cannot reach ${min}:1 on ${bg}`);
}
