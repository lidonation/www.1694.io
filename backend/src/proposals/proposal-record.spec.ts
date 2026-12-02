import { describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { ProposalsService } from './proposals.service';
import { loadGovernanceTallies } from '../governance/governance-tally-source';
vi.mock('../governance/governance-tally-source', () => ({
  loadGovernanceTallies: vi.fn(),
}));
const hash = 'a'.repeat(64);
function setup(type = 'treasury_withdrawals', anchorCheck = 'match') {
  const entity = {
    id: 'gov_action1canonical',
    txHash: hash,
    certIndex: 2,
    governanceType: type,
    submissionEpoch: 10,
    ratifiedEpoch: 14,
    enactedEpoch: 15,
    expiredEpoch: null,
    droppedEpoch: null,
    expirationEpoch: 16,
    blockTime: new Date('2025-01-01T00:00:00Z'),
    updatedAt: new Date('2026-12-01T00:00:00Z'),
    withdrawalTotalLovelace: '9007199254740993',
    depositLovelace: '100000000000',
    factsVersion: 1,
    metadata: {
      url: 'ipfs://anchor',
      hash: 'anchor-hash',
      anchorCheck,
      error: null,
      jsonMetadata: { body: { title: { '@value': 'Exact title' } } },
    },
  };
  const builder = {
    leftJoinAndSelect: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    getOne: vi.fn().mockResolvedValue(entity),
  };
  const query = vi.fn().mockResolvedValue([
    {
      withdrawals: [
        {
          address: 'stake_script',
          amountLovelace: '9007199254740993',
          isScript: true,
        },
      ],
      epochs: [
        {
          epoch: 14,
          start: '2025-01-21T00:00:00Z',
          end: '2025-01-26T00:00:00Z',
        },
        {
          epoch: 15,
          start: '2025-01-26T00:00:00Z',
          end: '2025-01-31T00:00:00Z',
        },
      ],
    },
  ]);
  vi.mocked(loadGovernanceTallies).mockResolvedValue(
    new Map([
      [
        entity.id,
        {
          votingBodies: ['drep', 'committee'],
          tallies: [{ body: 'drep', yes: 7, no: 2, abstain: 1, threshold: 67 }],
          tallyState: 'final',
        } as never,
      ],
    ]),
  );
  return {
    entity,
    builder,
    query,
    service: new ProposalsService(
      {
        getRepository: () => ({ createQueryBuilder: () => builder }),
        query,
      } as unknown as DataSource,
      {} as never,
    ),
  };
}
describe('canonical action detail additions (#372)', () => {
  it('resolves tx hash/index and returns lossless recipients, metadata, epoch dates and the one tally', async () => {
    const { service, builder } = setup();
    const result = await service.getProposalById(`${hash}#2`);
    expect(builder.where).toHaveBeenCalledWith(
      expect.stringContaining('proposal.txHash'),
      { txHash: hash, certIndex: 2 },
    );
    expect(result).toMatchObject({
      id: 'gov_action1canonical',
      actionRef: `${hash}#2`,
      title: 'Exact title',
      status: 'enacted',
      depositLovelace: '100000000000',
      withdrawals: [{ amountLovelace: '9007199254740993', isScript: true }],
      lifecycle: {
        submission: { epoch: 10, date: '2025-01-01T00:00:00.000Z' },
        ratification: { epoch: 14, date: '2025-01-21T00:00:00.000Z' },
        enactment: { epoch: 15, date: '2025-01-26T00:00:00.000Z' },
      },
      votingBodies: ['drep', 'committee'],
      tallies: [{ yes: 7, threshold: 67 }],
    });
    expect(loadGovernanceTallies).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      ['gov_action1canonical'],
    );
  });
  it('does not publish untrusted metadata text or synthesize missing epoch dates', async () => {
    const { service, entity, query } = setup('info_action', 'mismatch');
    entity.ratifiedEpoch = null;
    entity.enactedEpoch = null;
    query.mockResolvedValue([{ withdrawals: [], epochs: [] }]);
    const result = await service.getProposalById(entity.id);
    expect(result.title).toBeNull();
    expect(result.metadata?.body).toBeNull();
    expect(result.lifecycle.end).toEqual({ epoch: 16, date: null });
    expect(result.meaning).toContain('An info action is not enacted');
  });
});
