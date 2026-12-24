// Geometry of the rendered infographic: cards never overlap, and every text
// stays inside the box it belongs to -- by the font's measure and by the ink
// box resvg actually draws. A stress portfolio checks long text is truncated.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderPortfolio } from '../lib/render/render.mjs';
import { renderedBBox } from '../lib/render/raster.mjs';
import { escapeXml } from '../lib/render/svg.mjs';
import { THEME } from '../lib/render/theme.mjs';
import { root, fontBuffers, fontPaths, brandLogoSvg } from './helpers.mjs';

const committed = JSON.parse(readFileSync(resolve(root, 'data/portfolio.json'), 'utf8'));

function stress(portfolio) {
  const long = 'An extraordinarily long headline that keeps going well past two lines of the card, with figures like 123.4× and words such as supercalifragilisticexpialidocious-and-then-some';
  const copy = structuredClone(portfolio);
  copy.projects.forEach((p, i) => {
    if (i % 2 === 0) p.headline = long;
    if (i % 3 === 0) p.name = `${p.name} with an unreasonably long display name`;
    if (i % 4 === 0) p.site = 'https://a-very-long-subdomain-name-for-testing.example.avarok.net/and/a/long/path/too';
  });
  copy.title = `${copy.title} and an implausibly long title that would run into the legend`;
  return copy;
}

const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

for (const [label, portfolio] of [['committed', committed], ['stress', stress(committed)]]) {
  const { layout, measurer } = renderPortfolio(portfolio, { fontBuffers, brandLogoSvg });
  const texts = layout.nodes.filter((n) => n.kind === 'text');
  const cards = layout.nodes.filter((n) => n.kind === 'card');

  test(`${label}: one card per project, none overlapping, all inside the canvas`, () => {
    assert.equal(cards.length, portfolio.projects.length);
    for (let i = 0; i < cards.length; i += 1) {
      const c = cards[i];
      assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= layout.width && c.y + c.h <= layout.height, c.id);
      for (let j = i + 1; j < cards.length; j += 1) assert.ok(!overlaps(c, cards[j]), `${c.id} overlaps ${cards[j].id}`);
    }
  });

  test(`${label}: every text fits its box by the font's measure`, () => {
    for (const t of texts) {
      const w = measurer.measure(t.text, t.style);
      assert.ok(t.x >= t.box.x - 0.01 && t.x + w <= t.box.x + t.box.w + 0.01, `"${t.text}" (${w.toFixed(1)}px) leaves its box`);
      assert.ok(t.y > t.box.y && t.y <= t.box.y + t.box.h, `"${t.text}" baseline outside its box`);
    }
  });

  test(`${label}: every text fits its box as resvg draws it`, () => {
    for (const t of texts) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${layout.height}"><text x="${t.x}" y="${t.y}" font-family="${THEME.font.family}" font-size="${t.style.size}" font-weight="${t.style.weight}">${escapeXml(t.text)}</text></svg>`;
      const b = renderedBBox(svg, Object.values(fontPaths));
      assert.ok(b, `nothing rendered for "${t.text}"`);
      assert.ok(b.x >= t.box.x - 1 && b.x + b.width <= t.box.x + t.box.w + 1, `"${t.text}" ink ${b.x.toFixed(1)}..${(b.x + b.width).toFixed(1)} outside ${t.box.x}..${t.box.x + t.box.w}`);
    }
  });

  test(`${label}: card text never crosses into another card`, () => {
    const byId = new Map(cards.map((c) => [c.id, c]));
    for (const t of texts.filter((x) => x.card)) {
      const c = byId.get(t.card);
      assert.ok(t.box.x >= c.x && t.box.x + t.box.w <= c.x + c.w, `${t.card}: box wider than its card`);
      assert.ok(t.y > c.y && t.y < c.y + c.h, `${t.card}: "${t.text}" below its card`);
    }
  });
}

test('stress: long text was truncated with an ellipsis, at most two headline lines', () => {
  const { layout } = renderPortfolio(stress(committed), { fontBuffers, brandLogoSvg });
  const texts = layout.nodes.filter((n) => n.kind === 'text' && n.card);
  assert.ok(texts.some((t) => t.text.endsWith('…')));
  const perCard = new Map();
  for (const t of texts.filter((x) => x.style === THEME.type.headline)) perCard.set(t.card, (perCard.get(t.card) ?? 0) + 1);
  for (const [id, n] of perCard) assert.ok(n <= 2, `${id} has ${n} headline lines`);
});
