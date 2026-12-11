import type { CycleProposalList } from './cycleProposalList';
import type { FundingGroup } from './fundingGroups';

const shared = new Set([
  'group',
  'cycle',
  'search',
  'sort',
  'order',
  'page',
  'onchain',
]);

// Poll-only sorts are rejected by the list API outside DRep-poll groups.
const pollSorts = new Set(['pollYesShare', 'pollResponses']);

export function isPollMechanism(kind: string | undefined) {
  return kind === 'drep-poll';
}

export function supportsPoll(group?: { mechanism?: { kind: string } }) {
  return isPollMechanism(group?.mechanism?.kind);
}

/** True when moving to `group` must drop the current poll-only `sort`. */
export function dropsPollSort(
  sort: string | null | undefined,
  group?: { mechanism?: { kind: string } },
) {
  return pollSorts.has(sort ?? '') && !supportsPoll(group);
}

/** Flattens Next search params with the list reader's last-value semantics. */
export function proposalQuery(
  params: Record<string, string | string[] | undefined>,
): string {
  const query = new URLSearchParams();
  for (const [key, raw] of Object.entries(params)) {
    const value = Array.isArray(raw) ? raw.at(-1) : raw;
    if (value !== undefined) query.set(key, value);
  }
  return query.toString();
}

export function changeProposalScope(
  address: string,
  key: string,
  value: string,
  target?: Pick<FundingGroup, 'defaultCycle' | 'mechanism'>,
) {
  const next = new URLSearchParams(address);
  if (value) next.set(key, value);
  else next.delete(key);
  if (key !== 'page') next.delete('page');
  if (key === 'group') {
    if (dropsPollSort(next.get('sort'), target)) next.delete('sort');
    if (target?.defaultCycle) next.set('cycle', target.defaultCycle);
    else next.delete('cycle');
    for (const name of [...next.keys()])
      if (!shared.has(name)) next.delete(name);
  }
  return next.toString();
}

export function correctedProposalAddress(
  address: string,
  result: Pick<CycleProposalList, 'group' | 'cycle' | 'droppedFilters'>,
) {
  const next = new URLSearchParams(address);
  next.set('group', result.group);
  if (result.cycle) next.set('cycle', result.cycle);
  else next.delete('cycle');
  for (const key of result.droppedFilters) next.delete(key);
  return next.toString();
}

/** The list API's default group when the address names none or an unknown one. */
export const DEFAULT_FUNDING_GROUP = 'intersect';

/**
 * Resolves the group/cycle the list API will serve for `query`, from the menu
 * alone, so group/cycle-only reads do not wait on (or refetch with) filtered
 * list reads. Mirrors CycleProposalsService.resolve: an unknown group falls
 * back to the default group and its default cycle, ignoring the requested cycle.
 */
export function resolveProposalScope<
  G extends Pick<FundingGroup, 'slug' | 'defaultCycle'> & {
    cycles: readonly { slug: string }[];
  },
>(groups: readonly G[] | undefined, query: { group?: string; cycle?: string }) {
  const requested = query.group ?? DEFAULT_FUNDING_GROUP;
  const exact = groups?.find((g) => g.slug === requested);
  const group = exact ?? groups?.find((g) => g.slug === DEFAULT_FUNDING_GROUP);
  const cycles: readonly G['cycles'][number][] = group?.cycles ?? [];
  const cycle =
    (exact && cycles.find((c) => c.slug === query.cycle)) ||
    cycles.find((c) => c.slug === group?.defaultCycle);
  return { group, cycle };
}
