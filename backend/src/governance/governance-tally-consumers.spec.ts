import { IMPACT_VOTES_SQL } from 'src/voter/voter-impact';
import { describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { DRepRepository } from 'src/repository/voltaire/dRep.repository';
import { ProposalsService } from 'src/proposals/proposals.service';
import { VoterService } from 'src/voter/voter.service';
import { GovernanceService } from './governance.service';
import { DREP_VOTES_SQL } from './drep-votes';
import { TALLY_ACTIONS_SQL, TALLY_VOTES_SQL } from './governance-tally-source';
const action = {
  id: 'a',
  governance_type: 'hard_fork_initiation',
  governance_description: null,
  ratified_epoch: 29,
  enacted_epoch: null,
  dropped_epoch: null,
  expired_epoch: null,
};
const event = {
  id: 'event',
  eventType: 'vote',
  timestamp: new Date(1506203091000 + 30 * 432000000),
  epoch: 30,
  txHash: 'vote-tx',
  metadata: { gov_action_proposal_id: 'a', vote: 'yes' },
};
const entity = {
  id: 'a',
  governanceType: 'hard_fork_initiation',
  metadata: null,
  votes: [{ vote: 'yes', voter: 'd' }],
};
const fields = [
  'votingBodies',
  'securityRelevant',
  'bootstrapPhase',
  'tallyState',
  'evaluationEpoch',
  'tallies',
  'cc_yes_count',
  'drep_yes_count',
  'spo_no_count',
];
const tallyOf = (value: object) => {
  const row = value as Record<string, unknown>;
  return Object.fromEntries(fields.map((f) => [f, row[f]]));
};
describe('canonical tally across API consumers', () => {
  it('Votes, both timeline paths, voter impact and proposal details agree on the same action', async () => {
    const builder = {
      where: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      orWhere: vi.fn().mockReturnThis(),
      leftJoin: vi.fn().mockReturnThis(),
      leftJoinAndSelect: vi.fn().mockReturnThis(),
      innerJoin: vi.fn().mockReturnThis(),
      addSelect: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      take: vi.fn().mockReturnThis(),
      getMany: vi.fn().mockResolvedValue([event]),
      getOne: vi.fn().mockResolvedValue(entity),
      getManyAndCount: vi.fn().mockResolvedValue([[entity], 1]),
      getRawAndEntities: vi
        .fn()
        .mockResolvedValue({ entities: [event], raw: [] }),
    };
    const query = vi.fn((sql: string) => {
      if (sql.includes('AS summary')) return Promise.resolve([{ summary: {} }]);
      if (sql.includes('AS matching_count'))
        return Promise.resolve([
          {
            registration_epoch: 1,
            first_epoch: 30,
            first_join_epoch: null,
            unplaced_vote_count: '0',
            has_activity: true,
            matching_count: '1',
            counts: [{ epoch: 30, count: 1 }],
          },
        ]);
      if (sql.includes('AS stake_complete'))
        return Promise.resolve([
          {
            stake_complete: false,
            entries: [
              {
                entry: {
                  id: 'vote-event',
                  type: 'voting_activity',
                  timestamp: event.timestamp.toISOString(),
                  epochNo: 30,
                  action: {
                    id: 'a',
                    type: action.governance_type,
                    title: null,
                    status: 'ratified',
                  },
                },
              },
            ],
          },
        ]);
      if (sql === IMPACT_VOTES_SQL)
        return Promise.resolve([
          {
            rows: [
              {
                ...action,
                proposal_id: 'a',
                proposal_tx_hash: 'action',
                cert_index: 0,
                vote: 'yes',
                drep_id: 'drep1',
              },
            ],
            total_items: 1,
            actions: 1,
            by_automatic: [],
            by_drep: [],
          },
        ]);
      if (sql === TALLY_ACTIONS_SQL) return Promise.resolve([action]);
      if (sql === TALLY_VOTES_SQL)
        return Promise.resolve([
          {
            proposal_id: 'a',
            voter: 'd',
            voter_role: 'drep',
            vote: 'yes',
            voting_power_lovelace: '1000000',
            vote_epoch: 28,
          },
          {
            proposal_id: 'a',
            voter: 'c',
            voter_role: 'constitutional_committee',
            vote: 'yes',
            voting_power_lovelace: null,
            vote_epoch: 28,
          },
          {
            proposal_id: 'a',
            voter: 'p',
            voter_role: 'spo',
            vote: 'no',
            voting_power_lovelace: '2000000',
            vote_epoch: 28,
          },
        ]);
      if (sql === DREP_VOTES_SQL)
        return Promise.resolve([
          {
            rows: [
              { ...action, tx_hash: 'action', cert_index: 0, vote: 'yes' },
            ],
            total_items: 1,
            registration_epoch: 1,
            totals: null,
          },
        ]);
      if (sql.includes('SELECT id, governance_type'))
        return Promise.resolve([action]);
      return Promise.resolve([]);
    });
    const db = {
      query,
      createEntityManager: () => ({}),
      getRepository: () => ({ createQueryBuilder: () => builder }),
    } as unknown as DataSource;
    const chain = {
      getLatestBlock: vi.fn().mockResolvedValue({ epoch: 30 }),
      getEpochParameters: vi.fn((epoch: number) =>
        Promise.resolve({
          epoch,
          protocol_major_ver: 10,
          dvt_hard_fork_initiation: 0.6,
          pvt_hard_fork_initiation: 0.51,
        }),
      ),
    } as unknown as BlockfrostService;
    const repo = new DRepRepository(db, chain);
    vi.spyOn(repo, 'getAllDrepIds').mockResolvedValue(['d']);
    const votes = await repo.getDRepVotedGovActions('d');
    const legacy = await repo.getDrepVotingActivity(
      'd',
      new Date(0),
      new Date(),
    );
    const detail = await new ProposalsService(db, chain).getProposalById('a');
    const impact = await new VoterService(
      db,
      chain,
      {
        load: vi.fn().mockResolvedValue(null),
      } as never,
      { load: vi.fn() } as never,
    ).getGovActions('drep1', 1, 5);
    const timeline = await new GovernanceService(
      db,
      new ConfigService(),
      chain,
    ).getDRepTimeline('d');
    const timelineVote = timeline.epochs
      .flatMap((e) => e.items)
      .find((e) => e.type === 'voting_activity');
    const expected = tallyOf(votes.data[0]);
    expect(expected).toMatchObject({
      votingBodies: ['drep', 'spo', 'committee'],
      tallyState: 'final',
      cc_yes_count: 1,
      spo_no_count: 1,
    });
    for (const row of [
      votes.data[0],
      legacy[0],
      detail,
      impact.data[0],
      timelineVote,
    ]) {
      const tally = tallyOf(row);
      expect(tally).toEqual(expected);
      for (const body of ['drep', 'spo', 'committee'])
        expect(tally.tallies).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              body,
              seatedYes: null,
              seatedNo: null,
              seatedAbstain: null,
            }),
          ]),
        );
    }
  });
});
