import { describe, expect, it, vi } from 'vitest';
import type { GatewayAction } from 'src/governance/gateway-actions';
import { readActionRecord } from './action-record';

const TX = 'a'.repeat(64);
const base: GatewayAction = {
  id: 'gov_action1',
  tx_hash: TX,
  cert_index: 0,
  governance_type: 'treasury_withdrawals',
  status: 'ratified',
  deposit: '100000000000',
  return_address: 'stake_test1uqret',
  submitted_epoch: 90,
  submitted_at: '2026-01-01T12:00:00Z',
  expiration: 96,
  ratified_epoch: 94,
  enacted_epoch: null,
  dropped_epoch: null,
  expired_epoch: null,
  anchor_url: 'ipfs://cid',
  anchor_hash: 'h'.repeat(64),
};

function gateway(action: GatewayAction | null) {
  return {
    findWithPoint: vi.fn(() =>
      Promise.resolve(
        action
          ? {
              action,
              updatedAt: '2026-01-20T00:00:00.000Z',
              epoch: 99,
            }
          : null,
      ),
    ),
    anchor: vi.fn(() =>
      Promise.resolve({
        state: 'match',
        document: {
          body: {
            title: { '@value': 'Fund tooling' },
            abstract: 'Abstract',
            motivation: 'Motivation',
            rationale: 'Rationale',
          },
        },
      }),
    ),
    withdrawals: vi.fn(() =>
      Promise.resolve([
        {
          address: 'stake_a',
          amountLovelace: '9007199254740993',
          isScript: true,
        },
        { address: 'stake_b', amountLovelace: '7', isScript: false },
      ]),
    ),
    epochBounds: vi.fn((epochs: number[]) =>
      Promise.resolve(
        new Map(
          epochs.map((e) => [e, { start: `start-${e}`, end: `end-${e}` }]),
        ),
      ),
    ),
  };
}

describe('readActionRecord', () => {
  it('builds the action record from the gateway', async () => {
    const g = gateway(base);
    const record = await readActionRecord(g as never, `${TX}#0`, 95);
    expect(g.findWithPoint).toHaveBeenCalledWith(`${TX}#0`);
    expect(record).toMatchObject({
      id: 'gov_action1',
      tx_hash: TX,
      cert_index: 0,
      type: 'treasury-withdrawal',
      status: 'ratified',
      title: 'Fund tooling',
      abstract: 'Abstract',
      motivation: 'Motivation',
      rationale: 'Rationale',
      anchor_url: 'ipfs://cid',
      anchor_hash: 'h'.repeat(64),
      anchor_state: 'match',
      deposit_lovelace: '100000000000',
      return_stake_address: 'stake_test1uqret',
      block_time: new Date('2026-01-01T12:00:00Z'),
      submission_epoch: 90,
      expiration_epoch: 96,
      ratified_epoch: 94,
      enacted_epoch: null,
      facts_version: 1,
      withdrawal_total_lovelace: '9007199254741000',
      updated_at: new Date('2026-01-20T00:00:00.000Z'),
      epoch: 99,
    });
    expect(record?.withdrawals).toHaveLength(2);
    expect(g.epochBounds).toHaveBeenCalledWith([96, 94, 95]);
    expect(record?.boundaries).toEqual([
      { epoch: 96, start: 'start-96', end: 'end-96' },
      { epoch: 94, start: 'start-94', end: 'end-94' },
      { epoch: 95, start: 'start-95', end: 'end-95' },
    ]);
  });

  it('leaves withdrawals out of a non-treasury action and returns null for an unknown one', async () => {
    const info = await readActionRecord(
      gateway({ ...base, governance_type: 'info_action' }) as never,
      `${TX}#0`,
      95,
    );
    expect(info).toMatchObject({
      type: 'info',
      withdrawal_total_lovelace: null,
    });
    await expect(
      readActionRecord(gateway(null) as never, `${TX}#1`, 95),
    ).resolves.toBeNull();
  });
});
