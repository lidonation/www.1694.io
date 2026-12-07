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
import { FAILED_TIP_MS } from 'src/governance/profile-metrics';
import { bech32 } from 'bech32';

const hex = `22${'a'.repeat(56)}`;
const drepId = bech32.encode('drep', bech32.toWords(Buffer.from(hex, 'hex')));
const tip = (epoch: unknown) => ({ epoch, data: { network: 'preview' } });

beforeEach(() => useGatewayNetwork());
afterEach(() => vi.unstubAllEnvs());

describe('public directory provenance over HTTP', () => {
  it.each([
    ['2026-11-27T10:00:00Z', 600, 600],
    ['2026-11-20T10:00:00Z', 598, 600],
    [null, null, null],
  ])(
    'preserves raw fresh/stale/unknown fields through GET /dreps (%s)',
    async (updated_at, epoch, chainEpoch) => {
      const db = {
        query: vi.fn(async (sql: string) =>
          sql.includes('sync_state') ? [{ updated_at, epoch }] : [],
        ),
        getRepository: () => ({ find: async () => [] }),
      };
      const governance = new GovernanceService(db as any, new ConfigService(), {
        gatewayDrepDirectorySnapshotNetwork: null,
        readGatewayDrepDirectoryPage: vi.fn().mockResolvedValue([
          {
            drep_id: drepId,
            hex,
            has_script: false,
            amount: '1000000',
            retired: false,
            metadata: {
              url: 'https://example.test/metadata',
              hash: 'b'.repeat(64),
              json_metadata: null,
            },
          },
        ]),
        readGatewayGovernance: vi.fn().mockResolvedValue(tip(chainEpoch)),
      } as any);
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
          updatedAt: updated_at ? new Date(updated_at).toISOString() : null,
          epoch: null,
          chainEpoch,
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
      const service = new GovernanceService({} as any, new ConfigService(), {
        readGatewayGovernance: vi.fn().mockResolvedValue(tip(epoch)),
      } as any);
      expect(await service.getChainEpoch()).toBeNull();
    },
  );
  it('keeps a failed tip unknown for the list', async () => {
    const service = new GovernanceService({} as any, new ConfigService(), {
      readGatewayGovernance: vi
        .fn()
        .mockRejectedValue(new Error('unavailable')),
    } as any);
    expect(await service.getChainEpoch()).toBeNull();
  });
});

describe('directory chain epoch request budget', () => {
  it('coalesces concurrent cold requests', async () => {
    const readGatewayGovernance = vi.fn().mockResolvedValue(tip(600));
    const service = new GovernanceService({} as any, new ConfigService(), {
      readGatewayGovernance,
    } as any);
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
        const service = new GovernanceService({} as any, new ConfigService(), {
          readGatewayGovernance,
        } as any);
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

it('sorts the filtered directory before slicing and keeps private scores out of public requests', async () => {
  const ids = ['a', 'b', 'c', 'd'].map((digit) =>
    bech32.encode(
      'drep',
      bech32.toWords(Buffer.from(`22${digit.repeat(56)}`, 'hex')),
    ),
  );
  const directory = ids.map((drep_id, i) => ({
    drep_id,
    hex: `22${['a', 'b', 'c', 'd'][i].repeat(56)}`,
    has_script: false,
    retired: false,
    amount: String(4 - i),
    metadata: null,
  }));
  const db = {
    query: vi.fn().mockResolvedValue([]),
    getRepository: () => ({ find: async () => [] }),
  };
  const chain = {
    gatewayDrepDirectorySnapshotNetwork: null,
    readGatewayDrepDirectoryPage: vi.fn().mockResolvedValue(directory),
    readGatewayGovernance: vi.fn().mockResolvedValue(tip(600)),
  };
  const governance = new GovernanceService(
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
  try {
    const publicResponse = await http()
      .get('/dreps?sort=match&order=asc')
      .expect(200);
    expect(publicResponse.body.data.map((row) => row.drepId)).toEqual(ids);
    expect(publicResponse.body.data[0]).not.toHaveProperty('match');
    await http().get('/dreps').set('Cookie', cookie).expect(200);
    expect(read).not.toHaveBeenCalled();
    const page = (p: number, order: string) =>
      http()
        .get('/dreps')
        .query({
          sort: 'match',
          order,
          page: p,
          perPage: 2,
          onChainStatus: 'active',
          credential: 'not-the-viewer',
        })
        .set('Cookie', cookie)
        .expect('Cache-Control', 'private, no-store')
        .expect('Vary', /Cookie/i)
        .expect(200);
    const best = await page(1, 'desc');
    expect(best.body.data.map((row) => row.drepId)).toEqual([ids[2], ids[1]]);
    expect(best.body.matchEligible).toBe(true);
    expect((await page(999, 'desc')).body).toMatchObject({
      data: [],
      matchEligible: true,
    });
    expect(best.body.data[0].match.percentage).toBe(100);
    expect((await page(1, 'asc')).body.data.map((row) => row.drepId)).toEqual([
      ids[1],
      ids[2],
    ]);
    expect((await page(2, 'asc')).body.data.map((row) => row.drepId)).toEqual([
      ids[3],
      ids[0],
    ]);
    expect((await page(2, 'desc')).body.data.map((row) => row.drepId)).toEqual([
      ids[3],
      ids[0],
    ]);
    expect(read).toHaveBeenLastCalledWith('session-viewer');
    const ordinary = await http()
      .get('/dreps?includeMatch=true')
      .set('Cookie', cookie)
      .expect(200);
    expect(ordinary.body.data[1].match.percentage).toBe(80);
    requireSession.mockRejectedValueOnce(new ForbiddenException());
    const wrongRole = await page(1, 'asc');
    expect(wrongRole.body).not.toHaveProperty('matchEligible');
    expect(wrongRole.body.data[0]).not.toHaveProperty('match');
    read.mockResolvedValueOnce(undefined);
    expect((await page(1, 'asc')).body.data[0]).not.toHaveProperty('match');
  } finally {
    await app.close();
  }
});
