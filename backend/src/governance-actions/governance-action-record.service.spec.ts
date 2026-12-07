import { ConfigService } from '@nestjs/config';
import { expect, test, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import type { GovernanceService } from 'src/governance/governance.service';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { GovernanceActionRecordService } from './governance-action-record.service';
import { loadGovernanceTallies } from 'src/governance/governance-tally-source';
import type { IndexedAction } from './governance-action-record.sql';
import { readActionRecord } from './action-record';
import type { GatewayActions } from 'src/governance/gateway-actions';
vi.mock('./action-record', () => ({ readActionRecord: vi.fn() }));
vi.mock('src/governance/governance-tally-source', () => ({
  loadGovernanceTallies: vi.fn(),
}));
vi.mock('./governance-action-funding', async (original) => ({
  ...(await original<typeof import('./governance-action-funding')>()),
  readActionFunding: vi.fn(async () => ({
    proposals: [],
    origin: { kind: 'none', proposals: [], mandates: [] },
  })),
}));
test('the record API carries all narrative fields without changing the original anchor identity', async () => {
  const hash = 'a'.repeat(64);
  const action: IndexedAction = {
    id: `${hash}#0`,
    tx_hash: hash,
    cert_index: 0,
    type: 'info',
    status: 'voting',
    title: 'Published title',
    abstract: 'Complete abstract',
    motivation: 'Complete motivation',
    rationale: 'Complete rationale',
    anchor_url: 'ipfs://published-cid',
    anchor_hash: 'published-hash',
    anchor_state: 'match',
    deposit_lovelace: null,
    return_stake_address: null,
    block_time: null,
    submission_epoch: 90,
    expiration_epoch: 103,
    ratified_epoch: null,
    enacted_epoch: null,
    expired_epoch: null,
    dropped_epoch: null,
    facts_version: 1,
    withdrawal_total_lovelace: null,
    withdrawals: [],
    boundaries: [],
    updated_at: null,
    epoch: null,
  };
  vi.mocked(loadGovernanceTallies).mockResolvedValue(
    new Map([
      [
        action.id,
        {
          drep_yes_count: 0,
          drep_no_count: 0,
          drep_abstain_count: 0,
          drep_yes_stake: null,
          drep_no_stake: null,
          drep_abstain_stake: null,
          drep_total_active_stake: null,
          spo_yes_count: 0,
          spo_no_count: 0,
          spo_abstain_count: 0,
          cc_yes_count: 0,
          cc_no_count: 0,
          cc_abstain_count: 0,
          voteCounts: {},
          tallies: [],
          votingBodies: [],
          evaluationEpoch: 100,
          tallyState: 'open',
          bootstrapPhase: false,
          securityRelevant: false,
          committeeDidNotVote: null,
        },
      ],
    ]),
  );
  vi.mocked(readActionRecord).mockResolvedValue(action);
  const service = new GovernanceActionRecordService(
    { query: vi.fn(async () => []) } as unknown as DataSource,
    { getChainEpoch: async () => 100 } as unknown as GovernanceService,
    {} as BlockfrostService,
    new ConfigService({ CARDANO_NETWORK: '' }),
    {} as GatewayActions,
  );
  expect((await service.read(`${hash}#0`)).anchor).toEqual({
    url: action.anchor_url,
    hash: action.anchor_hash,
    state: 'match',
    abstract: action.abstract,
    motivation: action.motivation,
    rationale: action.rationale,
  });
});

test('an action without a tally yet keeps its record and reports the votes as unknown, never zero', async () => {
  const hash = 'b'.repeat(64);
  vi.mocked(readActionRecord).mockResolvedValue({
    id: 'gov_action1new',
    tx_hash: hash,
    cert_index: 0,
    type: 'info',
    status: 'voting',
    title: 'Submitted after the last tally',
    abstract: null,
    motivation: null,
    rationale: null,
    anchor_url: null,
    anchor_hash: null,
    anchor_state: null,
    deposit_lovelace: null,
    return_stake_address: null,
    block_time: null,
    submission_epoch: 99,
    expiration_epoch: 105,
    ratified_epoch: null,
    enacted_epoch: null,
    expired_epoch: null,
    dropped_epoch: null,
    facts_version: 1,
    withdrawal_total_lovelace: null,
    withdrawals: [],
    boundaries: [],
    updated_at: null,
    epoch: null,
  });
  vi.mocked(loadGovernanceTallies).mockResolvedValue(new Map());
  const service = new GovernanceActionRecordService(
    { query: vi.fn(async () => []) } as unknown as DataSource,
    { getChainEpoch: async () => 100 } as unknown as GovernanceService,
    {} as BlockfrostService,
    new ConfigService({ CARDANO_NETWORK: '' }),
    {} as GatewayActions,
  );
  const record = await service.read(`${hash}#0`);
  expect(record.title).toBe('Submitted after the last tally');
  expect(record.votes).toEqual({
    tallies: [],
    votingBodies: [],
    evaluationEpoch: null,
    tallyState: 'unknown',
    bootstrapPhase: null,
    securityRelevant: null,
    cast: [],
  });
});
