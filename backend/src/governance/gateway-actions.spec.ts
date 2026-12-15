import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { blake2bHex } from 'blakejs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import {
  Credential,
  Ed25519KeyHash,
  RewardAddress,
  ScriptHash,
} from '@emurgo/cardano-serialization-lib-nodejs';
import {
  ACTION_LIST_TTL_SECONDS,
  GatewayActions,
  RETURN_FILTER_RETRY_MS,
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

function memoryCache() {
  const store = new Map<string, unknown>();
  const get = vi.fn((key: string) => Promise.resolve(store.get(key) ?? null));
  const set = vi.fn((key: string, value: unknown, _ttl?: number) => {
    store.set(key, value);
    return Promise.resolve();
  });
  const cache: ChainCache = {
    get: get as ChainCache['get'],
    set,
  };
  return Object.assign(cache, { store, spies: { get, set } });
}

function setup(pages: Record<string, unknown[][]> = {}) {
  const read = vi.fn(
    (route: string, query: Record<string, string> = {}): Promise<unknown> => {
      if (route === 'tip') return Promise.resolve(tip);
      if (route === 'proposals') {
        const key = query.status ?? query.type ?? 'all';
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
  const fetchMetadata =
    vi.fn<(url: string, timeoutMs?: number) => Promise<Buffer>>();
  return {
    actions: new GatewayActions(chain as never, cache, {
      fetch: fetchMetadata,
    } as never),
    fetchMetadata,
    chain,
    read,
    cache,
    anchors,
  };
}

/** A numbered `proposals` page as the gateway answers it. */
function numberedPage(
  data: unknown[],
  total: number,
  { page, limit }: { page: number; limit: number },
) {
  const answer: Partial<ReturnType<typeof envelope>> = envelope(data);
  delete answer.next_cursor;
  return {
    ...answer,
    pagination: { page, limit, total, total_pages: Math.ceil(total / limit) },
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
  const numbered = (data: unknown[], total = 10) =>
    numberedPage(data, total, { page: 5, limit: 2 });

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

  it('walks every page of the action list once and shares it only through the cache, with an expiry', async () => {
    const { actions, read, cache } = setup({
      all: [[row(1), row(2)], [row(3)]],
    });
    const expected = {
      actions: [row(1), row(2), row(3)],
      updatedAt: '2026-02-07T00:00:00.000Z',
      epoch: 1201,
    };
    const [first, second] = await Promise.all([
      actions.listActions(),
      actions.listActions(),
    ]);
    expect(first).toEqual(expected);
    expect(second).toEqual(expected);
    expect(read.mock.calls).toEqual([
      ['proposals', { limit: 100, order: 'asc' }],
      ['proposals', { limit: 100, order: 'asc', after: '1' }],
    ]);
    expect(cache.spies.set).toHaveBeenCalledExactlyOnceWith(
      'actions:all',
      expected,
      ACTION_LIST_TTL_SECONDS,
    );
    read.mockClear();
    await expect(actions.listActions()).resolves.toEqual(expected);
    expect(read).not.toHaveBeenCalled();
    // Once the shared entry has expired, nothing in the process answers.
    cache.store.clear();
    await actions.listActions();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('reads the gateway again when the cache cannot answer', async () => {
    const { actions, read, cache } = setup({ all: [[row(1)]] });
    vi.mocked(cache.spies.get).mockRejectedValue(new Error('redis down'));
    vi.mocked(cache.spies.set).mockRejectedValue(new Error('redis down'));
    await actions.listActions();
    await expect(actions.listActions()).resolves.toMatchObject({
      actions: [row(1)],
    });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('asks the gateway for one action type instead of filtering every action', async () => {
    const { actions, read, cache } = setup({
      new_constitution: [[row(4, { governance_type: 'new_constitution' })]],
    });
    const { actions: listed } = await actions.listActions({
      type: 'new_constitution',
    });
    expect(listed.map((a) => a.id)).toEqual(['gov_action4']);
    expect(read).toHaveBeenCalledExactlyOnceWith('proposals', {
      type: 'new_constitution',
      limit: 100,
      order: 'asc',
    });
    expect(cache.spies.set).toHaveBeenCalledWith(
      'actions:new_constitution',
      expect.anything(),
      ACTION_LIST_TTL_SECONDS,
    );
  });

  it('reports a list outage as unavailable without serving an older list', async () => {
    const { actions, read, cache } = setup({ all: [[row(1)]] });
    await actions.listActions();
    cache.store.clear();
    read.mockRejectedValueOnce(
      new GatewayGovernanceUnavailable('proposals', 503),
    );
    await expect(actions.listActions()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  describe('return-address counts', () => {
    const address = 'stake_test1uqret';
    const page = (data: unknown[], total: number) =>
      numberedPage(data, total, { page: 1, limit: 1 });

    it('reads the total of a one-row filtered page', async () => {
      const { actions, read } = setup();
      read.mockResolvedValueOnce(page([row(1)], 3));
      await expect(actions.returnAddressCount(address)).resolves.toBe(3);
      expect(read).toHaveBeenCalledExactlyOnceWith(
        'proposals',
        { return_address: address, page: 1, limit: 1 },
        expect.any(AbortSignal),
      );
      read.mockResolvedValueOnce(page([], 0));
      await expect(actions.returnAddressCount('stake_test1none')).resolves.toBe(
        0,
      );
    });

    it('shares each count through the chain cache for the action-list TTL', async () => {
      const { actions, read, cache } = setup();
      read.mockResolvedValueOnce(page([row(1)], 3));
      await expect(actions.returnAddressCount(address)).resolves.toBe(3);
      expect(cache.spies.set).toHaveBeenCalledExactlyOnceWith(
        `return-count:${address}`,
        { total: 3 },
        ACTION_LIST_TTL_SECONDS,
      );
      read.mockClear();
      await expect(actions.returnAddressCount(address)).resolves.toBe(3);
      expect(read).not.toHaveBeenCalled();
      // A zero count is an answer too, not a cache miss.
      read.mockResolvedValueOnce(page([], 0));
      await actions.returnAddressCount('stake_test1none');
      read.mockClear();
      await expect(actions.returnAddressCount('stake_test1none')).resolves.toBe(
        0,
      );
      expect(read).not.toHaveBeenCalled();
    });

    it('answers null, without asking again for a while, when the gateway rejects the filter', async () => {
      const { actions, read } = setup();
      const rejected = new GatewayGovernanceUnavailable(
        'proposals',
        400,
        'invalid_request',
      );
      read.mockRejectedValueOnce(rejected).mockRejectedValueOnce(rejected);
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      // Two addresses in one batch are both rejected; the window warns once.
      await expect(
        Promise.all([
          actions.returnAddressCount(address),
          actions.returnAddressCount('stake_test1other'),
        ]),
      ).resolves.toEqual([null, null]);
      await expect(actions.returnAddressCount(address)).resolves.toBeNull();
      expect(read).toHaveBeenCalledTimes(2);
      expect(warn).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining('return_address'),
      );
      warn.mockRestore();
      vi.setSystemTime(Date.now() + RETURN_FILTER_RETRY_MS);
      read.mockResolvedValueOnce(page([row(1)], 1));
      await expect(actions.returnAddressCount(address)).resolves.toBe(1);
    });

    it('fails a gateway outage or a row for another address instead of guessing', async () => {
      const { actions, read } = setup();
      read.mockRejectedValueOnce(
        new GatewayGovernanceUnavailable('proposals', 503),
      );
      await expect(actions.returnAddressCount(address)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      read.mockResolvedValueOnce(
        page([row(1, { return_address: 'stake_test1other' })], 7),
      );
      await expect(actions.returnAddressCount(address)).rejects.toThrow(
        'unexpected return-address page',
      );
    });
  });

  it('reads the indexed point from the tip without reading any action', async () => {
    const { actions, read } = setup();
    await expect(actions.point()).resolves.toEqual({
      updatedAt: '2026-02-07T00:00:00.000Z',
      epoch: 1201,
    });
    expect(read).toHaveBeenCalledExactlyOnceWith('tip');
    read.mockClear();
    read.mockRejectedValueOnce(new GatewayGovernanceUnavailable('tip', 503));
    vi.setSystemTime(Date.now() + 60_000);
    await expect(actions.point()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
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

  it('keeps no action list and does not read one on startup or for an empty batch', async () => {
    const { actions, read } = setup();
    expect(actions).not.toHaveProperty('onApplicationBootstrap');
    expect(actions).not.toHaveProperty('snapshot');
    expect(Object.keys(actions)).not.toContain('state');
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
    await expect(actions.findWithPoint('not-an-action')).resolves.toBeNull();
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

  it('walks only voting-open pages when asked for open actions, and never from a cache', async () => {
    const { actions, read, cache } = setup({
      voting_open: [[row(1)], [row(2)]],
    });
    await expect(actions.openActions()).resolves.toEqual([row(1), row(2)]);
    expect(read.mock.calls).toEqual([
      ['proposals', { status: 'voting_open', limit: 100, order: 'asc' }],
      [
        'proposals',
        { status: 'voting_open', limit: 100, order: 'asc', after: '1' },
      ],
    ]);
    await actions.openActions();
    expect(read).toHaveBeenCalledTimes(4);
    expect(cache.spies.set).not.toHaveBeenCalled();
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

  it.each([null, { message: 'IPFS unavailable for db-sync' }])(
    'recovers hash-verified IPFS metadata when db-sync has no document (%j)',
    async (error) => {
      const { actions, anchors, fetchMetadata } = setup();
      const document = { body: { title: 'The on-chain title' } };
      const bytes = Buffer.from(JSON.stringify(document));
      const hash = blake2bHex(bytes, undefined, 32);
      const url =
        'ipfs://bafkreifc5ct5fpeu4ygx6k4cqzbyzny7xfmuljywgn7jge3zkf2tidacym';
      const action = row(1, { anchor_hash: hash, anchor_url: url });
      if (error)
        anchors.set(hash, [
          { url, hash, anchor_type: 'gov_action', json_metadata: null, error },
        ]);
      fetchMetadata.mockResolvedValue(bytes);
      const expected = { state: 'match', document };
      await expect(
        Promise.all([actions.anchor(action), actions.anchor(action)]),
      ).resolves.toEqual([expected, expected]);
      await expect(actions.anchor(action)).resolves.toEqual(expected);
      expect(fetchMetadata).toHaveBeenCalledExactlyOnceWith(url, 1500);
      await expect(actions.anchorOrThrow(action)).resolves.toEqual({
        state: error ? 'unreachable' : null,
        document: null,
      });
    },
  );

  it('never displays IPFS metadata that fails the on-chain hash check', async () => {
    const { actions, anchors, fetchMetadata } = setup();
    const action = row(1, {
      anchor_url:
        'ipfs://bafkreifc5ct5fpeu4ygx6k4cqzbyzny7xfmuljywgn7jge3zkf2tidacym',
    });
    fetchMetadata.mockResolvedValue(
      Buffer.from('{"body":{"title":"Wrong title"}}'),
    );
    await expect(actions.anchor(action)).resolves.toEqual({
      state: null,
      document: null,
    });
    await expect(actions.anchor(action)).resolves.toEqual({
      state: null,
      document: null,
    });
    expect(fetchMetadata).toHaveBeenCalledTimes(1);
    const other = row(2, { anchor_url: action.anchor_url });
    anchors.set(other.anchor_hash, [
      {
        url: other.anchor_url,
        hash: other.anchor_hash,
        anchor_type: 'gov_action',
        json_metadata: null,
        error: { message: 'Hash mismatch' },
      },
    ]);
    await expect(actions.anchor(other)).resolves.toEqual({
      state: 'mismatch',
      document: null,
    });
    expect(fetchMetadata).toHaveBeenCalledTimes(1);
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
    await expect(actions.findWithPoint(ref)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    await expect(actions.findWithPoint(ref)).rejects.toThrow(
      'incomplete batch',
    );
    await expect(actions.findWithPoint(ref)).rejects.toThrow(
      'unexpected batch action',
    );
    expect(read.mock.calls).toEqual(
      Array.from({ length: 3 }, () => ['proposals', { ids: ref }]),
    );
  });

  it('fails a list read whose cursor repeats instead of looping', async () => {
    const { actions, read } = setup();
    read.mockImplementation(() => Promise.resolve(envelope([row(1)], 'same')));
    await expect(actions.listActions()).rejects.toThrow('repeated list cursor');
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('keeps withdrawals in memory and rejects a malformed withdrawal row', async () => {
    const { actions, cache, chain } = setup();
    const action = row(1, { governance_type: 'treasury_withdrawals' }) as never;
    await actions.withdrawals(action);
    await actions.withdrawals(action);
    expect(cache.spies.get).toHaveBeenCalledTimes(1);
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
