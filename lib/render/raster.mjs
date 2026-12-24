// SVG -> PNG with resvg, using only the bundled Inter files (no system fonts),
// so the same SVG gives the same pixels on every machine.
import { Resvg } from '@resvg/resvg-js';
import { THEME } from './theme.mjs';

export function rasterOptions(fontPaths) {
  return {
    font: { fontFiles: fontPaths, loadSystemFonts: false, defaultFontFamily: THEME.font.family },
    fitTo: { mode: 'original' },
    background: THEME.colors.bg,
  };
}

export function svgToPng(svg, fontPaths) {
  return new Resvg(svg, rasterOptions(fontPaths)).render().asPng();
}

// The rendered ink box of an SVG, for the geometry tests.
export function renderedBBox(svg, fontPaths) {
  const box = new Resvg(svg, { font: rasterOptions(fontPaths).font }).getBBox();
  return box ? { x: box.x, y: box.y, width: box.width, height: box.height } : null;
}
