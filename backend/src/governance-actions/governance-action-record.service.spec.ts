import { ConfigService } from '@nestjs/config';
import { expect, test, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import type { GovernanceService } from 'src/governance/governance.service';
import { GovernanceActionRecordService } from './governance-action-record.service';
import type { GatewayVotes } from 'src/governance/gateway-votes';
import type { TallyEnvelope } from 'src/governance/governance-tally-source';
import type { IndexedAction } from './governance-action-record.sql';
import { readActionRecord } from './action-record';
import type { GatewayActions } from 'src/governance/gateway-actions';
vi.mock('./action-record', () => ({ readActionRecord: vi.fn() }));
const tallies = vi.fn<GatewayVotes['tallies']>();
const votes = { tallies } as unknown as GatewayVotes;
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
  tallies.mockResolvedValue(
    new Map<string, TallyEnvelope>([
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
    new ConfigService({ CARDANO_NETWORK: '' }),
    {} as GatewayActions,
    votes,
  );
  const record = await service.read(`${hash}#0`);
  expect(tallies).toHaveBeenCalledWith([action.id], {
    includeCommitteeNonVoters: true,
    includeUnavailable: true,
  });
  expect(record.votes.tallyState).toBe('open');
  expect(record.anchor).toEqual({
    url: action.anchor_url,
    hash: action.anchor_hash,
    state: 'match',
    abstract: action.abstract,
    motivation: action.motivation,
    rationale: action.rationale,
  });
});

test.each(['unknown', 'unavailable'] as const)(
  'keeps the action record when the tally is %s',
  async (tallyState) => {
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
    tallies.mockResolvedValue(
      tallyState === 'unavailable'
        ? new Map([['gov_action1new', null]])
        : new Map(),
    );
    const service = new GovernanceActionRecordService(
      { query: vi.fn(async () => []) } as unknown as DataSource,
      { getChainEpoch: async () => 100 } as unknown as GovernanceService,
      new ConfigService({ CARDANO_NETWORK: '' }),
      {} as GatewayActions,
      votes,
    );
    const record = await service.read(`${hash}#0`);
    expect(record.title).toBe('Submitted after the last tally');
    expect(record.votes).toEqual({
      tallies: [],
      votingBodies: [],
      evaluationEpoch: null,
      tallyState,
      bootstrapPhase: null,
      securityRelevant: null,
      cast: [],
    });
  },
);
