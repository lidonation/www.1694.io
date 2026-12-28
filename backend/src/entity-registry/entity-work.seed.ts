import type { EntityManager } from 'typeorm';
import { catalystProposalIdsFor } from './catalyst-groups';
import { CATALYST_AWARD, type EntityCatalogue } from './entity-registry.schema';
import {
  INSERT_WORK_ITEMS_SQL,
  INSERT_WORK_LEFT_OUT_SQL,
  INSERT_WORK_LINKS_SQL,
  UNHELD_WORK_LINKS_SQL,
  UNSHARED_WORK_SQL,
} from './entity-work.sql';

type AwardName = Partial<Record<'ref' | 'awardSource' | 'awardId', string>>;

/** Adds an entity's work and the awards behind it; returns how many records were added or raised. */
export async function insertWork(
  manager: EntityManager,
  entity: EntityCatalogue['entities'][number],
): Promise<number> {
  const work = entity.work ?? [];
  if (!work.length) return 0;
  // A reviewer locks the entity to remove an award, so what is read below stays true until commit.
  await manager.query('SELECT 1 FROM entities WHERE id=$1 FOR UPDATE', [
    entity.id,
  ]);
  const run = <T>(sql: string, rows: unknown[]) =>
    manager.query<T[]>(sql, [entity.id, JSON.stringify(rows)]);
  const links = work.flatMap(({ kind, ref, awards = [] }) =>
    awards.map((award) => ({ ...award, kind, ref })),
  );
  // Catalyst Explorer is read live, so an import can check only the reviewed list of proposals.
  const catalyst = new Set(catalystProposalIdsFor(entity.slug));
  const unheld: AwardName[] = [
    ...links.filter(
      (l) => l.awardSource === CATALYST_AWARD && !catalyst.has(l.awardId),
    ),
    ...(await run<AwardName>(UNHELD_WORK_LINKS_SQL, links)),
  ];
  if (unheld.length)
    throw new Error(
      `${entity.slug} does not hold the award of ${unheld
        .map((l) => `${l.ref}: ${l.awardSource} ${l.awardId}`)
        .join(', ')}`,
    );
  const leftOut = work.flatMap((w) =>
    w.kind === 'github_organisation'
      ? (w.leftOut ?? []).map((l) => ({ ...l, ref: w.ref }))
      : [],
  );
  const items = await run(INSERT_WORK_ITEMS_SQL, work);
  const excluded = await run(INSERT_WORK_LEFT_OUT_SQL, leftOut);
  const linked = await run(INSERT_WORK_LINKS_SQL, links);
  return items.length + excluded.length + linked.length;
}

/** Fails when two entities hold the same work and it is not marked shared on both. */
export async function assertWorkShared(manager: EntityManager): Promise<void> {
  const rows =
    await manager.query<{ ref: string; entityId: string; otherId: string }[]>(
      UNSHARED_WORK_SQL,
    );
  if (rows.length)
    throw new Error(
      `Work held by two entities must be marked shared: ${rows
        .map((r) => `${r.ref} of ${r.entityId}, also held by ${r.otherId}`)
        .join('; ')}`,
    );
}
