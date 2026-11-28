import { afterEach, describe, expect, it, vi } from 'vitest';
import { DataSource } from 'typeorm';
import { getDRepFreshness } from './drep-freshness';

const setup = (
  rows: unknown[] = [{ updated_at: '2026-11-27T10:00:00Z', epoch: 600 }],
) => {
  const query = vi.fn().mockResolvedValue(rows);
  return { query, db: { query } as unknown as DataSource };
};

afterEach(() => vi.useRealTimers());
describe('public DRep dataset provenance', () => {
  it.each([
    ['2026-11-27T10:00:00Z', 600],
    ['2026-11-20T10:00:00Z', 598],
    [null, null],
  ])(
    'returns raw fresh, stale or unknown values (%s)',
    async (updated_at, epoch) => {
      const { db } = setup([{ updated_at, epoch }]);
      expect(await getDRepFreshness(db)).toEqual({
        updatedAt: updated_at ? new Date(updated_at).toISOString() : null,
        epoch,
      });
    },
  );
  it.each([undefined, null, '', false, 'bad', -1])(
    'keeps malformed provenance unknown (%s)',
    async (value) => {
      const { db } = setup([{ updated_at: value, epoch: value }]);
      expect(await getDRepFreshness(db)).toEqual({
        updatedAt: null,
        epoch: null,
      });
    },
  );
  it('coalesces loads, caches for 60 seconds, and never timestamps requests', async () => {
    vi.useFakeTimers();
    const { db, query } = setup();
    const first = await Promise.all([
      getDRepFreshness(db),
      getDRepFreshness(db),
    ]);
    expect(first[0]).toEqual(first[1]);
    expect(query).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(59_999);
    expect(await getDRepFreshness(db)).toEqual(first[0]);
    expect(query).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(await getDRepFreshness(db)).toEqual(first[0]);
    expect(query).toHaveBeenCalledTimes(2);
  });
  it('retries rejected loads and isolates databases', async () => {
    const a = setup();
    a.query.mockRejectedValueOnce(new Error('database unavailable'));
    await expect(getDRepFreshness(a.db)).rejects.toThrow(
      'database unavailable',
    );
    expect((await getDRepFreshness(a.db)).epoch).toBe(600);
    expect(a.query).toHaveBeenCalledTimes(2);
    const b = setup([]);
    expect(await getDRepFreshness(b.db)).toEqual({
      updatedAt: null,
      epoch: null,
    });
  });
});
