import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bech32 } from 'bech32';
import { GatewayGovernanceUnavailable } from 'src/blockfrost/gateway-governance';
import {
  DREP_VOTES_REFRESH_MS,
  DrepGatewayReads,
  MAX_HELD_DREPS,
  readDelegationCertificates,
} from './drep-gateway-reads';

const hash = (c: string) => c.repeat(64).slice(0, 64);
const credential = (c: string) => c.repeat(56).slice(0, 56);
const drep = (c: string) =>
  bech32.encode(
    'drep',
    bech32.toWords(Buffer.from(`22${credential(c)}`, 'hex')),
    128,
  );
const envelope = (data: unknown, next_cursor: string | null = null) => ({
  source: 'dbsync',
  epoch: 20,
  block_height: 2000,
  slot: 2000,
  updated_at: '2026-02-06T00:00:20Z',
  data,
  next_cursor,
});
const vote = (
  slot: number,
  choice = 'yes',
  action = 'a',
  voter = drep('b'),
) => ({
  tx_hash: hash(String(slot)),
  cert_index: 0,
  proposal_id: 'gov_action1x',
  proposal_tx_hash: hash(action),
  proposal_cert_index: 0,
  voter_role: 'drep',
  voter,
  voter_has_script: false,
  vote: choice,
  counted: true,
  epoch: Math.floor(slot / 100),
  slot,
  voted_at: new Date(Date.UTC(2026, 0, 1) + slot * 1000).toISOString(),
  anchor_url: null,
  anchor_hash: null,
  voting_power: '100',
  power_epoch: 20,
});

/** The votes route, newest first, paged by an opaque offset cursor. */
function votesRoute(rows: () => unknown[], size = 2) {
  return vi.fn((route: string, query: Record<string, string | number>) => {
    expect(route).toBe('votes');
    const desc = [...rows()].reverse();
    const start = query.after ? Number(query.after) : 0;
    const next = start + size < desc.length ? String(start + size) : null;
    return Promise.resolve(envelope(desc.slice(start, start + size), next));
  });
}
function memoryCache() {
  const store = new Map<string, unknown>();
  return {
    store,
    get: vi.fn((key: string) => Promise.resolve(store.get(key) ?? null)),
    set: vi.fn((key: string, value: unknown) => {
      store.set(key, structuredClone(value));
      return Promise.resolve();
    }),
  };
}

describe('delegation certificates from the gateway', () => {
  const delegation = (kind: string, to: string, tx: string, epoch: number) => ({
    kind,
    delegated_to: to,
    tx_hash: hash(tx),
    epoch,
    slot: epoch * 100,
    at: new Date(Date.UTC(2026, 0, epoch)).toISOString(),
  });

  it('keeps DRep certificates in chain order across pages and skips pool delegations', async () => {
    const pages: Record<string, unknown> = {
      '': envelope(
        [
          delegation('pool', 'pool1x', '1', 1),
          delegation('drep', drep('a'), '1', 1),
        ],
        'c1',
      ),
      c1: envelope([
        delegation('drep', 'drep_always_abstain', '2', 2),
        delegation('drep', drep('b'), '3', 3),
        delegation('drep', drep('c'), '3', 3),
      ]),
    };
    const read = vi.fn((route: string, query: Record<string, string>) => {
      expect(route).toBe('stake/stake_test1x/delegations');
      expect(query.limit).toBe(100);
      return Promise.resolve(pages[query.after ?? '']);
    });
    const certificates = await readDelegationCertificates(
      { readGatewayGovernance: read } as never,
      'stake_test1x',
    );
    expect(certificates).toEqual([
      {
        tx_hash: hash('1'),
        cert_index: 0,
        slot: '100',
        epoch: 1,
        timestamp: '2026-01-01T00:00:00.000Z',
        event_type: 'delegation',
        drep_id: drep('a'),
        chain_id: credential('a'),
      },
      expect.objectContaining({
        drep_id: 'drep_always_abstain',
        chain_id: null,
      }),
      expect.objectContaining({ tx_hash: hash('3'), cert_index: 0 }),
      expect.objectContaining({
        tx_hash: hash('3'),
        cert_index: 1,
        chain_id: credential('c'),
      }),
    ]);
  });

  it('turns a stake deregistration row into a period end without a target', async () => {
    const read = vi
      .fn()
      .mockResolvedValue(
        envelope([
          delegation('drep', drep('a'), '1', 1),
          { ...delegation('deregistration', null, '2', 2), delegated_to: null },
          delegation('registration', null, '3', 3),
        ]),
      );
    const certificates = await readDelegationCertificates(
      { readGatewayGovernance: read } as never,
      'stake_test1x',
    );
    expect(certificates.map((c) => [c.event_type, c.drep_id, c.epoch])).toEqual(
      [
        ['delegation', drep('a'), 1],
        ['deregistration', null, 2],
      ],
    );
  });

  it('reads an address the ledger has never seen as no certificates', async () => {
    const read = vi
      .fn()
      .mockRejectedValue(new GatewayGovernanceUnavailable('stake', 404));
    await expect(
      readDelegationCertificates(
        { readGatewayGovernance: read } as never,
        'stake_test1x',
      ),
    ).resolves.toEqual([]);
  });

  it('fails instead of reporting partial history when the gateway cannot answer', async () => {
    const read = vi
      .fn()
      .mockRejectedValue(new GatewayGovernanceUnavailable('stake', 503));
    await expect(
      readDelegationCertificates(
        { readGatewayGovernance: read } as never,
        'stake_test1x',
      ),
    ).rejects.toBeInstanceOf(GatewayGovernanceUnavailable);
  });
});

describe('DRep votes from the gateway', () => {
  beforeEach(() => vi.useFakeTimers({ now: Date.UTC(2026, 1, 1) }));
  afterEach(() => vi.useRealTimers());

  it('reads every page once, in chain order, and serves repeats from memory', async () => {
    const rows = [vote(100), vote(200, 'no'), vote(300, 'abstain', 'c')];
    const read = votesRoute(() => rows);
    const reads = new DrepGatewayReads(
      { readGatewayGovernance: read } as never,
      memoryCache() as never,
    );
    const votes = await reads.votes(drep('b'));
    expect(votes.map((v) => [v.slot, v.vote, v.action])).toEqual([
      ['100', 'yes', `${hash('a')}#0`],
      ['200', 'no', `${hash('a')}#0`],
      ['300', 'abstain', `${hash('c')}#0`],
    ]);
    expect(votes[0]).toMatchObject({
      drep_id: drep('b'),
      chain_id: credential('b'),
      tx_hash: hash('100'),
      index: 0,
      epoch: 1,
      timestamp: '2026-01-01T00:01:40.000Z',
    });
    expect(read).toHaveBeenCalledWith('votes', {
      voter_role: 'drep',
      voter: drep('b'),
      order: 'desc',
      limit: 100,
    });
    expect(read).toHaveBeenCalledTimes(2);
    await reads.votes(drep('b'));
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('after the refresh window reads only votes newer than the shared cache', async () => {
    const rows = [vote(100), vote(200), vote(300), vote(400)];
    const cache = memoryCache();
    await new DrepGatewayReads(
      { readGatewayGovernance: votesRoute(() => rows) } as never,
      cache as never,
    ).votes(drep('b'));
    rows.push(vote(500, 'no'));
    const read = votesRoute(() => rows);
    const reads = new DrepGatewayReads(
      { readGatewayGovernance: read } as never,
      cache as never,
    );
    vi.advanceTimersByTime(DREP_VOTES_REFRESH_MS);
    const votes = await reads.votes(drep('b'));
    expect(read).toHaveBeenCalledTimes(1);
    expect(votes.map((v) => v.slot)).toEqual([
      '100',
      '200',
      '300',
      '400',
      '500',
    ]);
  });

  it('drops a cached vote that a rollback removed from the newest page', async () => {
    const rows = [vote(100), vote(200), vote(300)];
    const cache = memoryCache();
    const first = new DrepGatewayReads(
      { readGatewayGovernance: votesRoute(() => rows, 100) } as never,
      cache as never,
    );
    await first.votes(drep('b'));
    rows.splice(2, 1, vote(310, 'no'));
    vi.advanceTimersByTime(DREP_VOTES_REFRESH_MS);
    const votes = await first.votes(drep('b'));
    expect(votes.map((v) => [v.slot, v.vote])).toEqual([
      ['100', 'yes'],
      ['200', 'yes'],
      ['310', 'no'],
    ]);
  });

  it('propagates a gateway failure and retries on the next request', async () => {
    const read = vi
      .fn()
      .mockRejectedValueOnce(new GatewayGovernanceUnavailable('votes', 503))
      .mockResolvedValue(envelope([vote(100)]));
    const reads = new DrepGatewayReads(
      { readGatewayGovernance: read } as never,
      memoryCache() as never,
    );
    await expect(reads.votes(drep('b'))).rejects.toBeInstanceOf(
      GatewayGovernanceUnavailable,
    );
    await expect(reads.votes(drep('b'))).resolves.toHaveLength(1);
  });

  it('keeps no shared-cache entry for a DRep ID with no votes', async () => {
    const cache = memoryCache();
    const reads = new DrepGatewayReads(
      { readGatewayGovernance: votesRoute(() => []) } as never,
      cache as never,
    );
    await expect(reads.votes(drep('e'))).resolves.toEqual([]);
    expect(cache.set).not.toHaveBeenCalled();
  });

  it('holds a bounded number of DReps in memory, dropping the oldest first', async () => {
    const read = vi.fn(() => Promise.resolve(envelope([])));
    const reads = new DrepGatewayReads(
      { readGatewayGovernance: read } as never,
      memoryCache() as never,
    );
    const ids = Array.from({ length: MAX_HELD_DREPS + 1 }, (_, i) =>
      bech32.encode(
        'drep',
        bech32.toWords(
          Buffer.from(`22${i.toString(16).padStart(56, '0')}`, 'hex'),
        ),
        128,
      ),
    );
    for (const id of ids) await reads.votes(id);
    expect(read).toHaveBeenCalledTimes(ids.length);
    await reads.votes(ids.at(-1));
    expect(read).toHaveBeenCalledTimes(ids.length);
    await reads.votes(ids[0]);
    expect(read).toHaveBeenCalledTimes(ids.length + 1);
  });

  it('rejects a malformed vote row rather than miscounting it', async () => {
    const read = vi
      .fn()
      .mockResolvedValue(envelope([{ ...vote(100), slot: null }]));
    const reads = new DrepGatewayReads(
      { readGatewayGovernance: read } as never,
      memoryCache() as never,
    );
    await expect(reads.votes(drep('b'))).rejects.toThrow();
  });
});

describe('DRep names from the gateway', () => {
  it('reads each given name once and leaves an unreadable one unknown', async () => {
    const getDRepMetadata = vi.fn((id: string) =>
      id === drep('a')
        ? Promise.resolve({ json_metadata: { body: { givenName: 'Alice' } } })
        : Promise.reject(new Error('offline')),
    );
    const reads = new DrepGatewayReads(
      { getDRepMetadata } as never,
      memoryCache() as never,
    );
    const names = await reads.names([drep('a'), drep('b'), drep('a')]);
    expect(names.get(drep('a'))).toBe('Alice');
    expect(names.get(drep('b'))).toBeNull();
    await reads.names([drep('a')]);
    expect(getDRepMetadata).toHaveBeenCalledTimes(2);
  });

  it('never asks about automatic options', async () => {
    const getDRepMetadata = vi.fn();
    const reads = new DrepGatewayReads(
      { getDRepMetadata } as never,
      memoryCache() as never,
    );
    expect(
      (await reads.names(['drep_always_abstain'])).get('drep_always_abstain'),
    ).toBeNull();
    expect(getDRepMetadata).not.toHaveBeenCalled();
  });
});

it('retains a JSON-LD given name without accepting a non-string value', async () => {
  const getDRepMetadata = vi.fn((id: string) =>
    Promise.resolve({
      json_metadata: {
        body: { givenName: { '@value': id === drep('a') ? ' Alice ' : 123 } },
      },
    }),
  );
  const reads = new DrepGatewayReads(
    { getDRepMetadata } as never,
    memoryCache() as never,
  );
  const names = await reads.names([drep('a'), drep('b')]);
  expect(names.get(drep('a'))).toBe('Alice');
  expect(names.get(drep('b'))).toBeNull();
});
