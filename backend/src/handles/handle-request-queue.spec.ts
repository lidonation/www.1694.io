import { setTimeout as sleep } from 'node:timers/promises';
import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it } from 'vitest';
import { HandleRequestQueue } from './handle-request-queue';

// Only use a disposable Redis instance (standalone or the quota CI service).
const localPort = process.env.ADA_HANDLE_TEST_REDIS_PORT;
const host = localPort ? '127.0.0.1' : process.env.QUOTA_TEST_REDIS_HOST;
const port = localPort ?? process.env.QUOTA_TEST_REDIS_PORT;

function config(network: string, rate?: string) {
  return new ConfigService({
    CARDANO_NETWORK: network,
    ADA_HANDLE_ENABLED: 'true',
    ADA_HANDLE_REQUESTS_PER_SECOND: rate,
    REDIS_HOST: host,
    REDIS_PORT: port,
    REDIS_PASSWORD: '',
  });
}

it.each(['0', '5', 'Infinity', '1.5'])('rejects unsafe quota %s', (rate) => {
  expect(() => new HandleRequestQueue(config('mainnet', rate))).toThrow(
    '1 through 4',
  );
});

describe.skipIf(!host || !port)('shared Handle queue (Redis)', () => {
  const queues: HandleRequestQueue[] = [];
  function worker(network: string, rate?: string) {
    const queue = new HandleRequestQueue(config(network, rate));
    queues.push(queue);
    return queue;
  }
  afterEach(async () => {
    for (const queue of queues.splice(0)) queue.onModuleDestroy();
    await sleep(1100);
  });

  it('queues across two workers with no more than four admissions in a rolling second', async () => {
    const a = worker('mainnet');
    const b = worker('mainnet');
    const starts: number[] = [];
    async function request(queue: HandleRequestQueue) {
      // A stalled worker can deliberately drop an old permit under load.
      for (let attempt = 0; attempt < 4; attempt++) {
        if (await queue.acquire()) {
          starts.push(performance.now());
          return;
        }
      }
      throw new Error('No fresh permit');
    }
    await Promise.all([request(a), request(b)]);
    await Promise.all([request(a), request(b)]);
    await Promise.all([request(a), request(b)]);
    expect(starts).toHaveLength(6);
    for (let index = 4; index < starts.length; index++) {
      expect(starts[index] - starts[index - 4]).toBeGreaterThanOrEqual(1000);
    }
  });

  it('uses the lower quota and keeps the networks independent', async () => {
    const a = worker('mainnet', '1');
    const b = worker('mainnet', '1');
    const preview = worker('preview', '1');
    await expect(a.acquire()).resolves.toBe(true);
    await expect(b.acquire()).resolves.toBe(false);
    await expect(preview.acquire()).resolves.toBe(true);
    await sleep(1100);
    await expect(b.acquire()).resolves.toBe(true);
  });

  it('honors shared cooldown without shortening a longer pause', async () => {
    const a = worker('mainnet');
    const b = worker('mainnet');
    await a.backoff(1000);
    await b.backoff(1);
    await expect(b.acquire()).resolves.toBe(false);
    await sleep(1050);
    await expect(b.acquire()).resolves.toBe(true);
  });
});

it('rejects an ambiguous enable flag instead of silently disabling the queue', () => {
  expect(
    () =>
      new HandleRequestQueue(
        new ConfigService({
          CARDANO_NETWORK: 'mainnet',
          ADA_HANDLE_ENABLED: 'TRUE',
        }),
      ),
  ).toThrow('true or false');
});
