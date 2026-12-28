import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { GatewayAction } from 'src/governance/gateway-actions';
import { readActionRecord } from './action-record';
import { governanceActionsQuerySchema } from './governance-actions.schemas';
import { GovernanceActionsService } from './governance-actions.service';

const TX = (n: number) => n.toString(16).padStart(64, '0');
const action = (
  n: number,
  overrides: Partial<GatewayAction> = {},
): GatewayAction => ({
  id: `gov_action${n}`,
  tx_hash: TX(n),
  cert_index: 0,
  governance_type: 'info_action',
  status: 'voting_open',
  deposit: '100000000000',
  return_address: 'stake_test1uqret',
  submitted_epoch: 1190 + n,
  submitted_at: `2026-01-${String(10 + n).padStart(2, '0')}T00:00:00Z`,
  expiration: 1206,
  ratified_epoch: null,
  enacted_epoch: null,
  dropped_epoch: null,
  expired_epoch: null,
  anchor_url: `https://example.org/${n}.jsonld`,
  anchor_hash: `hash${n}`,
  ...overrides,
});

const titles: Record<string, string> = {
  hash1: 'Fund the explorer',
  hash2: 'Raise the fee',
  hash3: 'Hard fork',
  hash4: 'Treasury for tooling',
};
const totals: Record<string, string> = { hash1: '50', hash4: '900' };

function setup(actions: GatewayAction[]) {
  const gateway = {
    searchProposals: vi.fn(),
    byIds: vi.fn(
      async (refs: readonly string[]) =>
        new Map(
          actions
            .map((a) => [`${a.tx_hash}#${a.cert_index}`, a] as const)
            .filter(([ref]) => refs.includes(ref)),
        ),
    ),
    snapshot: vi.fn(),
    browseProposals: vi.fn(() =>
      Promise.resolve({
        rows: actions,
        total: actions.length,
        updatedAt: '2026-02-07T00:00:00.000Z',
        epoch: 1201,
      }),
    ),
    anchor: vi.fn((a: GatewayAction) =>
      Promise.resolve(
        titles[a.anchor_hash ?? '']
          ? {
              state: 'match',
              document: { body: { title: titles[a.anchor_hash ?? ''] } },
            }
          : { state: null, document: null },
      ),
    ),
    knownAnchor: vi.fn((a: GatewayAction) =>
      Promise.resolve(
        titles[a.anchor_hash ?? '']
          ? {
              state: 'match',
              document: { body: { title: titles[a.anchor_hash ?? ''] } },
            }
          : { state: null, document: null },
      ),
    ),
    withdrawals: vi.fn((a: GatewayAction) =>
      Promise.resolve(
        a.governance_type === 'treasury_withdrawals'
          ? [
              {
                address: 'a',
                amountLovelace: totals[a.anchor_hash ?? ''] ?? '1',
                isScript: false,
              },
              { address: 'b', amountLovelace: '1', isScript: false },
            ]
          : [],
      ),
    ),
    epochBounds: vi.fn((epochs: number[]) =>
      Promise.resolve(
        new Map(
          epochs.map((e) => [
            e,
            {
              start: new Date(
                (e - 1200) * 86400_000 + 1770249600_000,
              ).toISOString(),
              end: new Date(
                (e - 1199) * 86400_000 + 1770249600_000,
              ).toISOString(),
            },
          ]),
        ),
      ),
    ),
  };
  const db = {
    query: vi.fn(() =>
      Promise.resolve([
        {
          action_id: `${TX(1)}#0`,
          link: {
            group: { slug: 'intersect', name: 'Intersect' },
            cycle: { slug: '2025', label: '2025 budget' },
            isMandate: true,
          },
        },
      ]),
    ),
  };
  const governance = { getChainEpoch: vi.fn(() => Promise.resolve(1200)) };
  return {
    service: new GovernanceActionsService(
      db as never,
      governance as never,
      gateway as never,
    ),
    gateway,
    db,
  };
}

const query = (input: Record<string, unknown> = {}) =>
  governanceActionsQuerySchema.parse(input);

const four = () => [
  action(1, { governance_type: 'treasury_withdrawals' }),
  action(2, { governance_type: 'parameter_change', expiration: 1203 }),
  action(3, {
    governance_type: 'hard_fork_initiation',
    status: 'enacted',
    ratified_epoch: 1196,
    enacted_epoch: 1197,
  }),
  action(4, {
    governance_type: 'treasury_withdrawals',
    expiration: 1199,
    status: 'unknown',
  }),
];

describe('GovernanceActionsService.list', () => {
  it('lists newest first with lifecycle status, dates and freshness from the gateway', async () => {
    const { service, gateway } = setup(four().reverse());
    const page = await service.list(query());
    expect(page.data.map((r) => [r.id, r.status])).toEqual([
      ['gov_action4', 'pending'],
      ['gov_action3', 'enacted'],
      ['gov_action2', 'voting'],
      ['gov_action1', 'voting'],
    ]);
    expect(page.data[2]).toMatchObject({
      txHash: TX(2),
      certIndex: 0,
      title: 'Raise the fee',
      type: 'parameter-change',
      statusEpoch: 1203,
      statusDate: '2026-02-09T00:00:00.000Z',
      expirationEpoch: 1203,
      expirationDate: '2026-02-09T00:00:00.000Z',
      submissionEpoch: 1192,
      submissionDate: '2026-01-12T00:00:00.000Z',
      withdrawalTotalLovelace: null,
    });
    expect(page.data[1]).toMatchObject({
      statusEpoch: 1197,
      statusDate: '2026-02-02T00:00:00.000Z',
      expirationEpoch: null,
      expirationDate: null,
    });
    // Voting closed in 1199 and the outcome is not on chain yet.
    expect(page.data[0]).toMatchObject({
      statusEpoch: 1199,
      statusDate: '2026-02-05T00:00:00.000Z',
      expirationEpoch: null,
    });
    expect(page.data[0].withdrawalTotalLovelace).toBe('901');
    expect(page).toMatchObject({
      totalItems: 4,
      currentPage: 1,
      itemsPerPage: 10,
      totalPages: 1,
      updatedAt: '2026-02-07T00:00:00.000Z',
      epoch: 1201,
      chainEpoch: 1200,
    });
    expect(gateway.withdrawals).toHaveBeenCalledTimes(2);
  });

  it.each(['newest', 'oldest', 'ending', 'withdrawal'])(
    'delegates %s browse with both filters and uses the gateway order and count',
    async (sort) => {
      const actions = [
        action(2, { governance_type: 'parameter_change' }),
        action(1, { governance_type: 'parameter_change' }),
      ];
      const { service, gateway } = setup(actions);
      gateway.browseProposals.mockResolvedValueOnce({
        rows: actions,
        total: 17,
        epoch: 1201,
        updatedAt: '2026-02-07T00:00:00.000Z',
      });
      const page = await service.list(
        query({
          page: 5,
          pageSize: 2,
          sort,
          type: 'parameter-change',
          status: 'voting',
          q: ' ',
        }),
      );
      expect(page.data.map((r) => r.id)).toEqual([
        'gov_action2',
        'gov_action1',
      ]);
      expect(page).toMatchObject({
        totalItems: 17,
        totalPages: 9,
        currentPage: 5,
      });
      expect(gateway.browseProposals).toHaveBeenCalledExactlyOnceWith({
        page: 5,
        limit: 2,
        sort,
        type: 'parameter_change',
        status: 'voting_open',
      });
      expect(gateway.snapshot).not.toHaveBeenCalled();
      expect(gateway.byIds).not.toHaveBeenCalled();
      expect(gateway.withdrawals).not.toHaveBeenCalled();
      expect(gateway.searchProposals).not.toHaveBeenCalled();
    },
  );

  // The chain removes an expired action an epoch later, so it has both epochs.
  it.each([
    ['expired', { expired_epoch: 1197, dropped_epoch: 1198 }, 1197],
    ['dropped', { expired_epoch: null, dropped_epoch: 1198 }, 1198],
  ] as const)(
    'gives an %s action the same status in the list and in its record',
    async (status, epochs, statusEpoch) => {
      const row = action(1, { status, ...epochs });
      const { service, gateway } = setup([row]);
      const page = await service.list(query({ status }));
      expect(gateway.browseProposals).toHaveBeenCalledWith(
        expect.objectContaining({ status }),
      );
      const record = await readActionRecord(
        {
          ...gateway,
          findWithPoint: () =>
            Promise.resolve({ action: row, updatedAt: null, epoch: 1201 }),
        } as never,
        `${row.tx_hash}#0`,
        1201,
      );
      expect(page.data).toMatchObject([{ status, statusEpoch }]);
      expect(record?.status).toBe(page.data[0].status);
    },
  );

  it('reads a pending filter as the gateway unknown status', async () => {
    const pending = action(4, { expiration: 1199, status: 'unknown' });
    const { service, gateway } = setup([pending]);
    const page = await service.list(query({ status: 'pending' }));
    expect(page.data.map((r) => r.status)).toEqual(['pending']);
    expect(gateway.browseProposals).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'unknown' }),
    );
  });

  it('uses the gateway search order, filters, total and title without rescanning anchors', async () => {
    const { service, gateway } = setup(four());
    gateway.searchProposals.mockResolvedValue({
      hits: [
        {
          id: 'gov_action1',
          tx_hash: TX(1),
          cert_index: 0,
          action_type: 'treasury_withdrawals',
          status: 'voting_open',
          title: 'Indexed title',
        },
      ],
      total: 57,
      epoch: 1201,
      updatedAt: '2026-02-07T00:00:00Z',
    });
    const page = await service.list(
      query({
        q: 'explorer',
        type: 'treasury-withdrawal',
        status: 'voting',
        sort: 'ending',
        page: 2,
        pageSize: 2,
      }),
    );
    expect(page).toMatchObject({
      data: [{ title: 'Indexed title', status: 'voting' }],
      totalItems: 57,
      totalPages: 29,
    });
    expect(gateway.searchProposals).toHaveBeenCalledWith(
      'explorer',
      {
        sort: 'ending',
        action_type: 'treasury_withdrawals',
        action_status: 'voting_open',
      },
      { offset: 2, size: 2 },
    );
    expect(gateway.byIds).toHaveBeenCalledExactlyOnceWith([`${TX(1)}#0`]);
    expect(gateway.snapshot).not.toHaveBeenCalled();
    expect(gateway.knownAnchor).not.toHaveBeenCalled();
    expect(gateway.anchor).not.toHaveBeenCalled();
  });

  it('reads titles and withdrawals only for visible rows even for withdrawal sort', async () => {
    const [treasury] = four();
    const { service, gateway } = setup([treasury]);
    gateway.browseProposals.mockResolvedValueOnce({
      rows: [treasury],
      total: 4,
      epoch: 1201,
      updatedAt: '2026-02-07T00:00:00.000Z',
    });
    const page = await service.list(
      query({ sort: 'withdrawal', page: 2, pageSize: 1 }),
    );
    expect(page.data).toMatchObject([
      { id: treasury.id, withdrawalTotalLovelace: '51' },
    ]);
    expect(page).toMatchObject({ totalItems: 4, totalPages: 4 });
    expect(gateway.anchor).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: treasury.id }),
    );
    expect(gateway.withdrawals).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: treasury.id }),
    );
    expect(gateway.snapshot).not.toHaveBeenCalled();
  });

  it('a treasury row whose withdrawals cannot be read loses only its total', async () => {
    const { service, gateway } = setup(four().reverse());
    gateway.withdrawals.mockRejectedValue(new Error('invalid withdrawal row'));
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    const page = await service.list(query());
    expect(page.data).toHaveLength(4);
    expect(page.data[0].withdrawalTotalLovelace).toBeNull();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('Withdrawal total unavailable'),
    );
    warn.mockRestore();
  });

  it('adds the single curated funding link of each row from the app tables', async () => {
    const { service, db } = setup(four().slice(0, 2));
    const page = await service.list(query({ sort: 'oldest', pageSize: 2 }));
    expect(db.query).toHaveBeenCalledWith(expect.any(String), [
      [`${TX(1)}#0`, `${TX(2)}#0`],
    ]);
    expect(page.data[0]).toMatchObject({
      group: { slug: 'intersect', name: 'Intersect' },
      cycle: { slug: '2025', label: '2025 budget' },
      isMandate: true,
    });
    expect(page.data[1]).toMatchObject({
      group: null,
      cycle: null,
      isMandate: null,
    });
  });

  it('fails with 503 when the gateway cannot list actions', async () => {
    const { service, gateway } = setup([]);
    gateway.browseProposals.mockRejectedValueOnce(
      new ServiceUnavailableException('down'),
    );
    await expect(service.list(query())).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
