// The README "more software" footer, from the owner's template:
//   ---
//   Enjoy superior, free, open-source, non-GPL licensed software? Consider following <author>
//   ([GitHub](...) ◆ [thomaspbraun.com](...) ◆ <other profiles>).
//   Here's a list of more software: [name](url) (tagline) ◆ ...
// The markers sit inside the first and last lines, so splicing the footer into a
// README never changes its line count (some repos cap README length).
import { network } from './sites.mjs';

export const BEGIN = '<!-- more-software:begin -->';
export const END = '<!-- more-software:end -->';

export function footerMarkdown(portfolio, selfId) {
  const { author } = portfolio;
  const github = author.profiles.find((p) => p.label === 'GitHub');
  if (!github) throw new Error('the author has no GitHub profile in their career file');
  const host = new URL(author.website).host;
  const links = [github, { label: host, url: author.website }, ...author.profiles.filter((p) => p !== github)]
    .map((p) => `[${p.label}](${p.url})`).join(' ◆ ');
  const more = network(portfolio, selfId).map((n) => `[${n.name}](${n.site}) (${n.tagline})`).join(' ◆ ');
  return [
    `${BEGIN}Enjoy superior, free, open-source, non-GPL licensed software? Consider following ${author.name}`,
    `(${links}).`,
    `Here's a list of more software: ${more}${END}`,
  ].join('\n');
}

const LEGACY_START = 'Enjoy superior, free, open-source, non-GPL licensed software?';

// README text + footer -> README text with the footer in place. Replaces the
// marked block, else the unmarked legacy footer (its three lines), else appends
// after a rule. Throws rather than guess when the README is ambiguous.
export function spliceFooter(readme, footer) {
  const b = readme.indexOf(BEGIN);
  const e = readme.indexOf(END);
  if (b !== -1 || e !== -1) {
    if (b === -1 || e === -1 || e < b || readme.indexOf(BEGIN, b + 1) !== -1) throw new Error('README has unbalanced more-software markers');
    return readme.slice(0, b) + footer + readme.slice(e + END.length);
  }
  const lines = readme.split('\n');
  const starts = lines.map((l, i) => (l.startsWith(LEGACY_START) ? i : -1)).filter((i) => i !== -1);
  if (starts.length > 1) throw new Error('README has more than one legacy footer');
  if (starts.length === 1) {
    const i = starts[0];
    const end = lines.findIndex((l, j) => j > i && l.startsWith("Here's a list of more software:"));
    if (end === -1 || end > i + 2) throw new Error('README legacy footer is not in the template shape');
    return [...lines.slice(0, i), footer, ...lines.slice(end + 1)].join('\n');
  }
  const body = readme.replace(/\n*$/, '');
  return `${body}\n\n---\n${footer}\n`;
}
