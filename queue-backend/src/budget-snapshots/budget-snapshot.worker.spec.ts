import { describe, it, expect, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { BudgetSnapshotWorker } from './budget-snapshot.worker';

describe('snapshot finalization worker', () => {
  it('only publishes frozen close captures; never fetches live data', async () => {
    const query = vi.fn(() => Promise.resolve([{ published: 2 }]));
    expect(
      await new BudgetSnapshotWorker({
        query,
      } as unknown as DataSource).process(),
    ).toEqual({ published: 2 });
    expect(query).toHaveBeenCalledExactlyOnceWith(
      'SELECT finalize_budget_cycle_snapshots(50) AS published',
    );
  });
  it('propagates SQL failures for queue retry instead of claiming completion', async () => {
    const db = {
      query: vi.fn(() => Promise.reject(new Error('transaction rollback'))),
    };
    await expect(
      new BudgetSnapshotWorker(db as unknown as DataSource).process(),
    ).rejects.toThrow('rollback');
  });
});
