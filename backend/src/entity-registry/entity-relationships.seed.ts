import type { EntityManager } from 'typeorm';
import type { EntityCatalogue } from './entity-registry.schema';

type Pair = {
  entityId: string;
  ofEntityId: string;
  /** One of the two was merged, so the pair is not the one the catalogue names. */
  moved: boolean;
};

const PAIR_SQL = `SELECT entity_current($1) AS "entityId",entity_current($2) AS "ofEntityId",
    EXISTS(SELECT 1 FROM entities WHERE id=$2) AS known`;

const INSERT_SQL = `INSERT INTO entity_relationships(entity_id,kind,of_entity_id,started_on,ended_on,basis,recorded_on,evidence)
  VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING 1`;

const REVERSED_SQL =
  'SELECT 1 FROM entity_relationships WHERE entity_id=$1 AND kind=$2 AND of_entity_id=$3';

async function currentPair(
  manager: EntityManager,
  from: string,
  of: string,
): Promise<Pair> {
  const [{ known, ...pair }] = await manager.query<
    (Omit<Pair, 'moved'> & { known: boolean })[]
  >(PAIR_SQL, [from, of]);
  if (!known) throw new Error(`${from} is related to the unknown entity ${of}`);
  return { ...pair, moved: pair.entityId !== from || pair.ofEntityId !== of };
}

/**
 * Adds the relationships a catalogue lists and returns how many were new. Runs after every
 * entity of the file exists. What belongs to an entry that was merged goes to the one that stays.
 */
export async function insertRelationships(
  manager: EntityManager,
  entities: EntityCatalogue['entities'],
): Promise<number> {
  let added = 0;
  for (const { id, relationships = [] } of entities)
    for (const r of relationships) {
      const pair = await currentPair(manager, id, r.of);
      if (pair.entityId === pair.ofEntityId) continue;
      const inserted = await manager.query<unknown[]>(INSERT_SQL, [
        pair.entityId,
        r.kind,
        pair.ofEntityId,
        r.startedOn ?? null,
        r.endedOn ?? null,
        r.basis,
        r.recordedOn,
        r.evidence,
      ]);
      added += inserted.length;
      if (inserted.length || pair.moved) continue;
      const reversed = await manager.query<unknown[]>(REVERSED_SQL, [
        pair.ofEntityId,
        r.kind,
        pair.entityId,
      ]);
      if (reversed.length)
        throw new Error(
          `${id} ${r.kind} of ${r.of} is already recorded the other way round`,
        );
    }
  return added;
}
