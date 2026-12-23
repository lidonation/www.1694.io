import { RuntimeConfigService } from '../runtime-config/runtime-config.service';
import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { describe, it, expect, beforeEach, vi, type Mock } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { GovernanceService } from './governance.service';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { blake2bHex } from 'blakejs';
import { MetadataFetcher } from '../drep/metadata-fetcher';
import { clearUnverifiedDrepNames } from '../drep/unverified-drep-name';
import {
  drepCredential,
  pinnedDirectoryGateway,
} from '../../test/helpers/pinned-directory';

const HEX_A = '22' + 'a'.repeat(56);
const HEX_A_LEGACY = 'a'.repeat(56);
const HEX_B = '22' + 'b'.repeat(56);
const A_ID = drepCredential('a'.repeat(56));
const A_LEGACY_ID = drepCredential('a'.repeat(56), 'legacy');
const B_ID = drepCredential('b'.repeat(56));

const drep = (overrides: Record<string, any>): Record<string, any> => ({
  hasScript: false,
  active: true,
  retired: false,
  metadata: null,
  delegationVoteCount: 0,
  governanceVoteCount: 0,
  isClaimed: false,
  voltaireDrepId: null,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
  ...overrides,
});

const allDreps = [
  drep({ drepId: A_ID, hex: HEX_A, votingPowerAda: '100' }),
  // Legacy alias of drep1a: same 56-char suffix, shorter hex.
  drep({ drepId: A_LEGACY_ID, hex: HEX_A_LEGACY, votingPowerAda: '100' }),
  drep({ drepId: B_ID, hex: HEX_B, votingPowerAda: '50' }),
  // The voting options are stored with an empty hex in production.
  drep({
    drepId: 'drep_always_no_confidence',
    hex: '',
    votingPowerAda: '75',
  }),
  drep({
    drepId: 'drep_always_abstain',
    hex: '',
    votingPowerAda: '1000',
  }),
];

const delegators = [
  { drep_id: A_ID, stake_address: 'stake1', amount_lovelace: '60000000' },
  // stake1 also listed under the legacy alias: must count once.
  {
    drep_id: A_LEGACY_ID,
    stake_address: 'stake1',
    amount_lovelace: '60000000',
  },
  { drep_id: A_ID, stake_address: 'stake2', amount_lovelace: '50000000' },
  { drep_id: B_ID, stake_address: 'stake3', amount_lovelace: '40000000' },
  {
    drep_id: 'drep_always_no_confidence',
    stake_address: 'stake4',
    amount_lovelace: '75000000',
  },
  {
    drep_id: 'drep_always_abstain',
    stake_address: 'stake5',
    amount_lovelace: '1000000000',
  },
];

const gatewayRows = [
  { drep_id: A_ID, amount: '100000000', delegating_addresses: 2 },
  {
    drep_id: B_ID,
    amount: '50000000',
    delegating_addresses: 1,
    metadata: {
      url: 'https://b.example/drep.json',
      hash: '0'.repeat(64),
      json_metadata: null,
      error: { code: 'HASH_MISMATCH' },
    },
  },
  {
    drep_id: 'drep_always_no_confidence',
    amount: '75000000',
    delegating_addresses: 1,
  },
  {
    drep_id: 'drep_always_abstain',
    amount: '1000000000',
    delegating_addresses: 1,
  },
];
// The aliases of one numbered gateway page.
const listsDelegators = (sql: string) =>
  sql.includes('FROM drep_delegators') && sql.includes('=ANY($1');
const emptySearch = {
  source: 'dbsync',
  epoch: 600,
  slot: 100,
  block_height: null,
  updated_at: '2026-11-20T10:00:00Z',
  metadata_coverage: 'indexed_only',
  total: 0,
  next_cursor: null,
  data: [],
};

describe('GovernanceService DRep list', () => {
  let service: GovernanceService;
  let query: Mock;
  let find: Mock;
  let gateway: ReturnType<typeof pinnedDirectoryGateway>;
  let anchors: { fetch: Mock };

  beforeEach(async () => {
    clearUnverifiedDrepNames();
    anchors = {
      fetch: vi.fn(() =>
        Promise.resolve(
          Buffer.from(
            JSON.stringify({ body: { givenName: 'B', motivations: 'm' } }),
          ),
        ),
      ),
    };
    query = vi.fn(async (sql: string) => {
      if (sql.includes('sync_state'))
        return [{ updated_at: '2026-11-19T10:00:00Z', epoch: 599 }];
      if (listsDelegators(sql)) return delegators;
      if (sql.includes('$1')) return [{ live_stake_lovelace: '110000000' }];
      return [];
    });
    find = vi.fn().mockResolvedValue(allDreps);
    gateway = pinnedDirectoryGateway(gatewayRows, {
      fallback: () => Promise.resolve(emptySearch),
    });
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GovernanceService,
        { provide: RuntimeConfigService, useValue: { isEnabled: () => false } },
        {
          provide: getDataSourceToken('default'),
          useValue: {
            getRepository: vi.fn().mockReturnValue({
              find,
              findOne: vi.fn(async ({ where }) =>
                allDreps.find((d) => d.drepId === where.drepId),
              ),
            }),
            query,
          },
        },
        {
          provide: ConfigService,
          useValue: { get: vi.fn((_key: string, def?: string) => def) },
        },
        {
          provide: BlockfrostService,
          useValue: gateway,
        },
        { provide: MetadataFetcher, useValue: anchors },
      ],
    }).compile();

    service = module.get(GovernanceService);
  });

  it('answers 503 when the gateway list is unavailable and never serves indexed rows', async () => {
    gateway.readGatewayGovernance.mockRejectedValue(new Error('timeout'));
    await expect(service.getAllDReps()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(find).not.toHaveBeenCalled();
  });

  it('takes provenance from the gateway alone, even on an empty search page', async () => {
    const epoch = vi.spyOn(service, 'getChainEpoch').mockResolvedValue(602);
    const result = await service.getAllDReps('no-match', 999);
    expect(result).toMatchObject({
      data: [],
      updatedAt: null,
      epoch: null,
      chainEpoch: 602,
    });
    expect(epoch).toHaveBeenCalled();
    expect(query.mock.calls.some(([sql]) => sql.includes('sync_state'))).toBe(
      false,
    );
  });

  it('reports gateway voting power and delegators, with no live stake from sync tables', async () => {
    const { data } = await service.getAllDReps();
    const a = data.find((d) => d.view === A_ID);
    expect(a.voting_power).toBe(100);
    expect(a.live_stake).toBeNull();
    expect(a.delegation_vote_count).toBe(2);
    expect(
      query.mock.calls.some(([sql]) => /drep_delegators|\bdreps\b/.test(sql)),
    ).toBe(false);
  });

  it('names a DRep whose metadata no longer matches its hash, flagged unverified and name only', async () => {
    const { data } = await service.getAllDReps();
    const b = data.find((d) => d.view === B_ID);
    expect(b).toMatchObject({
      given_name: 'B',
      givenName: 'B',
      metadataStatus: 'unverified',
      motivations: null,
      imageUrl: null,
    });
    expect(anchors.fetch.mock.calls).toEqual([
      ['https://b.example/drep.json', 2_500],
    ]);
    expect(data.find((d) => d.view === A_ID).metadataStatus).toBe('none');
  });

  it('keeps a hash-mismatched DRep unavailable when its anchor has no readable name', async () => {
    anchors.fetch.mockRejectedValue(new Error('gone'));
    const { data } = await service.getAllDReps();
    expect(data.find((d) => d.view === B_ID)).toMatchObject({
      given_name: null,
      metadataStatus: 'unavailable',
    });
  });

  describe('a document the gateway could not download', () => {
    const cid = 'Qm' + 'a'.repeat(44);
    const bytes = Buffer.from(
      JSON.stringify({
        body: {
          givenName: 'Recovered',
          motivations: 'm',
          image: { contentUrl: 'ipfs://picture' },
        },
      }),
    );
    const listed = async (url: string, hash: string) => {
      gateway.readGatewayGovernance.mockImplementation(
        pinnedDirectoryGateway([
          {
            drep_id: B_ID,
            amount: '1',
            metadata: {
              url,
              hash,
              json_metadata: null,
              error: { code: 'HTTP_RESPONSE_ERROR' },
            },
          },
        ]).readGatewayGovernance,
      );
      return (await service.getAllDReps()).data[0];
    };

    it.each([`ipfs://${cid}`, `https://ipfs.io/ipfs/${cid}`])(
      'is shown in full from our IPFS gateway when the hash matches (%s)',
      async (url) => {
        anchors.fetch.mockResolvedValue(bytes);
        expect(
          await listed(url, blake2bHex(bytes, undefined, 32)),
        ).toMatchObject({
          given_name: 'Recovered',
          metadataStatus: 'loaded',
          motivations: 'm',
          imageUrl: 'ipfs://picture',
          metadataUrl: url,
        });
        expect(anchors.fetch.mock.calls).toEqual([[`ipfs://${cid}`, 2_500]]);
      },
    );

    it('is an unverified name only when the hash does not match', async () => {
      anchors.fetch.mockResolvedValue(bytes);
      expect(
        await listed(`https://ipfs.io/ipfs/${cid}`, '0'.repeat(64)),
      ).toMatchObject({
        given_name: 'Recovered',
        metadataStatus: 'unverified',
        motivations: null,
        imageUrl: null,
      });
      expect(anchors.fetch.mock.calls.map(([url]) => url)).toEqual([
        `ipfs://${cid}`,
        `ipfs://${cid}`,
      ]);
    });

    it('stays unavailable when it cannot be read, and other hosts are not tried', async () => {
      anchors.fetch.mockRejectedValue(new Error('gone'));
      expect(await listed(`ipfs://${cid}`, '0'.repeat(64))).toMatchObject({
        given_name: null,
        metadataStatus: 'unavailable',
      });
      anchors.fetch.mockClear();
      expect(
        await listed('https://b.example/drep.json', '0'.repeat(64)),
      ).toMatchObject({ metadataStatus: 'unavailable' });
      expect(anchors.fetch).not.toHaveBeenCalled();
    });
  });

  it('excludes the predefined voting options from numbered DRep pages', async () => {
    const { data, pagination } = await service.getAllDReps();
    expect(data.map(({ view, type }) => ({ view, type }))).toEqual([
      { view: A_ID, type: 'drep' },
      { view: B_ID, type: 'drep' },
    ]);
    expect(pagination.total).toBe(2);
  });

  it('reads voting_power-desc from the web app as a numbered page, and refuses other sorts without a search', async () => {
    const byPower = await service.getAllDReps(
      '',
      1,
      24,
      'voting_power',
      'desc',
    );
    expect(byPower.data.map((d) => d.view)).toEqual([A_ID, B_ID]);
    for (const [sort, order] of [['voting_power', 'asc']])
      await expect(
        service.getAllDReps('', 1, 24, sort, order),
      ).rejects.toBeInstanceOf(BadRequestException);
    expect(
      gateway.readGatewayGovernance.mock.calls.map(([, params]) => params),
    ).toEqual([{ page: 1, limit: 24, registration: 'registered' }]);
  });
});

describe('DRep metadata availability', () => {
  it.each([
    [null, 'none'],
    [
      {
        url: 'https://example.test',
        json_metadata: { body: { givenName: 'Alice' } },
      },
      'loaded',
    ],
    [{ url: 'https://example.test', json_metadata: { body: {} } }, 'loaded'],
    [{ url: 'https://example.test', json_metadata: null }, 'unavailable'],
    [{ url: 'https://example.test', json_metadata: 'bad JSON' }, 'unavailable'],
    [{ url: 'https://example.test', json_metadata: [] }, 'unavailable'],
    [
      {
        url: 'https://example.test',
        json_metadata: {},
        error: { code: 'HASH_MISMATCH' },
      },
      'unavailable',
    ],
  ])('classifies metadata independently of name (%j)', (metadata, status) => {
    const service = Object.create(
      GovernanceService.prototype,
    ) as GovernanceService;
    expect(
      service['formatDRepForAPI'](
        drep({ drepId: 'a', hex: HEX_A, metadata }) as any,
        0,
      ).metadataStatus,
    ).toBe(status);
  });
  it.each(['drep_always_abstain', 'drep_always_no_confidence'])(
    'never expects metadata for %s',
    (drepId) => {
      const service = Object.create(
        GovernanceService.prototype,
      ) as GovernanceService;
      expect(
        service['formatDRepForAPI'](
          drep({
            drepId,
            hex: '',
            metadata: { url: 'https://example.test' },
          }) as any,
          0,
        ).metadataStatus,
      ).toBe('none');
    },
  );
});
