import type { INestApplication } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import request from 'supertest';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { limitsRedis } from '../common/fixed-window';
import { Answers } from './answers';
import { publicApiLimiter } from './limiter';
import { PublicApiController } from './public-api.controller';
import { openGuards } from './public-api.fixture';
import { configurePublicApi } from './public-api.http';
import { PUBLIC_API_LIMITS } from './shared/limits';

const host = process.env.QUOTA_TEST_REDIS_HOST || '127.0.0.1';
const port = process.env.QUOTA_TEST_REDIS_PORT;
/** A database no other suite uses. */
const DB = 13;
const [BURST, DAY] = PUBLIC_API_LIMITS;
const CLIENT = '203.0.113.7';

async function startPod(): Promise<{ pod: INestApplication; redis: Redis }> {
  const module = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        ignoreEnvFile: true,
        ignoreEnvVars: true,
        load: [
          () => ({
            CARDANO_NETWORK: 'preview',
            PUBLIC_API_CLIENT_KEY: 'k'.repeat(32),
            // The test is the ingress.
            PUBLIC_API_TRUSTED_PROXIES: '127.0.0.1,::1',
            REDIS_HOST: host,
            REDIS_PORT: port,
            REDIS_DB_LIMITS: String(DB),
          }),
        ],
      }),
    ],
    controllers: [PublicApiController],
    providers: [Answers],
  }).compile();
  const pod = module.createNestApplication({ bodyParser: false });
  const config = module.get(ConfigService);
  const redis = limitsRedis(config);
  configurePublicApi(pod, {
    maxRequests: 50,
    requestTimeoutMs: 5000,
    ...openGuards,
    limiter: publicApiLimiter(redis, config),
  });
  await pod.listen(0);
  return { pod, redis };
}

describe.skipIf(!port)('the limits of /v1 on two pods', () => {
  let pods: Awaited<ReturnType<typeof startPod>>[];
  let redis: Redis;

  beforeAll(async () => {
    redis = new Redis({ host, port: Number(port), db: DB });
    pods = await Promise.all([startPod(), startPod()]);
  });
  afterAll(async () => {
    await Promise.all(
      pods.map(async (each) => {
        await each.pod.close();
        each.redis.disconnect();
      }),
    );
    redis.disconnect();
  });
  beforeEach(async () => {
    const keys = await redis.keys('v1:*');
    if (keys.length) await redis.del(...keys);
  });

  const call = (pod: number, forwarded: string) =>
    request(pods[pod].pod.getHttpServer())
      .get('/v1')
      .set({ 'X-Forwarded-For': forwarded, Origin: 'https://example.org' });
  const left = (headers: Record<string, string>) =>
    Object.fromEntries(
      [...headers.ratelimit.matchAll(/"(\w+)";r=(\d+)/g)].map(([, name, n]) => [
        name,
        Number(n),
      ]),
    );

  it('hold when a client spreads its requests over both and invents addresses', async () => {
    for (let n = 0; n < BURST.requests; n++) {
      const { status, headers } = await call(
        n % 2,
        `198.51.100.${n}, ${CLIENT}`,
      );
      expect(status).toBe(200);
      expect(left(headers)).toEqual({
        burst: BURST.requests - n - 1,
        day: DAY.requests - n - 1,
      });
    }
    for (const pod of [0, 1]) {
      const { body, headers } = await call(pod, `192.0.2.1, ${CLIENT}`).expect(
        429,
      );
      const wait = Number(headers['retry-after']);
      expect(wait).toBeGreaterThan(0);
      expect(wait).toBeLessThanOrEqual(BURST.seconds);
      expect(headers['cache-control']).toBe('no-store');
      expect(left(headers)).toEqual({ burst: 0 });
      expect(body).toEqual({
        statusCode: 429,
        message: `Too many requests. Try again in ${wait} seconds.`,
      });
      await call(pod, '203.0.113.8').expect(200);
    }
  });

  it('stop a client for the day, and a refused request costs nothing of it', async () => {
    await call(0, CLIENT).expect(200);
    const [day] = await redis.keys('v1:day:*');
    await redis.set(day, DAY.requests - 1, 'KEEPTTL');
    expect(left((await call(1, CLIENT).expect(200)).headers).day).toBe(0);
    const { headers } = await call(0, CLIENT).expect(429);
    expect(Number(headers['retry-after'])).toBeGreaterThan(BURST.seconds);

    const [burst] = await redis.keys('v1:burst:*');
    await redis.set(day, 1, 'KEEPTTL');
    await redis.set(burst, BURST.requests, 'KEEPTTL');
    await call(0, CLIENT).expect(429);
    expect(await redis.get(day)).toBe('1');
  });

  it('count a 304 too, and other websites can read what is left', async () => {
    const first = await call(0, CLIENT).expect(200);
    const { headers } = await call(0, CLIENT)
      .set('If-None-Match', first.headers.etag)
      .expect(304);
    expect(left(headers).burst).toBe(BURST.requests - 2);
    expect(headers['ratelimit-policy']).toBe(
      '"burst";q=20;w=10, "day";q=5000;w=86400',
    );
    const exposed = headers['access-control-expose-headers'];
    for (const name of ['ETag', 'RateLimit', 'RateLimit-Policy', 'Retry-After'])
      expect(exposed.split(',')).toContain(name);
  });

  it('keep no address, and nothing for good', async () => {
    await call(0, CLIENT).expect(200);
    const keys = await vi.waitFor(async () => {
      const found = await redis.keys('*');
      expect(found).toHaveLength(2);
      return found;
    });
    for (const key of keys) {
      expect(key).toMatch(/^v1:(burst|day):[0-9a-f]{64}$/);
      expect(await redis.ttl(key)).toBeGreaterThan(0);
    }
  });
});
