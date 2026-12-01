import { bech32 } from 'bech32';
import type { VoterGovActions } from '../../../types/api';
import {
  IMPACT_ACTION_TYPES,
  type ImpactPeriod,
} from '../../../types/voter-impact';
import { votesRow, VOTES_DREP } from './votes';
export const IMPACT_ADDRESS = bech32.encode(
  'stake_test',
  bech32.toWords([0xe0, ...Array(28).fill(1)]),
  128,
);
export const OTHER_DREP = 'drep1other';
export const impactPeriod = (
  overrides: Partial<ImpactPeriod> = {},
): ImpactPeriod => ({
  id: 'period-1',
  kind: 'drep',
  drep_id: VOTES_DREP,
  drep_name: 'Ada Lovelace',
  start: '2026-01-01T00:00:00Z',
  end: null,
  start_epoch: 571,
  end_epoch: null,
  is_current: true,
  usable: true,
  ...overrides,
});
export function impactRow(index = 1): VoterGovActions['data'][number] {
  const { rationale: _r, ...row } = votesRow(index);
  return {
    ...row,
    view: VOTES_DREP,
    drep_name: 'Ada Lovelace',
    row_kind: 'cast',
    voter: VOTES_DREP,
    counted_epoch: null,
    delegation_period: impactPeriod(),
    metadata: null,
    url: null,
    drep_id: VOTES_DREP,
  };
}
export function impactPage(): VoterGovActions {
  return {
    data: [impactRow()],
    currentPage: 1,
    totalItems: 37,
    itemsPerPage: 5,
    totalPages: 8,
    current_delegation: {
      kind: 'drep',
      drep_id: VOTES_DREP,
      source: 'blockfrost',
    },
    periods: [
      impactPeriod(),
      impactPeriod({
        id: 'period-2',
        drep_id: OTHER_DREP,
        drep_name: null,
        is_current: false,
        end_epoch: 570,
      }),
    ],
    history: { coverage: 'complete', reason: null, state: 'delegated' },
    summary: {
      actions: 36,
      dreps: 2,
      byAutomatic: [],
      byDrep: [
        {
          drep_id: VOTES_DREP,
          drep_name: 'Ada Lovelace',
          actions: 24,
          is_current: true,
        },
        {
          drep_id: OTHER_DREP,
          drep_name: null,
          actions: 13,
          is_current: false,
        },
      ],
    },
    aggregates: {
      reason: null,
      byType: IMPACT_ACTION_TYPES.map((type) => ({
        type,
        yes: 2,
        no: 1,
        abstain: 0,
        noVote: 1,
        total: 4,
      })),
      treasury: {
        yes: { lovelace: '1000001', count: 1 },
        no: { lovelace: '2000002', count: 2 },
        abstainedOrNoVote: { lovelace: '3000003', count: 3 },
        total: { lovelace: '6000006', count: 6 },
      },
    },
    updatedAt: new Date().toISOString(),
    epoch: 600,
    chainEpoch: 600,
  };
}
