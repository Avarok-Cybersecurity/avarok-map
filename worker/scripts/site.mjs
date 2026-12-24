// The page's author link and structured data, rendered from avarok-map's
// data/portfolio.json into public/index.html. Pure: strings in, string out.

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
