import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import type { GatewayAction } from 'src/governance/gateway-actions';
import { ENTITY_ACTIONS_SQL, ENTITY_PROPOSALS_SQL } from './entity-profile.sql';
import { EntityProfileService } from './entity-profile.service';
import type { EntityProfile } from './entity-profile.contract';

vi.mock('../entity-wallet-links/entity-wallet-links.public', () => ({
  readPublicLinks: vi.fn(() => Promise.resolve([])),
}));

const TX = (n: number) => n.toString(16).padStart(64, '0');
const action = (
  n: number,
  overrides: Partial<GatewayAction> = {},
): GatewayAction => ({
  id: `gov_action${n}`,
  tx_hash: TX(n),
  cert_index: 0,
  governance_type: 'treasury_withdrawals',
  status: 'voting_open',
  deposit: '100000000000',
  return_address: 'stake1uret',
  submitted_epoch: 600,
  submitted_at: '2026-11-01T00:00:00Z',
  expiration: 606,
  ratified_epoch: null,
  enacted_epoch: null,
  dropped_epoch: null,
  expired_epoch: null,
  anchor_url: `https://example.org/${n}.jsonld`,
  anchor_hash: `hash${n}`,
  ...overrides,
});

const tie = (
  ref: string,
  recordedOn: string,
  role: 'recipient' | 'administrator' = 'recipient',
  shared = false,
) => ({
  id: ref,
  basis: 'public_record',
  role,
  shared,
  recordedOn,
});

function setup({
  ties = [],
  actions = [],
  epoch = 601,
  chainEpoch = 601,
  updatedAt = '2026-11-30T10:00:00.000Z',
  extraDetails = [],
}: {
  extraDetails?: object[];
  ties?: ReturnType<typeof tie>[];
  actions?: GatewayAction[];
  epoch?: number;
  chainEpoch?: number | null;
  updatedAt?: string;
} = {}) {
  const gateway = {
    byIds: vi.fn((refs: readonly string[]) =>
      Promise.resolve(
        new Map(
          actions
            .map((a) => [`${a.tx_hash}#${a.cert_index}`, a] as const)
            .filter(([ref]) => refs.includes(ref)),
        ),
      ),
    ),
    point: vi.fn(() => Promise.resolve({ updatedAt, epoch })),
    withdrawals: vi.fn(() =>
      Promise.resolve([
        { address: 'a', amountLovelace: '1917224000000', isScript: true },
        { address: 'b', amountLovelace: '1000000', isScript: true },
      ]),
    ),
    anchor: vi.fn((a: GatewayAction) =>
      Promise.resolve(
        a.anchor_hash === 'hash1'
          ? { state: 'match', document: { body: { title: 'Fund the node' } } }
          : { state: null, document: null },
      ),
    ),
  };
  const answers: Array<[(sql: string) => boolean, unknown[]]> = [
    [
      (sql) => sql.includes('entity_by_slug'),
      [
        {
          id: 'ent_solo',
          slug: 'solo',
          kind: 'company',
          status: 'active',
          kind_source: 'entity',
          kind_recorded_on: new Date('2026-12-01T00:00:00Z'),
          status_recorded_on: new Date('2026-12-01T00:00:00Z'),
        },
      ],
    ],
    [
      (sql) => sql.includes('FROM entity_details'),
      [
        {
          field: 'name',
          value: 'Solo',
          source: 'entity',
          recorded_on: '2026-12-01',
        },
        ...extraDetails,
      ],
    ],
    [
      (sql) => sql.includes('FROM entity_groups eg'),
      [{ slug: 'solo-group', name: 'Solo group' }],
    ],
    [(sql) => sql.includes('FROM entity_dreps'), []],
    [
      (sql) => sql === ENTITY_ACTIONS_SQL,
      [{ total: String(ties.length), data: ties }],
    ],
    [
      (sql) => sql.includes('transaction_timestamp()'),
      [{ read_at: new Date('2026-12-05T00:00:00Z') }],
    ],
    [
      (sql) => sql.includes('min(recorded_on)'),
      [{ oldest: ties.length ? '2026-12-01' : null }],
    ],
  ];
  const m = {
    query: vi.fn((sql: string) => {
      const hit = answers.find(([match]) => match(sql));
      if (!hit) throw new Error(`Unexpected query: ${sql}`);
      return Promise.resolve(hit[1]);
    }),
  };
  const db = {
    transaction: vi.fn((_level: string, run: (manager: typeof m) => unknown) =>
      run(m),
    ),
  };
  const service = new EntityProfileService(
    db as never,
    new ConfigService({ CARDANO_NETWORK: 'mainnet' }),
    { getChainEpoch: () => Promise.resolve(chainEpoch) } as never,
    { read: vi.fn() } as never,
    gateway as never,
  );
  return { service, gateway, m };
}

describe('EntityProfileService governance actions', () => {
  it('pages the tied refs and enriches each from the gateway, keeping order and the tie columns, role and sharing included', async () => {
    const { service, m } = setup({
      ties: [
        tie(`${TX(1)}#0`, '2026-12-02', 'recipient', true),
        tie(`${TX(2).toUpperCase()}#0`, '2026-12-01', 'administrator'),
        tie(`${TX(9)}#0`, '2026-11-30'),
      ],
      actions: [
        action(1),
        action(2, { governance_type: 'info_action', enacted_epoch: 600 }),
      ],
    });
    expect(await service.actions('solo', { page: 2, pageSize: 3 })).toEqual({
      data: [
        {
          id: `${TX(1)}#0`,
          type: 'treasury-withdrawal',
          status: 'voting',
          title: 'Fund the node',
          withdrawalTotalLovelace: '1917225000000',
          basis: 'public_record',
          role: 'recipient',
          shared: true,
          recordedOn: '2026-12-02',
        },
        {
          id: `${TX(2).toUpperCase()}#0`,
          type: 'info',
          status: 'enacted',
          title: null,
          withdrawalTotalLovelace: null,
          basis: 'public_record',
          role: 'administrator',
          shared: false,
          recordedOn: '2026-12-01',
        },
        {
          id: `${TX(9)}#0`,
          type: null,
          status: null,
          title: null,
          withdrawalTotalLovelace: null,
          basis: 'public_record',
          role: 'recipient',
          shared: false,
          recordedOn: '2026-11-30',
        },
      ],
      totalItems: 3,
      currentPage: 2,
      itemsPerPage: 3,
      totalPages: 1,
    });
    expect(m.query).toHaveBeenCalledWith(ENTITY_ACTIONS_SQL, [
      'ent_solo',
      'mainnet',
      3,
      3,
    ]);
  });

  it('reads status at the chain epoch', async () => {
    const { service } = setup({
      ties: [tie(`${TX(1)}#0`, '2026-12-02')],
      actions: [action(1, { expiration: 600 })],
      chainEpoch: 603,
    });
    const page = await service.actions('solo', { page: 1, pageSize: 3 });
    expect(page).toMatchObject({ data: [{ status: 'expired' }] });
  });

  it('keeps the action when what it asks for cannot be read', async () => {
    const { service, gateway } = setup({
      ties: [tie(`${TX(1)}#0`, '2026-12-02')],
      actions: [action(1)],
    });
    gateway.withdrawals.mockRejectedValueOnce(new Error('budget_exhausted'));
    expect(
      await service.actions('solo', { page: 1, pageSize: 3 }),
    ).toMatchObject({
      data: [{ title: 'Fund the node', withdrawalTotalLovelace: null }],
    });
  });

  it('an empty page never asks the gateway', async () => {
    const { service, gateway } = setup();
    expect(
      await service.actions('solo', { page: 1, pageSize: 3 }),
    ).toMatchObject({ data: [], totalItems: 0 });
    expect(gateway.byIds).not.toHaveBeenCalled();
  });

  it('fails the action list when the gateway cannot answer, instead of showing unindexed rows', async () => {
    const { service, gateway } = setup({
      ties: [tie(`${TX(1)}#0`, '2026-12-02')],
    });
    gateway.byIds.mockRejectedValueOnce(
      new ServiceUnavailableException('Governance actions are unavailable.'),
    );
    await expect(
      service.actions('solo', { page: 1, pageSize: 3 }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});

describe('EntityProfileService freshness', () => {
  it('dates tied actions by the gateway read and never reads the sync table', async () => {
    const { service, m } = setup({
      ties: [tie(`${TX(1)}#0`, '2026-12-02')],
      actions: [action(1)],
    });
    const profile = (await service.read('solo')) as EntityProfile;
    expect(profile.readAt).toBe('2026-11-30T10:00:00.000Z');
    expect(profile.stale).toBe(false);
    expect(profile.governanceActions.data[0].title).toBe('Fund the node');
    expect(
      m.query.mock.calls.some(([sql]) =>
        /cardano_sync_completion|\bproposals\b|proposal_metadata/.test(sql),
      ),
    ).toBe(false);
  });

  it('is stale when the gateway lags the chain tip', async () => {
    const { service } = setup({
      ties: [tie(`${TX(1)}#0`, '2026-12-02')],
      actions: [action(1)],
      epoch: 597,
    });
    expect(((await service.read('solo')) as EntityProfile).stale).toBe(true);
  });

  it('is stale when the chain epoch is unknown', async () => {
    const { service } = setup({
      ties: [tie(`${TX(1)}#0`, '2026-12-02')],
      actions: [action(1)],
      chainEpoch: null,
    });
    expect(((await service.read('solo')) as EntityProfile).stale).toBe(true);
  });

  it('an entity with no tied actions does not depend on the gateway', async () => {
    const { service, gateway } = setup();
    const profile = (await service.read('solo')) as EntityProfile;
    expect(profile.stale).toBe(false);
    expect(profile.readAt).toBe('2026-12-01T00:00:00.000Z');
    expect(gateway.point).not.toHaveBeenCalled();
  });
});

describe('EntityProfileService published details', () => {
  it('a legacy logo shape hides the logo instead of failing the profile', async () => {
    const { service } = setup({
      extraDetails: [
        {
          field: 'logo',
          value: { url: 'legacy.png' },
          source: 'entity',
          recorded_on: '2026-12-01',
        },
      ],
    });
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    const profile = (await service.read('solo')) as EntityProfile;
    expect(profile.identity.name).toBeTruthy();
    expect(profile.identity.logo).toBeNull();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('logo of solo is invalid'),
    );
    warn.mockRestore();
  });
});

describe('EntityProfileService off-chain proposals', () => {
  const MCP = '69fbc8dd85ddd26899aaf207';
  function proposalSetup(memberships: unknown[], ids: string[] = [MCP]) {
    const m = {
      query: vi.fn((sql: string) => {
        if (sql.includes('entity_by_slug'))
          return Promise.resolve([
            {
              id: 'ent_lido_nation',
              slug: 'lido-nation',
              kind: 'organisation',
              status: 'unclaimed',
              kind_source: 'public_record',
              kind_recorded_on: new Date('2026-12-21T00:00:00Z'),
              status_recorded_on: new Date('2026-12-21T00:00:00Z'),
            },
          ]);
        if (sql.includes('FROM entity_groups eg')) return Promise.resolve([]);
        if (sql === ENTITY_PROPOSALS_SQL)
          return Promise.resolve([
            {
              total: String(ids.length),
              data: ids.map((id) => ({ source: 'intersect', id, matches: [] })),
            },
          ]);
        throw new Error(`Unexpected query: ${sql}`);
      }),
    };
    const db = {
      transaction: vi.fn(
        (_level: string, run: (manager: typeof m) => unknown) => run(m),
      ),
    };
    const cycle = {
      slug: 'cardano-budget-2026',
      label: 'Cardano budget 2026',
      steps: [
        { key: 'phase-1', label: 'Public display', position: 1 },
        { key: 'phase-3', label: 'DRep signalling', position: 3 },
      ],
      proposalList: null,
    };
    const fundingGroups = {
      findCycle: vi.fn(() =>
        Promise.resolve({
          group: { slug: 'intersect', name: 'Intersect' },
          cycle,
        }),
      ),
    };
    const upstream = {
      memberships: vi.fn(() => Promise.resolve(memberships)),
      read: vi.fn(() =>
        Promise.resolve({
          rows: [
            {
              id: MCP,
              title: 'Cardano MCP by Lido Nation & 2 Lovelaces',
              reachedSteps: ['phase-3'],
              kind: 'proposal',
              action: null,
              requested: { availability: 'reported', value: 250000 },
              awarded: { availability: 'measured', value: 0 },
              paid: { availability: 'not imported', reason: 'No payment.' },
              upstream: {
                moduleId: MCP,
                ekklesiaId: '6a1512d73ea9a75799cf8efe',
              },
            },
          ],
          source: {
            last_success_at: null,
            frozen_at: new Date('2026-06-19T00:00:00Z'),
          },
        }),
      ),
    };
    const service = new EntityProfileService(
      db as never,
      new ConfigService({ CARDANO_NETWORK: 'mainnet' }),
      { getChainEpoch: () => Promise.resolve(601) } as never,
      { read: vi.fn() } as never,
      {} as never,
      fundingGroups as never,
      upstream as never,
    );
    return { service, fundingGroups, upstream };
  }

  it('resolves a tie to a budget proposal that exists only upstream, as the proposal page shows it', async () => {
    const { service, fundingGroups, upstream } = proposalSetup([
      { group_slug: 'intersect', slug: 'cardano-budget-2026' },
    ]);
    await expect(
      service.proposals('lido-nation', { page: 1, pageSize: 3 }),
    ).resolves.toMatchObject({
      totalItems: 1,
      data: [
        {
          id: MCP,
          title: 'Cardano MCP by Lido Nation & 2 Lovelaces',
          group: { slug: 'intersect', name: 'Intersect' },
          cycle: { slug: 'cardano-budget-2026', label: 'Cardano budget 2026' },
          status: { key: 'phase-3', label: 'DRep signalling' },
          funding: {
            requested: { value: 250000, currency: 'ADA' },
            awarded: { value: 0, currency: 'ADA' },
            distributed: { availability: 'not imported' },
          },
        },
      ],
    });
    expect(fundingGroups.findCycle).toHaveBeenCalledWith(
      'intersect',
      'cardano-budget-2026',
    );
    expect(upstream.memberships).toHaveBeenCalledWith(MCP);
  });

  it('reads each upstream cycle once per page', async () => {
    const { service, fundingGroups, upstream } = proposalSetup(
      [{ group_slug: 'intersect', slug: 'cardano-budget-2026' }],
      [MCP, '6a1512d73ea9a75799cf8efe'],
    );
    await expect(
      service.proposals('lido-nation', { page: 1, pageSize: 3 }),
    ).resolves.toMatchObject({ data: [{ id: MCP }, { id: MCP }] });
    expect(fundingGroups.findCycle).toHaveBeenCalledTimes(1);
    expect(upstream.read).toHaveBeenCalledTimes(1);
  });

  it('still refuses a tie that matches neither a stored nor an upstream proposal', async () => {
    const { service } = proposalSetup([]);
    await expect(
      service.proposals('lido-nation', { page: 1, pageSize: 3 }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('refuses an upstream membership in another group instead of guessing', async () => {
    const { service } = proposalSetup([
      { group_slug: 'amaru', slug: 'amaru-treasury-withdrawal-2026' },
    ]);
    await expect(
      service.proposals('lido-nation', { page: 1, pageSize: 3 }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
