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

/** Payments from before governance: a closed record, with no vote and no governance action. */
export function isPaymentRecord(kind: string | undefined) {
  return kind === 'genesis-keys';
}
/** The cycles of an address, which holds them comma-separated. */
export function cycleSlugs(value: string | null | undefined) {
  return [...new Set((value ?? '').split(',').filter(Boolean))];
}

/** What such a record can be sorted by. The date comes first, as for every group. */
export const recordSorts = ['updatedAt', 'budget'];

// Poll-only sorts are rejected by the list API outside DRep-poll groups.
const pollSorts = new Set(['pollYesShare', 'pollResponses']);

export function isPollMechanism(kind: string | undefined) {
  return kind === 'drep-poll';
}

export function supportsPoll(group?: { mechanism?: { kind: string } }) {
  return isPollMechanism(group?.mechanism?.kind);
}

/** True when `group` cannot be sorted by the current `sort`, so moving to it must drop that. */
export function dropsSort(
  sort: string | null | undefined,
  group?: { mechanism?: { kind: string } },
) {
  if (isPaymentRecord(group?.mechanism?.kind))
    return Boolean(sort) && !recordSorts.includes(sort!);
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
    if (dropsSort(next.get('sort'), target)) next.delete('sort');
    if (isPaymentRecord(target?.mechanism.kind)) next.delete('onchain');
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
 * Resolves the group and cycles the list API will serve for `query`, from the menu
 * alone, so group/cycle-only reads do not wait on (or refetch with) filtered
 * list reads. Mirrors CycleProposalsService.resolve: an unknown group falls
 * back to the default group and its default cycle, ignoring the requested cycles.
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
  const find = (slugs: string[]) =>
    slugs.flatMap((slug) => cycles.find((c) => c.slug === slug) ?? []);
  const requestedCycles = exact ? find(cycleSlugs(query.cycle)) : [];
  return {
    group,
    cycles: requestedCycles.length
      ? requestedCycles
      : find(cycleSlugs(group?.defaultCycle)),
  };
}
