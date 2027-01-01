// city.yaml + data/collected.json + data/dependencies.json -> every generated file, in memory. Pure
// apart from rasterising, which reads only the font files it is given.
import { canonicalJson } from '../canonical-json.mjs';
import { checkFigures } from '../city/figures.mjs';
import { buildPortfolio } from './portfolio.mjs';
import { publicProjection } from './projects.mjs';
import { jsonLdFiles } from './jsonld.mjs';
import { llmsTxt } from './llms.mjs';
import { siteFiles } from './sites.mjs';
import { footerMarkdown } from './footer.mjs';
import { renderPortfolio } from '../render/render.mjs';
import { svgToPng } from '../render/raster.mjs';

// Directories whose every file is generated: anything else in them is stale.
export const GENERATED_DIRS = Object.freeze(['data/jsonld', 'data/sites', 'data/footers']);

// Paths in GENERATED_DIRS that exist but are no longer produced.
export function staleGenerated(listDir, outputs) {
  const produced = new Set(outputs.map((o) => o.path));
  return GENERATED_DIRS.flatMap((dir) => listDir(dir).map((name) => `${dir}/${name}`)).filter((p) => !produced.has(p)).sort();
}

export function buildOutputs(city, collected, measured, { fontBuffers, fontPaths, brandLogoSvg }) {
  const problems = checkFigures(city, collected.sources);
  if (problems.length) throw new Error(`figures not backed by their sources:\n  ${problems.join('\n  ')}`);
  const portfolio = buildPortfolio(city, collected, measured);
  const { svg } = renderPortfolio(portfolio, { fontBuffers, brandLogoSvg });
  return [
    { path: 'data/portfolio.json', bytes: Buffer.from(canonicalJson(portfolio)) },
    { path: 'data/projects.json', bytes: Buffer.from(canonicalJson(publicProjection(portfolio))) },
    { path: 'llms.txt', bytes: Buffer.from(llmsTxt(portfolio)) },
    ...jsonLdFiles(portfolio).map(({ id, doc }) => ({ path: `data/jsonld/${id}.json`, bytes: Buffer.from(canonicalJson(doc)) })),
    ...siteFiles(portfolio).flatMap(({ id, doc }) => [
      { path: `data/sites/${id}.json`, bytes: Buffer.from(canonicalJson(doc)) },
      { path: `data/footers/${id}.md`, bytes: Buffer.from(`${footerMarkdown(portfolio, id)}\n`) },
    ]),
    { path: 'out/avarok-map.svg', bytes: Buffer.from(svg) },
    { path: 'out/avarok-map.png', bytes: svgToPng(svg, Object.values(fontPaths)) },
  ];
}
