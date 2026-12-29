import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from 'vitest';
import { RuntimeConfigRevisions1797001010000 } from '../migrations/1797001010000-RuntimeConfigRevisions';
import { RuntimeConfigService } from './runtime-config.service';
import { RuntimeConfigStore } from './runtime-config.store';
import type { RuntimeConfigRevision } from './runtime-settings.contract';

const url =
  process.env.RUNTIME_CONFIG_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
const token = 't'.repeat(40);

const revision = (
  n: number,
  values: RuntimeConfigRevision['values'],
  reason = `Revision ${n}`,
): RuntimeConfigRevision => ({
  schema: 1,
  environment: 'preview',
  revision: n,
  basedOn: n - 1,
  publishedAt: `2026-12-17T20:0${n}:00.000Z`,
  reason,
  values,
});

interface CmsAnswer {
  status: number;
  body?: unknown;
  /** Sent as separate writes, so the response has no Content-Length. */
  chunks?: string[];
  delayMs?: number;
}

/** A stand-in for the CMS endpoint; `respond` decides each answer. */
let respond: () => CmsAnswer = () => ({
  status: 200,
  body: { current: null },
});
let lastAuthorization: string | undefined;
let cms: Server;
let cmsUrl: string;

const deploymentEnv: Record<string, string> = {
  CARDANO_NETWORK: 'preview',
  TREASURY_DREP_TURNOUT_ENABLED: 'true',
  CLAIM_MAIL_ENABLED: 'true',
};

const config = (overrides: Record<string, string | undefined> = {}) => {
  const values: Record<string, string | undefined> = {
    ...deploymentEnv,
    RUNTIME_CONFIG_SOURCE_URL: cmsUrl,
    RUNTIME_CONFIG_READ_TOKEN: token,
    ...overrides,
  };
  return { get: (key: string) => values[key] } as unknown as ConfigService;
};

describe.skipIf(!url)('runtime config sync (PostgreSQL)', () => {
  let admin: DataSource;
  let db: DataSource;
  const database = `runtime_config_${randomUUID().replaceAll('-', '')}`;
  const replica = (
    overrides?: Record<string, string | undefined>,
    source = db,
  ) =>
    new RuntimeConfigService(config(overrides), new RuntimeConfigStore(source));

  beforeAll(async () => {
    cms = createServer((req, res) => {
      lastAuthorization = req.headers.authorization;
      const answer: CmsAnswer =
        req.headers.authorization === `Bearer ${token}`
          ? respond()
          : { status: 401 };
      setTimeout(() => {
        res.writeHead(answer.status, { 'content-type': 'application/json' });
        for (const chunk of answer.chunks ?? []) res.write(chunk);
        res.end(answer.body === undefined ? '' : JSON.stringify(answer.body));
      }, answer.delayMs ?? 0);
    });
    await new Promise<void>((resolve) => cms.listen(0, '127.0.0.1', resolve));
    cmsUrl = `http://127.0.0.1:${(cms.address() as AddressInfo).port}/runtime-config/current`;

    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE DATABASE "${database}"`);
    const connection = new URL(url);
    connection.pathname = `/${database}`;
    db = await new DataSource({
      type: 'postgres',
      url: connection.toString(),
      migrations: [RuntimeConfigRevisions1797001010000],
    }).initialize();
    await db.runMigrations();
  });

  afterAll(async () => {
    await db?.destroy();
    await admin?.query(`DROP DATABASE IF EXISTS "${database}"`);
    await admin?.destroy();
    await new Promise((resolve) => cms?.close(resolve));
  });

  beforeEach(() => {
    respond = () => ({ status: 200, body: { current: null } });
  });

  test('without a source, the deployment values serve and nothing is fetched', () => {
    lastAuthorization = undefined;
    const service = replica({
      RUNTIME_CONFIG_SOURCE_URL: undefined,
      RUNTIME_CONFIG_READ_TOKEN: undefined,
    });
    service.onApplicationBootstrap();
    expect(service.publicConfig()).toEqual({
      schema: 1,
      revision: null,
      status: 'env',
      overrides: {
        'mcp-server': false,
        'public-api': false,
        'treasury-drep-turnout': true,
      },
    });
    expect(service.isEnabled('treasury-drep-turnout')).toBe(true);
    expect(service.isEnabled('claim-mail')).toBe(true);
    expect(lastAuthorization).toBeUndefined();
  });

  test('an empty confirmed source keeps deployment values fresh', async () => {
    const service = replica();
    await service.refresh();
    expect(service.health()).toMatchObject({
      status: 'fresh',
      revision: null,
      lastError: null,
      divergentFromBaseline: [],
    });
    expect(lastAuthorization).toBe(`Bearer ${token}`);
    expect(service.isEnabled('claim-mail')).toBe(true);
  });

  test('a published revision reaches every replica, and a fresh replica boots from the store while the CMS is down', async () => {
    const first = revision(1, {
      'treasury-drep-turnout': false,
      'claim-mail': false,
    });
    respond = () => ({ status: 200, body: { current: first } });
    const a = replica();
    await a.refresh();
    expect(a.publicConfig()).toMatchObject({
      revision: 1,
      status: 'fresh',
      overrides: { 'treasury-drep-turnout': false },
    });
    expect(a.isEnabled('claim-mail')).toBe(false);
    expect(a.health().divergentFromBaseline.sort()).toEqual([
      'claim-mail',
      'treasury-drep-turnout',
    ]);

    respond = () => ({ status: 503 });
    const b = replica();
    await b.refresh();
    expect(b.publicConfig()).toEqual(a.publicConfig());
    expect(b.health()).toMatchObject({ lastError: 'unreachable', revision: 1 });
    expect(b.isEnabled('claim-mail')).toBe(false);
  });

  test('rejects invalid, conflicting and regressed revisions and keeps the last known good one', async () => {
    const service = replica();
    await service.refresh();
    expect(service.health().revision).toBe(1);

    respond = () => ({
      status: 200,
      body: { current: { ...revision(2, {}), values: { RAW_ENV: true } } },
    });
    await service.refresh();
    expect(service.health()).toMatchObject({
      revision: 1,
      lastError: 'invalid',
    });

    respond = () => ({
      status: 200,
      body: { current: revision(1, { 'treasury-drep-turnout': true }) },
    });
    await service.refresh();
    expect(service.health()).toMatchObject({
      revision: 1,
      lastError: 'conflict',
    });
    expect(service.isEnabled('treasury-drep-turnout')).toBe(false);

    respond = () => ({ status: 200, body: { current: null } });
    await service.refresh();
    expect(service.health()).toMatchObject({
      revision: 1,
      lastError: 'regressed',
    });
  });

  test('a wrong token is reported as rejected', async () => {
    const service = replica({ RUNTIME_CONFIG_READ_TOKEN: 'x'.repeat(40) });
    await service.refresh();
    expect(service.health()).toMatchObject({
      revision: 1,
      lastError: 'rejected',
    });
  });

  test('concurrent replicas recording the same revision store it once; rollback is a new revision', async () => {
    const second = revision(2, {
      'treasury-drep-turnout': true,
      'claim-mail': true,
    });
    respond = () => ({ status: 200, body: { current: second } });
    const replicas = [replica(), replica(), replica()];
    await Promise.all(replicas.map((r) => r.refresh()));
    const [{ count }] = await db.query<{ count: string }[]>(
      `SELECT count(*) FROM runtime_config_revision WHERE revision = 2`,
    );
    expect(count).toBe('1');
    for (const r of replicas)
      expect(r.isEnabled('treasury-drep-turnout')).toBe(true);

    const rollback = revision(
      3,
      { 'treasury-drep-turnout': false, 'claim-mail': false },
      'Roll back to revision 1',
    );
    respond = () => ({ status: 200, body: { current: rollback } });
    await replicas[0].refresh();
    expect(replicas[0].health().revision).toBe(3);
    expect(replicas[0].isEnabled('treasury-drep-turnout')).toBe(false);
  });

  test('stored revisions are append-only', async () => {
    await expect(
      db.query(`UPDATE runtime_config_revision SET reason = 'edited'`),
    ).rejects.toThrow(/append-only/);
    await expect(
      db.query(`DELETE FROM runtime_config_revision`),
    ).rejects.toThrow(/append-only/);
  });

  test('an outbound workflow fails closed when the snapshot is too old, read-side settings do not', async () => {
    respond = () => ({
      status: 200,
      body: {
        current: revision(4, {
          'claim-mail': true,
          'treasury-drep-turnout': true,
        }),
      },
    });
    const service = replica({ RUNTIME_CONFIG_FAIL_SAFE_SECONDS: '600' });
    await service.refresh();
    expect(service.isEnabled('claim-mail')).toBe(true);

    await db.query(
      `UPDATE runtime_config_source SET confirmed_at = clock_timestamp() - interval '11 minutes'`,
    );
    respond = () => ({ status: 503 });
    await service.refresh();
    expect(service.health()).toMatchObject({ status: 'stale', revision: 4 });
    expect(service.isEnabled('claim-mail')).toBe(false);
    expect(service.isEnabled('treasury-drep-turnout')).toBe(true);
  });

  test('a replica keeps its snapshot when the database is unavailable', async () => {
    const connection = new URL(url);
    connection.pathname = `/${database}`;
    const own = await new DataSource({
      type: 'postgres',
      url: connection.toString(),
    }).initialize();
    respond = () => ({
      status: 200,
      body: {
        current: revision(5, {
          'treasury-drep-turnout': false,
          'claim-mail': false,
        }),
      },
    });
    const service = replica({}, own);
    await service.refresh();
    expect(service.health().revision).toBe(5);

    await own.destroy();
    respond = () => ({ status: 503 });
    await service.refresh();
    expect(service.health()).toMatchObject({
      revision: 5,
      lastError: 'unreachable',
    });
    expect(service.isEnabled('treasury-drep-turnout')).toBe(false);

    respond = () => ({
      status: 200,
      body: { current: revision(5, { 'claim-mail': true }) },
    });
    await service.refresh();
    expect(service.health()).toMatchObject({
      revision: 5,
      lastError: 'conflict',
    });
    expect(service.isEnabled('claim-mail')).toBe(false);

    respond = () => ({
      status: 200,
      body: { current: revision(6, { 'treasury-drep-turnout': true }) },
    });
    await service.refresh();
    expect(service.health()).toMatchObject({ revision: 6, status: 'fresh' });
  });

  test('a fresh replica serves the stored revision before a slow CMS answers', async () => {
    // Revision 6 above was only served from memory; the store holds 5.
    respond = () => ({ status: 503, delayMs: 1_500 });
    const service = replica();
    const pending = service.refresh();
    await expect
      .poll(() => service.publicConfig(), { timeout: 1_000, interval: 20 })
      .toMatchObject({
        revision: 5,
        overrides: { 'treasury-drep-turnout': false },
      });
    await pending;
    expect(service.health()).toMatchObject({
      revision: 5,
      lastError: 'unreachable',
    });
  });

  test('an oversized source body is refused without being buffered whole', async () => {
    respond = () => ({
      status: 200,
      chunks: Array.from({ length: 10 }, () => ' '.repeat(8 * 1024)),
      body: { current: null },
    });
    const service = replica();
    await service.refresh();
    expect(service.health()).toMatchObject({
      revision: 5,
      lastError: 'invalid',
    });
  });
});
