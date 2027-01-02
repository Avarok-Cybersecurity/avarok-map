import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { identity, refuseOtherAddresses } from '../lib/build/noreply.mjs';
import { commitAndPush } from '../scripts/sync-repos.mjs';

const ID = '1+someone@users.noreply.github.com';

test('only noreply addresses pass, for the author and the committer', () => {
  refuseOtherAddresses(`abc ${ID} ${ID}\ndef ${ID} noreply@github.com\n`);
  for (const [a, c] of [['me@example.com', ID], [ID, 'me@example.com'], ['', ID], [ID, `${ID}.example.com`], ['me@users.noreply.github.com.example.com', ID], ['me@noreply.github.com', ID]]) {
    assert.throws(() => refuseOtherAddresses(`abc ${ID} ${ID}\ndef ${a} ${c}`), (e) => /commit def/.test(e.message) && !/example/.test(e.message));
  }
  assert.throws(() => refuseOtherAddresses(''), /no commit/);
  assert.throws(() => identity({ name: 'x', email: 'me@example.com' }), /noreply/);
});

test('a clone with another address set still pushes the noreply one, and nothing else', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'noreply-'));
  try {
    const [origin, dir] = [join(tmp, 'origin.git'), join(tmp, 'clone')];
    const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    git('init', '-q', '--bare', '-b', 'main', origin);
    git('init', '-q', '-b', 'main', dir);
    git('-C', dir, 'remote', 'add', 'origin', origin);
    git('-C', dir, 'config', 'user.name', 'Someone');
    git('-C', dir, 'config', 'user.email', 'me@example.com');
    git('-C', dir, '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', 'first');
    git('-C', dir, 'push', '-q', 'origin', 'main');
    git('-C', dir, 'fetch', '-q', 'origin');
    const base = git('-C', dir, 'rev-parse', 'HEAD');

    git('-C', dir, 'checkout', '-q', '-b', 'good');
    writeFileSync(join(dir, 'a'), 'a');
    commitAndPush({ dir, base, branch: 'good', paths: ['a'], message: 'second', sign: false });
    assert.match(git('-C', origin, 'log', '-1', '--format=%ae %ce', 'good'), /^(\S+@users\.noreply\.github\.com) \1$/);

    git('-C', dir, 'checkout', '-q', '-b', 'bad', base);
    git('-C', dir, '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', 'from elsewhere');
    writeFileSync(join(dir, 'b'), 'b');
    assert.throws(() => commitAndPush({ dir, base, branch: 'bad', paths: ['b'], message: 'third', sign: false }), /not pushed/);
    assert.equal(git('-C', origin, 'branch', '--list', 'bad'), '');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
