// The page's author link and structured data, rendered from avarok-map's
// data/portfolio.json into public/index.html, and the files of the first view.
// Pure: strings in, strings out.
import { createHash } from 'node:crypto';

const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// JSON inside <script> must not be able to close the element.
const scriptJson = (x) => JSON.stringify(x).replace(/</g, '\\u003c');

function httpsUrl(value, what) {
  let u;
  try {
    u = new URL(value);
  } catch {
    throw new Error(`${what} is not a URL`);
  }
  if (u.protocol !== 'https:') throw new Error(`${what} must be https`);
  return u.pathname === '/' && u.search === '' && u.hash === '' ? u.origin : u.href;
}

// The site's URL, from the Worker's custom-domain route.
export function siteUrlOf(wrangler) {
  const route = wrangler.routes?.find((r) => r.custom_domain === true);
  if (!route || !/^[a-z0-9.-]+$/.test(route.pattern)) throw new Error('wrangler.base.json needs one custom-domain route');
  return `https://${route.pattern}/`;
}

// Puts the style sheets and the starting script into the page itself: the first
// paint then waits for one answer from the server, not for two in a row. The
// script is allowed by its hash. read: file name -> text.
export function inlineFirstView({ html, headers }, read) {
  let out = html;
  const put = (link, tag, open) => {
    if (out.search(link) === -1) throw new Error(`index.html has no ${tag} to put in place`);
    out = out.replace(link, (_, file) => {
      const text = `\n${read(file)}`;
      if (new RegExp(`</${tag}`, 'i').test(text)) throw new Error(`${file} would close its own <${tag}>`);
      return `${open}${text}</${tag}>`;
    });
  };
  put(/<link rel="stylesheet" href="\/([a-z-]+\.css)">/g, 'style', '<style>');
  put(/<script type="module" src="\/(start\.js)"><\/script>/, 'script', '<script type="module">');
  if (headers.split(START_HASH).length !== 2) throw new Error(`_headers must hold ${START_HASH} exactly once`);
  const hash = createHash('sha256').update(`\n${read('start.js')}`).digest('base64');
  return { html: out, headers: headers.replace(START_HASH, `sha256-${hash}`) };
}
const START_HASH = 'sha256-<start.js>';

export function renderIndex(html, { siteUrl, portfolio }) {
  const a = portfolio?.author;
  if (typeof a?.name !== 'string' || a.name === '') throw new Error('portfolio.json has no author name');
  const authorUrl = httpsUrl(a.website, 'portfolio.json author.website');
  const pub = portfolio.publisher;
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: 'Avarok city: the software city, measured live',
    url: siteUrl,
    description: 'Live download, star, dependent and release statistics for every Avarok open-source project.',
    author: { '@type': 'Person', name: a.name, url: authorUrl, sameAs: [authorUrl] },
    publisher: { '@type': 'Organization', name: String(pub.name), url: httpsUrl(pub.url, 'portfolio.json publisher.url') },
  };
  const parts = {
    '<!-- site-url -->': escHtml(siteUrl),
    '<!-- json-ld -->': `<script type="application/ld+json">${scriptJson(ld)}</script>`,
    '<!-- author -->': `<a href="${escHtml(authorUrl)}" rel="author">${escHtml(a.name)}</a>`,
  };
  let out = html;
  for (const [mark, value] of Object.entries(parts)) {
    if (out.split(mark).length !== 2) throw new Error(`index.html must hold ${mark} exactly once`);
    out = out.replace(mark, () => value);
  }
  return out;
}
