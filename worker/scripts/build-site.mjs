#!/usr/bin/env node
// node scripts/build-site.mjs <portfolio.json> <out-dir>
// Copies public/ to <out-dir>, rendering the author link and structured data
// into index.html from avarok-map's data/portfolio.json, with what its
// first view needs inside it, and a Brotli copy beside it, which src/page.mjs serves.
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync } from 'node:zlib';
import { inlineFirstView, renderIndex, siteUrlOf } from './site.mjs';

const [portfolioPath, outDir] = process.argv.slice(2);
if (!portfolioPath || !outDir) {
  process.stderr.write('usage: build-site.mjs <portfolio.json> <out-dir>\n');
  process.exit(2);
}
const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(here, outDir);
const portfolio = JSON.parse(readFileSync(resolve(here, portfolioPath), 'utf8'));
const siteUrl = siteUrlOf(JSON.parse(readFileSync(resolve(here, 'wrangler.base.json'), 'utf8')));
rmSync(out, { recursive: true, force: true });
cpSync(resolve(here, 'public'), out, { recursive: true });
const index = resolve(out, 'index.html');
const read = (file) => readFileSync(resolve(out, file), 'utf8');
const { html, headers } = inlineFirstView({ html: renderIndex(read('index.html'), { siteUrl, portfolio }), headers: read('_headers') }, read);
writeFileSync(resolve(out, '_headers'), headers);
writeFileSync(index, html);
writeFileSync(`${index}.br`, brotliCompressSync(html));
process.stdout.write(`built ${out}\n`);
