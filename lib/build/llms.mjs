// llms.txt (https://llmstxt.org): the city as plain Markdown for language
// models. Derived only from portfolio.json; every line is a sourced fact.
import { replacedText } from '../render/card.mjs';

const STATUS = { launched: 'launched', active: 'launched, in active development', pending: 'in development' };

export function llmsTxt(portfolio) {
  const out = [`# ${portfolio.title}`, '', `> ${portfolio.subtitle}. Published by ${portfolio.publisher.name} (${portfolio.publisher.url}).`, ''];
  const stats = portfolio.live_stats ? ` Live download and usage statistics: ${portfolio.live_stats}.` : '';
  out.push(`Data as of ${portfolio.as_of}. Machine-readable: data/projects.json in https://github.com/Avarok-Cybersecurity/avarok-map.${stats}`, '');
  for (const c of portfolio.categories) {
    out.push(`## ${c.title}`, '', c.subtitle, '');
    for (const p of portfolio.projects.filter((x) => x.category === c.id)) {
      const url = p.site ?? p.repo;
      const name = url ? `[${p.name}](${url})` : p.name;
      const extra = [STATUS[p.status]];
      if (p.replaces.length) extra.push(`replaces ${replacedText(p.replaces)}`);
      if (p.dependencies) extra.push(p.dependencies.summary);
      if (p.site && p.repo) extra.push(`source: ${p.repo}`);
      out.push(`- ${name}: ${p.headline.replace(/\.$/, '')}. ${cap(extra.join('; '))}.`);
    }
    out.push('');
  }
  return `${out.join('\n').trimEnd()}\n`;
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
