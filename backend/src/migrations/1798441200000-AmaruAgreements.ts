import type { MigrationInterface, QueryRunner } from 'typeorm';
import { seedEntityCatalogueWith } from '../entity-registry/entity-registry.seed';
import {
  FUNDING_CATALOGUE_LOCK_SQL,
  writeFundingCatalogue,
} from '../funding-groups/funding-groups.seed';
import { agreementCycleSeedSchema } from '../funding-groups/agreement-cycles';

// Pinned editorial seeds. Later updates need new dated files and a migration.
async function agreements() {
  const { default: seed } = await import(
    '../funding-groups/data/amaru-agreements-2026-12-28.json',
    { with: { type: 'json' } }
  );
  return agreementCycleSeedSchema.parse(seed);
}
async function contributors() {
  const { default: catalogue } = await import(
    '../entity-registry/data/amaru-contributors-2026-12-28.json',
    { with: { type: 'json' } }
  );
  return catalogue;
}

export class AmaruAgreements1798441200000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    const seed = await agreements();
    await q.query(FUNDING_CATALOGUE_LOCK_SQL);
    const [group] = (await q.query(
      'SELECT 1 FROM funding_groups WHERE slug=$1',
      [seed.group],
    )) as unknown[];
    if (!group) throw new Error(`Funding group ${seed.group} is missing`);
    await writeFundingCatalogue(q, { groups: [], cycles: seed.cycles });
    await seedEntityCatalogueWith(q.manager, await contributors());
  }

  /** Keeps the contributor entities, but removes their ties: a tie to a deleted agreement fails its profile. */
  async down(q: QueryRunner): Promise<void> {
    const seed = await agreements();
    const { version } = await contributors();
    await q.query(FUNDING_CATALOGUE_LOCK_SQL);
    await q.query(
      'DELETE FROM entity_proposals WHERE proposal_source=$1 AND proposal_id = ANY($2::text[])',
      [
        seed.group,
        seed.cycles.flatMap((c) => c.proposalList.rows.map((r) => r.id)),
      ],
    );
    await q.query('DELETE FROM entity_imports WHERE version=$1', [version]);
    await q.query(
      'DELETE FROM funding_cycles WHERE group_slug=$1 AND slug = ANY($2::text[])',
      [seed.group, seed.cycles.map((c) => c.slug)],
    );
  }
}
