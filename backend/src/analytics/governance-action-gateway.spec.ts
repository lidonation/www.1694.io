import 'reflect-metadata';
import type { Server } from 'node:http';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import { GatewayActions } from '../governance/gateway-actions';
import { GatewayTreasury } from './gateway-treasury';
import { GovernanceActionAnalyticsService } from './governance-action-analytics.service';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { DelegationAnalyticsService } from './delegation-analytics.service';
import { DRepAnalyticsService } from './drep-analytics.service';
import { VotingBodiesAnalyticsService } from './voting-bodies-analytics.service';

const updatedAt = '2026-12-03T10:00:00Z';
const action = {
  id: 'action-1',
  governance_type: 'parameter_change',
  submitted_epoch: 509,
  ratified_epoch: 512,
  enacted_epoch: 513,
  expired_epoch: null,
  dropped_epoch: null,
  expiration: 520,
};

function setup() {
  const listActions = vi
    .fn()
    .mockResolvedValue({ epoch: 515, updatedAt, actions: [action] });
  const read = vi.fn().mockResolvedValue([
    { epoch: 510, amount: '9007199254740993', updatedAt, tipEpoch: 515 },
    { epoch: 512, amount: '7', updatedAt, tipEpoch: 515 },
  ]);
  const tip = vi.fn().mockResolvedValue(515);
  const service = new GovernanceActionAnalyticsService(
    new ConfigService({ CARDANO_NETWORK: 'mainnet' }),
    { listActions } as unknown as GatewayActions,
    { read, tip } as unknown as GatewayTreasury,
  );
  return { service, listActions, read, tip };
}

describe('governance action analytics from the gateway without a database', () => {
  it('projects lifecycle at the requested horizon and preserves exact pot amounts', async () => {
    const { service } = setup();
    const response = await service.getActions({ from: 510, to: 512 });
    expect(response.actions).toMatchObject({
      status: 'complete',
      source: { latestEpoch: 515 },
    });
    expect(response.actions.data?.inVoting).toEqual([
      { epoch: 510, count: 1 },
      { epoch: 511, count: 1 },
      { epoch: 512, count: 0 },
    ]);
    expect(response.actions.data?.keyFigures).toMatchObject({
      enactedInPeriod: 0,
      votingClosedInPeriod: 1,
    });
    expect(response.depositsLocked).toMatchObject({
      status: 'partial',
      data: [
        { epoch: 510, amount: '9007199254740993' },
        { epoch: 512, amount: '7' },
      ],
    });
  });

  it('keeps the available series and returns 503 when neither can be read', async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    try {
      const { service, listActions, read } = setup();
      listActions.mockRejectedValue(new Error('offline'));
      expect(
        (await service.getActions({ from: 510, to: 512 })).actions,
      ).toMatchObject({ status: 'unavailable', data: null });
      read.mockResolvedValue([]);
      await expect(
        service.getActions({ from: 510, to: 512 }),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      warn.mockRestore();
    }
  });
});

describe('lifecycle and period parity', () => {
  it('distinguishes dropped, expired, pending and enacted in historical cohorts', async () => {
    const { service, listActions } = setup();
    const actions = [
      action,
      {
        ...action,
        id: 'later',
        submitted_epoch: 510,
        ratified_epoch: 514,
        enacted_epoch: 516,
      },
      {
        ...action,
        id: 'expiry',
        governance_type: 'info_action',
        submitted_epoch: 510,
        ratified_epoch: null,
        enacted_epoch: null,
        expiration: 512,
      },
      {
        ...action,
        id: 'drop',
        governance_type: 'info_action',
        submitted_epoch: 511,
        ratified_epoch: null,
        enacted_epoch: null,
        dropped_epoch: 512,
      },
      {
        ...action,
        id: 'early-enacted',
        submitted_epoch: 507,
        ratified_epoch: 511,
        enacted_epoch: 512,
      },
    ];
    listActions.mockResolvedValue({ epoch: 515, updatedAt, actions });
    const historical = (await service.getActions({ from: 510, to: 512 }))
      .actions.data;
    expect(historical?.outcomes.find((p) => p.type === 'info')).toMatchObject({
      submitted: 2,
      live: 1,
      dropped: 1,
      expired: 0,
    });
    expect(historical?.inVoting.map((p) => p.count)).toEqual([4, 4, 2]);
    const closed = (await service.getActions({ from: 510, to: 513 })).actions
      .data;
    expect(closed?.outcomes.find((p) => p.type === 'info')).toMatchObject({
      submitted: 2,
      live: 0,
      dropped: 1,
      expired: 1,
    });
    expect(closed?.timing.overall).toEqual({
      count: 2,
      epochsToRatification: 3.5,
      epochsToEnactment: 4.5,
    });
    expect(closed?.outcomes).toHaveLength(7);
    expect(closed?.submitted.every((point) => point.types.length === 7)).toBe(
      true,
    );
  });

  it('bounds stale outcomes by the gateway snapshot rather than the newer tip', async () => {
    const { service, listActions, read } = setup();
    listActions.mockResolvedValue({ epoch: 512, updatedAt, actions: [action] });
    read.mockResolvedValue([]);
    const result = await service.getActions({ from: 510, to: 610 });
    expect(result.period).toMatchObject({ from: 510, to: 515, clamped: true });
    expect(result.actions).toMatchObject({
      status: 'partial',
      reasons: ['proposals_behind'],
      data: {
        throughEpoch: 512,
        keyFigures: { enactedInPeriod: 0, nowEpoch: 512 },
      },
    });
    expect(result.depositsLocked.status).toBe('unavailable');
  });

  it('uses the action envelope when the tip is unreadable, and leaves pre-record charts empty', async () => {
    const { service, tip, read } = setup();
    tip.mockResolvedValue(null);
    read.mockResolvedValue([]);
    const response = await service.getActions({ from: 400, to: 450 });
    expect(response.period.horizonSource).toBe('proposals_sync');
    expect(response.actions).toMatchObject({
      onRecordFrom: 507,
      data: { submitted: [], inVoting: [] },
    });
    expect(response.depositsLocked.data).toEqual([]);
  });

  it.each([
    { submitted_epoch: null },
    { governance_type: 'unknown' },
    { ratified_epoch: null },
  ])(
    'does not present malformed lifecycle facts as totals (%o)',
    async (override) => {
      const { service, listActions } = setup();
      listActions.mockResolvedValue({
        epoch: 515,
        updatedAt,
        actions: [{ ...action, ...override }],
      });
      const result = await service.getActions({ from: 510, to: 512 });
      expect(result.actions).toMatchObject({
        data: null,
        reasons: ['proposal_facts_incomplete'],
      });
      expect(result.depositsLocked.data).not.toBeNull();
    },
  );
});

it('serves the HTTP contract without any datasource, including 400 and 503', async () => {
  const { listActions, read, tip } = setup();
  const module = await Test.createTestingModule({
    controllers: [AnalyticsController],
    providers: [
      GovernanceActionAnalyticsService,
      {
        provide: ConfigService,
        useValue: new ConfigService({ CARDANO_NETWORK: 'mainnet' }),
      },
      { provide: GatewayActions, useValue: { listActions } },
      { provide: GatewayTreasury, useValue: { read, tip } },
      { provide: AnalyticsService, useValue: {} },
      { provide: DelegationAnalyticsService, useValue: {} },
      { provide: DRepAnalyticsService, useValue: {} },
      { provide: VotingBodiesAnalyticsService, useValue: {} },
    ],
  }).compile();
  const app = module.createNestApplication({ logger: false });
  try {
    await app.init();
    const client = request(app.getHttpServer() as Server);
    const path = '/analytics/governance-actions';
    await client
      .get(path)
      .expect(200)
      .expect('Cache-Control', 'public, max-age=60');
    for (const query of [
      'from=4&to=3',
      'from=-1',
      'to=x',
      'from=1&from=2',
      'to=2147483648',
      'from=600&to=900',
    ])
      await client.get(`${path}?${query}`).expect(400);
    tip.mockResolvedValue(10_000);
    await client.get(`${path}?from=0&to=9999`).expect(400);
    tip.mockResolvedValue(515);
    listActions.mockRejectedValue(new Error('offline'));
    read.mockResolvedValue([]);
    await client.get(path).expect(503);
  } finally {
    await app.close();
  }
});
