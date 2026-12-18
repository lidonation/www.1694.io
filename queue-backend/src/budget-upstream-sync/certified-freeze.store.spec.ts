import { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import { afterEach, expect, it, vi } from 'vitest';
import { ProviderDeferred, RequestBudget } from '../blockfrost/request-budget';
import type { EkklesiaClient } from '../budget-upstream/ekklesia.client';
import { CertifiedFreezeStore } from './certified-freeze.store';
import { ClosePowersReader } from './close-powers.reader';

afterEach(() => vi.restoreAllMocks());

const frozen = (cycle_slug: string) => ({
  group_slug: 'intersect',
  cycle_slug,
  ballot_id: `ballot-${cycle_slug}`,
  version: 1,
  cache: {},
});

it('stops checking frozen cycles once the provider defers', async () => {
  const db = { query: vi.fn().mockResolvedValue([frozen('a'), frozen('b')]) };
  const listBallotProposals = vi
    .fn()
    .mockRejectedValue(
      new ProviderDeferred('shared', 'throttle', Date.now() + 60_000),
    );
  const store = new CertifiedFreezeStore(
    db as unknown as DataSource,
    { listBallotProposals } as unknown as EkklesiaClient,
    {} as ClosePowersReader,
  );
  vi.spyOn(store['logger'], 'warn').mockImplementation(() => {});

  await store.checkFrozen();

  expect(listBallotProposals).toHaveBeenCalledOnce();
});

it('records a failed freeze on the source for any caller', async () => {
  const db = {
    query: vi
      .fn()
      .mockRejectedValueOnce(new Error('Mixed Ekklesia certification'))
      .mockResolvedValue([]),
  };
  const store = new CertifiedFreezeStore(
    db as unknown as DataSource,
    {} as EkklesiaClient,
    {} as ClosePowersReader,
  );

  await expect(
    store.freeze({ group_slug: 'intersect', cycle_slug: 'a' }),
  ).rejects.toThrow('Mixed Ekklesia certification');

  expect(db.query).toHaveBeenLastCalledWith(
    expect.stringContaining('SET last_error=$3'),
    ['intersect', 'a', 'Mixed Ekklesia certification'],
  );
});

it('reads no gateway powers while the Cardano kill switch is on', async () => {
  const config = new ConfigService({
    CARDANO_API_URL: 'https://gateway.example',
    CARDANO_API_PROJECT_ID: 'project',
    CARDANO_NETWORK: 'preview',
    CARDANO_DAILY_LIMIT: '0',
  });
  const fetch = vi.spyOn(globalThis, 'fetch');

  await expect(
    new ClosePowersReader(config, new RequestBudget(config)).read(),
  ).rejects.toBeInstanceOf(ProviderDeferred);

  expect(fetch).not.toHaveBeenCalled();
});
