import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { bech32 } from 'bech32';
import { of, Subject, throwError } from 'rxjs';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RequestBudget } from '../blockfrost/request-budget';
import { DRepVotingPowerHistoryController } from './drep-voting-power-history.controller';
import { DRepVotingPowerHistoryService } from './drep-voting-power-history.service';

const typed = (header: number) =>
  bech32.encode(
    'drep',
    bech32.toWords(
      Buffer.concat([Buffer.from([header]), Buffer.alloc(28, 0xab)]),
    ),
  );
const legacy = bech32.encode('drep', bech32.toWords(Buffer.alloc(28, 0xab)));
const point = { epoch: 1200, voting_power_lovelace: '12345678901234567' };
const source = { source: 'dbsync', unit: 'lovelace', epochs: [point] };
const route = (id: string, search = 'from=1199&to=1201') =>
  `/analytics/dreps/${id}/voting-power?${search}`;

let app: INestApplication<Parameters<typeof request>[0]> | undefined;
async function setup(
  enabled = true,
  gateway = true,
  network = false,
  extra: Record<string, string> = {},
) {
  const get = vi.fn().mockReturnValue(of({ data: source }));
  const budget = {
    scope: vi.fn().mockReturnValue('shared'),
    acquire: vi.fn().mockResolvedValue(undefined),
    failure: vi.fn().mockResolvedValue(new Error('budget deferred')),
  };
  const module = await Test.createTestingModule({
    controllers: [DRepVotingPowerHistoryController],
    providers: [
      DRepVotingPowerHistoryService,
      { provide: HttpService, useValue: { get } },
      { provide: RequestBudget, useValue: budget },
      {
        provide: ConfigService,
        useValue: new ConfigService({
          DREP_VOTING_POWER_HISTORY_ENABLED: enabled ? 'true' : 'false',
          DREP_NETWORK_VOTING_POWER_HISTORY_ENABLED: network ? 'true' : 'false',
          ...extra,
          ...(gateway
            ? {
                CARDANO_API_URL: 'http://preview.example.test/api/v0',
                CARDANO_API_PROJECT_ID: 'test-project-id',
              }
            : {
                BLOCKFROST_NETWORK_URL: 'https://legacy.example.test/api/v0',
                BLOCKFROST_NETWORK_PROJECT_ID: 'legacy-key',
              }),
        }),
      },
    ],
  }).compile();
  app =
    module.createNestApplication<
      INestApplication<Parameters<typeof request>[0]>
    >();
  await app.init();
  return { get, budget, api: request(app.getHttpServer()) };
}

afterEach(async () => {
  await app?.close();
  app = undefined;
});

const networkRoute = '/analytics/dreps/voting-power-history?from=1199&to=1201';
const networkPoint = {
  epoch: 1200,
  credentialed_drep_count: 2,
  credentialed_voting_power_lovelace: '12345678901234567',
  always_abstain_lovelace: '0',
  always_no_confidence_lovelace: null,
};
const networkSource = { ...source, epochs: [networkPoint] };

describe('Network DRep gateway history API', () => {
  it('uses one authenticated aggregate request and preserves gaps, zero, null and exact amounts', async () => {
    const { api, get } = await setup(false, true, true);
    get.mockReturnValueOnce(of({ data: networkSource }));
    await api
      .get(networkRoute)
      .expect('Cache-Control', 'no-store')
      .expect(200, { ...networkSource, from: 1199, to: 1201 });
    expect(get).toHaveBeenCalledExactlyOnceWith(
      'http://preview.example.test/api/v0/governance/voting-power/drep-summary',
      expect.objectContaining({
        params: { from: 1199, to: 1201 },
        headers: { project_id: 'test-project-id' },
        maxRedirects: 0,
      }),
    );
    // The network summary shares the per-instance cache.
    await api
      .get(networkRoute)
      .expect(200, { ...networkSource, from: 1199, to: 1201 });
    expect(get).toHaveBeenCalledTimes(1);
    await api.get(route(legacy)).expect(404);
  });

  it('is independently off and rejects invalid ranges and malformed data', async () => {
    const disabled = await setup();
    await disabled.api.get(networkRoute).expect(404);
    expect(disabled.get).not.toHaveBeenCalled();
    await app?.close();
    const { get, api, budget } = await setup(true, true, true);
    await api
      .get('/analytics/dreps/voting-power-history?from=1&to=31')
      .expect(400);
    expect(get).not.toHaveBeenCalled();
    for (const epochs of [
      [networkPoint, networkPoint],
      [{ ...networkPoint, epoch: 1202 }],
      [{ ...networkPoint, credentialed_drep_count: -1 }],
      [{ ...networkPoint, always_abstain_lovelace: '45000000000000000' }],
      [{ ...networkPoint, always_no_confidence_lovelace: 0 }],
    ]) {
      get.mockReturnValueOnce(of({ data: { ...networkSource, epochs } }));
      await api.get(networkRoute).expect(503);
    }
    expect(budget.failure).not.toHaveBeenCalled();
  });
});

describe('DRep gateway history API', () => {
  it('uses one metered, non-redirecting gateway request and preserves exact lovelace and gaps', async () => {
    const { get, budget, api } = await setup();
    await api
      .get(route(legacy))
      .expect('Cache-Control', 'no-store')
      .expect(200, { ...source, from: 1199, to: 1201 });
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith(
      `http://preview.example.test/api/v0/governance/voting-power/drep/${typed(0x22)}`,
      expect.objectContaining({
        params: { from: 1199, to: 1201 },
        maxRedirects: 0,
        timeout: 2500,
        headers: { project_id: 'test-project-id' },
      }),
    );
    expect(budget.acquire).toHaveBeenCalledWith('shared', false);
    await api.get(route(typed(0x23))).expect(200);
    expect(get.mock.lastCall?.[0]).toContain(typed(0x23));
  });

  it('does not call any provider when disabled or configured only for legacy access', async () => {
    const { get, api } = await setup(false);
    await api.get(route(legacy)).expect(404);
    expect(get).not.toHaveBeenCalled();
    await app?.close();
    const legacyOnly = await setup(true, false);
    await legacyOnly.api.get(route(legacy)).expect(503);
    expect(legacyOnly.get).not.toHaveBeenCalled();
  });

  it('rejects invalid DReps, automatic options, duplicate parameters and oversized periods', async () => {
    const { get, api } = await setup();
    for (const invalid of [
      route('drep_always_abstain'),
      route(typed(0x12)),
      route(legacy, 'from=1&to=31'),
      route(legacy, 'from=1&from=2&to=30'),
    ]) {
      await api.get(invalid).expect(400);
    }
    expect(get).not.toHaveBeenCalled();
  });

  it('rejects excess concurrent history reads without dispatching them to the gateway', async () => {
    const { get, api } = await setup();
    const upstream = new Subject<{ data: typeof source }>();
    get.mockReturnValue(upstream);
    const first = api
      .get(route(legacy))
      .expect(200)
      .then(() => undefined);
    const second = api
      .get(route(typed(0x23)))
      .expect(200)
      .then(() => undefined);
    try {
      await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(2));
      await api.get(route(legacy)).expect(503);
      expect(get).toHaveBeenCalledTimes(2);
    } finally {
      upstream.next({ data: source });
      upstream.complete();
      await Promise.all([first, second]);
    }
  });

  it('preserves an empty result but rejects suspicious snapshots and unavailable history without blocking other gateway reads', async () => {
    const { get, budget, api } = await setup();
    get.mockReturnValueOnce(of({ data: { ...source, epochs: [] } }));
    await api
      .get(route(legacy, 'from=1198&to=1201'))
      .expect(200, { ...source, from: 1198, to: 1201, epochs: [] });
    for (const epochs of [
      [point, point],
      [{ ...point, epoch: 1202 }],
      [{ ...point, voting_power_lovelace: 1000 }],
      [{ ...point, voting_power_lovelace: 'not-an-amount' }],
    ]) {
      get.mockReturnValueOnce(of({ data: { ...source, epochs } }));
      await api.get(route(legacy)).expect(503);
    }
    const before = get.mock.calls.length;
    get.mockReturnValueOnce(throwError(() => ({ response: { status: 503 } })));
    await api.get(route(legacy)).expect(503);
    expect(get).toHaveBeenCalledTimes(before + 1);
    expect(budget.failure).not.toHaveBeenCalled();
  });

  it('serves a repeated read from cache without spending the shared budget again', async () => {
    const { get, budget, api } = await setup();
    await api.get(route(legacy)).expect(200);
    await api
      .get(route(typed(0x22)))
      .expect(200, { ...source, from: 1199, to: 1201 });
    expect(get).toHaveBeenCalledTimes(1);
    expect(budget.acquire).toHaveBeenCalledTimes(1);
  });

  it('stops spending the shared budget once the hourly history limit is reached', async () => {
    const { get, budget, api } = await setup(true, true, false, {
      DREP_VOTING_POWER_HISTORY_HOURLY_LIMIT: '2',
    });
    await api.get(route(legacy, 'from=1199&to=1201')).expect(200);
    get.mockReturnValueOnce(throwError(() => ({ response: { status: 503 } })));
    await api.get(route(legacy, 'from=1198&to=1201')).expect(503);
    await api.get(route(legacy, 'from=1197&to=1201')).expect(503);
    expect(get).toHaveBeenCalledTimes(2);
    expect(budget.acquire).toHaveBeenCalledTimes(2);
  });

  it('refuses to start with an invalid hourly history limit', async () => {
    await expect(
      setup(true, true, false, {
        DREP_VOTING_POWER_HISTORY_HOURLY_LIMIT: 'lots',
      }),
    ).rejects.toThrow('DREP_VOTING_POWER_HISTORY_HOURLY_LIMIT');
  });
});
