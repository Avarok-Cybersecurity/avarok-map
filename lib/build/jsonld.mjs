// One schema.org JSON-LD document per public project, for its site to embed.
// Typed SoftwareApplication + Product; what it replaces is stated with
// isSimilarTo and mentions (never isBasedOn: nothing is derived from the
// original). Derived only from portfolio.json.
export function projectJsonLd(p, publisher) {
  const url = p.site ?? p.repo;
  if (url === null) return null;
  const sameAs = [p.repo, ...p.packages.map((k) => k.url)].filter((u) => u !== null && u !== url);
  const version = p.packages[0]?.version ?? p.latest_release?.tag.replace(/^v/, '') ?? null;
  const similar = p.replaces.map((r) => ({ '@type': ['SoftwareApplication', 'Product'], name: r.name, url: r.url }));
  const doc = {
    '@context': 'https://schema.org',
    '@type': ['SoftwareApplication', 'Product'],
    '@id': `${url.replace(/\/$/, '')}#software`,
    name: p.name,
    description: p.headline,
    url,
    applicationCategory: 'DeveloperApplication',
    publisher: { '@type': 'Organization', name: publisher.name, url: publisher.url },
    brand: { '@type': 'Brand', name: publisher.name },
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  };
  if (sameAs.length) doc.sameAs = sameAs;
  if (version !== null) doc.softwareVersion = version;
  if (p.last_commit) doc.dateModified = p.last_commit.date.slice(0, 10);
  if (similar.length) {
    doc.isSimilarTo = similar;
    doc.mentions = similar;
  }
  return doc;
}

export function jsonLdFiles(portfolio) {
  return portfolio.projects
    .map((p) => ({ id: p.id, doc: projectJsonLd(p, portfolio.publisher) }))
    .filter((x) => x.doc !== null);
}
