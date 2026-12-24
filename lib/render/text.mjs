// Text measurement with the same font files the rasteriser embeds, so the
// layout's widths match what is drawn. Font bytes are passed in (no I/O here).
import opentype from 'opentype.js';

const ELLIPSIS = '…';

export function makeMeasurer(fontBuffers) {
  const fonts = new Map();
  for (const [weight, buf] of Object.entries(fontBuffers)) {
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    fonts.set(Number(weight), opentype.parse(ab));
  }
  const fontFor = (weight) => {
    const f = fonts.get(weight);
    if (!f) throw new Error(`no font loaded for weight ${weight}`);
    return f;
  };

  function measure(text, { size, weight }) {
    return fontFor(weight).getAdvanceWidth(text, size, { kerning: true });
  }

  // The longest prefix (at a character boundary) that fits with an ellipsis.
  function fit(text, style, maxWidth) {
    if (measure(text, style) <= maxWidth) return text;
    const chars = Array.from(text);
    let lo = 0;
    let hi = chars.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (measure(chars.slice(0, mid).join('').trimEnd() + ELLIPSIS, style) <= maxWidth) lo = mid;
      else hi = mid - 1;
    }
    return chars.slice(0, lo).join('').trimEnd() + ELLIPSIS;
  }

  // Greedy word wrap into at most `maxLines`; the last line is ellipsised if
  // text remains. A single word wider than the line is cut with an ellipsis.
  function wrap(text, style, maxWidth, maxLines) {
    const words = text.split(/\s+/).filter(Boolean);
    const lines = [];
    let current = '';
    let i = 0;
    for (; i < words.length; i += 1) {
      const candidate = current ? `${current} ${words[i]}` : words[i];
      if (measure(candidate, style) <= maxWidth) { current = candidate; continue; }
      if (current === '') { current = fit(words[i], style, maxWidth); i += 1; }
      lines.push(current);
      current = '';
      if (lines.length === maxLines) break;
      i -= 1;
    }
    if (lines.length < maxLines && current) { lines.push(current); i = words.length; }
    if (i < words.length && lines.length > 0) {
      const rest = words.slice(i).join(' ');
      const last = lines.length - 1;
      lines[last] = fit(`${lines[last]} ${rest}`, style, maxWidth);
    }
    return lines;
  }

  return { measure, fit, wrap };
}
