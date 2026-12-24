import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeSvg, checkPng, MAX_LOGO_BYTES } from '../lib/collect/sanitize.mjs';

const ok = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><defs><linearGradient id="g"/></defs><rect fill="url(#g)" width="8" height="8"/><use href="#g"/></svg>';

test('plain drawing passes unchanged', () => {
  assert.equal(sanitizeSvg(ok), ok);
});

test('scripts, handlers, foreign content and external references are removed', () => {
  const bad = '<?xml version="1.0"?><!-- c --><svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)">'
    + '<script>alert(1)</script><foreignObject><div/></foreignObject>'
    + '<image href="https://evil.example/x.png"/><a xlink:href="javascript:alert(1)"><rect onclick=\'x()\'/></a></svg>';
  const out = sanitizeSvg(bad);
  assert.ok(out.startsWith('<svg'));
  for (const s of ['script', 'onload', 'onclick', 'foreignObject', 'evil.example', 'javascript:', '<?xml']) {
    assert.ok(!out.includes(s), `${s} survived: ${out}`);
  }
});

test('entity declarations, CSS imports and external url() are refused outright', () => {
  assert.equal(sanitizeSvg('<!DOCTYPE svg [<!ENTITY x "y">]><svg><text>&x;</text></svg>').includes('ENTITY'), false);
  assert.equal(sanitizeSvg('<svg><style>@import "https://x/y.css";</style></svg>'), null);
  assert.equal(sanitizeSvg('<svg><rect style="fill:url(https://x/y)"/></svg>'), null);
  assert.equal(sanitizeSvg('<svg><rect style="fill:url(\'#ok\')"/></svg>') !== null, true);
});

test('non-SVG and oversized input is refused', () => {
  assert.equal(sanitizeSvg('<html></html>'), null);
  assert.equal(sanitizeSvg(`<svg>${'x'.repeat(MAX_LOGO_BYTES)}</svg>`), null);
});

test('PNG needs its signature', () => {
  assert.equal(checkPng(Buffer.from('GIF89a')), null);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
  assert.equal(checkPng(png), png.toString('base64'));
});
