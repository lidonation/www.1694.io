import { runtimeFixture } from '../runtime-config/runtime-config.fixture';
import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { bech32 } from 'bech32';
import { blake2bHex } from 'blakejs';
import type { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { DrepMatches } from './drep-match.contract';
import type { MetadataFetcher } from '../drep/metadata-fetcher';
import { GovernanceService } from './governance.service';
import {
  gatewayAtEpoch,
  useGatewayNetwork,
} from '../../test/helpers/gateway-tip';
import {
  drepCredential,
  pinnedDirectoryGateway,
  type PinnedRowInput,
} from '../../test/helpers/pinned-directory';

const updatedAt = new Date('2026-11-14T14:00:00Z');
const aliceHex = 'a'.repeat(56);
const bobHex = 'b'.repeat(56);
const aliceId = drepCredential(aliceHex);
const aliceLegacy = drepCredential(aliceHex, 'legacy');
const bobId = drepCredential(bobHex);
const alice: PinnedRowInput = {
  drep_id: aliceId,
  amount: '9000000',
  delegating_addresses: 1,
  metadata: {
    url: 'https://example.test/alice.jsonld',
    hash: 'a'.repeat(64),
    json_metadata: { body: { givenName: { '@value': 'Alice' } } },
  },
};
const bob: PinnedRowInput = {
  drep_id: bobId,
  amount: '11000000',
  retired: true,
};

function setup({
  network = 'preview',
  rows = [
    alice,
    bob,
    {
      drep_id: drepCredential('c'.repeat(56)),
      amount: '30000000',
      registered: false,
    },
    { drep_id: 'drep_always_abstain', amount: '40000000' },
  ],
  anchors,
}: {
  network?: 'preview' | null;
  rows?: PinnedRowInput[];
  anchors?: Pick<MetadataFetcher, 'fetch'>;
} = {}) {
  const localAlice = {
    drepId: aliceLegacy,
    hex: aliceHex,
    hasScript: false,
    isClaimed: true,
    voltaireDrepId: 42,
    votingPowerAda: '99',
    active: true,
    updatedAt,
    createdAt: updatedAt,
  };
  const query = vi.fn(async (sql: string) => {
    if (sql.includes('FROM signature s'))
      return [
        { drep_bech32: localAlice.drepId, id: localAlice.voltaireDrepId },
      ];
    throw new Error(`Unexpected query: ${sql}`);
  });
  const find = vi.fn().mockResolvedValue([localAlice]);
  const db = {
    getRepository: () => ({ find }),
    query,
  } as unknown as DataSource;
  const tip = gatewayAtEpoch(52);
  const search = vi.fn<(...args: unknown[]) => Promise<unknown>>();
  const detail = vi.fn<(...args: unknown[]) => Promise<unknown>>();
  const directory = pinnedDirectoryGateway(rows, {
    epoch: 52,
    votingPowerEpoch: 51,
    updatedAt: '2026-11-14T15:00:00Z',
    fallback: (route, ...args) =>
      route === 'search'
        ? search(route, ...args)
        : tip.readGatewayGovernance(route),
  });
  const gateway = {
    ...directory,
    readGatewayDrepProfile: detail,
    gatewayDrepDirectorySnapshotNetwork: network,
  };
  const service = new GovernanceService(
    runtimeFixture(new ConfigService()),
    db,
    new ConfigService(),
    gateway as unknown as BlockfrostService,
    undefined,
    undefined,
    undefined,
    undefined,
    anchors as MetadataFetcher | undefined,
  );
  const directoryReads = () =>
    directory.readGatewayGovernance.mock.calls.filter(([route]) =>
      route.startsWith('drep-directory'),
    );
  return { service, search, detail, query, find, directoryReads, gateway };
}

describe('gateway-backed DRep directory', () => {
  beforeEach(() => useGatewayNetwork());
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    { name: 'list', args: [] as const },
    { name: 'search', args: ['Alice'] as const },
  ])(
    'answers 503 without a pinned network and reads nothing ($name)',
    async ({ args }) => {
      const { service, gateway, search, detail, find, query } = setup({
        network: null,
      });
      await expect(service.getAllDReps(...args)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(gateway.readGatewayGovernance).not.toHaveBeenCalled();
      expect(search).not.toHaveBeenCalled();
      expect(detail).not.toHaveBeenCalled();
      expect(find).not.toHaveBeenCalled();
      expect(query).not.toHaveBeenCalled();
    },
  );

  it('uses gateway membership and sorts and paginates by gateway voting power', async () => {
    const { service, directoryReads } = setup();
    const defaultPage = await service.getAllDReps(
      '',
      1,
      1,
      'voting_power',
      'desc',
    );
    expect(defaultPage).toMatchObject({
      data: [{ view: aliceId }],
      pagination: { total: 1, page: 1, totalPages: 1 },
    });
    const withRetired = (page: number) =>
      service.getAllDReps(
        '',
        page,
        1,
        'voting_power',
        'desc',
        undefined,
        undefined,
        true,
      );
    const first = await withRetired(1);
    expect(first).toMatchObject({
      data: [
        {
          view: bobId,
          active: false,
          retired: true,
          voting_power: 11,
          live_stake: null,
          delegation_vote_count: 0,
          governance_vote_count: 0,
        },
      ],
      pagination: { total: 2, page: 1, totalPages: 2 },
      epoch: 51,
      chainEpoch: 52,
      updatedAt: '2026-11-14T15:00:00.000Z',
    });
    const second = await withRetired(2);
    expect(second.data).toMatchObject([
      {
        view: aliceId,
        active: true,
        given_name: 'Alice',
        metadataStatus: 'loaded',
        voting_power: 9,
        live_stake: null,
        delegation_vote_count: 1,
        isClaimed: true,
        voltaireDrepId: 42,
      },
    ]);
    expect(directoryReads().map(([route, params]) => [route, params])).toEqual([
      ['drep-directory', { page: 1, limit: 1, registration: 'registered' }],
      [
        'drep-directory',
        { page: 1, limit: 1, registration: 'registered_or_retired' },
      ],
      [
        'drep-directory',
        { page: 2, limit: 1, registration: 'registered_or_retired' },
      ],
    ]);
  });

  it.each([
    { name: 'delegators', args: ['', 1, 24, 'delegators', 'desc'] },
    { name: 'name', args: ['', 1, 24, 'name', 'asc'] },
    { name: 'ascending power', args: ['', 1, 24, 'voting_power', 'asc'] },
    {
      name: 'match',
      args: [
        '',
        1,
        24,
        'match',
        'desc',
        undefined,
        undefined,
        false,
        undefined,
        {} as DrepMatches,
      ],
    },
    {
      name: 'campaign filter',
      args: ['', 1, 24, undefined, undefined, 'active', 'claimed'],
    },
  ] as { name: string; args: Parameters<GovernanceService['getAllDReps']> }[])(
    'answers 400 for a $name view without a search and reads nothing',
    async ({ args }) => {
      const { service, directoryReads, find, query } = setup();
      await expect(service.getAllDReps(...args)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(service.getAllDReps(...args)).rejects.toMatchObject({
        message: expect.stringContaining('live stake'),
      });
      expect(directoryReads()).toEqual([]);
      expect(find).not.toHaveBeenCalled();
      expect(query).not.toHaveBeenCalled();
    },
  );
});

describe('native DRep search', () => {
  const id = bech32.encode(
    'drep',
    bech32.toWords(Buffer.from(`23${aliceHex}`, 'hex')),
  );
  const result = {
    source: 'dbsync',
    epoch: 51,
    slot: 100,
    block_height: null,
    updated_at: '2026-11-20T10:00:00Z',
    metadata_coverage: 'indexed_only',
    total: 1,
    next_cursor: null,
    data: [
      {
        type: 'drep',
        id,
        credential: 'script',
        status: 'active',
        title: 'Alice from search',
        metadata_status: 'available',
      },
    ],
  };

  it('uses the returned name and credential while reading only the requested DRep detail', async () => {
    const { service, search, detail, query, directoryReads } = setup();
    search.mockResolvedValue(result);
    detail.mockResolvedValue({
      drep_id: id,
      has_script: true,
      amount: '2000000',
    });
    const response = await service.getAllDReps(
      'Alice',
      1,
      24,
      'name',
      'asc',
      'active',
      undefined,
      false,
      'has_script',
    );
    expect(response).toMatchObject({
      data: [
        {
          view: id,
          given_name: 'Alice from search',
          metadataStatus: 'loaded',
          votingPower: 2,
        },
      ],
      pagination: { total: 1, totalPages: 1 },
    });
    expect(search).toHaveBeenCalledWith(
      'search',
      {
        q: 'Alice',
        limit: 24,
        type: 'drep',
        sort: 'name',
        order: 'asc',
        credential: 'script',
        drep_status: 'active',
        include_retired: 'false',
      },
      expect.any(AbortSignal),
    );
    expect(detail).toHaveBeenCalledOnce();
    expect(directoryReads()).toEqual([]);
    expect(query.mock.calls.some(([sql]) => sql.includes('ILIKE'))).toBe(false);
  });

  it('only includes retired search matches when selected and distinguishes search failure', async () => {
    const { service, search, detail, directoryReads } = setup();
    search.mockResolvedValueOnce({ ...result, total: 0, data: [] });
    await expect(service.getAllDReps('lido')).resolves.toMatchObject({
      data: [],
      pagination: { total: 0 },
    });
    expect(search).toHaveBeenLastCalledWith(
      'search',
      expect.objectContaining({
        q: 'lido',
        include_retired: 'false',
      }),
      expect.any(AbortSignal),
    );
    expect(detail).not.toHaveBeenCalled();

    search.mockResolvedValueOnce({
      ...result,
      data: [{ ...result.data[0], title: 'Lido match', status: 'retired' }],
    });
    detail.mockResolvedValue({ drep_id: id, has_script: true, amount: '0' });
    await expect(
      service.getAllDReps(
        'lido',
        1,
        24,
        undefined,
        undefined,
        undefined,
        undefined,
        true,
      ),
    ).resolves.toMatchObject({
      data: [{ view: id, given_name: 'Lido match', retired: true }],
      pagination: { total: 1 },
    });
    expect(search).toHaveBeenLastCalledWith(
      'search',
      expect.objectContaining({
        q: 'lido',
        include_retired: 'true',
      }),
      expect.any(AbortSignal),
    );

    search.mockRejectedValueOnce(new Error('unavailable'));
    await expect(service.getAllDReps('lido')).rejects.toMatchObject({
      status: 503,
    });
    expect(directoryReads()).toEqual([]);
  });

  it('recomputes the total after the app-only claim filter', async () => {
    const { service, search, detail } = setup();
    search.mockResolvedValue(result);
    detail.mockResolvedValue({
      drep_id: id,
      has_script: true,
      amount: '2000000',
    });
    const response = await service.getAllDReps(
      'Alice',
      1,
      24,
      'name',
      'asc',
      undefined,
      'claimed',
    );
    expect(response).toMatchObject({
      data: [],
      pagination: { total: 0, totalPages: 0 },
    });
  });
});

describe('a search result the gateway index has no name for', () => {
  const bytes = Buffer.from(JSON.stringify({ body: { givenName: 'Alice' } }));
  const url = `ipfs://Qm${'a'.repeat(44)}`;
  const search = async (metadata: () => Promise<unknown>) => {
    const fixture = setup({
      anchors: { fetch: vi.fn(() => Promise.resolve(bytes)) },
    });
    fixture.search.mockResolvedValue({
      source: 'dbsync',
      epoch: 52,
      slot: 100,
      block_height: null,
      updated_at: '2026-11-14T15:00:00Z',
      metadata_coverage: 'indexed_only',
      total: 1,
      next_cursor: null,
      data: [
        {
          type: 'drep',
          id: aliceId,
          credential: 'key',
          status: 'active',
          title: null,
          metadata_status: 'missing',
        },
      ],
    });
    fixture.detail.mockImplementation((_id, part) =>
      part === 'metadata'
        ? metadata()
        : Promise.resolve({
            drep_id: aliceId,
            hex: `22${aliceHex}`,
            amount: '9000000',
            active: true,
            retired: false,
            has_script: false,
          }),
    );
    return (await fixture.service.getAllDReps(aliceId)).data[0];
  };
  const failed = (hash: string) => () =>
    Promise.resolve({
      drep_id: aliceId,
      url,
      hash,
      json_metadata: null,
      error: { code: 'HTTP_RESPONSE_ERROR' },
    });

  it('is recovered when the document matches its hash', async () => {
    expect(
      await search(failed(blake2bHex(bytes, undefined, 32))),
    ).toMatchObject({
      given_name: 'Alice',
      metadataStatus: 'loaded',
      voting_power: 9,
    });
  });

  it('is unverified when the document does not match', async () => {
    expect(await search(failed('0'.repeat(64)))).toMatchObject({
      given_name: 'Alice',
      metadataStatus: 'unverified',
      metadata: null,
    });
  });

  it('is resolved a few profiles at a time', async () => {
    const { service, search, detail } = setup({
      anchors: { fetch: vi.fn(() => Promise.resolve(bytes)) },
    });
    const hexes = Array.from({ length: 24 }, (_, i) =>
      i.toString(16).padStart(56, '0'),
    );
    search.mockResolvedValue({
      source: 'dbsync',
      epoch: 52,
      slot: 100,
      block_height: null,
      updated_at: '2026-11-14T15:00:00Z',
      metadata_coverage: 'indexed_only',
      total: hexes.length,
      next_cursor: null,
      data: hexes.map((hex) => ({
        type: 'drep',
        id: drepCredential(hex),
        credential: 'key',
        status: 'active',
        title: null,
        metadata_status: 'missing',
      })),
    });
    let reading = 0;
    let most = 0;
    detail.mockImplementation(async (id, part) => {
      if (part === 'metadata') {
        most = Math.max(most, ++reading);
        await new Promise((resolve) => setImmediate(resolve));
        reading--;
        throw Object.assign(new Error('404'), { response: { status: 404 } });
      }
      return {
        drep_id: id,
        hex: `22${hexes.find((hex) => drepCredential(hex) === id)}`,
        amount: '1',
        active: true,
        retired: false,
        has_script: false,
      };
    });
    expect((await service.getAllDReps('drep')).data).toHaveLength(24);
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThanOrEqual(8);
  });

  it('has no metadata when none was ever published', async () => {
    expect(
      await search(() =>
        Promise.reject(
          Object.assign(new Error('404'), { response: { status: 404 } }),
        ),
      ),
    ).toMatchObject({ given_name: null, metadataStatus: 'none' });
  });
});
