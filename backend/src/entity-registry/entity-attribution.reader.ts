import { ServiceUnavailableException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import {
  entityAttributionSchema,
  type EntityAttribution,
} from './entity-attribution.contract';
import {
  entityNetworkSchema,
  type EntityCatalogue,
} from './entity-registry.schema';
import { snapshotDrepAlias } from '../governance/delegator-stake.sql';

const projection = `jsonb_build_object(
  'slug',e.slug,'name',n.value,'status',e.status,'logo',l.value,
  'tie',jsonb_build_object('basis',t.basis,'recordedOn',t.recorded_on::text)
) AS entity`;
const details = `JOIN entities e ON e.id=t.entity_id
  LEFT JOIN entity_details n ON n.entity_id=e.id AND n.field='name'
  LEFT JOIN entity_details l ON l.entity_id=e.id AND l.field='logo'`;
const knownNetwork = (network: string | undefined) =>
  entityNetworkSchema.safeParse(network).success;

function summary(rows: { entity: unknown }[]): EntityAttribution | null {
  // Registry ties are nonexclusive; no singular attribution is established in that case.
  if (rows.length !== 1) return null;
  const parsed = entityAttributionSchema.safeParse(rows[0].entity);
  if (!parsed.success)
    throw new ServiceUnavailableException('The entity attribution is invalid.');
  return parsed.data;
}

export async function readActionEntity(
  db: Pick<DataSource, 'query'>,
  network: string | undefined,
  actionRef: string,
): Promise<EntityAttribution | null> {
  if (!knownNetwork(network)) return null;
  return summary(
    await db.query<{ entity: unknown }[]>(
      // An administrator's tie is not the action's entity; only its recipient is.
      `SELECT ${projection} FROM entity_governance_actions t ${details}
     WHERE t.network=$1 AND t.action_ref=$2 AND t.role='recipient' LIMIT 2`,
      [network, actionRef],
    ),
  );
}

export async function readProposalEntity(
  db: Pick<DataSource, 'query'>,
  network: string | undefined,
  sources: readonly string[],
  id: string,
): Promise<EntityAttribution | null> {
  if (!knownNetwork(network)) return null;
  return summary(
    await db.query<{ entity: unknown }[]>(
      // One entity tied under both the group slug and group/cycle is one attribution, not two.
      `SELECT DISTINCT ON (t.entity_id) ${projection} FROM entity_proposals t ${details}
     WHERE t.network=$1 AND t.proposal_source=ANY($2::text[]) AND t.proposal_id=$3
     ORDER BY t.entity_id,t.recorded_on DESC LIMIT 2`,
      [network, sources, id],
    ),
  );
}

/** The same ties for a page of proposals. One that cannot be read, or is shared, is left out. */
export async function readProposalEntities(
  db: Pick<DataSource, 'query'>,
  network: string | undefined,
  sources: readonly string[],
  ids: readonly string[],
): Promise<Map<string, EntityAttribution>> {
  if (!knownNetwork(network) || !ids.length) return new Map();
  const rows = await db.query<{ proposalId: string; entity: unknown }[]>(
    `SELECT DISTINCT ON (t.proposal_id,t.entity_id) t.proposal_id AS "proposalId",${projection}
     FROM entity_proposals t ${details}
     WHERE t.network=$1 AND t.proposal_source=ANY($2::text[]) AND t.proposal_id=ANY($3::text[])
     ORDER BY t.proposal_id,t.entity_id,t.recorded_on DESC`,
    [network, sources, ids],
  );
  const found = new Map<string, EntityAttribution>();
  const seen = new Set<string>();
  for (const { proposalId, entity } of rows) {
    const parsed = entityAttributionSchema.safeParse(entity);
    if (seen.has(proposalId)) found.delete(proposalId);
    else if (parsed.success) found.set(proposalId, parsed.data);
    seen.add(proposalId);
  }
  return found;
}

export type LinkedEntity = {
  slug: string;
  name: string;
  kind: EntityCatalogue['entities'][number]['kind'];
};

/** The entity a DRep is linked to on this network (#838), for its ID in any spelling. */
export async function readDRepEntity(
  db: Pick<DataSource, 'query'>,
  network: string | undefined,
  drepId: string,
): Promise<LinkedEntity | null> {
  if (!knownNetwork(network)) return null;
  const [entity] = await db.query<LinkedEntity[]>(
    `SELECT e.slug,n.value#>>'{}' AS name,e.kind FROM entity_dreps t
     JOIN entities e ON e.id=t.entity_id
     JOIN entity_details n ON n.entity_id=e.id AND n.field='name'
     WHERE t.network=$1 AND t.drep_id=$2`,
    [network, snapshotDrepAlias(drepId)],
  );
  return entity ?? null;
}
