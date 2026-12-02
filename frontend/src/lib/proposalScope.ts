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

export function supportsPoll(group?: Pick<FundingGroup, 'mechanism'>) {
  return group?.mechanism.kind === 'drep-poll';
}

/** True when moving to `group` must drop the current poll-only `sort`. */
export function dropsPollSort(
  sort: string | null | undefined,
  group?: Pick<FundingGroup, 'mechanism'>,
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
