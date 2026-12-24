import { computeLayout } from './layout.mjs';
import { layoutToSvg } from './svg.mjs';
import { makeMeasurer } from './text.mjs';

// portfolio + font bytes + brand logo -> { layout, svg }. Pure.
export function renderPortfolio(portfolio, { fontBuffers, brandLogoSvg }) {
  const measurer = makeMeasurer(fontBuffers);
  const layout = computeLayout(portfolio, { measurer, brandLogoSvg });
  return { layout, measurer, svg: layoutToSvg(layout, { title: `${portfolio.title}, as of ${portfolio.as_of}` }) };
}
