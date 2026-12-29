import { Controller, Get, type INestApplication, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Test } from '@nestjs/testing';
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { BlockfrostModule } from 'src/blockfrost/blockfrost.module';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';

import { openGuards } from './public-api.fixture';
import { configurePublicApi } from './public-api.http';

const url = process.env.FUNDING_TEST_DATABASE_URL;

@Controller('v1/probe')
class ProbeController {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly gateway: BlockfrostService,
  ) {}
  @Get('database')
  database() {
    return this.db.query('SELECT 1 AS one');
  }
  @Get('gateway')
  read() {
    return this.gateway.getLatestBlock();
  }
}

/** The settings are read when the module is imported, so they are set first. */
async function publicApiModule(gatewayUrl: string) {
  const database = new URL(url);
  Object.assign(process.env, {
    CARDANO_NETWORK: 'preview',
    CARDANO_API_URL: gatewayUrl,
    CARDANO_API_PROJECT_ID: 'secret-project',
    CARDANO_DAILY_LIMIT: '1',
    DATABASE_HOST: database.hostname,
    DATABASE_PORT: database.port || '5432',
    DATABASE_USERNAME: database.username,
    DATABASE_PASSWORD: database.password,
    DATABASE_NAME: database.pathname.slice(1),
    PUBLIC_API_DATABASE_POOL_SIZE: '1',
    PUBLIC_API_GATEWAY_CONCURRENCY: '1',
    PUBLIC_API_CLIENT_KEY: 'k'.repeat(32),
  });
  return (await import('./public-api.module.js')).PublicApiModule;
}

describe.skipIf(!url)('full ceilings of a public pod (PostgreSQL)', () => {
  let app: INestApplication;
  let gateway: Server;
  let origin: string;
  const held: ServerResponse[] = [];

  beforeAll(async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    gateway = createServer((_, res) => void held.push(res));
    await new Promise<void>((done) => gateway.listen(0, '127.0.0.1', done));
    const { port } = gateway.address() as AddressInfo;
    const PublicApiModule = await publicApiModule(`http://127.0.0.1:${port}`);
    const testing = await Test.createTestingModule({
      imports: [PublicApiModule, BlockfrostModule],
      controllers: [ProbeController],
    }).compile();
    app = testing.createNestApplication({ bodyParser: false });
    configurePublicApi(app, {
      maxRequests: 50,
      requestTimeoutMs: 10_000,
      ...openGuards,
    });
    await app.listen(0, '127.0.0.1');
    origin = `http://127.0.0.1:${((app.getHttpServer() as Server).address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    held.forEach((res) => res.destroy());
    gateway?.close();
    await app?.close();
    vi.restoreAllMocks();
  });

  it('answers 503 while its only connection is taken, and recovers', async () => {
    const runner = app.get(DataSource).createQueryRunner();
    await runner.connect();
    const refused = await fetch(`${origin}/v1/probe/database`);
    expect(refused.status).toBe(503);
    expect(refused.headers.get('retry-after')).toBe('1');
    await runner.release();
    const answered = await fetch(`${origin}/v1/probe/database`);
    expect(await answered.json()).toEqual([{ one: 1 }]);
  });

  it('answers 503 while its only gateway slot is taken, without a second call', async () => {
    const first = fetch(`${origin}/v1/probe/gateway`);
    await vi.waitFor(() => expect(held).toHaveLength(1));
    const [refused, database] = await Promise.all([
      fetch(`${origin}/v1/probe/gateway`),
      fetch(`${origin}/v1/probe/database`),
    ]);
    expect(refused.status).toBe(503);
    expect(Number(refused.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(await refused.text()).not.toContain('secret-project');
    expect(database.status).toBe(200);
    expect(held).toHaveLength(1);

    held[0].writeHead(404).end();
    expect((await first).status).toBe(404);
  });
});
