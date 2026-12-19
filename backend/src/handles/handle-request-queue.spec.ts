import { setTimeout as sleep } from 'node:timers/promises';
import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { bech32 } from 'bech32';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HandleModule } from './handle.module';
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

describe('self-hosted Handle API quota', () => {
  const selfHosted = (rate?: string) =>
    new ConfigService({
      CARDANO_NETWORK: 'mainnet',
      ADA_HANDLE_REQUESTS_PER_SECOND: rate,
      ADA_HANDLE_API_URL:
        'http://koios-gateway-mainnet-handles-api.koios-gateway.svc.cluster.local:3141',
    });
  const spacing = (queue: HandleRequestQueue) =>
    (queue as unknown as { spacing: number }).spacing;

  it('defaults to 50 per second and allows up to 100', () => {
    expect(spacing(new HandleRequestQueue(selfHosted()))).toBe(21);
    expect(spacing(new HandleRequestQueue(selfHosted('100')))).toBe(11);
    expect(spacing(new HandleRequestQueue(selfHosted('5')))).toBe(210);
  });

  it.each(['0', '101', '1.5', 'Infinity'])('rejects quota %s', (rate) => {
    expect(() => new HandleRequestQueue(selfHosted(rate))).toThrow(
      '1 through 100',
    );
  });

  it('keeps 4 per second against the public origin', () => {
    expect(spacing(new HandleRequestQueue(config('mainnet')))).toBe(263);
  });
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

// Same file as the quota specs so the shared Redis budget is never contended
// by another file running in parallel.
describe.skipIf(!host || !port)('background fill (Redis)', () => {
  let app: INestApplication | undefined;
  afterEach(async () => {
    await app?.close();
    app = undefined;
    vi.unstubAllGlobals();
  });
  it('answers a cold page of 24 addresses within seconds while staying at 4 calls per second', async () => {
    const seed = Math.floor(Math.random() * 200);
    const addresses = Array.from({ length: 24 }, (_, i) =>
      bech32.encode(
        'stake',
        bech32.toWords([0xe1, ...Buffer.alloc(27, seed), i]),
      ),
    );
    const calls: number[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/holders/')) calls.push(Date.now());
        return Promise.resolve(new Response('{}', { status: 404 }));
      }),
    );
    const module = await Test.createTestingModule({ imports: [HandleModule] })
      .overrideProvider(ConfigService)
      .useValue(
        new ConfigService({
          CARDANO_NETWORK: 'mainnet',
          ADA_HANDLE_ENABLED: 'true',
          REDIS_HOST: host,
          REDIS_PORT: port,
          REDIS_PASSWORD: '',
        }),
      )
      .compile();
    app = module.createNestApplication();
    await app.init();
    const server = app.getHttpServer() as Server;
    const ask = () =>
      request(server)
        .post('/handles/lookup')
        .send({ addresses })
        .expect(200)
        .then(({ body }) => body as { pending: string[] });

    const first = await ask();
    expect(first.pending.length).toBeGreaterThan(0);
    await vi.waitFor(async () => expect((await ask()).pending).toEqual([]), {
      timeout: 15000,
      interval: 1000,
    });
    expect(calls.length).toBe(24);
    for (let i = 4; i < calls.length; i++)
      expect(calls[i] - calls[i - 4]).toBeGreaterThanOrEqual(900);
  }, 30000);
});
