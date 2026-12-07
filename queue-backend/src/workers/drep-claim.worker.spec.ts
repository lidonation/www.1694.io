import { HttpException } from '@nestjs/common';
import { DelayedError } from 'bullmq';
import { describe, expect, it, vi } from 'vitest';
import { ProviderDeferred } from '../blockfrost/request-budget';
import type { DataSource } from 'typeorm';
import { DrepClaimWorker } from './drep-claim.worker';

const job = (stakeKey = 'stake_test1owner') =>
  ({
    id: '1',
    data: { stakeKey, signature: 'sig', signatureKey: 'key' },
  }) as never;

function worker(chain: {
  getStakeAddressInfo: (s: string) => Promise<unknown>;
  getDRepInfo: (d: string) => Promise<unknown>;
}) {
  const db = {
    query: vi.fn(() => {
      throw new Error('drep-claim must not read chain tables');
    }),
  } as unknown as DataSource;
  const w = new DrepClaimWorker(db, chain as never);
  const register = vi.spyOn(w, 'registerDrep').mockResolvedValue({
    insertedDrep: { id: 7 },
    insertedSig: { id: 1, drep_bech32: 'drep1x', stakeKey: 'stake_test1owner' },
    isUpdate: false,
  });
  return { w, register };
}

const notFound = () =>
  Promise.reject(new HttpException('Cardano record not found', 404));

describe('DrepClaimWorker resolves the DRep through the gateway', () => {
  it('claims the active DRep the stake address delegates to', async () => {
    const { w, register } = worker({
      getStakeAddressInfo: async () => ({ drep_id: 'drep1x' }),
      getDRepInfo: async () => ({
        drep_id: 'drep1x',
        active: true,
        retired: false,
      }),
    });
    await expect(w.process(job())).resolves.toMatchObject({
      success: true,
      isRegistered: true,
      drepId: 7,
    });
    expect(register).toHaveBeenCalledWith(
      expect.objectContaining({
        voter_id: 'drep1x',
        stake_addr: 'stake_test1owner',
      }),
    );
  });

  it.each([
    ['an unknown stake address', notFound, async () => ({})],
    ['no delegation', async () => ({ drep_id: null }), async () => ({})],
    [
      'a predefined option',
      async () => ({ drep_id: 'drep_always_abstain' }),
      async () => ({}),
    ],
    ['an unknown DRep', async () => ({ drep_id: 'drep1x' }), notFound],
    [
      'a retired DRep',
      async () => ({ drep_id: 'drep1x' }),
      async () => ({ active: false, retired: true }),
    ],
  ])('reports not registered for %s', async (_, account, drep) => {
    const { w, register } = worker({
      getStakeAddressInfo: account,
      getDRepInfo: drep,
    });
    await expect(w.process(job())).resolves.toMatchObject({
      isRegistered: false,
    });
    expect(register).not.toHaveBeenCalled();
  });

  it('fails the job when the gateway is unavailable, so BullMQ retries it', async () => {
    const { w } = worker({
      getStakeAddressInfo: () =>
        Promise.reject(new HttpException('Cardano gateway unavailable', 503)),
      getDRepInfo: async () => ({}),
    });
    await expect(w.process(job())).rejects.toMatchObject({ status: 503 });
  });

  it('delays the job until the gateway deferral ends, without spending an attempt', async () => {
    const retryAt = Date.now() + 60_000;
    const { w, register } = worker({
      getStakeAddressInfo: () =>
        Promise.reject(new ProviderDeferred('primary', 'throttle', retryAt)),
      getDRepInfo: async () => ({}),
    });
    const deferred = {
      id: '1',
      queueName: 'drep-claim',
      data: {
        stakeKey: 'stake_test1owner',
        signature: 'sig',
        signatureKey: 'key',
      },
      updateProgress: vi.fn(),
      moveToDelayed: vi.fn(),
    };
    await expect(w.process(deferred as never, 'token')).rejects.toBeInstanceOf(
      DelayedError,
    );
    expect(deferred.moveToDelayed).toHaveBeenCalledWith(
      expect.any(Number),
      'token',
    );
    expect(deferred.moveToDelayed.mock.calls[0][0]).toBeGreaterThanOrEqual(
      retryAt,
    );
    expect(register).not.toHaveBeenCalled();
  });
});
