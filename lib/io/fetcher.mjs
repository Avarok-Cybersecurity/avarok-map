// The only network and fixture I/O in the collector. A fetcher is
//   get(url, { accept }) -> Promise<{ status, contentType, body: Buffer }>
//   status(url)          -> Promise<number>   (a GET whose body is discarded)
// Business logic receives one; tests pass the replay fetcher.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export function httpFetcher({ userAgent, githubToken, timeoutMs }) {
  if (!userAgent) throw new Error('httpFetcher: userAgent is required');
  if (!Number.isInteger(timeoutMs)) throw new Error('httpFetcher: timeoutMs is required');
  return {
    async get(url, { accept }) {
      const headers = { 'user-agent': userAgent, accept };
      if (githubToken && new URL(url).hostname === 'api.github.com') {
        headers.authorization = `Bearer ${githubToken}`;
        headers['x-github-api-version'] = '2022-11-28';
      }
      try {
        const res = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) });
        const body = Buffer.from(await res.arrayBuffer());
        return { status: res.status, contentType: res.headers.get('content-type') ?? '', body };
      } catch (error) {
        // A transport failure is an observation (status 0), recorded like any answer.
        return { status: 0, contentType: '', body: Buffer.from(String(error?.cause?.code ?? error?.name ?? 'error')) };
      }
    },
    async status(url) {
      return (await this.get(url, { accept: 'text/html' })).status;
    },
  };
}

export function fixtureKey(url, accept) {
  return createHash('sha256').update(`${accept}\n${url}`).digest('hex').slice(0, 32);
}

export function recordingFetcher(inner, dir) {
  mkdirSync(dir, { recursive: true });
  return {
    async get(url, opts) {
      const res = await inner.get(url, opts);
      const record = {
        url,
        accept: opts.accept,
        status: res.status,
        contentType: res.contentType,
        bodyBase64: res.body.toString('base64'),
      };
      writeFileSync(join(dir, `${fixtureKey(url, opts.accept)}.json`), `${JSON.stringify(record, null, 1)}\n`);
      return res;
    },
    async status(url) {
      const status = await inner.status(url);
      const record = { url, accept: 'status', status, contentType: '', bodyBase64: '' };
      writeFileSync(join(dir, `${fixtureKey(url, 'status')}.json`), `${JSON.stringify(record, null, 1)}\n`);
      return status;
    },
  };
}

export function replayFetcher(dir) {
  return {
    async get(url, { accept }) {
      const file = join(dir, `${fixtureKey(url, accept)}.json`);
      if (!existsSync(file)) throw new Error(`replay: no fixture for ${url} (${accept})`);
      const r = JSON.parse(readFileSync(file, 'utf8'));
      return { status: r.status, contentType: r.contentType, body: Buffer.from(r.bodyBase64, 'base64') };
    },
    async status(url) {
      return (await this.get(url, { accept: 'status' })).status;
    },
  };
}
