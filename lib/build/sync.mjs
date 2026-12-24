// What `build-city --sync-repos` changes in one project repo. Pure: current
// file contents in, files to write out (or none). The script does the git work.
import { canonicalJson } from '../canonical-json.mjs';
import { BEGIN, spliceFooter } from './footer.mjs';

const LEGACY = 'Enjoy superior, free, open-source, non-GPL licensed software?';

// A repo takes part when it has a site to build or its README already carries
// the footer (marked or in the template's legacy form). Others are left alone.
export function takesPart(siteDoc, readme) {
  return siteDoc.site_design !== null || (readme !== null && (readme.includes(BEGIN) || readme.includes(LEGACY)));
}

export function repoChanges({ siteDoc, footer, generatedFrom, readme, currentSite }) {
  if (!/^[0-9a-f]{40}$/.test(generatedFrom)) throw new Error('generated_from must be a full avarok-map commit');
  if (!takesPart(siteDoc, readme)) return [];
  const changes = [];
  const site = canonicalJson({ ...siteDoc, generated_from: generatedFrom });
  if (!sameIgnoringCommit(currentSite, site)) changes.push({ path: '.avarok/site.json', text: site });
  if (readme !== null) {
    const next = spliceFooter(readme, footer);
    if (next.split('\n').length > readme.split('\n').length + 3) throw new Error('footer splice grew the README unexpectedly');
    if (next !== readme) changes.push({ path: 'README.md', text: next });
  }
  return changes;
}

// A new avarok-map commit alone is not a change worth a pull request.
function sameIgnoringCommit(current, next) {
  if (current === null) return false;
  try {
    const a = JSON.parse(current);
    const b = JSON.parse(next);
    delete a.generated_from;
    delete b.generated_from;
    return canonicalJson(a) === canonicalJson(b);
  } catch {
    return false;
  }
}
