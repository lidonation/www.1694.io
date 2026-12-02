import type { DataSource, EntityManager, QueryRunner } from 'typeorm';
import { catalogueSchema, cycleSchema } from './funding-groups.schema';
import type { FundingCatalogue } from './funding-groups.schema';

// Fixed (namespace, key) pair: one lock shared by every editorial import of the catalogue.
export const FUNDING_CATALOGUE_LOCK_SQL =
  'SELECT pg_advisory_xact_lock(1694, 369)';

export function validateCatalogue(input: unknown): FundingCatalogue {
  const cycles = (input as { cycles?: unknown[] })?.cycles;
  if (Array.isArray(cycles))
    for (const raw of cycles) {
      const result = cycleSchema.safeParse(raw);
      if (!result.success) {
        const c = raw as { groupSlug?: string; slug?: string };
        throw new Error(
          `Cycle ${c?.groupSlug}/${c?.slug}: ${result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
        );
      }
    }
  return catalogueSchema.parse(input);
}

/** Caller owns the transaction (DataSource.transaction via seedFundingCatalogue). */
export async function writeFundingCatalogue(
  db: Pick<QueryRunner | EntityManager, 'query'>,
  data: FundingCatalogue,
) {
  for (const group of data.groups) {
    const { slug, position, ...record } = group;
    await db.query(
      `INSERT INTO funding_groups(slug, position, record) VALUES ($1,$2,$3::jsonb) ON CONFLICT(slug) DO UPDATE SET position=EXCLUDED.position,record=EXCLUDED.record`,
      [slug, position, JSON.stringify(record)],
    );
  }
  for (const cycle of data.cycles) {
    const {
      groupSlug,
      slug,
      position,
      startDate,
      endDate,
      actions,
      ...record
    } = cycle;
    await db.query(
      `INSERT INTO funding_cycles(group_slug,slug,position,start_date,end_date,record) VALUES ($1,$2,$3,$4,$5,$6::jsonb) ON CONFLICT(group_slug,slug) DO UPDATE SET position=EXCLUDED.position,start_date=EXCLUDED.start_date,end_date=EXCLUDED.end_date,record=EXCLUDED.record`,
      [groupSlug, slug, position, startDate, endDate, JSON.stringify(record)],
    );
    await db.query(
      'DELETE FROM funding_cycle_actions WHERE group_slug=$1 AND cycle_slug=$2',
      [groupSlug, slug],
    );
    await db.query(
      `INSERT INTO funding_cycle_actions(group_slug,cycle_slug,action_id,mark,source,read_at)
       SELECT $1,$2,a.id,a.mark,a.source,a."readAt"
       FROM jsonb_to_recordset($3::jsonb) AS a(id text,mark text,source text,"readAt" date)`,
      [groupSlug, slug, JSON.stringify(actions)],
    );
  }
}

export async function seedFundingCatalogue(db: DataSource, input: unknown) {
  const data = validateCatalogue(input);
  await db.transaction(async (manager) => {
    // Serialise concurrent editorial imports, including separate application instances.
    await manager.query(FUNDING_CATALOGUE_LOCK_SQL);
    await writeFundingCatalogue(manager, data);
  });
}
