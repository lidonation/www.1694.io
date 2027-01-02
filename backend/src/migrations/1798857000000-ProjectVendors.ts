import type { MigrationInterface, QueryRunner } from 'typeorm';
import { seedEntityCatalogueWith } from '../entity-registry/entity-registry.seed';

// Pinned records of one search. A later search needs new dated files and a migration.
async function catalogues() {
  const files = await Promise.all([
    import('../entity-registry/data/project-vendors-2027-01-02.json', {
      with: { type: 'json' },
    }),
    import('../entity-registry/data/entity-work-awards-2027-01-02.json', {
      with: { type: 'json' },
    }),
  ]);
  return files.map((file) => file.default);
}

/** #940: who received the money of each tracked project, and the work it paid for. */
export class ProjectVendors1798857000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    for (const catalogue of await catalogues())
      await seedEntityCatalogueWith(q.manager, catalogue);
    const { default: vendors } = await import(
      '../treasury-matches/data/project-vendors-2027-01-02.json',
      { with: { type: 'json' } }
    );
    // A vendor that a reviewer decided stays. One that came with its match gets its own evidence.
    await q.query(
      `UPDATE treasury_action_matches t SET vendor_entity_id=v."vendorEntityId",vendor_evidence=v.evidence,
        vendor_reviewer=v.reviewer,vendor_reviewed_on=v."reviewedOn"
      FROM jsonb_to_recordset($1::jsonb) v("instanceId" text,"projectId" text,"vendorEntityId" text,
        evidence text,reviewer text,"reviewedOn" date)
      WHERE t.network='mainnet' AND t.reviewer IS NOT NULL AND t.instance_id=v."instanceId"
        AND t.project_id IS NOT DISTINCT FROM v."projectId"
        AND (t.vendor_reviewer IS NULL OR (t.vendor_entity_id=v."vendorEntityId" AND t.vendor_evidence=t.evidence))`,
      [JSON.stringify(vendors)],
    );
  }

  /** The records stay, as after every catalogue. Forgetting the imports lets `up` add what is missing. */
  async down(q: QueryRunner): Promise<void> {
    const versions = (await catalogues()).map(({ version }) => version);
    await q.query('DELETE FROM entity_imports WHERE version=ANY($1::text[])', [
      versions,
    ]);
  }
}
