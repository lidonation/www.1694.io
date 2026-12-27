import { Controller, Get, Global, Module } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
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
import { configureSessionSecurity } from '../auth/session-cookie';
import { configureInteractionBodies } from '../interactions/interaction-bodies';
import { RuntimeConfigService } from '../runtime-config/runtime-config.service';
import { RuntimeSettingGuard } from '../runtime-config/runtime-setting.guard';
import { readMcpUsage } from '../upkeep/shared/mcp/mcp-usage';
import { MCP_REQUESTS_PER_WINDOW } from './agent-tools/mcp-limits';
import { McpModule } from './mcp.module';

const host = process.env.QUOTA_TEST_REDIS_HOST || '127.0.0.1';
const port = process.env.QUOTA_TEST_REDIS_PORT;
/** Only this suite's keys are deleted, in a database no other suite uses. */
const DB = 14;

@Controller('notes')
class SiteRoutes {
  @Get('all')
  notes() {
    return { total: 0, pageSize: 10, notes: [] };
  }
}

@Global()
@Module({
  providers: [
    RuntimeSettingGuard,
    { provide: RuntimeConfigService, useValue: { isEnabled: () => true } },
  ],
  exports: [RuntimeSettingGuard, RuntimeConfigService],
})
class SettingsModule {}

async function startPod(): Promise<INestApplication> {
  const module = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        ignoreEnvVars: true,
        load: [
          () => ({
            CARDANO_NETWORK: 'preview',
            JWT_SECRET: 'secret',
            // The test is the ingress.
            MCP_TRUSTED_PROXIES: '127.0.0.1,::1',
            REDIS_HOST: host,
            REDIS_PORT: port,
            REDIS_DB_LIMITS: String(DB),
          }),
        ],
      }),
      SettingsModule,
      McpModule,
    ],
    controllers: [SiteRoutes],
  }).compile();
  const pod = module.createNestApplication({
    bodyParser: false,
    logger: false,
  });
  configureSessionSecurity(pod, 'https://preview.1694.io');
  configureInteractionBodies(pod);
  await pod.listen(0);
  return pod;
}

describe.skipIf(!port)('MCP limit and counts on two pods', () => {
  let pods: INestApplication[];
  let redis: Redis;

  beforeAll(async () => {
    redis = new Redis({ host, port: Number(port), db: DB });
    pods = await Promise.all([startPod(), startPod()]);
  });
  afterAll(async () => {
    await Promise.all(pods.map((pod) => pod.close()));
    redis.disconnect();
  });
  beforeEach(async () => {
    const keys = await redis.keys('mcp:*');
    if (keys.length) await redis.del(...keys);
  });

  const call = (pod: number, forwarded: string, input: object = {}) =>
    request(pods[pod].getHttpServer())
      .post('/mcp')
      .set({
        Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2025-11-25',
        'X-Forwarded-For': forwarded,
      })
      .send({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'list_notes', arguments: input },
      });
  const useUp = async (address: (n: number) => string) => {
    for (let n = 0; n < MCP_REQUESTS_PER_WINDOW; n++)
      await call(n % 2, address(n)).expect(200);
  };

  it('holds when a client spreads its requests over both', async () => {
    // What the client itself puts in the header does not make it another one.
    await useUp((n) => `198.51.100.${n}, 203.0.113.7`);
    for (const pod of [0, 1]) {
      const { body, headers } = await call(pod, '203.0.113.7').expect(429);
      const wait = Number(headers['retry-after']);
      expect(wait).toBeGreaterThan(0);
      expect(wait).toBeLessThanOrEqual(10);
      expect(body).toEqual({
        jsonrpc: '2.0',
        id: null,
        error: {
          code: -32000,
          message: `Too many requests. Try again in ${wait} seconds.`,
        },
      });
      // The site and the other clients are not held back.
      await request(pods[pod].getHttpServer()).get('/notes/all').expect(200);
      await call(pod, '203.0.113.8').expect(200);
    }
  });

  it('takes the addresses of one IPv6 network as one client', async () => {
    await useUp((n) => `2001:db8:1:2::${n + 1}`);
    await call(0, '2001:db8:1:2:ffff::1').expect(429);
    await call(0, '2001:db8:1:3::1').expect(200);
  });

  it('keeps no address, and nothing for good', async () => {
    await call(0, '203.0.113.7').expect(200);
    // The answer does not wait for the count.
    const keys = await vi.waitFor(async () => {
      const found = await redis.keys('*');
      expect(found).toHaveLength(2);
      return found;
    });
    for (const key of keys) {
      expect(key).toMatch(/^mcp:(usage|rate:[0-9a-f]{64})$/);
      expect(await redis.ttl(key)).toBeGreaterThan(0);
    }
  });

  it('adds up the calls of both by tool and outcome', async () => {
    await call(0, '203.0.113.7').expect(200);
    await call(1, '203.0.113.8').expect(200);
    await call(1, '203.0.113.8', { page: 'stake1secret' }).expect(200);
    await vi.waitFor(async () =>
      expect(await readMcpUsage(redis)).toEqual({
        calls: [
          { tool: 'list_notes', outcome: 'invalid_input', count: 1 },
          { tool: 'list_notes', outcome: 'ok', count: 2 },
        ],
        time: [{ tool: 'list_notes', milliseconds: expect.any(Number) }],
      }),
    );
  });
});
