#!/usr/bin/env node
// Commits the given files to the current branch through GitHub's Git Data API,
// so the commit is signed by GitHub and shows as verified. Used by CI only.
//   node scripts/commit-via-api.mjs "<message>" <file>...
// Needs GITHUB_TOKEN (contents: write), GITHUB_REPOSITORY and GITHUB_REF_NAME.
import { readFileSync } from 'node:fs';

const [message, ...files] = process.argv.slice(2);
const { GITHUB_TOKEN: token, GITHUB_REPOSITORY: repo, GITHUB_REF_NAME: branch } = process.env;
if (!message || files.length === 0) throw new Error('usage: commit-via-api.mjs "<message>" <file>...');
if (!token || !repo || !branch) throw new Error('GITHUB_TOKEN, GITHUB_REPOSITORY and GITHUB_REF_NAME are required');

async function gh(method, path, body) {
  const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

const ref = await gh('GET', `/git/ref/heads/${branch}`);
const parent = await gh('GET', `/git/commits/${ref.object.sha}`);
const tree = [];
for (const path of files) {
  const blob = await gh('POST', '/git/blobs', { content: readFileSync(path).toString('base64'), encoding: 'base64' });
  tree.push({ path, mode: '100644', type: 'blob', sha: blob.sha });
}
const newTree = await gh('POST', '/git/trees', { base_tree: parent.tree.sha, tree });
const commit = await gh('POST', '/git/commits', { message, tree: newTree.sha, parents: [ref.object.sha] });
await gh('PATCH', `/git/refs/heads/${branch}`, { sha: commit.sha, force: false });
process.stdout.write(`committed ${commit.sha} (${files.join(', ')})\n`);
