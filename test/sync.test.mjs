import test from 'node:test';
import assert from 'node:assert/strict';
import { footerMarkdown, spliceFooter, BEGIN, END } from '../lib/build/footer.mjs';
import { repoChanges, takesPart } from '../lib/build/sync.mjs';
import { network, siteInput } from '../lib/build/sites.mjs';

const author = { name: 'Thomas Braun', website: 'https://thomaspbraun.com', source: 'x',
  profiles: [{ label: 'GitHub', url: 'https://github.com/tbraun96' }, { label: 'LinkedIn', url: 'https://linkedin.com/in/tpbraun' }] };
const proj = (id, status, over = {}) => {
  const p = { id, name: id, tagline: `${id} thing`, headline: `${id} headline`, category: 'c', status,
    site: `https://${id}.avarok.net`, repo: `https://github.com/o/${id}`, packages: [], replaces: [], dependencies: null, site_design: null, ...over };
  return { site_target: p.site, ...p };
};
const portfolio = { author, categories: [{ id: 'c', title: 'Cat' }],
  projects: [proj('a', 'active'), proj('b', 'launched', { site: null }), proj('c', 'pending'), proj('d', 'active')] };
const SHA = 'f'.repeat(40);

test('the network is every other shipped project, in city order, site or else repo', () => {
  assert.deepEqual(network(portfolio, 'a').map((n) => [n.id, n.site]), [['b', 'https://github.com/o/b'], ['d', 'https://d.avarok.net']]);
  const doc = siteInput(portfolio, portfolio.projects[0]);
  assert.deepEqual(Object.keys(doc).sort(), ['dependencies', 'generated', 'identity', 'network', 'packages', 'replaces', 'site_design']);
  assert.deepEqual(doc.identity.category, { id: 'c', title: 'Cat' });
});

test('the footer follows the template, with markers inside its first and last lines', () => {
  const f = footerMarkdown(portfolio, 'a');
  assert.equal(f.split('\n').length, 3);
  assert.equal(f, `${BEGIN}Enjoy superior, free, open-source, non-GPL licensed software? Consider following Thomas Braun
([GitHub](https://github.com/tbraun96) ◆ [thomaspbraun.com](https://thomaspbraun.com) ◆ [LinkedIn](https://linkedin.com/in/tpbraun)).
Here's a list of more software: [b](https://github.com/o/b) (b thing) ◆ [d](https://d.avarok.net) (d thing)${END}`);
});

test('splicing replaces a legacy footer without changing the line count, then replaces its own block', () => {
  const legacy = '# x\n\nbody\n\n---\nEnjoy superior, free, open-source, non-GPL licensed software? Consider following T\n(links).\nHere\'s a list of more software: [old](u)\n';
  const f = footerMarkdown(portfolio, 'a');
  const once = spliceFooter(legacy, f);
  assert.equal(once.split('\n').length, legacy.split('\n').length);
  assert.ok(once.includes(f) && !once.includes('[old](u)'));
  assert.equal(spliceFooter(once, f), once, 'idempotent');
  assert.equal(spliceFooter('# x\n', f), `# x\n\n---\n${f}\n`);
  assert.throws(() => spliceFooter(`a ${BEGIN} b`, f), /unbalanced/);
});

test('a repo without a footer or a site design is left alone; others get site.json and footer', () => {
  const siteDoc = siteInput(portfolio, portfolio.projects[0]);
  const footer = footerMarkdown(portfolio, 'a');
  assert.equal(takesPart(siteDoc, '# plain readme\n'), false);
  assert.deepEqual(repoChanges({ siteDoc, footer, generatedFrom: SHA, readme: '# plain\n', currentSite: null }), []);
  const legacy = '# x\n---\nEnjoy superior, free, open-source, non-GPL licensed software? Consider following T\n(l).\nHere\'s a list of more software: [o](u)\n';
  const changes = repoChanges({ siteDoc, footer, generatedFrom: SHA, readme: legacy, currentSite: null });
  assert.deepEqual(changes.map((c) => c.path), ['.avarok/site.json', 'README.md']);
  assert.equal(JSON.parse(changes[0].text).generated_from, SHA);
  const designed = { ...siteDoc, site_design: { template: 'gazette' } };
  assert.deepEqual(repoChanges({ siteDoc: designed, footer, generatedFrom: SHA, readme: null, currentSite: null }).map((c) => c.path), ['.avarok/site.json']);
});

test('only a new avarok-map commit is not a change', () => {
  const siteDoc = { ...siteInput(portfolio, portfolio.projects[0]), site_design: { template: 'gazette' } };
  const footer = footerMarkdown(portfolio, 'a');
  const first = repoChanges({ siteDoc, footer, generatedFrom: SHA, readme: null, currentSite: null })[0].text;
  assert.deepEqual(repoChanges({ siteDoc, footer, generatedFrom: 'e'.repeat(40), readme: null, currentSite: first }), []);
  assert.throws(() => repoChanges({ siteDoc, footer, generatedFrom: 'main', readme: null, currentSite: null }), /full avarok-map commit/);
});
