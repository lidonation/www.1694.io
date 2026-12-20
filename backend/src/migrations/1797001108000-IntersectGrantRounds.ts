import type { MigrationInterface, QueryRunner } from 'typeorm';
import {
  FUNDING_CATALOGUE_LOCK_SQL,
  writeFundingCatalogue,
} from '../funding-groups/funding-groups.seed';
import { grantRoundSeedSchema } from '../funding-groups/grant-rounds';

// Pinned editorial seed (#789). Later updates need a new dated file and migration.
async function rounds() {
  const { default: seed } = await import(
    '../funding-groups/data/intersect-grant-rounds-2026-12-20.json',
    { with: { type: 'json' } }
  );
  return grantRoundSeedSchema.parse(seed);
}

export class IntersectGrantRounds1797001108000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    const seed = await rounds();
    await q.query(FUNDING_CATALOGUE_LOCK_SQL);
    const [group] = (await q.query(
      'SELECT 1 FROM funding_groups WHERE slug=$1',
      [seed.group],
    )) as unknown[];
    if (!group) throw new Error(`Funding group ${seed.group} is missing`);
    await writeFundingCatalogue(q, { groups: [], cycles: seed.cycles });
  }

  async down(q: QueryRunner): Promise<void> {
    const seed = await rounds();
    await q.query(FUNDING_CATALOGUE_LOCK_SQL);
    await q.query(
      'DELETE FROM funding_cycles WHERE group_slug=$1 AND slug = ANY($2::text[])',
      [seed.group, seed.cycles.map((c) => c.slug)],
    );
  }
}
