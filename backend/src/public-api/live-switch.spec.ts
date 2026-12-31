import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type {
  RuntimeConfigStore,
  StoredRuntimeConfig,
} from '../runtime-config/runtime-config.store';
import { PublicApiSwitch } from './live-switch';

const stored = (value?: boolean): StoredRuntimeConfig => ({
  revision: {
    schema: 1,
    environment: 'preview',
    revision: 1,
    basedOn: 0,
    publishedAt: '2026-12-29T00:00:00.000Z',
    reason: 'test',
    values: value === undefined ? {} : { 'public-api': value },
  },
  neverPublished: false,
  ageMs: 0,
  lastError: null,
});

const load = vi.fn<RuntimeConfigStore['load']>();
const pod = (env: Record<string, string> = {}) =>
  new PublicApiSwitch(
    new ConfigService({
      CARDANO_NETWORK: 'preview',
      PUBLIC_API_LIVE_SETTINGS: 'true',
      ...env,
    }),
    { load } as unknown as RuntimeConfigStore,
  );

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  load.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('is off until someone turns it on, and follows the setting on a running pod', async () => {
  const v1 = pod();
  load.mockResolvedValue(stored());
  expect(await v1.isOn()).toBe(false);

  load.mockResolvedValue(stored(true));
  expect(await v1.isOn()).toBe(false);
  vi.advanceTimersByTime(15_000);
  expect(await v1.isOn()).toBe(true);

  load.mockResolvedValue(stored(false));
  vi.advanceTimersByTime(15_000);
  expect(await v1.isOn()).toBe(false);
  expect(load).toHaveBeenCalledTimes(3);
});

it('reads the setting once for all requests that wait for it', async () => {
  load.mockResolvedValue(stored(true));
  const v1 = pod();
  const answers = await Promise.all(
    Array.from({ length: 20 }, () => v1.isOn()),
  );
  expect(new Set(answers)).toEqual(new Set([true]));
  expect(load).toHaveBeenCalledTimes(1);
});

it('keeps the last known value while the database fails, and asks no more often', async () => {
  const v1 = pod();
  load.mockResolvedValue(stored(true));
  await v1.isOn();
  load.mockRejectedValue(new Error('down'));
  vi.advanceTimersByTime(15_000);
  expect([await v1.isOn(), await v1.isOn()]).toEqual([true, true]);
  expect(load).toHaveBeenCalledTimes(2);
});

it('does not hold a request up for a database that hangs', async () => {
  const v1 = pod({ PUBLIC_API_ENABLED: 'true' });
  load.mockReturnValue(new Promise(() => {}));
  expect(await v1.isOn()).toBe(true);
});

it('goes by the deployment when there is no CMS', async () => {
  const env = { PUBLIC_API_LIVE_SETTINGS: 'false' };
  expect(await pod(env).isOn()).toBe(false);
  expect(await pod({ ...env, PUBLIC_API_ENABLED: 'true' }).isOn()).toBe(true);
  expect(load).not.toHaveBeenCalled();
});
