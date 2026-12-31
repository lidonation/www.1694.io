import { Controller, Get, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { RuntimeConfigController } from './runtime-config.controller';
import { RuntimeConfigService } from './runtime-config.service';
import { RuntimeConfigStore } from './runtime-config.store';
import {
  RequireRuntimeSetting,
  RuntimeSettingGuard,
} from './runtime-setting.guard';
import type { RuntimeConfigRevision } from './runtime-settings.contract';

@Controller('gated')
class GatedController {
  @Get()
  @RequireRuntimeSetting('treasury-drep-turnout')
  read() {
    return { ok: true };
  }
}

let stored: RuntimeConfigRevision | null;
let app: INestApplication;
let service: RuntimeConfigService;
const api = () => request(app.getHttpServer() as Parameters<typeof request>[0]);

const revision = (n: number, turnout: boolean): RuntimeConfigRevision => ({
  schema: 1,
  environment: 'mainnet',
  revision: n,
  basedOn: n - 1,
  publishedAt: '2026-12-17T20:00:00.000Z',
  reason: 'test',
  values: { 'treasury-drep-turnout': turnout, 'claim-mail': false },
});

beforeEach(async () => {
  stored = null;
  const env: Record<string, string> = {
    CARDANO_NETWORK: 'mainnet',
    TREASURY_DREP_TURNOUT_ENABLED: 'true',
    SITEMAP_ENABLED: 'true',
    // Unreachable on purpose: requests must never wait on the source.
    RUNTIME_CONFIG_SOURCE_URL: 'http://127.0.0.1:9/runtime-config/current',
    RUNTIME_CONFIG_READ_TOKEN: 't'.repeat(40),
  };
  const module = await Test.createTestingModule({
    controllers: [RuntimeConfigController, GatedController],
    providers: [
      RuntimeConfigService,
      RuntimeSettingGuard,
      { provide: ConfigService, useValue: { get: (key: string) => env[key] } },
      {
        provide: RuntimeConfigStore,
        useValue: {
          load: () =>
            Promise.resolve({
              revision: stored,
              neverPublished: stored === null,
              ageMs: 0,
              lastError: null,
            }),
          record: () => Promise.resolve('recorded'),
          confirm: () => Promise.resolve(),
          fail: () => Promise.resolve(),
        },
      },
    ],
  }).compile();
  app = module.createNestApplication({ logger: false });
  await app.init();
  service = app.get(RuntimeConfigService);
  await service.refresh();
});

afterEach(async () => {
  await app?.close();
});

test('the public projection carries only frontend settings and no secrets', async () => {
  stored = revision(1, false);
  await service.refresh();
  const response = await api().get('/runtime-config').expect(200);
  expect(response.headers['cache-control']).toBe('no-store');
  expect(response.body).toEqual({
    schema: 1,
    revision: 1,
    status: 'fresh',
    overrides: {
      'mcp-server': false,
      'public-api': false,
      'treasury-drep-turnout': false,
    },
  });
  expect(JSON.stringify(response.body)).not.toMatch(
    /token|RUNTIME_CONFIG|reason|claim-mail/i,
  );
});

test('health reports version and freshness without values', async () => {
  stored = revision(1, false);
  await service.refresh();
  const { body } = (await api().get('/healthz/runtime-config').expect(200)) as {
    body: Record<string, unknown>;
  };
  expect(body).toMatchObject({
    status: 'fresh',
    environment: 'mainnet',
    revision: 1,
    sourceConfigured: true,
    lastError: 'unreachable',
    divergentFromBaseline: ['treasury-drep-turnout'],
  });
  expect(body).not.toHaveProperty('values');
});

test('private observation authenticates and returns only backend-observed settings', async () => {
  stored = revision(1, false);
  await service.refresh();
  const path = '/runtime-config/observed';
  await api().get(path).expect(404);
  await api().get(path).set('Authorization', 'Bearer wrong').expect(404);
  const response = await api()
    .get(path)
    .set('Authorization', `Bearer ${'t'.repeat(40)}`)
    .expect(200);
  expect(response.headers['cache-control']).toBe('no-store');
  expect(response.body).toMatchObject({
    environment: 'mainnet',
    revision: 1,
    status: 'fresh',
    effective: { 'claim-mail': false, 'treasury-drep-turnout': false },
  });
  expect(response.body).not.toHaveProperty('effective.entity-claim-entry');
  expect(response.body).not.toHaveProperty('effective.sitemap');
  expect(response.body).not.toHaveProperty('effective.agent-tools');
});

test('the server gate follows the current revision, whatever a client rendered', async () => {
  stored = revision(1, true);
  await service.refresh();
  await api().get('/gated').expect(200, { ok: true });

  // A browser still holding the "on" page cannot reach the route once it is off.
  stored = revision(2, false);
  await service.refresh();
  await api().get('/gated').expect(404);
});

test('a replica booting with no database answers from deployment values without waiting', async () => {
  const booting = new RuntimeConfigService(app.get(ConfigService), {
    load: () => Promise.reject(new Error('database unavailable')),
    record: () => Promise.reject(new Error('database unavailable')),
    confirm: () => Promise.reject(new Error('database unavailable')),
    fail: () => Promise.reject(new Error('database unavailable')),
  } as unknown as RuntimeConfigStore);
  const started = Date.now();
  await booting.refresh();
  expect(Date.now() - started).toBeLessThan(1_000);
  expect(booting.publicConfig()).toMatchObject({
    status: 'degraded',
    revision: null,
    overrides: { 'treasury-drep-turnout': true },
  });
  expect(booting.isEnabled('treasury-drep-turnout')).toBe(true);
  expect(booting.isEnabled('claim-mail')).toBe(false);
});

test('a newer revision served during a database outage is not replaced by an older stored one', async () => {
  let databaseUp = false;
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ current: revision(3, false) }))
    .mockRejectedValue(new Error('cms down'));
  vi.stubGlobal('fetch', fetchMock);
  try {
    const replica = new RuntimeConfigService(app.get(ConfigService), {
      load: () =>
        databaseUp
          ? Promise.resolve({
              revision: revision(2, true),
              neverPublished: false,
              ageMs: 0,
              lastError: null,
            })
          : Promise.reject(new Error('database unavailable')),
      record: () => Promise.reject(new Error('database unavailable')),
      confirm: () => Promise.reject(new Error('database unavailable')),
      fail: () => Promise.resolve(),
    } as unknown as RuntimeConfigStore);
    await replica.refresh();
    expect(replica.health().revision).toBe(3);

    databaseUp = true;
    await replica.refresh();
    expect(replica.health().revision).toBe(3);
    expect(replica.isEnabled('treasury-drep-turnout')).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});

test('an unset paired setting projects the same deployment baseline the API uses', async () => {
  stored = { ...revision(1, false), values: {} };
  await service.refresh();
  await api().get('/gated').expect(200);
  expect((await api().get('/runtime-config').expect(200)).body).toMatchObject({
    revision: 1,
    overrides: { 'treasury-drep-turnout': true },
  });
});
