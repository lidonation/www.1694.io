import { NotFoundException } from '@nestjs/common';
import {
  ChainProposalReader,
  CurrentProposalReader,
  GovernanceReadMode,
  GovernanceSourceUnavailable,
  ProposalDetail,
  ProposalSummary,
} from './governance-read.contract';
import { ProposalsService } from './proposals.service';

const date = new Date('2026-12-01T00:00:00Z');
const app: ProposalDetail = {
  id: 'action',
  txHash: 'tx',
  certIndex: 0,
  governanceType: 'info_action',
  governanceDescription: null,
  depositLovelace: '100',
  returnStakeAddress: null,
  ratifiedEpoch: null,
  enactedEpoch: null,
  droppedEpoch: null,
  expiredEpoch: null,
  expirationEpoch: 1500,
  blockTime: date,
  createdAt: date,
  updatedAt: date,
  metadata: { url: 'app metadata', hash: 'hash', body: {} },
  votes: { drep: { yes: 1 } },
};
const chain = {
  ...app,
  expiredEpoch: 1500,
  metadata: null,
  votes: { drep: { no: 1 } },
};

function setup(mode: GovernanceReadMode, voteCounts = false) {
  const current = {
    search: jest
      .fn<Promise<ProposalSummary[]>, [string]>()
      .mockResolvedValue([app]),
    detail: jest
      .fn<Promise<ProposalDetail | null>, [string]>()
      .mockResolvedValue(app),
    summaries: jest
      .fn<Promise<ProposalSummary[]>, [string[]]>()
      .mockResolvedValue([app]),
  } satisfies CurrentProposalReader;
  const db = {
    search: jest
      .fn<Promise<ProposalSummary[]>, [string, ProposalSummary[]]>()
      .mockResolvedValue([chain]),
    detail: jest
      .fn<Promise<ProposalDetail | null>, [string, boolean]>()
      .mockResolvedValue(chain),
  } satisfies ChainProposalReader;
  return {
    current,
    db,
    service: new ProposalsService(current, db, { mode, voteCounts }),
  };
}

it('keeps both incumbent reads unchanged in current mode and never calls db-sync', async () => {
  const { current, db, service } = setup('current');
  expect(await service.getProposalByQuery('info')).toEqual([app]);
  expect(await service.getProposalById(app.id)).toEqual(app);
  expect(current.search).toHaveBeenCalledWith('info');
  expect(db.search).not.toHaveBeenCalled();
  expect(db.detail).not.toHaveBeenCalled();
});

it('bounds compare work without waiting for db-sync or changing a current 404', async () => {
  const { current, db, service } = setup('compare');
  let finish: (value: ProposalDetail | null) => void;
  db.detail.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  current.detail.mockResolvedValueOnce(null);
  await expect(service.getProposalById(app.id)).rejects.toBeInstanceOf(
    NotFoundException,
  );
  expect(await service.getProposalById(app.id)).toEqual(app);
  expect(db.detail).toHaveBeenCalledTimes(1);
  expect(db.detail).toHaveBeenCalledWith(app.id, true);
  finish(chain);
});

it('serves db-sync lifecycle but retains app enrichment and vote counts by default', async () => {
  const { current, db, service } = setup('dbsync');
  expect(await service.getProposalByQuery('info')).toEqual([chain]);
  expect(db.search).toHaveBeenCalledWith('info', [app]);
  expect(await service.getProposalById(app.id)).toEqual({
    ...chain,
    metadata: app.metadata,
    votes: app.votes,
  });
  expect(db.detail).toHaveBeenCalledWith(app.id, false);
  current.detail.mockResolvedValueOnce(null);
  expect(await service.getProposalById(app.id)).toEqual({
    ...chain,
    votes: {},
  });
});

it('requires a separate opt-in for db-sync votes', async () => {
  const { db, service } = setup('dbsync', true);
  expect((await service.getProposalById(app.id)).votes).toEqual(chain.votes);
  expect(db.detail).toHaveBeenCalledWith(app.id, true);
});

it('falls back on source failure, but never resurrects a healthy chain miss', async () => {
  const { db, service } = setup('dbsync');
  db.detail.mockRejectedValueOnce(new GovernanceSourceUnavailable('stale'));
  db.search.mockRejectedValueOnce(new GovernanceSourceUnavailable('database'));
  expect(await service.getProposalById(app.id)).toEqual(app);
  expect(await service.getProposalByQuery('')).toEqual([app]);
  db.detail.mockResolvedValueOnce(null);
  await expect(service.getProposalById(app.id)).rejects.toBeInstanceOf(
    NotFoundException,
  );
});
