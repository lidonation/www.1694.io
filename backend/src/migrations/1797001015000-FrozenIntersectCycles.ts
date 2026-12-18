import type { MigrationInterface, QueryRunner } from 'typeorm';
import { loadFrozenCycle } from '../funding-groups/frozen-cycle-seed';

// v1 artifact and fingerprint semantics are pinned by frozen-cycle-seed.sql.spec.ts.
// The ~10 MB artifacts load only when the migration runs, not on every app boot that
// registers migrations.
export class FrozenIntersectCycles1797001015000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    const json = { with: { type: 'json' } } as const;
    const seeds = [
      await import(
        '../funding-groups/data/upstream-intersect-2025-cardano-budget-2025-05-08.json',
        json
      ),
      await import(
        '../funding-groups/data/upstream-intersect-cardano-budget-2026-2026-06-19.json',
        json
      ),
    ];
    for (const seed of seeds) {
      await loadFrozenCycle(q.manager, seed.default);
    }
  }

  down(): Promise<void> {
    // Roll back the migration marker, not certified evidence. Re-applying is a no-op;
    // removing frozen data requires a separately reviewed database restore.
    return Promise.resolve();
  }
}
