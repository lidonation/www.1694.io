import type { DataSource, EntityManager, QueryRunner } from 'typeorm';
import { catalogueSchema, cycleSchema } from './funding-groups.schema';
import type { FundingCatalogue } from './funding-groups.schema';
import type { DrepPollPowers } from './drep-poll-powers';
import { recordBudgetCycleClose } from '../actions-proposals/budget-snapshot.store';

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
      upstream,
      ...record
    } = cycle;
    const key = [groupSlug, slug];
    await db.query(
      'SELECT 1 FROM funding_cycles WHERE group_slug=$1 AND slug=$2 FOR UPDATE',
      key,
    );
    const [source] = (await db.query(
      `SELECT module_vote_slug, ballot_id, frozen_at IS NOT NULL AS frozen
       FROM budget_upstream_source WHERE group_slug=$1 AND cycle_slug=$2 FOR UPDATE`,
      key,
    )) as {
      module_vote_slug: string | null;
      ballot_id: string | null;
      frozen: boolean;
    }[];
    if (
      source &&
      upstream &&
      ((upstream.moduleVoteSlug &&
        upstream.moduleVoteSlug !== source.module_vote_slug &&
        (source.module_vote_slug || source.frozen)) ||
        (upstream.ballotId &&
          upstream.ballotId !== source.ballot_id &&
          (source.ballot_id || source.frozen)))
    )
      throw new Error(
        `Cycle ${groupSlug}/${slug}: conflicting upstream source; review before rebinding`,
      );

    await db.query(
      `INSERT INTO funding_cycles(group_slug,slug,position,start_date,end_date,record)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb) ON CONFLICT(group_slug,slug) DO UPDATE
       SET position=EXCLUDED.position,start_date=EXCLUDED.start_date,end_date=EXCLUDED.end_date,
       record=CASE WHEN $7::boolean THEN
         (EXCLUDED.record - 'state' - 'proposalList') ||
           (SELECT COALESCE(jsonb_object_agg(k,v),'{}'::jsonb) FROM jsonb_each(funding_cycles.record) AS kept(k,v)
             WHERE k IN ('state','proposalList'))
         WHEN NOT (EXCLUDED.record ? 'proposalList') AND funding_cycles.record ? 'proposalList'
           THEN EXCLUDED.record || jsonb_build_object('proposalList',funding_cycles.record->'proposalList')
         ELSE EXCLUDED.record END`,
      [
        ...key,
        position,
        startDate,
        endDate,
        JSON.stringify(record),
        source?.frozen ?? false,
      ],
    );
    if (upstream && !source?.frozen) {
      await db.query(
        `INSERT INTO budget_upstream_source(group_slug,cycle_slug,module_vote_slug,ballot_id) VALUES ($1,$2,$3,$4)
         ON CONFLICT (group_slug,cycle_slug) DO UPDATE SET
           module_vote_slug=COALESCE(budget_upstream_source.module_vote_slug,EXCLUDED.module_vote_slug),
           ballot_id=COALESCE(budget_upstream_source.ballot_id,EXCLUDED.ballot_id)
         WHERE (budget_upstream_source.module_vote_slug IS NULL AND EXCLUDED.module_vote_slug IS NOT NULL)
            OR (budget_upstream_source.ballot_id IS NULL AND EXCLUDED.ballot_id IS NOT NULL)`,
        [...key, upstream.moduleVoteSlug ?? null, upstream.ballotId ?? null],
      );
    }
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

type CycleKey = { groupSlug: string; slug: string };

/** `drep-poll` cycles this import moves from open/ongoing to closed without a capture yet. */
async function closingPollCycles(
  db: Pick<EntityManager | DataSource, 'query'>,
  data: FundingCatalogue,
): Promise<CycleKey[]> {
  const polls = new Set(
    data.groups
      .filter((g) => g.mechanism?.kind === 'drep-poll')
      .map((g) => g.slug),
  );
  const closing = data.cycles
    .filter((c) => c.state === 'closed' && polls.has(c.groupSlug))
    .map(({ groupSlug, slug }) => ({ groupSlug, slug }));
  if (!closing.length) return [];
  const opening: CycleKey[] = await db.query(
    `SELECT c.group_slug AS "groupSlug",c.slug FROM funding_cycles c
     JOIN jsonb_to_recordset($1::jsonb) AS k("groupSlug" text,slug text) ON k."groupSlug"=c.group_slug AND k.slug=c.slug
     WHERE c.record->>'state' IN ('open','ongoing') AND NOT EXISTS (
       SELECT 1 FROM budget_upstream_source s
       WHERE s.group_slug=c.group_slug AND s.cycle_slug=c.slug AND s.frozen_at IS NOT NULL
     )`,
    [JSON.stringify(closing)],
  );
  if (!opening.length) return [];
  const captured: CycleKey[] = await db.query(
    `SELECT group_slug AS "groupSlug",cycle_slug AS slug FROM budget_cycle_close
     WHERE (group_slug,cycle_slug) IN (SELECT * FROM jsonb_to_recordset($1::jsonb) AS k("groupSlug" text,slug text))`,
    [JSON.stringify(opening)],
  );
  return opening.filter(
    (c) =>
      !captured.some((x) => x.groupSlug === c.groupSlug && x.slug === c.slug),
  );
}

const sameCycles = (a: CycleKey[], b: CycleKey[]) =>
  a.length === b.length &&
  a.every((x) =>
    b.some((y) => y.groupSlug === x.groupSlug && y.slug === x.slug),
  );

function requirePowers(readPowers?: () => Promise<DrepPollPowers>) {
  if (!readPowers)
    throw new Error(
      'Closing a DRep poll needs the Cardano gateway to freeze DRep powers.',
    );
  return readPowers();
}

/**
 * Imports the catalogue. Closing a `drep-poll` cycle freezes its DRep powers
 * from the Cardano gateway in the same transaction; the powers are read before
 * the transaction opens, and a gateway failure refuses the whole import, so the
 * cycle stays open.
 */
export async function seedFundingCatalogue(
  db: DataSource,
  input: unknown,
  readPowers?: () => Promise<DrepPollPowers>,
) {
  const data = validateCatalogue(input);
  const closing = await closingPollCycles(db, data);
  const powers = closing.length ? await requirePowers(readPowers) : null;
  await db.transaction(async (manager) => {
    // Serialise concurrent editorial imports, including separate application instances.
    await manager.query(FUNDING_CATALOGUE_LOCK_SQL);
    // Use the same cycle-then-source lock order as the freeze transaction.
    await manager.query(
      `SELECT c.slug FROM funding_cycles c
       JOIN jsonb_to_recordset($1::jsonb) AS k("groupSlug" text, slug text)
         ON k."groupSlug"=c.group_slug AND k.slug=c.slug
       ORDER BY c.group_slug,c.slug FOR UPDATE OF c`,
      [
        JSON.stringify(
          data.cycles.map(({ groupSlug, slug }) => ({ groupSlug, slug })),
        ),
      ],
    );
    if (!sameCycles(await closingPollCycles(manager, data), closing))
      throw new Error(
        'The funding catalogue changed during import. Try again.',
      );
    await writeFundingCatalogue(manager, data);
    if (powers)
      for (const { groupSlug, slug } of closing)
        await recordBudgetCycleClose(manager, groupSlug, slug, powers);
  });
}
