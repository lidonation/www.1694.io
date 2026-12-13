import type { ConfigService } from '@nestjs/config';
import { expect, test, vi } from 'vitest';
import type { CardanoSignerService } from '../auth/cardano-signer.service';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { GatewayActions } from '../governance/gateway-actions';
import { ActionSurveysService } from './action-surveys.service';
import type { GatewaySurveys } from './gateway-surveys';

const ref = `${'a'.repeat(64)}#0`;
const gateway = {
  openActions: () => Promise.resolve([]),
  findWithPoint: () => Promise.resolve(null),
} as unknown as GatewayActions;

test('public reads share one chain-tip lookup instead of one per request', async () => {
  const getLatestBlock = vi
    .fn()
    .mockRejectedValueOnce(new Error('provider down'))
    .mockResolvedValue({ slot: 10, epoch: 5 });
  const service = new ActionSurveysService(
    { getLatestBlock } as unknown as BlockfrostService,
    gateway,
    {} as GatewaySurveys,
    { get: () => undefined } as unknown as ConfigService,
    {} as CardanoSignerService,
  );
  await expect(service.read(ref)).rejects.toThrow('provider down');
  await Promise.all(
    [1, 2, 3].map(() =>
      expect(service.read(ref)).rejects.toMatchObject({ status: 404 }),
    ),
  );
  await expect(service.read(ref)).rejects.toMatchObject({ status: 404 });
  expect(getLatestBlock).toHaveBeenCalledTimes(2);
});

test('the cached tip serves its slot without another chain lookup', async () => {
  const getLatestBlock = vi.fn().mockResolvedValue({ slot: 10, epoch: 5 });
  const service = new ActionSurveysService(
    { getLatestBlock } as unknown as BlockfrostService,
    gateway,
    {} as GatewaySurveys,
    { get: () => undefined } as unknown as ConfigService,
    {} as CardanoSignerService,
  );
  await expect(service.currentEpoch()).resolves.toBe(5);
  await expect(service.currentSlot()).resolves.toBe(10);
  expect(getLatestBlock).toHaveBeenCalledTimes(1);
});

test('a batch reads surveys only for the open actions it names', async () => {
  const action = (c: string) => ({
    tx_hash: c.repeat(64),
    cert_index: 0,
    id: `gov_${c}`,
    expiration: 20,
    submitted_at: null,
    ratified_epoch: null,
    enacted_epoch: null,
    dropped_epoch: null,
    expired_epoch: null,
  });
  const linked = vi.fn((refs: readonly string[]) =>
    Promise.resolve(new Map(refs.map((r) => [r, []]))),
  );
  const service = new ActionSurveysService(
    {} as BlockfrostService,
    {
      openActions: () => Promise.resolve([action('a'), action('b')]),
    } as unknown as GatewayActions,
    {
      linked,
      details: () => Promise.resolve(new Map()),
    } as unknown as GatewaySurveys,
    { get: () => undefined } as unknown as ConfigService,
    {} as CardanoSignerService,
  );
  const picked = await service.openAmong(
    5,
    new Set([`${'b'.repeat(64)}#0`, `${'c'.repeat(64)}#0`]),
  );
  expect(picked.map((a) => a.ref)).toEqual([`${'b'.repeat(64)}#0`]);
  expect(linked).toHaveBeenCalledWith([`${'b'.repeat(64)}#0`]);
});

test('the platform key is read from config once', () => {
  const get = vi.fn(() => undefined);
  const service = new ActionSurveysService(
    {} as BlockfrostService,
    gateway,
    {} as GatewaySurveys,
    { get } as unknown as ConfigService,
    {} as CardanoSignerService,
  );
  expect(service.source().owner).toBeNull();
  expect(service.source().owner).toBeNull();
  expect(get).toHaveBeenCalledTimes(1);
});
