import { describe, expect, it, vi } from 'vitest';
import { ChainHistoryStore, STORED_HISTORY_SQL } from './chain-history-store';
const current = {
  kind: 'always_abstain',
  drep_id: null,
  source: 'blockfrost',
} as const;
const certificate = {
  tx_hash: 'a'.repeat(64),
  cert_index: 0,
  tx_index: 0,
  slot: '10',
  epoch: 0,
  timestamp: '2026-01-01T00:00:00.000Z',
  event_type: 'delegation',
  drep_id: 'drep_always_abstain',
  chain_id: null,
};
function fixture() {
  let stored: unknown[] = [];
  const query = vi.fn().mockImplementation((sql: string, args: unknown[]) => {
    if (sql === STORED_HISTORY_SQL) return Promise.resolve(stored);
    if (sql.includes('INSERT INTO voter_chain_history'))
      stored = [
        {
          current_key: args[4],
          certificate_count: args[5],
          through_slot: args[3],
          certificates: [],
        },
      ];
    if (sql.includes('INSERT INTO voter_chain_certificate'))
      (stored[0] as { certificates: unknown }).certificates = JSON.parse(
        args[2] as string,
      );
    return Promise.resolve([]);
  });
  const db = {
    query,
    transaction: vi.fn(
      (fn: (manager: { query: typeof query }) => Promise<void>) =>
        fn({ query }),
    ),
  };
  const source = {
    network: vi.fn().mockReturnValue('preview'),
    read: vi.fn().mockResolvedValue({
      network: 'preview',
      block_hash: 'b'.repeat(64),
      slot: '20',
      certificates: [certificate],
    }),
  };
  return {
    source,
    db,
    query,
    store: new ChainHistoryStore(db as never, source as never),
  };
}
describe('lazy history storage', () => {
  it('reuses a complete stored marker; changing current target forces another source read', async () => {
    const { store, source } = fixture();
    expect(await store.load('address', current)).toEqual([certificate]);
    expect(await store.load('address', current)).toEqual([certificate]);
    expect(source.read).toHaveBeenCalledOnce();
    source.read.mockResolvedValue({
      network: 'preview',
      block_hash: 'c'.repeat(64),
      slot: '21',
      certificates: [],
    });
    expect(
      await store.load('address', {
        kind: 'none',
        drep_id: null,
        source: 'blockfrost',
      }),
    ).toEqual([]);
    expect(source.read).toHaveBeenCalledTimes(2);
  });
  it('coalesces concurrent same-address reads and atomically replaces certificates and receipt', async () => {
    const { store, source, db, query } = fixture();
    await Promise.all(
      Array.from({ length: 6 }, () => store.load('address', current)),
    );
    expect(source.read).toHaveBeenCalledOnce();
    expect(db.transaction).toHaveBeenCalledOnce();
    expect(
      query.mock.calls.some(([sql]) =>
        (sql as string).includes('pg_advisory_xact_lock'),
      ),
    ).toBe(true);
  });
  it('does not save a partial failure or a snapshot inconsistent with current delegation', async () => {
    const { store, source, db } = fixture();
    source.read.mockRejectedValueOnce(new Error('offline'));
    expect(await store.load('address', current)).toBeNull();
    expect(db.transaction).not.toHaveBeenCalled();
    expect(
      await store.load('address', {
        kind: 'none',
        drep_id: null,
        source: 'blockfrost',
      }),
    ).toBeNull();
    expect(db.transaction).not.toHaveBeenCalled();
  });
  it('does not claim complete coverage from unavailable or local-only current observations', async () => {
    const { store, source } = fixture();
    expect(
      await store.load('address', { ...current, source: 'unavailable' }),
    ).toBeNull();
    source.network.mockReturnValue(null);
    expect(await store.load('address', current)).toBeNull();
    expect(source.read).not.toHaveBeenCalled();
  });
  it('re-reads expired receipts to discover same-target certificates and rollbacks', async () => {
    const { store, source, query } = fixture();
    await store.load('address', current);
    query.mockResolvedValueOnce([]);
    await store.load('address', current);
    expect(source.read).toHaveBeenCalledTimes(2);
    expect(STORED_HISTORY_SQL).toContain("interval '60 seconds'");
  });
  it('bounds concurrent distinct-address work rather than growing a pending queue', async () => {
    const { store, source } = fixture();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    source.read.mockImplementation(async () => {
      await gate;
      return {
        network: 'preview',
        block_hash: 'b'.repeat(64),
        slot: '20',
        certificates: [certificate],
      };
    });
    const pending = Array.from({ length: 32 }, (_, i) =>
      store.load(`address${i}`, current),
    );
    expect(await store.load('excess', current)).toBeNull();
    expect(source.read).toHaveBeenCalledTimes(32);
    release();
    await Promise.all(pending);
  });
});
