import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { contrastRatio, ensureContrast } from '../lib/render/contrast.mjs';
import { renderPortfolio } from '../lib/render/render.mjs';
import { THEME } from '../lib/render/theme.mjs';
import { root, fontBuffers, brandLogoSvg } from './helpers.mjs';

test('contrast ratio matches WCAG reference values', () => {
  assert.equal(contrastRatio('#000000', '#ffffff').toFixed(2), '21.00');
  assert.equal(contrastRatio('#777777', '#ffffff').toFixed(2), '4.48');
});

test('ensureContrast lifts a dark accent until it reads', () => {
  const lifted = ensureContrast('#1d4ed8', THEME.colors.card, 4.5);
  assert.ok(contrastRatio(lifted, THEME.colors.card) >= 4.5);
  assert.equal(ensureContrast('#ffffff', THEME.colors.card, 4.5), '#ffffff');
});

test('every text in the infographic meets WCAG AA (4.5:1) on the card or page', () => {
  const portfolio = JSON.parse(readFileSync(resolve(root, 'data/portfolio.json'), 'utf8'));
  const { layout } = renderPortfolio(portfolio, { fontBuffers, brandLogoSvg });
  for (const t of layout.nodes.filter((n) => n.kind === 'text')) {
    const bg = t.card ? THEME.colors.card : THEME.colors.bg;
    const ratio = contrastRatio(t.fill, bg);
    assert.ok(ratio >= 4.5, `"${t.text}" ${t.fill} on ${bg} is ${ratio.toFixed(2)}:1`);
  }
});
