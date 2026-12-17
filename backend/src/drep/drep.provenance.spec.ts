import { runtimeFixture } from '../runtime-config/runtime-config.fixture';
import { ForbiddenException } from '@nestjs/common';
import { GOVERNANCE_COOKIE } from '../auth/governance-session.contract';
import { GovernanceSessionService } from 'src/auth/governance-session.service';
import { DrepMatchService } from 'src/drep/drep-match.service';
import { ClaimService } from './claim.service';
// Partial infrastructure doubles exercise the public contract without constructing full TypeORM/BullMQ clients.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { DrepController } from './drep.controller';
import { DrepService } from './drep.service';
import { GovernanceService } from 'src/governance/governance.service';
import { VoterService } from 'src/voter/voter.service';
import { MiscellaneousService } from 'src/miscellaneous/miscellaneous.service';
import { createValidationTestApp } from '../../test/helpers/validation-test-app';
import { useGatewayNetwork } from '../../test/helpers/gateway-tip';
import {
  drepCredential,
  pinnedDirectoryGateway,
} from '../../test/helpers/pinned-directory';
import { FAILED_TIP_MS } from 'src/governance/profile-metrics';

const drepId = drepCredential('a'.repeat(56));
const tip = (epoch: unknown) => ({ epoch, data: { network: 'preview' } });

beforeEach(() => useGatewayNetwork());
afterEach(() => vi.unstubAllEnvs());

describe('public directory provenance over HTTP', () => {
  it.each([
    // The directory's provenance is the gateway's; sync bookkeeping is ignored.
    ['2026-11-19T10:00:00Z', 600, '2026-11-20T10:00:00Z'],
    ['2026-11-19T10:00:00Z', 598, '2026-11-20T10:00:00Z'],
    [null, null, '2026-11-20T10:00:00Z'],
  ])(
    'preserves raw fresh/stale/unknown fields through GET /dreps (%s)',
    async (updated_at, votingPowerEpoch, updatedAt) => {
      const db = {
        query: vi.fn(async (sql: string) =>
          sql.includes('sync_state') ? [{ updated_at, epoch: 598 }] : [],
        ),
        getRepository: () => ({ find: async () => [] }),
      };
      const governance = new GovernanceService(
        runtimeFixture(new ConfigService()),
        db as any,
        new ConfigService(),
        pinnedDirectoryGateway(
          [
            {
              drep_id: drepId,
              amount: '1000000',
              metadata: {
                url: 'https://example.test/metadata',
                hash: 'b'.repeat(64),
                json_metadata: null,
              },
            },
          ],
          { epoch: 600, votingPowerEpoch },
        ) as any,
      );
      const service = Object.assign(Object.create(DrepService.prototype), {
        governanceService: governance,
      }) as DrepService;
      const app = await createValidationTestApp(DrepController, [
        { provide: DrepService, useValue: service },
        { provide: ClaimService, useValue: {} },
        { provide: GovernanceSessionService, useValue: {} },
        { provide: DrepMatchService, useValue: {} },
        { provide: VoterService, useValue: {} },
        { provide: MiscellaneousService, useValue: {} },
      ]);
      try {
        const { body } = await request(app.getHttpServer())
          .get('/dreps')
          .expect(200);
        expect(body).toMatchObject({
          totalItems: 1,
          currentPage: 1,
          itemsPerPage: 24,
          totalPages: 1,
          updatedAt: new Date(updatedAt).toISOString(),
          epoch: votingPowerEpoch,
          chainEpoch: 600,
          data: [
            {
              givenName: null,
              metadataStatus: 'unavailable',
              metadataUrl: 'https://example.test/metadata',
            },
          ],
        });
      } finally {
        await app.close();
      }
    },
  );
  it.each([undefined, '600', -1, NaN])(
    'never replaces an unknown tip epoch with a clock estimate (%s)',
    async (epoch) => {
      const service = new GovernanceService(
        runtimeFixture(new ConfigService()),
        {} as any,
        new ConfigService(),
        {
          readGatewayGovernance: vi.fn().mockResolvedValue(tip(epoch)),
        } as any,
      );
      expect(await service.getChainEpoch()).toBeNull();
    },
  );
  it('keeps a failed tip unknown for the list', async () => {
    const service = new GovernanceService(
      runtimeFixture(new ConfigService()),
      {} as any,
      new ConfigService(),
      {
        readGatewayGovernance: vi
          .fn()
          .mockRejectedValue(new Error('unavailable')),
      } as any,
    );
    expect(await service.getChainEpoch()).toBeNull();
  });
});

describe('directory chain epoch request budget', () => {
  it('coalesces concurrent cold requests', async () => {
    const readGatewayGovernance = vi.fn().mockResolvedValue(tip(600));
    const service = new GovernanceService(
      runtimeFixture(new ConfigService()),
      {} as any,
      new ConfigService(),
      {
        readGatewayGovernance,
      } as any,
    );
    expect(
      await Promise.all(
        Array.from({ length: 10 }, () => service.getChainEpoch()),
      ),
    ).toEqual(Array(10).fill(600));
    expect(readGatewayGovernance).toHaveBeenCalledTimes(1);
  });

  it.each([tip(null), tip('bad'), new Error('offline')])(
    'holds unknown tips briefly and retries (%s)',
    async (response) => {
      vi.useFakeTimers();
      try {
        const readGatewayGovernance =
          response instanceof Error
            ? vi.fn().mockRejectedValueOnce(response)
            : vi.fn().mockResolvedValueOnce(response);
        readGatewayGovernance.mockResolvedValue(tip(601));
        const service = new GovernanceService(
          runtimeFixture(new ConfigService()),
          {} as any,
          new ConfigService(),
          {
            readGatewayGovernance,
          } as any,
        );
        expect(await service.getChainEpoch()).toBeNull();
        vi.advanceTimersByTime(FAILED_TIP_MS - 1);
        expect(await service.getChainEpoch()).toBeNull();
        expect(readGatewayGovernance).toHaveBeenCalledTimes(1);
        vi.advanceTimersByTime(1);
        expect(await service.getChainEpoch()).toBe(601);
        expect(readGatewayGovernance).toHaveBeenCalledTimes(2);
      } finally {
        vi.useRealTimers();
      }
    },
  );
});

it('keeps private scores out of public requests and refuses match ranking without a search', async () => {
  const ids = ['a', 'b', 'c', 'd'].map((digit) =>
    drepCredential(digit.repeat(56)),
  );
  const db = {
    query: vi.fn().mockResolvedValue([]),
    getRepository: () => ({ find: async () => [] }),
  };
  const chain = pinnedDirectoryGateway(
    ids.map((drep_id, i) => ({ drep_id, amount: String(4 - i) })),
  );
  const governance = new GovernanceService(
    runtimeFixture(new ConfigService()),
    db as never,
    new ConfigService(),
    chain as never,
  );
  const drep = Object.assign(Object.create(DrepService.prototype), {
    governanceService: governance,
  }) as DrepService;
  const read = vi.fn().mockResolvedValue(
    new Map([
      [ids[1], { percentage: 80, matchedActions: 4, sharedActions: 5 }],
      [ids[2], { percentage: 100, matchedActions: 5, sharedActions: 5 }],
      [ids[3], { percentage: null, matchedActions: 4, sharedActions: 4 }],
    ]),
  );
  const requireSession = vi
    .fn()
    .mockResolvedValue({ credential: 'session-viewer' });
  const app = await createValidationTestApp(DrepController, [
    { provide: DrepService, useValue: drep },
    { provide: ClaimService, useValue: {} },
    { provide: VoterService, useValue: {} },
    { provide: MiscellaneousService, useValue: {} },
    {
      provide: GovernanceSessionService,
      useValue: { require: requireSession },
    },
    { provide: DrepMatchService, useValue: { read } },
  ]);
  const http = () => request(app.getHttpServer());
  const cookie = `${GOVERNANCE_COOKIE}=delegator`;
  const scored = (p: number) =>
    http()
      .get('/dreps')
      .query({ includeMatch: true, page: p, perPage: 2 })
      .set('Cookie', cookie)
      .expect('Cache-Control', 'private, no-store')
      .expect('Vary', /Cookie/i)
      .expect(200);
  try {
    const publicResponse = await http()
      .get('/dreps?includeMatch=true')
      .expect(200);
    expect(publicResponse.body.data.map((row) => row.drepId)).toEqual(ids);
    expect(publicResponse.body.data[0]).not.toHaveProperty('match');
    expect(publicResponse.body).not.toHaveProperty('matchEligible');
    await http().get('/dreps').set('Cookie', cookie).expect(200);
    expect(read).not.toHaveBeenCalled();

    const first = await scored(1);
    expect(first.body.matchEligible).toBe(true);
    expect(first.body.data.map((row) => [row.drepId, row.match])).toEqual([
      [ids[0], { percentage: null, matchedActions: 0, sharedActions: 0 }],
      [ids[1], { percentage: 80, matchedActions: 4, sharedActions: 5 }],
    ]);
    expect(
      (await scored(2)).body.data.map((row) => row.match?.percentage),
    ).toEqual([100, null]);
    expect(read).toHaveBeenLastCalledWith('session-viewer');

    await http()
      .get('/dreps')
      .query({ sort: 'match', order: 'desc' })
      .set('Cookie', cookie)
      .expect(400);

    requireSession.mockRejectedValueOnce(new ForbiddenException());
    const wrongRole = await scored(1);
    expect(wrongRole.body).not.toHaveProperty('matchEligible');
    expect(wrongRole.body.data[0]).not.toHaveProperty('match');
    read.mockResolvedValueOnce(undefined);
    expect((await scored(1)).body.data[0]).not.toHaveProperty('match');
  } finally {
    await app.close();
  }
});

it('ignores list filter values it does not know instead of forwarding them to the gateway', async () => {
  const ids = ['a', 'b'].map((digit) => drepCredential(digit.repeat(56)));
  const chain = pinnedDirectoryGateway([
    { drep_id: ids[0], amount: '2', active: true },
    { drep_id: ids[1], amount: '1', active: false },
  ]);
  const governance = new GovernanceService(
    runtimeFixture(new ConfigService()),
    {
      query: vi.fn().mockResolvedValue([]),
      getRepository: () => ({ find: async () => [] }),
    } as never,
    new ConfigService(),
    chain as never,
  );
  const drep = Object.assign(Object.create(DrepService.prototype), {
    governanceService: governance,
  }) as DrepService;
  const app = await createValidationTestApp(DrepController, [
    { provide: DrepService, useValue: drep },
    { provide: ClaimService, useValue: {} },
    { provide: VoterService, useValue: {} },
    { provide: MiscellaneousService, useValue: {} },
    { provide: GovernanceSessionService, useValue: {} },
    { provide: DrepMatchService, useValue: {} },
  ]);
  try {
    const { body } = await request(app.getHttpServer())
      .get('/dreps')
      .query({ onChainStatus: 'retired', campaignStatus: 'everyone' })
      .expect(200);
    expect(body.data.map((row) => row.drepId)).toEqual(ids);
    const pageReads = chain.readGatewayGovernance.mock.calls.filter(
      ([route]) => route === 'drep-directory',
    );
    expect(pageReads).toEqual([
      [
        'drep-directory',
        { page: 1, limit: 24, registration: 'registered' },
        expect.anything(),
      ],
    ]);
  } finally {
    await app.close();
  }
});
