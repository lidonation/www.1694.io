import {
  ExecutionContext,
  INestApplication,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { bech32 } from 'bech32';
import request from 'supertest';
import type { Server } from 'node:http';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HandleModule } from './handle.module';
import { HandleRateGuard } from './handle.controller';
import { HandleBackfill } from './handle-backfill';
import { HandleCache } from './handle-cache';
import { HandleClient } from './handle-client';
import { DefaultHandleResolver } from './default-handle-resolver';
import { DrepHandleIndex } from './drep-handle-index';
import { HandleRequestQueue } from './handle-request-queue';

const id = (prefix: string, header: number, byte = 1) =>
  bech32.encode(prefix, bech32.toWords([header, ...Buffer.alloc(28, byte)]));
const stake = id('stake', 0xe1);
const script = id('stake', 0xf1);
const drep = id('drep', 0x22);
const enterprise = id('addr', 0x61);
const getHandle = vi.fn();
const resolve = vi.fn();
const index = vi.fn();
const lookup = vi.fn(async (_key: string, load: () => Promise<object>) => ({
  ...(await load()),
  checkedAt: 0,
}));
const schedule = vi.fn<(id: string, load: () => Promise<unknown>) => void>();
let app: INestApplication;
let server: Server;
beforeEach(async () => {
  vi.clearAllMocks();
  const module = await Test.createTestingModule({ imports: [HandleModule] })
    .overrideProvider(ConfigService)
    .useValue(
      new ConfigService({
        CARDANO_NETWORK: 'mainnet',
        ADA_HANDLE_ENABLED: 'true',
      }),
    )
    .overrideProvider(HandleRequestQueue)
    .useValue({})
    .overrideProvider(HandleClient)
    .useValue({ getHandle })
    .overrideProvider(DefaultHandleResolver)
    .useValue({ resolve })
    .overrideProvider(DrepHandleIndex)
    .useValue({ lookup: index })
    .overrideProvider(HandleCache)
    .useValue({ lookup })
    .overrideProvider(HandleBackfill)
    .useValue({ schedule })
    .compile();
  app = module.createNestApplication();
  await app.init();
  server = app.getHttpServer() as Server;
});
afterEach(async () => {
  await app.close();
});
const batch = (addresses: unknown) =>
  request(server).post('/handles/lookup').send({ addresses });
const search = (name: string) =>
  request(server).get('/handles/resolve/' + encodeURIComponent(name));
it('accepts 100 and rejects 101 even with duplicates', async () => {
  resolve.mockResolvedValue({ kind: 'not_found' });
  const ids = Array.from({ length: 100 }, (_, i) => id('stake', 0xe1, i));
  await batch(ids).expect(200);
  await batch([...ids, stake]).expect(400);
  expect(lookup).toHaveBeenCalledTimes(100);
});
it('rejects a bad batch before starting any work', async () => {
  for (const bad of [
    null,
    {},
    'stake1invalid',
    id('stake_test', 0xe0),
    id('addr_test', 0x60),
    id('drep', 0x20),
    bech32.encode('drep', bech32.toWords(Buffer.alloc(28))),
  ])
    await batch([stake, bad]).expect(400);
  expect(lookup).not.toHaveBeenCalled();
});
it('returns a snapshot at 1.5s, separating confirmed misses, unavailable and slow ids', async () => {
  index.mockResolvedValue({
    kind: 'found',
    value: { handle: 'goose@drep', kind: 'drep' },
  });
  resolve
    .mockResolvedValueOnce({ kind: 'not_found' })
    .mockResolvedValueOnce({ kind: 'unavailable', reason: 'timeout' })
    .mockReturnValueOnce(new Promise(() => {}));
  const start = Date.now();
  await batch([stake, drep, enterprise, script, stake]).expect(200, {
    results: {
      [stake]: null,
      [drep]: {
        handle: 'goose@drep',
        kind: 'drep',
        checkedAt: new Date(0).toISOString(),
      },
    },
    pending: [enterprise, script],
  });
  expect(Date.now() - start).toBeGreaterThanOrEqual(1450);
  expect(resolve).toHaveBeenCalledTimes(3);
});
it('normalizes names and warns about scripts without trusting unrelated DRep metadata', async () => {
  getHandle.mockResolvedValue({
    kind: 'found',
    value: {
      name: 'alice',
      holder: script,
      handle_type: 'handle',
      drep: { cip_129: drep },
    },
  });
  for (const name of ['$ALIce', 'Alice']) {
    const response = await search(name).expect(200);
    expect(response.body).toEqual({
      handle: 'alice',
      holder: script,
      holderType: 'script',
      kind: 'handle',
      checkedAt: expect.any(String) as unknown,
    });
    expect(getHandle).toHaveBeenLastCalledWith('alice');
  }
});
it('only attaches a valid typed DRep mapping', async () => {
  const value = {
    name: 'goose@drep',
    holder: enterprise,
    handle_type: 'nft_subhandle',
    updated_slot_number: 42,
    drep: { cip_129: drep },
  };
  getHandle.mockResolvedValue({ kind: 'found', value });
  expect((await search('$Goose@Drep').expect(200)).body).toMatchObject({
    kind: 'drep',
    drepId: drep,
    holderType: 'enterprise',
  });
  value.drep.cip_129 = 'bad';
  expect((await search('goose@drep').expect(200)).body).not.toHaveProperty(
    'drepId',
  );
});
it('distinguishes malformed input, absence and provider failure', async () => {
  for (const name of ['$$bad', 'a/b', 'a'.repeat(16), 'a'.repeat(24) + '@drep'])
    await search(name).expect(400);
  expect(getHandle).not.toHaveBeenCalled();
  getHandle
    .mockResolvedValueOnce({ kind: 'not_found' })
    .mockResolvedValueOnce({ kind: 'unavailable', reason: 'timeout' })
    .mockResolvedValueOnce({
      kind: 'found',
      value: {
        name: 'x',
        holder: id('stake_test', 0xe0),
        handle_type: 'handle',
      },
    });
  for (const status of [404, 503, 503]) await search('x').expect(status);
});
it('shares a public request budget across both routes including invalid requests', async () => {
  for (let i = 0; i < 60; i++) await batch([null]).expect(400);
  await search('alice').set('X-Forwarded-For', '192.0.2.1').expect(429);
  expect(getHandle).not.toHaveBeenCalled();
});
it('fails closed without naming another module when the forwarded client is unusable', () => {
  const guard = new HandleRateGuard(
    new ConfigService({ ADA_HANDLE_TRUSTED_PROXIES: '127.0.0.1' }),
  );
  const context = {
    switchToHttp: () => ({
      getRequest: () => ({
        headers: {},
        socket: { remoteAddress: '127.0.0.1' },
      }),
    }),
  } as unknown as ExecutionContext;
  expect(() => guard.canActivate(context)).toThrow(ServiceUnavailableException);
  expect(() => guard.canActivate(context)).not.toThrow(/dispute/i);
});

it('hands addresses the shared queue could not take to the background fill', async () => {
  resolve.mockResolvedValue({ kind: 'unavailable', reason: 'busy' });
  index.mockResolvedValue({ kind: 'unavailable', reason: 'timeout' });
  await batch([stake, drep]).expect(200, {
    results: {},
    pending: [stake, drep],
  });
  expect(schedule).toHaveBeenCalledTimes(1);
  expect(schedule).toHaveBeenCalledWith(stake, expect.any(Function));
  await schedule.mock.calls[0][1]();
  expect(resolve).toHaveBeenLastCalledWith(stake);
});
