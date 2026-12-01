import { describe, expect, it, vi } from 'vitest';
import { ImpactAggregateStore } from './impact-aggregate-store';
import type { ImpactSnapshot } from './impact-aggregates';
const current = {
  kind: 'none' as const,
  drep_id: null,
  source: 'blockfrost' as const,
};
const empty: ImpactSnapshot = {
  network: 'preview',
  block_hash: '1'.repeat(64),
  slot: '1000',
  epoch: 10,
  certificates: [],
  actions: [],
  votes: [],
};
function fixture() {
  const query = vi.fn().mockResolvedValue([]);
  const source = {
    impactNetwork: vi.fn().mockReturnValue('preview'),
    readImpact: vi.fn().mockResolvedValue(empty),
  };
  const db = {
    query,
    transaction: vi.fn(
      async (fn: (manager: { query: typeof query }) => Promise<void>) =>
        fn({ query }),
    ),
  };
  return {
    source,
    db,
    store: new ImpactAggregateStore(db as never, source as never),
  };
}
describe('Impact receipt reuse and concurrency', () => {
  it('coalesces reads and refuses work above eight addresses instead of unbounded queuing', async () => {
    const { source, store } = fixture();
    let release: (s: ImpactSnapshot) => void = () => undefined;
    const read = new Promise<ImpactSnapshot>((resolve) => {
      release = resolve;
    });
    source.readImpact.mockReturnValue(read);
    const requests = Array.from({ length: 8 }, (_, i) =>
      store.load(`stake${i}`, current),
    );
    const same = store.load('stake0', current, 'drepFilter');
    await vi.waitFor(() => expect(source.readImpact).toHaveBeenCalledTimes(8));
    expect((await store.load('excess', current)).byType).toBeNull();
    release(empty);
    await Promise.all([...requests, same]);
    expect(source.readImpact).toHaveBeenCalledTimes(8);
    expect((await store.load('next', current)).byType).toHaveLength(7);
  });
  it('does not use a disabled source or unavailable current target even if a receipt exists', async () => {
    const { store, source, db } = fixture();
    source.impactNetwork.mockReturnValue(null);
    expect((await store.load('stake', current)).byType).toBeNull();
    source.impactNetwork.mockReturnValue('preview');
    expect(
      (await store.load('stake', { ...current, source: 'unavailable' })).byType,
    ).toBeNull();
    expect(db.query).not.toHaveBeenCalled();
    expect(source.readImpact).not.toHaveBeenCalled();
  });
  it('refreshes wrong-count receipts and never serves a stale receipt after refresh failure', async () => {
    const { store, source, db } = fixture();
    const snapshot = { ...empty };
    db.query.mockResolvedValueOnce([
      { snapshot, votes: [], vote_count: 1, current_key: null },
    ]);
    expect((await store.load('stake', current)).byType).toHaveLength(7);
    expect(source.readImpact).toHaveBeenCalledOnce();
    source.readImpact.mockRejectedValue(new Error('offline'));
    db.query.mockResolvedValueOnce([]);
    expect((await store.load('stake', current)).byType).toBeNull();
  });
});
