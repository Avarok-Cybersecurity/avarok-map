// Logos come from other repositories, so an SVG is reduced to inert drawing
// before it is inlined: no scripts, event handlers, foreign content, entity
// declarations or references outside the document. Anything that still looks
// active afterwards is refused (null), never passed through.

export const MAX_LOGO_BYTES = 256 * 1024;

const REMOVE_BLOCKS = [
  /<!--[\s\S]*?-->/g,
  /<\?xml[\s\S]*?\?>/g,
  /<!DOCTYPE[^>[]*(\[[\s\S]*?\])?\s*>/gi,
  /<script\b[\s\S]*?<\/script\s*>/gi,
  /<script\b[^>]*\/>/gi,
  /<foreignObject\b[\s\S]*?<\/foreignObject\s*>/gi,
  /<foreignObject\b[^>]*\/>/gi,
  /<(iframe|embed|object|audio|video|animate|set|animateTransform|animateMotion)\b[\s\S]*?(<\/\1\s*>|\/>)/gi,
];

const FORBIDDEN_AFTER = [
  /<script/i, /<foreignObject/i, /<!ENTITY/i, /<!DOCTYPE/i, /\son[a-z]+\s*=/i,
  /javascript:/i, /@import/i, /url\(\s*['"]?\s*[^#'"\s]/i, /<(iframe|embed|object)\b/i,
];

export function sanitizeSvg(input) {
  if (typeof input !== 'string' || Buffer.byteLength(input) > MAX_LOGO_BYTES) return null;
  let svg = input;
  for (const re of REMOVE_BLOCKS) svg = svg.replace(re, '');
  // Event handler attributes.
  svg = svg.replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  // href / xlink:href that do not point inside the document.
  svg = svg.replace(/\s+(xlink:)?href\s*=\s*("([^"]*)"|'([^']*)')/gi, (whole, _ns, _q, dq, sq) => {
    const target = (dq ?? sq ?? '').trim();
    return target.startsWith('#') ? whole : '';
  });
  svg = svg.trim();
  if (!/^<svg\b/i.test(svg) || !/<\/svg\s*>$/i.test(svg)) return null;
  if (FORBIDDEN_AFTER.some((re) => re.test(svg))) return null;
  return svg;
}

// PNG logos are inlined as base64 after a signature and size check.
export function checkPng(buffer) {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (!Buffer.isBuffer(buffer) || buffer.length > MAX_LOGO_BYTES) return null;
  if (!sig.every((b, i) => buffer[i] === b)) return null;
  return buffer.toString('base64');
}
