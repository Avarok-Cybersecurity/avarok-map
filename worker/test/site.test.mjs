// The page: the build renders the author from portfolio.json, the files it
// ships are all local, and the page's adapter reads a real /api/city document.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { brotliDecompressSync } from 'node:zlib';
import { inlineFirstView, renderIndex, siteUrlOf } from '../scripts/site.mjs';
import { adapt, ageOf, sourceStatus } from '../public/adapt.js';
import { readConfig } from '../src/collect.mjs';
import * as store from '../src/store.mjs';
import { collectUntilIdle, d1, env, fakeFetch, fixture, routes } from './collect-fixtures.mjs';
import { root } from './helpers.mjs';

const portfolio = fixture('catalog-portfolio.json');
const template = readFileSync(resolve(root, 'public/index.html'), 'utf8');
const siteUrl = siteUrlOf(JSON.parse(readFileSync(resolve(root, 'wrangler.base.json'), 'utf8')));

test('the build writes the author link and JSON-LD from portfolio.json', () => {
  const out = mkdtempSync(join(tmpdir(), 'city-site-'));
  const portfolioPath = join(out, 'portfolio.json');
  execFileSync('node', ['-e', `require('fs').writeFileSync(${JSON.stringify(portfolioPath)}, ${JSON.stringify(JSON.stringify(portfolio))})`]);
  execFileSync('node', [resolve(root, 'scripts/build-site.mjs'), portfolioPath, join(out, 'dist')]);
  const html = readFileSync(join(out, 'dist/index.html'), 'utf8');
  assert.match(html, /<a href="https:\/\/thomaspbraun\.com" rel="author">Thomas Braun<\/a>/);
  const ld = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html)[1]);
  assert.deepEqual(ld.author, { '@type': 'Person', name: 'Thomas Braun', url: 'https://thomaspbraun.com', sameAs: ['https://thomaspbraun.com'] });
  assert.equal(ld.url, 'https://city.avarok.net/');
  assert.match(html, /<link rel="canonical" href="https:\/\/city\.avarok\.net\/">/);
  assert.doesNotMatch(html, /<!-- (author|json-ld|site-url) -->/);
  assert.deepEqual(readdirSync(join(out, 'dist')).sort(), [...readdirSync(resolve(root, 'public')), 'index.html.br'].sort());
  // The first view needs nothing but the page: no style sheet or script to wait for.
  assert.doesNotMatch(html, /rel="stylesheet"|<script[^>]+src=/);
  assert.equal(brotliDecompressSync(readFileSync(join(out, 'dist/index.html.br'))).toString(), html);
  const script = /<script type="module">([\s\S]*?)<\/script>/.exec(html)[1];
  const csp = /script-src ([^;]+);/.exec(readFileSync(join(out, 'dist/_headers'), 'utf8'))[1];
  assert.equal(csp, `'self' 'sha256-${createHash('sha256').update(script).digest('base64')}'`);
});

test('a file that would end its own element, or a page with no place for one, fails the build', () => {
  const headers = "script-src 'sha256-<start.js>'";
  assert.throws(() => inlineFirstView({ html: template, headers }, () => '</style>'), /close its own <style>/);
  assert.throws(() => inlineFirstView({ html: template, headers }, (f) => (f === 'start.js' ? '"</script>"' : '')), /close its own <script>/);
  assert.throws(() => inlineFirstView({ html: '<html></html>', headers }, () => ''), /no style/);
  assert.throws(() => inlineFirstView({ html: template, headers: '' }, () => ''), /exactly once/);
});

test('after the first paint every module is asked for at once, none found later', () => {
  const start = readFileSync(resolve(root, 'public/start.js'), 'utf8');
  const ahead = /for \(const name of \[([^\]]+)\]/.exec(start)[1].match(/\w+/g);
  const modules = readdirSync(resolve(root, 'public')).filter((f) => f.endsWith('.js') && f !== 'start.js').map((f) => f.slice(0, -3));
  assert.deepEqual(ahead.sort(), modules.sort());
});

test('the author must be there, and https; values are escaped', () => {
  assert.throws(() => renderIndex(template, { siteUrl, portfolio: { ...portfolio, author: undefined } }), /no author name/);
  assert.throws(() => renderIndex(template, { siteUrl, portfolio: { ...portfolio, author: { ...portfolio.author, website: 'http://thomaspbraun.com' } } }), /https/);
  assert.throws(() => renderIndex(template, { siteUrl, portfolio: { ...portfolio, author: { ...portfolio.author, website: 'javascript:alert(1)' } } }), /https/);
  const html = renderIndex(template, { siteUrl, portfolio: { ...portfolio, author: { ...portfolio.author, name: 'A</script><b>' } } });
  assert.ok(!html.includes('A</script><b>'));
  assert.ok(html.includes('A\\u003c/script>\\u003cb>'));
  assert.throws(() => renderIndex(template.replace('<!-- author -->', ''), { siteUrl, portfolio }), /exactly once/);
});

test('every file the page loads is served from the Worker itself, the font with its licence', () => {
  const files = readdirSync(resolve(root, 'public'));
  const text = files.filter((f) => /\.(html|js|css)$/.test(f)).map((f) => readFileSync(resolve(root, 'public', f), 'utf8')).join('\n');
  // Outbound links (<a href>) are fine; nothing may be loaded from another origin.
  const loads = [...text.matchAll(/src="(https?:[^"]+)"|<link[^>]+href="(https?:[^"]+)"|url\(["']?(https?:[^)]+)\)|fetch\(['"`](https?:[^'"`]+)|@import/g)].map((m) => m[0]);
  assert.deepEqual(loads, []);
  assert.ok(text.includes("fetch('/api/city')"));
  assert.doesNotMatch(text, /fonts\.googleapis|fonts\.gstatic|snapshot\.json/);
  assert.ok(existsSync(resolve(root, 'public/fonts/bricolage-grotesque-latin-wght.woff2')));
  assert.match(readFileSync(resolve(root, 'public/fonts/OFL.txt'), 'utf8'), /SIL Open Font License, Version 1\.1/);
});

test('the page names no project of its own: every name comes from the API', () => {
  const names = fixture('catalog-projects.json').projects.flatMap((p) => [p.id, p.name]);
  const files = readdirSync(resolve(root, 'public')).filter((f) => /\.(html|js|css)$/.test(f));
  for (const f of files) {
    const text = readFileSync(resolve(root, 'public', f), 'utf8');
    for (const n of names) assert.ok(!new RegExp(`['"\`>]${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"\`<]`).test(text), `${f} names ${n}`);
  }
});

test('the page adapter reads the /api/city document a collection builds', async () => {
  const db = d1();
  const config = readConfig(env);
  await collectUntilIdle({ db, fetcher: fakeFetch(routes).fetcher, config });
  const S = adapt(JSON.parse((await store.readDocument(db, '/api/city')).body));
  assert.equal(S.days.length, 90);
  assert.equal(S.days.at(-1), S.end_day);
  const per = S.projects.find((p) => p.id === 'perennial');
  assert.equal(per.repo, 'https://github.com/Avarok-Cybersecurity/perennial');
  assert.equal(per.cat, 'copyleft');
  assert.equal(per.packages[0].reg, 'crates.io');
  assert.equal(per.dependencies.summary, 'dependencies: 0, im 6');
  assert.deepEqual(S.replaces.filter((l) => l.project === 'perennial').map((l) => [l.name, l.dependencies.total]), [['im', 6], ['im-rc', 6]]);
  assert.equal(S.projects.find((p) => p.id === 'glance').dependencies, null);
  assert.equal(per.packages[0].daily.length, 90);
  assert.equal(per.packages[0].daily.reduce((a, b) => a + b, 0), 26);
  const road = S.replaces.find((r) => r.name === 'html2text');
  assert.equal(road.project, 'scribal');
  assert.equal(road.registry, 'pypi');
  assert.ok(road.d30 > 0);
  assert.equal(S.replaces.find((r) => r.name === 'x264').d30, null); // no answer yet: not a zero
  assert.throws(() => adapt({ model_version: 2 }), /unexpected/);
});

test('ages read as a person would say them', () => {
  const now = Date.parse('2026-12-24T12:00:00Z');
  assert.equal(ageOf('2026-12-24T11:59:50Z', now), 'just now');
  assert.equal(ageOf('2026-12-24T11:45:00Z', now), '15 min ago');
  assert.equal(ageOf('2026-12-24T06:00:00Z', now), '6 h ago');
  assert.equal(ageOf('2026-12-20T12:00:00Z', now), '4 days ago');
});

test('a source that is not all answered gets one short sentence, with no task names or HTTP codes', () => {
  const now = Date.parse('2026-12-24T12:00:00Z');
  const names = { what: 'Stars', noun: 'repositories', limiter: 'GitHub' };
  const k = (o) => ({ tasks: 29, failing: 0, rate_limited: 0, never_answered: 0, oldest_ok: null, ...o });
  assert.equal(sourceStatus(k({}), names, now), '');
  assert.equal(sourceStatus(undefined, names, now), '');
  assert.equal(sourceStatus(k({ failing: 23, rate_limited: 23, oldest_ok: '2026-12-24T11:00:00Z' }), names, now),
    'Stars for 23 of 29 repositories are being refreshed (GitHub rate limit); showing values from 1 h ago.');
  assert.equal(sourceStatus(k({ failing: 1, rate_limited: 1, never_answered: 1 }), names, now),
    'Stars for 1 of 29 repositories is being refreshed (GitHub rate limit); shown as — until the first answer.');
  assert.equal(sourceStatus(k({ failing: 3, rate_limited: 1, never_answered: 2, oldest_ok: '2026-12-24T06:00:00Z' }), names, now),
    'Stars for 1 of 29 repositories is being refreshed (GitHub rate limit), and 2 of 29 repositories have no answer yet; showing values from 6 h ago, or — where none has arrived.');
  for (const s of [sourceStatus(k({ failing: 2, never_answered: 2 }), names, now)]) assert.doesNotMatch(s, /HTTP|\d{3} from|\//);
});

test('the status badges hold their place before the data arrives', () => {
  const read = (file) => readFileSync(resolve(root, 'public', file), 'utf8');
  const status = /export const STATUS = \{(.*?)\};/.exec(read('view.js'))[1];
  const label = (s) => new RegExp(`\\b${s}: '([^']+)'`).exec(status)[1];
  const order = /\$\('status-legend'\)\.innerHTML = \[([^\]]+)\]/.exec(read('app.js'))[1].match(/\w+/g);
  const held = /id="status-legend">(.*?)<\/div>/.exec(template)[1];
  assert.deepEqual([...held.matchAll(/<\/svg>([^<]+) <b/g)].map((m) => m[1]), order.map(label));
  assert.match(read('theme.css'), /html:not\(\.ready\) \.legend-status \{ visibility: hidden; \}/);
});
