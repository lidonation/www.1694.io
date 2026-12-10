import { ServiceUnavailableException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import {
  Credential,
  Ed25519KeyHash,
  RewardAddress,
  ScriptHash,
} from '@emurgo/cardano-serialization-lib-nodejs';
import {
  ACTION_FULL_RELOAD_MS,
  ACTION_LOAD_RETRY_MS,
  ACTION_OPEN_REFRESH_MS,
  GatewayActions,
  actionStatus,
  type ChainCache,
} from './gateway-actions';

const reward = (credential: Credential) =>
  RewardAddress.new(0, credential).to_address().to_bech32();
const SCRIPT_ADDRESS = reward(
  Credential.from_scripthash(ScriptHash.from_hex('ab'.repeat(28))),
);
const KEY_ADDRESS = reward(
  Credential.from_keyhash(Ed25519KeyHash.from_hex('cd'.repeat(28))),
);
const TX = (n: number) => n.toString(16).padStart(64, '0');
const row = (n: number, overrides: Record<string, unknown> = {}) => ({
  id: `gov_action${n}`,
  tx_hash: TX(n),
  cert_index: 0,
  governance_type: 'info_action',
  status: 'voting_open',
  deposit: '100000000000',
  return_address: 'stake_test1uqret',
  submitted_epoch: 1200,
  submitted_at: '2026-02-06T00:00:20Z',
  expiration: 1206,
  ratified_epoch: null,
  enacted_epoch: null,
  dropped_epoch: null,
  expired_epoch: null,
  anchor_url: `https://example.org/${n}.jsonld`,
  anchor_hash: n.toString(16).padStart(64, 'a'),
  ...overrides,
});
const envelope = <T>(data: T, next_cursor: string | null = null) => ({
  source: 'dbsync' as const,
  epoch: 1201,
  block_height: 9,
  slot: 9,
  updated_at: '2026-02-07T00:00:00Z',
  data,
  next_cursor,
});
const tip = envelope({
  network: 'preview',
  epoch_seconds: 86400,
  epoch_start_time: 1770336000,
  epoch_end_time: 1770422400,
});

function memoryCache(): ChainCache & { store: Map<string, unknown> } {
  const store = new Map<string, unknown>();
  return {
    store,
    get: vi.fn((key: string) => Promise.resolve(store.get(key) ?? null)),
    set: vi.fn((key: string, value: unknown) => {
      store.set(key, value);
      return Promise.resolve();
    }),
  } as never;
}

function setup(pages: Record<string, unknown[][]> = {}) {
  const read = vi.fn(
    (route: string, query: Record<string, string> = {}): Promise<unknown> => {
      if (route === 'tip') return Promise.resolve(tip);
      if (route === 'proposals') {
        const key = query.status ?? 'all';
        const list = pages[key] ?? [[]];
        const index = query.after ? Number(query.after) : 0;
        return Promise.resolve(
          envelope(
            list[index] ?? [],
            index + 1 < list.length ? String(index + 1) : null,
          ),
        );
      }
      if (route.startsWith('anchors/'))
        return Promise.resolve(envelope(anchors.get(route.slice(8)) ?? []));
      return Promise.reject(new Error(`unexpected ${route}`));
    },
  );
  const anchors = new Map<string, unknown[]>();
  const chain = {
    readGatewayGovernance: read,
    getProposal: vi.fn((tx: string) =>
      Promise.resolve({
        ...row(parseInt(tx, 16)),
        governance_description: { tag: 'InfoAction' },
      }),
    ),
    getProposalWithdrawals: vi.fn(() =>
      Promise.resolve([
        {
          stake_address: SCRIPT_ADDRESS,
          amount: '9007199254740993',
        },
        {
          stake_address: KEY_ADDRESS,
          amount: '20',
        },
      ]),
    ),
  };
  const cache = memoryCache();
  return {
    actions: new GatewayActions(chain as never, cache),
    chain,
    read,
    cache,
    anchors,
  };
}

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
afterEach(() => vi.useRealTimers());

describe('actionStatus', () => {
  const base = row(1);
  it.each([
    [{ enacted_epoch: 9, ratified_epoch: 8 }, 'enacted'],
    [{ ratified_epoch: 8 }, 'ratified'],
    [{ expired_epoch: 7 }, 'expired'],
    [{ dropped_epoch: 7 }, 'dropped'],
    [{ expiration: 1199 }, 'expired'],
    [{}, 'voting'],
  ])('derives %o as %s at epoch 1200', (overrides, status) => {
    expect(actionStatus({ ...base, ...overrides }, 1200)).toBe(status);
  });
  it('masks lifecycle events after a historical epoch', () => {
    expect(
      actionStatus(
        { ...base, ratified_epoch: 1202, enacted_epoch: 1203 },
        1201,
        true,
      ),
    ).toBe('voting');
  });
});

describe('GatewayActions', () => {
  const query = {
    page: 5,
    limit: 2,
    sort: 'withdrawal',
    type: 'info_action',
    status: 'voting_open',
  } as const;
  const numbered = (data: unknown[], total = 10) => ({
    ...envelope(data),
    next_cursor: undefined,
    pagination: { page: 5, limit: 2, total, total_pages: Math.ceil(total / 2) },
  });

  it('reads one numbered proposal page with the gateway count and preserves its order', async () => {
    const { actions, read } = setup();
    const rows = [row(3), row(2)];
    read.mockResolvedValueOnce(numbered(rows));
    await expect(actions.browseProposals(query)).resolves.toMatchObject({
      rows,
      total: 10,
      epoch: 1201,
    });
    expect(read).toHaveBeenCalledExactlyOnceWith(
      'proposals',
      query,
      expect.any(AbortSignal),
    );
  });

  it('preserves the total for a page past the end', async () => {
    const { actions, read } = setup();
    read.mockResolvedValueOnce(numbered([], 3));
    await expect(actions.browseProposals(query)).resolves.toMatchObject({
      rows: [],
      total: 3,
    });
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('keeps huge past-end page numbers compatible without sending them to the gateway', async () => {
    const { actions, read } = setup();
    const last = 0xffff_ffff;
    const lastPage = { ...query, page: last };
    read.mockResolvedValueOnce({
      ...numbered([], 3),
      pagination: { ...numbered([], 3).pagination, page: last },
    });
    await expect(
      actions.browseProposals({ ...query, page: last + 1 }),
    ).resolves.toMatchObject({ rows: [], total: 3 });
    expect(read).toHaveBeenCalledExactlyOnceWith(
      'proposals',
      lastPage,
      expect.any(AbortSignal),
    );
  });

  it.each([
    numbered([row(1), row(1)]),
    numbered([row(1), row(2, { governance_type: 'parameter_change' })]),
    numbered([row(1), row(2, { status: 'expired' })]),
    numbered([row(1), row(2, { submitted_at: 'not a date' })]),
    numbered([row(1)]),
    {
      ...numbered([]),
      pagination: { page: 4, limit: 2, total: 0, total_pages: 0 },
    },
    {
      ...numbered([], 0),
      pagination: { page: 5, limit: 2, total: 0, total_pages: 1 },
    },
    envelope([]),
  ])(
    'fails closed on an inconsistent proposal page without a cursor retry (%#)',
    async (answer) => {
      const { actions, read } = setup();
      read.mockResolvedValueOnce(answer);
      await expect(actions.browseProposals(query)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(read).toHaveBeenCalledTimes(1);
    },
  );

  it('loads every page of the action list and indexes it by reference', async () => {
    const { actions, read } = setup({ all: [[row(1), row(2)], [row(3)]] });
    const snapshot = await actions.snapshot();
    expect(snapshot.actions.map((a) => a.id)).toEqual([
      'gov_action1',
      'gov_action2',
      'gov_action3',
    ]);
    expect(snapshot.updatedAt).toBe('2026-02-07T00:00:00.000Z');
    expect(snapshot.epoch).toBe(1201);
    expect(snapshot.byRef.get(`${TX(3)}#0`)?.id).toBe('gov_action3');
    expect(read).toHaveBeenCalledWith('proposals', {
      limit: 100,
      order: 'asc',
    });
    expect(read).toHaveBeenCalledWith('proposals', {
      limit: 100,
      order: 'asc',
      after: '1',
    });
  });

  it('refreshes only open actions each minute, re-reads one that closed, and reloads everything every 15 minutes', async () => {
    const pages = {
      all: [[row(1), row(2)]],
      voting_open: [[row(2), row(4)]],
    };
    const { actions, read, chain } = setup(pages);
    await actions.snapshot();
    read.mockClear();
    await actions.snapshot();
    expect(read).not.toHaveBeenCalled();

    chain.getProposal.mockResolvedValueOnce({
      ...row(1),
      ratified_epoch: 1201,
    } as never);
    vi.setSystemTime(Date.now() + ACTION_OPEN_REFRESH_MS);
    const refreshed = await actions.snapshot();
    expect(read).toHaveBeenCalledWith('proposals', {
      limit: 100,
      order: 'asc',
      status: 'voting_open',
    });
    expect(chain.getProposal).toHaveBeenCalledExactlyOnceWith(TX(1), 0);
    expect(refreshed.byRef.get(`${TX(1)}#0`)?.ratified_epoch).toBe(1201);
    expect(refreshed.actions.map((a) => a.id)).toEqual([
      'gov_action1',
      'gov_action2',
      'gov_action4',
    ]);

    read.mockClear();
    vi.setSystemTime(Date.now() + ACTION_FULL_RELOAD_MS);
    await actions.snapshot();
    expect(read).toHaveBeenCalledWith('proposals', {
      limit: 100,
      order: 'asc',
    });
  });

  it('serves the last list when a refresh fails, fails loudly with none, and holds before retrying', async () => {
    const { actions, read } = setup({ all: [[row(1)]] });
    read.mockRejectedValueOnce(
      new GatewayGovernanceUnavailable('proposals', 503),
    );
    await expect(actions.snapshot()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    await expect(actions.snapshot()).rejects.toThrow('retrying soon');
    expect(read).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + ACTION_LOAD_RETRY_MS);
    const first = await actions.snapshot();
    read.mockRejectedValue(new GatewayGovernanceUnavailable('proposals', 503));
    vi.setSystemTime(Date.now() + ACTION_FULL_RELOAD_MS);
    await expect(actions.snapshot()).resolves.toBe(first);
    const calls = read.mock.calls.length;
    await expect(actions.snapshot()).resolves.toBe(first);
    expect(read).toHaveBeenCalledTimes(calls);
  });

  it.each([3, 150])(
    'loads %i IDs in batches of no more than 100',
    async (size) => {
      const { actions, read } = setup();
      const refs = Array.from({ length: size }, (_, i) => `${TX(i + 1)}#0`);
      read.mockImplementation((_route, { ids }) =>
        Promise.resolve(
          envelope(
            ids
              .split(',')
              .filter((ref) => ref !== refs.at(-1))
              .reverse()
              .map((ref) => row(parseInt(ref.split('#')[0], 16))),
          ),
        ),
      );
      const result = await actions.byIds([...refs, refs[0]]);
      expect(result.size).toBe(size - 1);
      expect(result.has(refs[size - 1])).toBe(false);
      const queries = read.mock.calls.map(([route, query]) => {
        expect(route).toBe('proposals');
        expect(Object.keys(query)).toEqual(['ids']);
        expect(query.ids.split(',').length).toBeLessThanOrEqual(100);
        return query.ids.split(',');
      });
      expect(queries).toHaveLength(Math.ceil(size / 100));
      expect(queries.flat()).toEqual(refs);
    },
  );

  it('does not warm the catalogue on startup or read it for an empty batch', async () => {
    const { actions, read } = setup();
    expect(actions).not.toHaveProperty('onApplicationBootstrap');
    await expect(actions.byIds([])).resolves.toEqual(new Map());
    expect(read).not.toHaveBeenCalled();
  });

  it('treats malformed IDs as unknown instead of failing the batch', async () => {
    const { actions, read } = setup();
    read.mockResolvedValue(envelope([row(1)]));
    const result = await actions.byIds([`${TX(1)}#0`, 'not-an-action']);
    expect([...result.keys()]).toEqual([`${TX(1)}#0`]);
    expect(read).toHaveBeenCalledExactlyOnceWith('proposals', {
      ids: `${TX(1)}#0`,
    });
    read.mockClear();
    await expect(actions.find('not-an-action')).resolves.toBeNull();
    expect(read).not.toHaveBeenCalled();
  });

  it('uses the single batch response for an action and its indexed point', async () => {
    const { actions, read } = setup();
    read.mockResolvedValue(envelope([row(5)]));
    await expect(actions.findWithPoint(`${TX(5)}#0`)).resolves.toEqual({
      action: row(5),
      epoch: 1201,
      updatedAt: '2026-02-07T00:00:00.000Z',
    });
    expect(read).toHaveBeenCalledExactlyOnceWith('proposals', {
      ids: `${TX(5)}#0`,
    });
  });

  it('walks only voting-open pages when asked for open actions', async () => {
    const { actions, read } = setup({ voting_open: [[row(1)], [row(2)]] });
    await expect(actions.openActions()).resolves.toEqual([row(1), row(2)]);
    expect(read.mock.calls).toEqual([
      ['proposals', { status: 'voting_open', limit: 100, order: 'asc' }],
      [
        'proposals',
        { status: 'voting_open', limit: 100, order: 'asc', after: '1' },
      ],
    ]);
  });

  it('reports an open-list outage without retrying the unfiltered catalogue', async () => {
    const { actions, read } = setup();
    read.mockRejectedValueOnce(
      new GatewayGovernanceUnavailable('proposals', 503),
    );
    await expect(actions.openActions()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(read).toHaveBeenCalledExactlyOnceWith('proposals', {
      status: 'voting_open',
      limit: 100,
      order: 'asc',
    });
  });

  it('reads the anchor document db-sync fetched, caching only settled answers', async () => {
    const { actions, anchors, cache, read } = setup();
    const action = row(1) as never;
    const hash = row(1).anchor_hash;
    anchors.set(hash, [
      {
        anchor_type: 'gov_action',
        url: row(1).anchor_url,
        hash,
        json_metadata: { body: { title: 'Title' } },
        error: null,
      },
    ]);
    await expect(actions.anchor(action)).resolves.toEqual({
      state: 'match',
      document: { body: { title: 'Title' } },
    });
    read.mockClear();
    await actions.anchor(action);
    expect(read).not.toHaveBeenCalled();
    expect(cache.store.size).toBe(1);

    const other = row(2) as never;
    anchors.set(row(2).anchor_hash, [
      {
        anchor_type: 'gov_action',
        url: row(2).anchor_url,
        hash: row(2).anchor_hash,
        json_metadata: null,
        error: { message: 'Connection failure' },
      },
    ]);
    await expect(actions.anchor(other)).resolves.toEqual({
      state: 'unreachable',
      document: null,
    });
    anchors.set(row(3).anchor_hash, [
      {
        anchor_type: 'gov_action',
        url: row(3).anchor_url,
        hash: row(3).anchor_hash,
        json_metadata: null,
        error: { message: 'Hash mismatch when fetching metadata' },
      },
    ]);
    await expect(actions.anchor(row(3) as never)).resolves.toEqual({
      state: 'mismatch',
      document: null,
    });
    await expect(actions.anchor(row(4) as never)).resolves.toEqual({
      state: null,
      document: null,
    });
    expect([...cache.store.keys()]).toHaveLength(2);
  });

  it('reads withdrawals once, as exact lovelace with the script flag', async () => {
    const { actions, chain } = setup();
    const action = row(1, { governance_type: 'treasury_withdrawals' }) as never;
    const expected = [
      {
        address: SCRIPT_ADDRESS,
        amountLovelace: '9007199254740993',
        isScript: true,
      },
      {
        address: KEY_ADDRESS,
        amountLovelace: '20',
        isScript: false,
      },
    ];
    await expect(actions.withdrawals(action)).resolves.toEqual(expected);
    await expect(actions.withdrawals(action)).resolves.toEqual(expected);
    expect(chain.getProposalWithdrawals).toHaveBeenCalledTimes(1);
    await expect(actions.withdrawals(row(2) as never)).resolves.toEqual([]);
  });

  it('never asks the gateway for an anchor during a search', async () => {
    const { actions, anchors, read } = setup();
    const hash = row(1).anchor_hash;
    anchors.set(hash, [
      {
        url: row(1).anchor_url,
        json_metadata: { body: { title: 'Title' } },
        error: null,
      },
    ]);
    await expect(actions.knownAnchor(row(1) as never)).resolves.toEqual({
      state: null,
      document: null,
    });
    expect(read).not.toHaveBeenCalled();
    await actions.anchor(row(1));
    await expect(actions.knownAnchor(row(1) as never)).resolves.toEqual({
      state: 'match',
      document: { body: { title: 'Title' } },
    });
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('does not fall back to the catalogue on a failed or incomplete batch', async () => {
    const { actions, read } = setup();
    const ref = `${TX(1)}#0`;
    read.mockRejectedValueOnce(
      new GatewayGovernanceUnavailable('proposals', 503),
    );
    read.mockResolvedValueOnce(envelope([row(1)], 'next'));
    read.mockResolvedValueOnce(envelope([row(2)]));
    await expect(actions.find(ref)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    await expect(actions.find(ref)).rejects.toThrow('incomplete batch');
    await expect(actions.find(ref)).rejects.toThrow('unexpected batch action');
    expect(read.mock.calls).toEqual(
      Array.from({ length: 3 }, () => ['proposals', { ids: ref }]),
    );
  });

  it('fails a list read whose cursor repeats instead of looping', async () => {
    const { actions, read } = setup();
    read.mockImplementation(() => Promise.resolve(envelope([row(1)], 'same')));
    await expect(actions.snapshot()).rejects.toThrow('repeated list cursor');
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('keeps withdrawals in memory and rejects a malformed withdrawal row', async () => {
    const { actions, cache, chain } = setup();
    const action = row(1, { governance_type: 'treasury_withdrawals' }) as never;
    await actions.withdrawals(action);
    await actions.withdrawals(action);
    expect(cache.get).toHaveBeenCalledTimes(1);
    expect(chain.getProposalWithdrawals).toHaveBeenCalledWith(TX(1), 0, 1, 100);
    chain.getProposalWithdrawals.mockResolvedValueOnce([
      { stake_address: KEY_ADDRESS, amount: 1.5 },
    ] as never);
    await expect(
      actions.withdrawals(
        row(2, { governance_type: 'treasury_withdrawals' }) as never,
      ),
    ).rejects.toThrow('invalid withdrawal row');
  });

  it('leaves epoch dates unknown when the tip cannot be read', async () => {
    const { actions, read } = setup();
    read.mockRejectedValue(new GatewayGovernanceUnavailable('tip', 503));
    await expect(actions.epochBounds([1201])).resolves.toEqual(new Map());
  });

  it('computes epoch boundaries from the tip', async () => {
    const { actions } = setup();
    const bounds = await actions.epochBounds([1201, 1199]);
    expect(bounds.get(1201)).toEqual({
      start: '2026-02-06T00:00:00.000Z',
      end: '2026-02-07T00:00:00.000Z',
    });
    expect(bounds.get(1199)).toEqual({
      start: '2026-02-04T00:00:00.000Z',
      end: '2026-02-05T00:00:00.000Z',
    });
  });
});
