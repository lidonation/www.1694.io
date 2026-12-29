import { HttpException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ProviderDeferred } from '../blockfrost/request-budget';
import { PacedBudget, waitOutThrottling } from './provider-pace';

const throttled = { response: { status: 429 } };
const budget = () =>
  new PacedBudget({ get: () => '1000' } as unknown as ConfigService);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('sends at most three requests a second, however many are asked for at once', async () => {
  const pace = budget();
  let sent = 0;
  for (let i = 0; i < 12; i++)
    void pace.acquire('shared', true).then(() => sent++);
  await vi.advanceTimersByTimeAsync(999);
  expect(sent).toBe(3);
  await vi.advanceTimersByTimeAsync(3000);
  expect(sent).toBe(12);
});

it('holds back every request, waiting ones too, until the provider takes more', async () => {
  const pace = budget();
  void pace.acquire('shared', true);
  await vi.advanceTimersByTimeAsync(0);
  let sent = 0;
  void pace.acquire('shared', true).then(() => sent++);
  await pace.failure('shared', throttled);
  void pace.acquire('shared', true).then(() => sent++);
  await vi.advanceTimersByTimeAsync(59_000);
  expect(sent).toBe(0);
  await vi.advanceTimersByTimeAsync(2000);
  expect(sent).toBe(2);
});

it('does not slow down for a failure that is not about the rate', async () => {
  const pace = budget();
  await pace.failure('shared', { response: { status: 502 } });
  const sent = vi.fn();
  void pace.acquire('shared', true).then(sent);
  await vi.advanceTimersByTimeAsync(0);
  expect(sent).toHaveBeenCalledOnce();
});

const deferred = (wait = 60_000) =>
  new ProviderDeferred('shared', 'throttle', Date.now() + wait, 429);

it('asks again after a throttled read, as the same object', async () => {
  const chain = {
    height: 7,
    read: vi
      .fn(function (this: { height: number }, add: number) {
        return Promise.resolve(this.height + add);
      })
      .mockRejectedValueOnce(deferred()),
  };
  await expect(waitOutThrottling(chain).read(1)).resolves.toBe(8);
  expect(chain.read).toHaveBeenCalledTimes(2);
});

it.each([
  ['a provider that stays throttled', () => deferred(), 3],
  ['a wait longer than a run', () => deferred(3_600_000), 1],
  ['a missing record', () => new HttpException('Not found', 404), 1],
])('gives up on %s', async (_, error, calls) => {
  const chain = { read: vi.fn(() => Promise.reject(error())) };
  await expect(waitOutThrottling(chain).read()).rejects.toThrow();
  expect(chain.read).toHaveBeenCalledTimes(calls);
});
