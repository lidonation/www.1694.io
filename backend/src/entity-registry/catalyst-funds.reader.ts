import type { DataSource } from 'typeorm';
import { catalystSlugs } from './catalyst-groups';
import { ENTITY_NAME_SQL } from './entities.sql';

export interface FundedEntities {
  fund: number;
  /** Every entity with a funded proposal in this fund, by name. */
  entities: Array<{ slug: string; name: string }>;
}

/**
 * The entities that each Project Catalyst fund funded, from the saved proposals (#914), in the
 * order of `funds`. A saved slug can belong to an entity that was renamed or merged since. The
 * proposals of a slug that is no longer linked stay saved, so only `slugs` count.
 */
export async function readFundedEntities(
  db: Pick<DataSource, 'query'>,
  funds: readonly number[],
  slugs: readonly string[] = catalystSlugs,
): Promise<FundedEntities[]> {
  if (!funds.length) return [];
  return db.query<FundedEntities[]>(
    `SELECT f.fund,COALESCE((
      SELECT jsonb_agg(jsonb_build_object('slug',n.slug,'name',n.name)
        ORDER BY lower(n.name) COLLATE "C",n.slug)
      FROM (
        SELECT e.slug,${ENTITY_NAME_SQL} AS name FROM entities e WHERE e.id IN (
          SELECT entity_by_slug(l.entity_slug) FROM catalyst_entity_proposals l
          JOIN catalyst_proposals p ON p.id=l.proposal_id
          WHERE p.funding_status='funded' AND p.fund='Fund '||f.fund
            AND l.entity_slug=ANY($2::text[])
        )
      ) n
    ),'[]'::jsonb) AS entities
    FROM unnest($1::int[]) WITH ORDINALITY AS f(fund,position) ORDER BY f.position`,
    [funds, slugs],
  );
}
