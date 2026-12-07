import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GovernanceService } from './governance.service';
import {
  gatewayAtEpoch,
  useGatewayNetwork,
} from '../../test/helpers/gateway-tip';

const updatedAt = new Date('2026-11-14T14:00:00Z');
const aliceHex = 'a'.repeat(56);
const bobHex = 'b'.repeat(56);
const aliceId = 'drep1alice';
const aliceLegacy = 'drep1legacy';
const bobId = 'drep1bob';
const gatewayDrep = (drep_id: string, hex: string, amount: string) => ({
  drep_id,
  hex: `22${hex}`,
  amount,
  retired: false,
  has_script: false,
  metadata: null,
});
const alice = {
  ...gatewayDrep(aliceId, aliceHex, '9000000'),
  metadata: {
    url: 'https://example.test/alice.jsonld',
    hash: 'a'.repeat(64),
    json_metadata: { body: { givenName: { '@value': 'Alice' } } },
  },
};
const bob = {
  ...gatewayDrep(bobId, bobHex, '11000000'),
  retired: true,
};

function setup(
  searchQuery?: (sql: string, params: unknown[]) => Promise<unknown>,
) {
  const localAlice = {
    drepId: aliceLegacy,
    hex: aliceHex,
    isClaimed: true,
    voltaireDrepId: 42,
    votingPowerAda: '99',
    active: true,
    updatedAt,
    createdAt: updatedAt,
  };
  const query = vi.fn(async (sql: string, params?: unknown[]) => {
    if (sql.includes('FROM jsonb_to_recordset') && searchQuery)
      return searchQuery(sql, params);
    if (sql.includes('FROM proposal_votes')) {
      return [
        { voter: aliceLegacy, proposal_id: 'action-1' },
        { voter: aliceId, proposal_id: 'action-1' },
      ];
    }
    if (sql.includes('FROM drep_delegators')) {
      return [
        {
          drep_id: aliceLegacy,
          stake_address: 'stake1',
          amount_lovelace: '18000000',
          updated_at: updatedAt,
        },
        {
          drep_id: aliceId,
          stake_address: 'stake1',
          amount_lovelace: '12000000',
          updated_at: new Date('2026-11-13T14:00:00Z'),
        },
      ];
    }
    if (sql.includes('sync_state'))
      return [{ updated_at: updatedAt, epoch: 50 }];
    throw new Error(`Unexpected query: ${sql}`);
  });
  const db = {
    getRepository: () => ({
      find: vi.fn().mockResolvedValue([localAlice]),
    }),
    query,
  } as unknown as DataSource;
  const readPage =
    vi.fn<(page: number, signal: AbortSignal) => Promise<unknown>>();
  readPage.mockResolvedValue([alice, bob]);
  const gateway = {
    ...gatewayAtEpoch(52),
    gatewayDrepDirectorySnapshotNetwork: null,
    readGatewayDrepDirectoryPage: readPage,
  };
  const service = new GovernanceService(
    db,
    new ConfigService(),
    gateway as unknown as BlockfrostService,
  );
  return { service, readPage };
}

describe('gateway-backed DRep directory', () => {
  beforeEach(() => useGatewayNetwork());
  afterEach(() => vi.unstubAllEnvs());

  it('uses gateway membership and sorts and paginates by gateway voting power', async () => {
    const { service } = setup();
    const first = await service.getAllDReps('', 1, 1, 'voting_power', 'desc');
    expect(first).toMatchObject({
      data: [
        {
          view: bobId,
          active: false,
          retired: true,
          voting_power: 11,
          live_stake: null,
          delegation_vote_count: null,
          governance_vote_count: null,
        },
      ],
      pagination: { total: 2, page: 1, totalPages: 2 },
      epoch: null,
      chainEpoch: 52,
      updatedAt: updatedAt.toISOString(),
    });
    const second = await service.getAllDReps('', 2, 1, 'voting_power', 'desc');
    const byLiveStake = await service.getAllDReps(
      '',
      1,
      24,
      'live_stake',
      'asc',
    );
    expect(byLiveStake.data.map(({ view }) => view)).toEqual([aliceId, bobId]);
    expect(second.data).toMatchObject([
      {
        view: aliceId,
        active: true,
        given_name: 'Alice',
        metadataStatus: 'loaded',
        voting_power: 9,
        live_stake: 18,
        delegation_vote_count: 1,
        governance_vote_count: 1,
        isClaimed: true,
        voltaireDrepId: 42,
      },
    ]);
    expect(
      (
        await service.getAllDReps(
          '',
          1,
          24,
          undefined,
          undefined,
          'active',
          'claimed',
        )
      ).data.map((row) => row.view),
    ).toEqual([aliceId]);
    expect(
      (
        await service.getAllDReps(
          '',
          1,
          24,
          undefined,
          undefined,
          'active',
          'unclaimed',
        )
      ).data,
    ).toEqual([]);
  });

  it('keeps the directory sortable when an on-chain name is not text', async () => {
    const { service, readPage } = setup();
    readPage.mockResolvedValue([
      alice,
      {
        ...bob,
        metadata: {
          ...alice.metadata,
          json_metadata: { body: { givenName: { '@value': 123 } } },
        },
      },
    ]);
    const { data } = await service.getAllDReps('', 1, 24, 'name', 'asc');
    expect(data.map((row) => row.given_name)).toEqual([null, 'Alice']);
  });

  it('coalesces a multi-page load and reuses it across directory requests', async () => {
    const { service, readPage } = setup();
    const page = Array.from({ length: 100 }, (_, i) =>
      gatewayDrep(`drep1sample${i}`, i.toString(16).padStart(56, '0'), '1'),
    );
    readPage.mockResolvedValueOnce(page).mockResolvedValueOnce([alice]);
    const [first, second] = await Promise.all([
      service.getAllDReps(),
      service.getAllDReps('', 2),
    ]);
    expect(first.pagination.total).toBe(101);
    expect(second.pagination.total).toBe(101);
    expect(readPage.mock.calls.map(([page]) => page)).toEqual([1, 2]);
    await service.getAllDReps();
    expect(readPage).toHaveBeenCalledTimes(2);
  });

  it.each([
    { reason: 'empty', rows: [] },
    {
      reason: 'plain compatible shape',
      rows: [{ drep_id: aliceId, hex: aliceHex }],
    },
    { reason: 'duplicate credentials', rows: [alice, alice] },
  ])(
    'answers 503 when the enhanced list is invalid: $reason',
    async ({ rows }) => {
      const { service, readPage } = setup();
      readPage.mockResolvedValue(rows);
      await expect(service.getAllDReps()).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    },
  );

  it('answers 503 on gateway failure without retrying for every request', async () => {
    const { service, readPage } = setup();
    readPage.mockRejectedValue(new Error('unavailable'));
    await expect(service.getAllDReps()).rejects.toThrow(
      'The DRep directory is unavailable.',
    );
    await expect(service.getAllDReps()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(readPage).toHaveBeenCalledOnce();
  });

  it('answers 503 when the list never ends within the page limit', async () => {
    const { service, readPage } = setup();
    readPage.mockImplementation((page) =>
      Promise.resolve(
        Array.from({ length: 100 }, (_, i) =>
          gatewayDrep(
            `drep1p${page}x${i}`,
            (page * 100 + i).toString(16).padStart(56, '0'),
            '1',
          ),
        ),
      ),
    );
    await expect(service.getAllDReps()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(readPage).toHaveBeenCalledTimes(50);
  });

  it('names why the enriched list was rejected', async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    const { service, readPage } = setup();
    readPage.mockResolvedValue([{ drep_id: aliceId, hex: aliceHex }]);
    await expect(service.getAllDReps()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('(unexpected list shape)'),
    );
  });

  describe('cache lifetime', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('serves the expired list while it refreshes, then the new one', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const { service, readPage } = setup();
      expect((await service.getAllDReps()).pagination.total).toBe(2);
      let release: (rows: unknown) => void = () => {};
      readPage.mockReturnValueOnce(
        new Promise((resolve) => {
          release = resolve;
        }),
      );
      vi.advanceTimersByTime(5 * 60_000 + 1);
      expect((await service.getAllDReps()).pagination.total).toBe(2);
      expect(readPage).toHaveBeenCalledTimes(2);
      release([alice]);
      await vi.waitFor(async () =>
        expect((await service.getAllDReps()).pagination.total).toBe(1),
      );
      expect(readPage).toHaveBeenCalledTimes(2);
    });

    it('retries a failed load only after the retry window', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const { service, readPage } = setup();
      readPage.mockRejectedValueOnce(new Error('unavailable'));
      await expect(service.getAllDReps()).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      vi.advanceTimersByTime(59_000);
      await expect(service.getAllDReps()).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(readPage).toHaveBeenCalledOnce();
      vi.advanceTimersByTime(2_000);
      expect((await service.getAllDReps()).pagination.total).toBe(2);
      expect(readPage).toHaveBeenCalledTimes(2);
    });

    it('keeps serving the last good list when a refresh fails', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
      const { service, readPage } = setup();
      expect((await service.getAllDReps()).pagination.total).toBe(2);
      readPage.mockRejectedValueOnce(new Error('unavailable'));
      vi.advanceTimersByTime(5 * 60_000 + 1);
      expect((await service.getAllDReps()).pagination.total).toBe(2);
      await vi.waitFor(() => expect(readPage).toHaveBeenCalledTimes(2));
      expect((await service.getAllDReps()).pagination.total).toBe(2);
      expect(readPage).toHaveBeenCalledTimes(2);
    });
  });
});

const url = process.env.METRICS_TEST_DATABASE_URL;
describe.skipIf(!url)(
  'gateway directory search (disposable PostgreSQL)',
  () => {
    let db: DataSource;
    beforeAll(async () => {
      db = await new DataSource({ type: 'postgres', url }).initialize();
      await db.query('CREATE EXTENSION IF NOT EXISTS pg_trgm');
    });
    afterAll(async () => {
      if (db?.isInitialized) await db.destroy();
    });

    it.each(['ALICE', 'Alce', aliceLegacy, aliceHex])(
      'matches %s using the gateway name and credential or a known alias',
      async (search) => {
        const { service } = setup((sql, params) => db.query(sql, params));
        const { data } = await service.getAllDReps(search);
        expect(data.map((row) => row.view)).toEqual([aliceId]);
      },
    );
  },
);
