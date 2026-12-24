// Status derivation. "Now" is never the wall clock: it is `asOf`, the newest
// commit date across every collected project, so the same inputs always give
// the same statuses.

const DAY_MS = 86_400_000;

export function daysBetween(fromIso, toIso) {
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) throw new Error(`daysBetween: bad dates ${fromIso}, ${toIso}`);
  return Math.round((b - a) / DAY_MS);
}

export function computeAsOf(dates) {
  const valid = dates.filter((d) => typeof d === 'string');
  if (valid.length === 0) throw new Error('computeAsOf: no commit dates collected');
  return [...valid].sort().at(-1);
}

// launched: published on a registry, deployed (site answers), or released on GitHub.
// active:   launched, with a commit within `windowDays` of asOf.
// pending:  otherwise.
export function deriveStatus({ published, deployed, released, lastCommitDate, asOf, windowDays }) {
  const launched = published || deployed || released;
  if (!launched) return { status: 'pending', reason: 'not yet published, released or deployed' };
  const reasons = [published && 'published', deployed && 'deployed', released && 'released'].filter(Boolean);
  if (lastCommitDate && daysBetween(lastCommitDate, asOf) <= windowDays) {
    return { status: 'active', reason: `${reasons.join(', ')}; commit within ${windowDays} days` };
  }
  return { status: 'launched', reason: reasons.join(', ') };
}

// city.yaml's override first, then derivation from the collected data.
export function resolveStatus({ override, derived }) {
  if (override) return { status: override, source: 'city', reason: 'set in city.yaml' };
  return { status: derived.status, source: 'derived', reason: derived.reason };
}
