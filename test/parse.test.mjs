import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCrate, parseNpm, parsePypi, parsePalette, pickLogo, packageGuesses, repoUrlMatches } from '../lib/collect/parse.mjs';

test('registry answers parse to version, date and repository', () => {
  assert.deepEqual(parseCrate({ crate: { max_stable_version: '0.2.0', repository: 'https://github.com/o/r' }, versions: [{ num: '0.2.0', created_at: '2026-12-24T01:02:03Z' }] }),
    { version: '0.2.0', date: '2026-12-24', repository: 'https://github.com/o/r' });
  assert.equal(parseCrate({ crate: { max_version: '0.0.0' } }), null);
  assert.deepEqual(parseNpm({ 'dist-tags': { latest: '1.0.0' }, time: { '1.0.0': '2026-01-02T00:00:00Z' }, repository: { url: 'git+https://github.com/o/r.git' } }),
    { version: '1.0.0', date: '2026-01-02', repository: 'git+https://github.com/o/r.git' });
  assert.equal(parseNpm({}), null);
  const pypi = { info: { version: '0.1.1', project_urls: { Source: 'https://github.com/o/r' } }, releases: { '0.1.1': [{ upload_time_iso_8601: '2026-12-24T00:00:00Z' }] } };
  assert.deepEqual(parsePypi(pypi), { version: '0.1.1', date: '2026-12-24', repository: 'https://github.com/o/r' });
  assert.equal(parsePypi({ info: { version: '0.1.1' }, releases: { '0.1.1': [] } }), null, 'a name with no files is not published');
});

test('repository URLs match case-insensitively across git forms', () => {
  assert.ok(repoUrlMatches('git+https://github.com/Avarok-Cybersecurity/Vortex.git', 'avarok-cybersecurity/vortex'));
  assert.ok(!repoUrlMatches('https://github.com/someone/vortex', 'Avarok-Cybersecurity/vortex'));
  assert.ok(!repoUrlMatches(null, 'o/r'));
});

test('package guesses come from the id and the root manifests', () => {
  const g = packageGuesses({ id: 'scribal', cargoToml: '[package]\nname = "scribal-core"\n', packageJson: '{"name":"x","private":true}', pyproject: '[project]\nname = "scribal-md"\n' });
  assert.deepEqual(g.map((p) => `${p.registry}:${p.name}`), ['crates.io:scribal', 'npm:@avarok/scribal', 'pypi:scribal', 'crates.io:scribal-core', 'pypi:scribal-md']);
});

test('palette accents and logo choice', () => {
  assert.equal(parsePalette('{"accent":{"light":"#000000","dark":"#22D3EE"}}'), '#22d3ee');
  assert.equal(parsePalette('{"dark":{"accent":"#fbbf24"}}'), '#fbbf24');
  assert.equal(parsePalette('{"accent":"red"}'), null);
  assert.equal(pickLogo(['assets/logo.svg', 'assets/mark.svg', 'assets/mark-ondark.svg']), 'assets/mark-ondark.svg');
  assert.equal(pickLogo(['assets/logo.svg', 'assets/brand/mark.svg']), 'assets/brand/mark.svg');
  assert.equal(pickLogo(['assets/x.svg']), null);
});
