import type { CycleProposalList } from './cycleProposalList';
import type { FundingGroup } from './fundingGroups';
import {
  cycleSlugs,
  isPaymentRecord,
  recordSorts,
  supportsPoll,
} from './proposalScope';

export type ProposalFilter = FundingGroup['filters'][number];
export type FundingToolbarGroup = Pick<FundingGroup, 'filters' | 'mechanism'> &
  Partial<Pick<FundingGroup, 'slug'>>;

/** Applies toolbar edits to an address. Every edit returns to page 1 unless it sets a valid page. */
export function editProposalQuery(
  address: string,
  changes: Record<string, string | undefined>,
) {
  const next = new URLSearchParams(address);
  for (const [key, value] of Object.entries(changes)) {
    if (value) next.set(key, value);
    else next.delete(key);
  }
  next.set(
    'page',
    changes.page && /^[1-9]\d*$/.test(changes.page) ? changes.page : '1',
  );
  return next;
}

/** Multi-value filters are stored comma-separated in one query value. */
export function filterValues(query: Record<string, string>, key: string) {
  return (query[key] ?? '').split(',').filter(Boolean);
}

export function proposalFilters(
  group: FundingToolbarGroup | undefined,
  label: string,
  linked: string,
  unlinked: string,
): ProposalFilter[] {
  if (group && isPaymentRecord(group.mechanism.kind)) return group.filters;
  return [
    {
      key: 'onchain',
      label,
      values: [
        { value: 'linked', label: linked },
        { value: 'not-linked', label: unlinked },
      ],
    },
    ...(group?.filters ?? []),
  ];
}

export function proposalSorts(group?: Pick<FundingGroup, 'mechanism'>) {
  if (isPaymentRecord(group?.mechanism.kind)) return recordSorts;
  return [
    'updatedAt',
    'alphabetical',
    'budget',
    'conversationRate',
    ...(supportsPoll(group) ? ['pollYesShare', 'pollResponses'] : []),
  ];
}

// The Intersect 2025 budget list is counted from on-chain records, so it is
// the one cycle that reports on-chain wording and submitted-not-imported context.
const onchainCountedCycle = {
  group: 'intersect',
  cycle: '2025-cardano-budget',
};

/** True when that cycle is in the list, alone or with others. */
export function countsOnchainRecords(
  result: Pick<CycleProposalList, 'group' | 'cycle'>,
) {
  return (
    result.group === onchainCountedCycle.group &&
    cycleSlugs(result.cycle).includes(onchainCountedCycle.cycle)
  );
}
