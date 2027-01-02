import { runtimeFixture } from '../runtime-config/runtime-config.fixture';
import { ConfigService } from '@nestjs/config';
import { expect, test, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import type { GovernanceService } from 'src/governance/governance.service';
import { GovernanceActionRecordService } from './governance-action-record.service';
import type { GatewayVotes } from 'src/governance/gateway-votes';
import type { TallyEnvelope } from 'src/governance/governance-tally-source';
import type { ActionForceService } from './action-force.service';
import type { IndexedAction } from './governance-action-record.sql';
import { readActionRecord } from './action-record';
import type { GatewayActions } from 'src/governance/gateway-actions';
import { readActionTracking } from '../treasury-matches/action-tracking.reader';
import { readActionEntity } from '../entity-registry/entity-attribution.reader';
vi.mock('./action-record', () => ({ readActionRecord: vi.fn() }));
vi.mock('../entity-registry/entity-attribution.reader', () => ({
  readActionEntity: vi.fn(async () => null),
}));
const tallies = vi.fn<GatewayVotes['tallies']>();
const votes = { tallies } as unknown as GatewayVotes;
vi.mock('../treasury-matches/action-tracking.reader', () => ({
  readActionTracking: vi.fn(),
}));
vi.mock('./governance-action-funding', async (original) => ({
  ...(await original<typeof import('./governance-action-funding')>()),
  readActionFunding: vi.fn(async () => ({
    proposals: [],
    origin: { kind: 'none', proposals: [], mandates: [] },
  })),
}));
const readForce = vi.fn<ActionForceService['read']>();
const forces = { read: readForce } as unknown as ActionForceService;
const unavailableStake = {
  yesStakeLovelace: null,
  noStakeLovelace: null,
  abstainStakeLovelace: null,
  didNotVoteStakeLovelace: null,
};

test('the record carries narrative, ballot counts, and snapshot stake for an Info action', async () => {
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
          tallies: [
            {
              body: 'drep',
              yes: 2,
              no: 1,
              abstain: 0,
              yesStakeLovelace: '9007199254740993',
              noStakeLovelace: '70',
              abstainStakeLovelace: '0',
              yesPercentage: 10,
              noPercentage: 90,
              explicitNoPercentage: 1,
              threshold: null,
              membersSeated: null,
              seatedYes: null,
              seatedNo: null,
              seatedAbstain: null,
              seatedNotVoted: null,
              availability: [],
            },
            {
              body: 'spo',
              yes: 0,
              no: 0,
              abstain: 1,
              yesStakeLovelace: null,
              noStakeLovelace: null,
              abstainStakeLovelace: null,
              yesPercentage: null,
              noPercentage: null,
              explicitNoPercentage: null,
              threshold: null,
              membersSeated: null,
              seatedYes: null,
              seatedNo: null,
              seatedAbstain: null,
              seatedNotVoted: null,
              availability: [],
            },
            {
              body: 'committee',
              yes: 2,
              no: 3,
              abstain: 1,
              yesStakeLovelace: null,
              noStakeLovelace: null,
              abstainStakeLovelace: null,
              yesPercentage: 25,
              noPercentage: 75,
              explicitNoPercentage: 25,
              threshold: null,
              membersSeated: 5,
              seatedYes: 1,
              seatedNo: 3,
              seatedAbstain: 1,
              seatedNotVoted: 2,
              availability: [],
            },
          ],
          votingBodies: ['drep', 'spo', 'committee'],
          notVoted: {
            drep: { count: 7, lovelace: '300' },
            spo: { count: null, lovelace: null },
          },
          evaluationEpoch: 100,
          tallyState: 'open',
          bootstrapPhase: false,
          securityRelevant: false,
          committeeDidNotVote: 2,
        },
      ],
    ]),
  );
  vi.mocked(readActionRecord).mockResolvedValue(action);
  const service = new GovernanceActionRecordService(
    runtimeFixture(new ConfigService({ CARDANO_NETWORK: '' })),
    { query: vi.fn(async () => []) } as unknown as DataSource,
    { getChainEpoch: async () => 100 } as unknown as GovernanceService,
    new ConfigService({ CARDANO_NETWORK: '' }),
    {} as GatewayActions,
    votes,
    forces,
  );
  const record = await service.read(`${hash}#0`);
  expect(tallies).toHaveBeenCalledWith([action.id], {
    includeCommitteeNonVoters: true,
    includeUnavailable: true,
  });
  expect(record.votes.tallyState).toBe('open');
  expect(record.votes.cast).toEqual([
    {
      body: 'drep',
      yes: 2,
      no: 1,
      abstain: 0,
      didNotVote: 7,
      yesStakeLovelace: '9007199254740993',
      noStakeLovelace: '70',
      abstainStakeLovelace: '0',
      didNotVoteStakeLovelace: '300',
    },
    {
      body: 'spo',
      yes: 0,
      no: 0,
      abstain: 1,
      didNotVote: null,
      ...unavailableStake,
    },
    {
      body: 'committee',
      yes: 1,
      no: 1,
      abstain: 1,
      didNotVote: 2,
      ...unavailableStake,
    },
  ]);
  expect(record.anchor).toEqual({
    url: action.anchor_url,
    hash: action.anchor_hash,
    state: 'match',
    abstract: action.abstract,
    motivation: action.motivation,
    rationale: action.rationale,
  });
  expect(record.identity.entity).toBeNull();

  // Only an enacted action can still be in force.
  expect(record.force).toBeNull();
  expect(readForce).not.toHaveBeenCalled();
  const force = { state: 'in_force' as const, replacedBy: [], replaces: [] };
  readForce.mockResolvedValueOnce(force);
  vi.mocked(readActionRecord).mockResolvedValueOnce({
    ...action,
    status: 'enacted',
    enacted_epoch: 99,
  });
  expect((await service.read(`${hash}#0`)).force).toEqual(force);
  expect(readForce).toHaveBeenCalledExactlyOnceWith(`${hash}#0`);

  // Only an enacted withdrawal is matched to projects (#866).
  const withdrawal = { ...action, type: 'treasury-withdrawal' as const };
  vi.mocked(readActionRecord).mockResolvedValueOnce(withdrawal);
  expect((await service.read(`${hash}#0`)).treasury.tracking).toBeNull();
  expect(readActionTracking).not.toHaveBeenCalled();
  const tracking = { state: 'wallet' as const, matches: [] };
  vi.mocked(readActionTracking).mockResolvedValueOnce(tracking);
  vi.mocked(readActionRecord).mockResolvedValueOnce({
    ...withdrawal,
    status: 'enacted',
    enacted_epoch: 99,
  });
  expect((await service.read(`${hash}#0`)).treasury.tracking).toEqual(tracking);
  expect(readActionTracking).toHaveBeenCalledExactlyOnceWith(
    expect.anything(),
    '',
    `${hash}#0`,
  );

  // The action's entity names its Catalyst Explorer group, so clients skip the read for others.
  const attribution = (slug: string) => ({
    slug,
    name: slug,
    status: 'unclaimed' as const,
    logo: null,
    tie: { basis: 'public_record' as const, recordedOn: '2026-12-17' },
  });
  vi.mocked(readActionEntity).mockResolvedValueOnce(attribution('blink-labs'));
  expect((await service.read(`${hash}#0`)).identity.entity).toEqual({
    ...attribution('blink-labs'),
    catalystGroup: 'blinklabs-io',
    hasCatalystProposals: true,
  });
  vi.mocked(readActionEntity).mockResolvedValueOnce(attribution('intersect'));
  expect(
    (await service.read(`${hash}#0`)).identity.entity?.catalystGroup,
  ).toBeNull();
});

const nclHash =
  'e37104e95d58b59fe229fbfb14316d15f4a1784b4d96f89fddeb911f81eab119';

test.each([
  ['unknown', 'mainnet', 'b'.repeat(64), undefined],
  ['unavailable', 'mainnet', nclHash, true],
  ['unavailable', 'preview', nclHash, undefined],
] as const)(
  'keeps the action record when the tally is %s on %s',
  async (tallyState, network, hash, isNcl) => {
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
      runtimeFixture(new ConfigService({ CARDANO_NETWORK: network })),
      { query: vi.fn(async () => []) } as unknown as DataSource,
      { getChainEpoch: async () => 100 } as unknown as GovernanceService,
      new ConfigService({ CARDANO_NETWORK: network }),
      {} as GatewayActions,
      votes,
      forces,
    );
    const record = await service.read(`${hash}#0`);
    expect(record.title).toBe('Submitted after the last tally');
    expect(record.isNetChangeLimit).toBe(isNcl);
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

test.each([
  ['treasury-withdrawal', 'mainnet', 'core-protocol'],
  ['treasury-withdrawal', 'preview', null],
  ['info', 'mainnet', undefined],
] as const)(
  'gives the confirmed kind of work of an open %s on %s (#941)',
  async (type, network, kindOfWork) => {
    vi.mocked(readActionRecord).mockResolvedValue({
      id: 'gov_action1open',
      tx_hash: 'b'.repeat(64),
      cert_index: 0,
      type,
      status: 'voting',
      facts_version: 1,
      withdrawal_total_lovelace: null,
      withdrawals: [],
      boundaries: [],
    } as never);
    const query = vi.fn(async (sql: string) =>
      sql.includes('treasury_kinds_of_work') ? [{ kind: 'core-protocol' }] : [],
    );
    const service = new GovernanceActionRecordService(
      runtimeFixture(new ConfigService({ CARDANO_NETWORK: network })),
      { query } as unknown as DataSource,
      { getChainEpoch: async () => 100 } as unknown as GovernanceService,
      new ConfigService({ CARDANO_NETWORK: network }),
      {} as GatewayActions,
      votes,
      forces,
    );
    const { treasury } = await service.read(`${'b'.repeat(64)}#0`);
    expect(treasury?.kindOfWork).toBe(kindOfWork);
  },
);
