// build-city --sync-repos: mirror data/sites/<id>.json and data/footers/<id>.md
// into each taking-part project repo as one signed commit and pull request.
//   --dry-run   print what would change; write nothing
//   --apply     clone, commit (signed), push a branch, open a pull request
//   --only a,b  limit to these project ids
// Requires a clean checkout whose HEAD is on origin/main (it is generated_from).
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { identity, refuseOtherAddresses } from '../lib/build/noreply.mjs';
import { repoChanges } from '../lib/build/sync.mjs';

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], ...opts }).trim();

// One commit of `paths` on the current branch, pushed only if every commit since
// `base` has noreply addresses. `sign` is false in the tests alone.
export function commitAndPush({ dir, base, branch, paths, message, sign }) {
  const env = { ...process.env, ...identity() };
  run('git', ['-C', dir, 'add', '--', ...paths]);
  run('git', ['-C', dir, 'commit', '-q', sign ? '-S' : '--no-gpg-sign', '-m', message], { env });
  refuseOtherAddresses(run('git', ['-C', dir, 'log', '--format=%H %ae %ce', `${base}..HEAD`]));
  run('git', ['-C', dir, 'push', '-q', '-u', 'origin', branch]);
}

export function syncRepos({ root, workDir, argv }) {
  const apply = argv.includes('--apply');
  if (apply === argv.includes('--dry-run')) throw new Error('--sync-repos needs exactly one of --dry-run or --apply');
  const onlyArg = argv[argv.indexOf('--only') + 1];
  const only = argv.includes('--only') ? new Set(onlyArg.split(',')) : null;

  if (run('git', ['-C', root, 'status', '--porcelain', '--', 'city.yaml', 'data', 'lib', 'scripts']) !== '') throw new Error('commit city.yaml and the generated files first');
  const head = run('git', ['-C', root, 'rev-parse', 'HEAD']);
  run('git', ['-C', root, 'fetch', '-q', 'origin', 'main']);
  try {
    run('git', ['-C', root, 'merge-base', '--is-ancestor', head, 'origin/main']);
  } catch {
    throw new Error('HEAD is not on origin/main: merge the city.yaml change first');
  }

  const portfolio = JSON.parse(readFileSync(resolve(root, 'data/portfolio.json'), 'utf8'));
  const prs = [];
  for (const p of portfolio.projects.filter((x) => x.repo !== null && (only === null || only.has(x.id)))) {
    const slug = p.repo.replace('https://github.com/', '');
    const siteDoc = JSON.parse(readFileSync(resolve(root, `data/sites/${p.id}.json`), 'utf8'));
    const footer = readFileSync(resolve(root, `data/footers/${p.id}.md`), 'utf8').replace(/\n$/, '');
    const dir = join(workDir, p.id);
    rmSync(dir, { recursive: true, force: true });
    run('git', ['clone', '-q', '--depth', '1', `https://github.com/${slug}.git`, dir]);
    const read = (f) => (existsSync(join(dir, f)) ? readFileSync(join(dir, f), 'utf8') : null);
    const changes = repoChanges({ siteDoc, footer, generatedFrom: head, readme: read('README.md'), currentSite: read('.avarok/site.json') });
    process.stdout.write(`${p.id}: ${changes.length ? changes.map((c) => c.path).join(', ') : 'nothing to change'}\n`);
    if (!apply || changes.length === 0) continue;
    const branch = `city/sync-${head.slice(0, 12)}`;
    const base = run('git', ['-C', dir, 'rev-parse', 'HEAD']);
    run('git', ['-C', dir, 'checkout', '-q', '-b', branch]);
    for (const c of changes) {
      mkdirSync(dirname(join(dir, c.path)), { recursive: true });
      writeFileSync(join(dir, c.path), c.text);
    }
    const message = `chore: sync site inputs and footer from avarok-map\n\nGenerated from city.yaml at Avarok-Cybersecurity/avarok-map@${head}.\nDo not edit these by hand; change city.yaml there.`;
    commitAndPush({ dir, base, branch, paths: changes.map((c) => c.path), message, sign: true });
    const url = run('gh', ['pr', 'create', '-R', slug, '--head', branch, '--title', 'Sync site inputs and footer from avarok-map',
      '--body', `Generated from \`city.yaml\` in Avarok-Cybersecurity/avarok-map at ${head}: ${changes.map((c) => `\`${c.path}\``).join(' and ')}. Do not edit by hand; change \`city.yaml\` there.`]);
    prs.push(url);
    process.stdout.write(`  ${url}\n`);
  }
  return prs;
}
