import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { ChainCache } from '../governance-core/governance/gateway-actions';
import { TreasuryCache } from './treasury-cache';

function setup(epoch = 510) {
  const values = new Map<string, unknown>();
  const set = vi.fn<ChainCache['set']>((key, value) =>
    Promise.resolve(void values.set(key, value)),
  );
  const get = vi.fn((key: string) => Promise.resolve(values.get(key) ?? null));
  const pot = vi.fn((from: number): Promise<object[]> =>
    Promise.resolve([
      {
        epoch: from,
        treasury: '1',
        reserves: '2',
        fees: '3',
        deposits_stake: '4',
        deposits_drep: '5',
        deposits_proposal: '6',
      },
    ]),
  );
  const chain = {
    readGatewayGovernance: vi.fn(
      async (route: string, query?: { from: number }) => ({
        epoch,
        updated_at: '2026-01-01T00:00:00Z',
        data: route === 'tip' ? { network: 'mainnet' } : await pot(query.from),
      }),
    ),
  };
  const job = new TreasuryCache(chain as unknown as BlockfrostService, {
    get: get as ChainCache['get'],
    set,
  });
  return { job, values, set, get, pot, chain };
}

beforeEach(() => vi.stubEnv('CARDANO_NETWORK', 'mainnet'));
afterEach(() => vi.unstubAllEnvs());

it('fills every missing epoch, and reads only what is missing next time', async () => {
  const { job, values, set, pot } = setup();
  await expect(job.process()).resolves.toEqual({ epochs: 4, read: 4 });
  expect(set.mock.calls.map(([key, , ttl]) => [key, ttl])).toEqual([
    ['analytics:treasury-pots:v1:507', undefined],
    ['analytics:treasury-pots:v1:508', undefined],
    ['analytics:treasury-pots:v1:509', 60],
    ['analytics:treasury-pots:v1:510', 60],
  ]);
  values.delete('analytics:treasury-pots:v1:510');
  pot.mockClear();
  await expect(job.process()).resolves.toEqual({ epochs: 4, read: 1 });
  expect(pot.mock.calls).toEqual([[510]]);
});

it('covers the default period only', async () => {
  const { job, pot } = setup(700);
  await expect(job.process()).resolves.toEqual({ epochs: 73, read: 73 });
  expect(Math.min(...pot.mock.calls.map(([from]) => from))).toBe(628);
});

it('fails the run for an epoch it could not read, after the rest', async () => {
  const { job, values, pot } = setup();
  pot.mockResolvedValueOnce([]);
  await expect(job.process()).rejects.toThrow(
    '1 of 4 treasury epochs could not be cached (Treasury snapshot unavailable for requested epoch). 3 were read.',
  );
  expect(values.size).toBe(3);
});

it('fails the run when the cache does not take the answer', async () => {
  const { job, set } = setup();
  set.mockRejectedValue(new Error('redis down'));
  await expect(job.process()).rejects.toThrow('4 of 4');
});

it('fails the run without a chain tip', async () => {
  const { job, chain } = setup();
  chain.readGatewayGovernance.mockRejectedValue(new Error('gateway down'));
  await expect(job.process()).rejects.toThrow('gateway down');
});
