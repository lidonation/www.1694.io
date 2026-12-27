import type { MigrationInterface, QueryRunner } from 'typeorm';
import { seedEntityCatalogueWith } from '../entity-registry/entity-registry.seed';
import {
  FUNDING_CATALOGUE_LOCK_SQL,
  writeFundingCatalogue,
} from '../funding-groups/funding-groups.seed';
import { grantRoundSeedSchema } from '../funding-groups/grant-rounds';
import {
  PRIME_GROUP_COPY,
  PRIME_GROUP_EVIDENCE,
  PRIME_GROUP_SOURCE,
} from '../funding-groups/prime-group-record';

// Pinned editorial seeds. Later updates need new dated files and a migration.
async function rounds() {
  const { default: seed } = await import(
    '../funding-groups/data/alphagrowth-prime-grants-2026-12-27.json',
    { with: { type: 'json' } }
  );
  return grantRoundSeedSchema.parse(seed);
}
async function grantees() {
  const { default: catalogue } = await import(
    '../entity-registry/data/prime-grantees-2026-12-27.json',
    { with: { type: 'json' } }
  );
  return catalogue;
}

async function replaceGroupRecord(q: QueryRunner, slug: string, undo = false) {
  for (const [path, before, after] of PRIME_GROUP_COPY)
    await q.query(
      `UPDATE funding_groups SET record=jsonb_set(record,$2::text[],to_jsonb($4::text))
       WHERE slug=$1 AND record#>>$2::text[]=$3`,
      [slug, path, undo ? after : before, undo ? before : after],
    );
  const [before, after] = PRIME_GROUP_EVIDENCE;
  await q.query(
    `UPDATE funding_groups SET record=jsonb_set(record,'{evidence}',(
       SELECT jsonb_agg(CASE WHEN e=$2::jsonb THEN $3::jsonb ELSE e END ORDER BY n)
       FROM jsonb_array_elements(record->'evidence') WITH ORDINALITY AS t(e,n)))
     WHERE slug=$1 AND record->'evidence' @> jsonb_build_array($2::jsonb)`,
    [
      slug,
      JSON.stringify(undo ? after : before),
      JSON.stringify(undo ? before : after),
    ],
  );
  // Removing first keeps a repeated run from listing the source twice.
  await q.query(
    `UPDATE funding_groups SET record=jsonb_set(record,'{sources}',(
       SELECT COALESCE(jsonb_agg(s ORDER BY n),'[]'::jsonb)
       FROM jsonb_array_elements(record->'sources') WITH ORDINALITY AS t(s,n)
       WHERE s->>'key'<>$2) || $3::jsonb)
     WHERE slug=$1`,
    [
      slug,
      PRIME_GROUP_SOURCE.key,
      JSON.stringify(undo ? [] : [PRIME_GROUP_SOURCE]),
    ],
  );
}

export class AlphaGrowthPrimeGrants1798376400000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    const seed = await rounds();
    await q.query(FUNDING_CATALOGUE_LOCK_SQL);
    const [group] = (await q.query(
      'SELECT 1 FROM funding_groups WHERE slug=$1',
      [seed.group],
    )) as unknown[];
    if (!group) throw new Error(`Funding group ${seed.group} is missing`);
    await writeFundingCatalogue(q, { groups: [], cycles: seed.cycles });
    await replaceGroupRecord(q, seed.group);
    await seedEntityCatalogueWith(q.manager, await grantees());
  }

  /** Keeps the grantee entities, but removes their ties: a tie to a deleted grant fails its profile. */
  async down(q: QueryRunner): Promise<void> {
    const seed = await rounds();
    const { version } = await grantees();
    await q.query(FUNDING_CATALOGUE_LOCK_SQL);
    await q.query(
      'DELETE FROM entity_proposals WHERE proposal_source=$1 AND proposal_id = ANY($2::text[])',
      [
        seed.group,
        seed.cycles.flatMap((c) => c.proposalList.rows.map((r) => r.id)),
      ],
    );
    await q.query('DELETE FROM entity_imports WHERE version=$1', [version]);
    await replaceGroupRecord(q, seed.group, true);
    await q.query(
      'DELETE FROM funding_cycles WHERE group_slug=$1 AND slug = ANY($2::text[])',
      [seed.group, seed.cycles.map((c) => c.slug)],
    );
  }
}
