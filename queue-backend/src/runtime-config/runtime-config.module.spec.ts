import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplicationContext } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { RuntimeConfigRevisions1797001010000 } from '../../../backend/src/migrations/1797001010000-RuntimeConfigRevisions';
import { HttpClientModule } from '../common/http/shared/http-client.module';
import { UPSTREAM_TTLS } from '../common/http/upstream-ttls';
import { RuntimeConfigModule } from './runtime-config.module';
import { RuntimeConfigService } from './shared/runtime-config.service';

const url =
  process.env.RUNTIME_CONFIG_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
const token = 't'.repeat(40);
const schema = `queue_runtime_config_${randomUUID().replaceAll('-', '')}`;

const published = (revision: number, notifications: boolean) => ({
  schema: 1,
  environment: 'preview',
  revision,
  basedOn: revision - 1,
  publishedAt: `2026-12-23T10:0${revision}:00.000Z`,
  reason: `Revision ${revision}`,
  values: { 'adder-notifications': notifications },
});

describe.skipIf(!url)('live settings in the queue backend (PostgreSQL)', () => {
  const connection = {
    type: 'postgres' as const,
    url,
    extra: { options: `-c search_path=${schema}` },
  };
  let admin: DataSource;
  let cms: Server;
  let current: unknown = null;
  let cmsStatus = 200;
  const pods: INestApplicationContext[] = [];

  /** The module as AppModule wires it, polling every second. */
  const startPod = async () => {
    const module = await Test.createTestingModule({
      imports: [
        HttpClientModule.forRoot({ upstreamTtls: UPSTREAM_TTLS }),
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        TypeOrmModule.forRoot({ ...connection, name: 'default' }),
        RuntimeConfigModule,
      ],
    }).compile();
    await module.init();
    pods.push(module);
    return module.get(RuntimeConfigService);
  };

  beforeAll(async () => {
    cms = createServer((req, res) => {
      const allowed = req.headers.authorization === `Bearer ${token}`;
      res.writeHead(allowed ? cmsStatus : 401, {
        'content-type': 'application/json',
      });
      res.end(JSON.stringify({ current }));
    });
    await new Promise<void>((resolve) => cms.listen(0, '127.0.0.1', resolve));
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA ${schema}`);
    const db = await new DataSource(connection).initialize();
    await db.transaction(({ queryRunner }) =>
      new RuntimeConfigRevisions1797001010000().up(queryRunner),
    );
    await db.destroy();
    const { port } = cms.address() as AddressInfo;
    for (const [key, value] of Object.entries({
      CARDANO_NETWORK: 'preview',
      ADDER_NOTIFICATIONS_ENABLED: 'true',
      RUNTIME_CONFIG_SOURCE_URL: `http://127.0.0.1:${port}/runtime-config/current`,
      RUNTIME_CONFIG_READ_TOKEN: token,
      RUNTIME_CONFIG_POLL_SECONDS: '1',
    }))
      vi.stubEnv(key, value);
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await Promise.all(pods.map((pod) => pod.close()));
    await admin?.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin?.destroy();
    await new Promise((resolve) => cms?.close(resolve));
  });

  it('follows a published change without a restart, and keeps it while the CMS is down', async () => {
    current = published(1, true);
    const settings = await startPod();
    const notifications = () => settings.isEnabled('adder-notifications');
    await expect.poll(notifications, { timeout: 5_000 }).toBe(true);

    current = published(2, false);
    await expect.poll(notifications, { timeout: 5_000 }).toBe(false);

    cmsStatus = 503;
    await expect
      .poll(() => settings.health().lastError, { timeout: 5_000 })
      .toBe('unreachable');
    expect(settings.health().revision).toBe(2);
    expect(notifications()).toBe(false);

    // A pod started during the outage reads the last stored revision.
    const restarted = await startPod();
    await expect
      .poll(() => restarted.health().revision, { timeout: 5_000 })
      .toBe(2);
    expect(restarted.isEnabled('adder-notifications')).toBe(false);
  }, 30_000);

  it('pauses an outbound job once the outage outlasts the fail-safe', async () => {
    cmsStatus = 200;
    current = published(3, true);
    const settings = await startPod();
    const notifications = () => settings.isEnabled('adder-notifications');
    await expect.poll(notifications, { timeout: 5_000 }).toBe(true);

    cmsStatus = 503;
    await expect
      .poll(() => settings.health().lastError, { timeout: 5_000 })
      .toBe('unreachable');
    expect(notifications()).toBe(true);
    await admin.query(
      `UPDATE ${schema}.runtime_config_source SET confirmed_at = clock_timestamp() - interval '11 minutes'`,
    );
    await expect.poll(notifications, { timeout: 5_000 }).toBe(false);
  }, 30_000);
});
