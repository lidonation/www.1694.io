import {
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import { readDRepDelegators } from './gateway-drep-delegators';

const DREP = 'drep14wfnrtvjtkfqmj80n082yd97zqjl6r4y3zh55dqaj73zxypxf7z';
const row = (n: number, amount = '1500000') => ({
  stake_address: `stake_test1u${n}`,
  amount,
  tx_hash: n.toString(16).padStart(64, '0'),
  cert_index: 0,
  epoch: 1500 + n,
  slot: 100 + n,
});
const answer = (items: unknown[], next: string | null = null) => ({
  epoch: 1508,
  slot: 999,
  updated_at: '2026-12-11T09:00:00Z',
  data: { stake_epoch: 1507, items },
  next_cursor: next,
});
const chain = (read: (...args: unknown[]) => Promise<unknown>) =>
  ({ readGatewayGovernance: vi.fn(read) }) as unknown as BlockfrostService & {
    readGatewayGovernance: ReturnType<typeof vi.fn>;
  };

describe('readDRepDelegators', () => {
  it('reads one gateway page of current delegators, newest first by default', async () => {
    const gateway = chain(() =>
      Promise.resolve(answer([row(2, '1234567'), row(1, '0')], 'c2')),
    );
    const page = await readDRepDelegators(gateway, DREP, {});
    expect(gateway.readGatewayGovernance).toHaveBeenCalledWith(
      `dreps/${DREP}/delegators`,
      { order: 'desc', limit: 24 },
    );
    expect(page).toEqual({
      data: [
        {
          stakeAddress: 'stake_test1u2',
          votingPower: '1.234567',
          delegationEpoch: 1502,
          txHash: row(2).tx_hash,
        },
        {
          stakeAddress: 'stake_test1u1',
          votingPower: '0',
          delegationEpoch: 1501,
          txHash: row(1).tx_hash,
        },
      ],
      stakeEpoch: 1507,
      nextCursor: 'c2',
      updatedAt: '2026-12-11T09:00:00.000Z',
      epoch: 1508,
    });
  });

  it('passes the cursor, order and limit through', async () => {
    const gateway = chain(() => Promise.resolve(answer([])));
    await readDRepDelegators(gateway, DREP, {
      after: 'c2',
      order: 'asc',
      limit: 50,
    });
    expect(gateway.readGatewayGovernance).toHaveBeenCalledWith(
      `dreps/${DREP}/delegators`,
      { order: 'asc', limit: 50, after: 'c2' },
    );
  });

  it('skips a malformed row instead of failing the page', async () => {
    const gateway = chain(() =>
      Promise.resolve(answer([row(2), { stake_address: 'x' }, row(1)])),
    );
    const page = await readDRepDelegators(gateway, DREP, {});
    expect(page.data.map((d) => d.stakeAddress)).toEqual([
      'stake_test1u2',
      'stake_test1u1',
    ]);
  });

  it('maps gateway failures to 404, 400 and 503', async () => {
    const fail = (status: number | null) =>
      chain(() =>
        Promise.reject(new GatewayGovernanceUnavailable('route', status)),
      );
    await expect(readDRepDelegators(fail(404), DREP, {})).rejects.toThrow(
      NotFoundException,
    );
    await expect(
      readDRepDelegators(fail(409), DREP, { after: 'old' }),
    ).rejects.toThrow(BadRequestException);
    await expect(readDRepDelegators(fail(503), DREP, {})).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});
