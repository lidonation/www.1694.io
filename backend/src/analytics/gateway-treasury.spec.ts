import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { ChainCache } from '../governance/gateway-actions';
import { GatewayTreasury, TREASURY_CURRENT_TTL } from './gateway-treasury';

function setup() {
  const values = new Map<string, { value: unknown; until: number }>();
  const get = vi.fn(async (key: string) => {
    const entry = values.get(key);
    return entry && Date.now() < entry.until ? entry.value : null;
  });
  const set = vi.fn(async (key: string, value: unknown, ttl?: number) => {
    values.set(key, {
      value,
      until: ttl === undefined ? Infinity : Date.now() + ttl * 1000,
    });
  });
  const read = vi.fn(
    async (_route: string, { from }: { from: number; to: number }) => ({
      epoch: 515,
      updated_at: '2026-12-03T10:00:00Z',
      data: [{ epoch: from, deposits_proposal: '9876543210123456' }],
    }),
  );
  const reader = new GatewayTreasury(
    { readGatewayGovernance: read } as unknown as BlockfrostService,
    { get, set } as unknown as ChainCache,
  );
  return { reader, read, set };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('treasury snapshots', () => {
  it('coalesces overlapping reads, caches closed epochs and expires the tip', async () => {
    vi.useFakeTimers();
    const { reader, read, set } = setup();
    await Promise.all([reader.read(513, 515), reader.read(514, 515)]);
    expect(read).toHaveBeenCalledTimes(3);
    expect(set).toHaveBeenCalledWith(
      expect.stringMatching(/:513$/),
      expect.anything(),
      undefined,
    );
    expect(set).toHaveBeenCalledWith(
      expect.stringMatching(/:515$/),
      expect.anything(),
      TREASURY_CURRENT_TTL,
    );
    vi.advanceTimersByTime(TREASURY_CURRENT_TTL * 1000);
    await reader.read(513, 515);
    expect(read.mock.calls.map((call) => call[1].from)).toEqual([
      513, 514, 515, 514, 515,
    ]);
  });

  it('does not cache a failed epoch or replace it with a zero', async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    const { reader, read, set } = setup();
    read.mockResolvedValueOnce({
      data: [],
      epoch: 515,
      updated_at: '2026-12-03T10:00:00Z',
    });
    expect((await reader.read(513, 514)).map((row) => row.epoch)).toEqual([
      514,
    ]);
    expect(set).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
    expect((await reader.read(513, 514)).map((row) => row.epoch)).toEqual([
      513, 514,
    ]);
  });
});
