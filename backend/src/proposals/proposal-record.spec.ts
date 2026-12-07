import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import type { GatewayAction } from '../governance/gateway-actions';
import { canonicalActionId } from './proposal-votes.service';
import { ProposalsService } from './proposals.service';
import { loadGovernanceTallies } from '../governance/governance-tally-source';
vi.mock('../governance/governance-tally-source', () => ({
  loadGovernanceTallies: vi.fn(),
}));
const hash = 'a'.repeat(64);
const id = canonicalActionId(`${hash}#2`);

function setup(
  type = 'treasury_withdrawals',
  anchorState: 'match' | 'mismatch' = 'match',
) {
  const action: GatewayAction = {
    id,
    tx_hash: hash,
    cert_index: 2,
    governance_type: type,
    status: 'enacted',
    deposit: '100000000000',
    return_address: 'stake_test1uqret',
    submitted_epoch: 10,
    submitted_at: '2025-01-01T00:00:00Z',
    expiration: 16,
    ratified_epoch: 14,
    enacted_epoch: 15,
    dropped_epoch: null,
    expired_epoch: null,
    anchor_url: 'ipfs://anchor',
    anchor_hash: 'anchor-hash',
  };
  const gateway = {
    find: vi.fn((ref: string) =>
      Promise.resolve(ref === `${hash}#2` ? action : null),
    ),
    snapshot: vi.fn(() =>
      Promise.resolve({
        actions: [action],
        byRef: new Map([[`${hash}#2`, action]]),
        updatedAt: '2026-12-01T00:00:00.000Z',
        epoch: 20,
      }),
    ),
    anchor: vi.fn(() =>
      Promise.resolve(
        anchorState === 'match'
          ? {
              state: 'match',
              document: { body: { title: { '@value': 'Exact title' } } },
            }
          : { state: 'mismatch', document: null },
      ),
    ),
    knownAnchor: vi.fn(() =>
      Promise.resolve(
        anchorState === 'match'
          ? {
              state: 'match',
              document: { body: { title: { '@value': 'Exact title' } } },
            }
          : { state: 'mismatch', document: null },
      ),
    ),
    withdrawals: vi.fn(() =>
      Promise.resolve([
        {
          address: 'stake_script',
          amountLovelace: '9007199254740993',
          isScript: true,
        },
      ]),
    ),
    description: vi.fn(() => Promise.resolve({ tag: 'TreasuryWithdrawals' })),
    epochBounds: vi.fn(() =>
      Promise.resolve(
        new Map([
          [
            14,
            {
              start: '2025-01-21T00:00:00.000Z',
              end: '2025-01-26T00:00:00.000Z',
            },
          ],
          [
            15,
            {
              start: '2025-01-26T00:00:00.000Z',
              end: '2025-01-31T00:00:00.000Z',
            },
          ],
        ]),
      ),
    ),
  };
  vi.mocked(loadGovernanceTallies).mockResolvedValue(
    new Map([
      [
        id,
        {
          votingBodies: ['drep', 'committee'],
          tallies: [{ body: 'drep', yes: 7, no: 2, abstain: 1, threshold: 67 }],
          tallyState: 'final',
        } as never,
      ],
    ]),
  );
  return {
    action,
    gateway,
    service: new ProposalsService(
      {} as DataSource,
      {} as never,
      gateway as never,
    ),
  };
}

describe('canonical action detail from the gateway (#372)', () => {
  it('resolves tx hash/index and returns lossless recipients, metadata, epoch dates and the one tally', async () => {
    const { service, gateway } = setup();
    const result = await service.getProposalById(`${hash}#2`);
    expect(gateway.find).toHaveBeenCalledWith(`${hash}#2`);
    expect(result).toMatchObject({
      id,
      actionRef: `${hash}#2`,
      txHash: hash,
      certIndex: 2,
      governanceType: 'treasury_withdrawals',
      governanceDescription: { tag: 'TreasuryWithdrawals' },
      title: 'Exact title',
      status: 'enacted',
      readAt: '2026-12-01T00:00:00.000Z',
      depositLovelace: '100000000000',
      returnStakeAddress: 'stake_test1uqret',
      withdrawalTotalLovelace: '9007199254740993',
      withdrawals: [{ amountLovelace: '9007199254740993', isScript: true }],
      withdrawalsAvailability: 'measured',
      lifecycle: {
        submission: { epoch: 10, date: '2025-01-01T00:00:00.000Z' },
        ratification: { epoch: 14, date: '2025-01-21T00:00:00.000Z' },
        enactment: { epoch: 15, date: '2025-01-26T00:00:00.000Z' },
      },
      metadata: {
        url: 'ipfs://anchor',
        hash: 'anchor-hash',
        state: 'match',
      },
      votingBodies: ['drep', 'committee'],
      tallies: [{ yes: 7, threshold: 67 }],
    });
    expect(result.meaning).toBe(
      'Enacted in epoch 15 · 9007199254740993 lovelace withdrawn',
    );
    expect(loadGovernanceTallies).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      [id],
    );
  });

  it('accepts the CIP-129 ID', async () => {
    const { service } = setup();
    await expect(service.getProposalById(id)).resolves.toMatchObject({
      actionRef: `${hash}#2`,
    });
  });

  it('does not publish untrusted metadata text or synthesize missing epoch dates', async () => {
    const { service, action, gateway } = setup('info_action', 'mismatch');
    action.ratified_epoch = null;
    action.enacted_epoch = null;
    // GatewayActions leaves dates unknown when the tip cannot be read.
    gateway.epochBounds.mockResolvedValueOnce(new Map());
    const result = await service.getProposalById(id);
    expect(result.title).toBeNull();
    expect(result.metadata?.body).toBeNull();
    expect(result.metadata?.state).toBe('mismatch');
    expect(result.lifecycle.end).toEqual({ epoch: 16, date: null });
    expect(result.meaning).toContain('An info action is not enacted');
    expect(gateway.withdrawals).not.toHaveBeenCalled();
  });

  it('answers 404 for an unknown or malformed action', async () => {
    const { service } = setup();
    await expect(
      service.getProposalById(`${'b'.repeat(64)}#0`),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.getProposalById('not-an-action'),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.getProposalById(`${hash}#3`)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

describe('action search from the gateway', () => {
  it('searches only titles already known and reads the title of a returned result', async () => {
    const { service, gateway } = setup();
    gateway.knownAnchor.mockResolvedValue({ state: null, document: null });
    expect(await service.getProposalByQuery('exact title')).toEqual([]);
    expect(
      (await service.getProposalByQuery('gov_action')).map((r) => r.title),
    ).toEqual(['Exact title']);
    expect(gateway.anchor).toHaveBeenCalledTimes(1);
  });

  it('matches id, transaction, type and trusted title, newest first, at most 20', async () => {
    const { service, gateway } = setup();
    for (const query of [
      'exact TITLE',
      'gov_action',
      hash.slice(0, 8),
      'treasury',
    ])
      expect(
        (await service.getProposalByQuery(query)).map((r) => [r.id, r.title]),
      ).toEqual([[id, 'Exact title']]);
    expect(gateway.anchor).not.toHaveBeenCalled();
    expect(await service.getProposalByQuery('nothing')).toEqual([]);
    expect(await service.getProposalByQuery('%')).toEqual([]);
  });
});
