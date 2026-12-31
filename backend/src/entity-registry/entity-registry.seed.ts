import { createHash } from 'node:crypto';
import type { DataSource, EntityManager } from 'typeorm';
import {
  entityCatalogueSchema,
  type EntityCatalogue,
} from './entity-registry.schema';
import { EntityRecordsRepository } from './entity-records.repository';
import { insertRelationships } from './entity-relationships.seed';
import { assertWorkShared, insertWork } from './entity-work.seed';

export const ENTITY_CATALOGUE_LOCK_SQL =
  'SELECT pg_advisory_xact_lock(1694,496)';
export const validateEntityCatalogue = (input: unknown): EntityCatalogue =>
  entityCatalogueSchema.parse(input);
export const entityCatalogueChecksum = (input: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(validateEntityCatalogue(input)))
    .digest('hex');

/** Bootstrap import only. Existing identities/details are never overwritten by research. */
export async function seedEntityCatalogue(db: DataSource, input: unknown) {
  const data = validateEntityCatalogue(input);
  return db.transaction((manager) => seedEntityCatalogueWith(manager, data));
}

type Reviewed = { untiedActions: boolean; reviewAudit: boolean };

/** What a link says when its catalogue predates evidence for links. */
const NO_LINK_EVIDENCE =
  'Listed in the public-record catalogue, without its own evidence.';

/** A tie a reviewer removed is never restored by an import; only a reviewed request can do that. */
const insertTies = async (
  manager: EntityManager,
  entity: EntityCatalogue['entities'][number],
  reviewed: Reviewed | null,
) => {
  const keepAction = reviewed?.untiedActions
    ? `WHERE NOT EXISTS(SELECT 1 FROM entity_untied_actions u WHERE u.entity_id=$1 AND u.network=a.network AND u.action_ref=a."actionRef")`
    : '';
  const keepProposal = reviewed?.reviewAudit
    ? `WHERE NOT EXISTS(SELECT 1 FROM entity_review_audit r WHERE r.entity_id=$1 AND r.decision='proposal_untied' AND r.network=p.network
        AND r.details->>'proposalSource'=p."proposalSource" AND r.details->>'proposalId'=p."proposalId")`
    : '';
  const keepDRep = reviewed?.reviewAudit
    ? `WHERE NOT EXISTS(SELECT 1 FROM entity_review_audit r WHERE r.entity_id=$1 AND r.decision='drep_unlinked' AND r.network=d.network
        AND r.details->>'drepId'=d."drepId")`
    : '';
  // Catalogues v2 and v3 are imported before migration 1798200838000 adds the evidence.
  const [links] = await manager.query<{ evidence: boolean }[]>(
    `SELECT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='entity_dreps'::regclass
      AND attname='evidence' AND NOT attisdropped) AS evidence`,
  );
  const evidenceColumns = links.evidence ? ',basis,recorded_on,evidence' : '';
  const evidenceValues = links.evidence
    ? `,COALESCE(d.basis,'public_record'),COALESCE(d."recordedOn",CURRENT_DATE),COALESCE(d.evidence,'${NO_LINK_EVIDENCE}')`
    : '';
  const inserted = async (sql: string, rows: unknown) =>
    (await manager.query<unknown[]>(sql, [entity.id, JSON.stringify(rows)]))
      .length;
  return (
    (await inserted(
      `INSERT INTO entity_governance_actions(entity_id,network,action_ref,basis,recorded_on,evidence,role)
      SELECT $1,a.network,a."actionRef",a.basis,a."recordedOn",a.evidence,COALESCE(a.role,'recipient') FROM jsonb_to_recordset($2::jsonb) a(network text,"actionRef" text,basis text,"recordedOn" date,evidence text,role text)
      ${keepAction} ON CONFLICT DO NOTHING RETURNING 1`,
      entity.actions,
    )) +
    (await inserted(
      `INSERT INTO entity_proposals(entity_id,network,proposal_source,proposal_id,basis,recorded_on,evidence)
      SELECT $1,p.network,p."proposalSource",p."proposalId",p.basis,p."recordedOn",p.evidence FROM jsonb_to_recordset($2::jsonb) p(network text,"proposalSource" text,"proposalId" text,basis text,"recordedOn" date,evidence text)
      ${keepProposal} ON CONFLICT DO NOTHING RETURNING 1`,
      entity.proposals,
    )) +
    (await inserted(
      'INSERT INTO entity_groups(entity_id,group_slug) SELECT $1,g FROM jsonb_array_elements_text($2::jsonb) g ON CONFLICT DO NOTHING RETURNING 1',
      entity.groups,
    )) +
    (await inserted(
      `INSERT INTO entity_dreps(entity_id,network,drep_id${evidenceColumns})
      SELECT $1,d.network,d."drepId"${evidenceValues} FROM jsonb_to_recordset($2::jsonb) d(network text,"drepId" text,basis text,"recordedOn" date,evidence text)
      ${keepDRep} ON CONFLICT DO NOTHING RETURNING 1`,
      entity.dreps,
    )) +
    // After the ties: a work link needs the tie to its award.
    (await insertWork(manager, entity))
  );
};

/**
 * Runs one catalogue version inside the caller's transaction. New entities are created whole;
 * an existing entity only gains the catalogue's ties, work and relationships it lacks, never details, status or Record.
 */
export async function seedEntityCatalogueWith(
  manager: EntityManager,
  input: unknown,
) {
  const data = validateEntityCatalogue(input);
  const checksum = entityCatalogueChecksum(data);
  await manager.query(ENTITY_CATALOGUE_LOCK_SQL);
  const imports: { checksum: string }[] = await manager.query(
    'SELECT checksum FROM entity_imports WHERE version=$1',
    [data.version],
  );
  if (imports.length) {
    if (imports[0].checksum !== checksum)
      throw new Error(
        'Entity catalogue version already used with different content',
      );
    return { created: 0, tiesAdded: 0 };
  }
  let created = 0;
  let tiesAdded = 0;
  const [reviewed] = await manager.query<Reviewed[]>(
    `SELECT to_regclass('entity_untied_actions') IS NOT NULL AS "untiedActions",
      to_regclass('entity_review_audit') IS NOT NULL AS "reviewAudit"`,
  );
  for (const entity of data.entities) {
    const existing: { slug: string; kind: string }[] = await manager.query(
      'SELECT slug,kind FROM entities WHERE id=$1',
      [entity.id],
    );
    if (existing.length) {
      if (existing[0].slug !== entity.slug || existing[0].kind !== entity.kind)
        throw new Error(`Entity identity conflicts: ${entity.id}`);
      tiesAdded += await insertTies(manager, entity, reviewed);
      continue;
    }
    await manager.query('INSERT INTO entities(id,slug,kind) VALUES($1,$2,$3)', [
      entity.id,
      entity.slug,
      entity.kind,
    ]);
    await manager.query(
      'INSERT INTO entity_slugs(slug,entity_id) VALUES($1,$2)',
      [entity.slug, entity.id],
    );
    await manager.query(
      `INSERT INTO entity_details(entity_id,field,value,source,recorded_on,evidence)
      SELECT $1,d.field,d.value,d.source,d."recordedOn",d.evidence FROM jsonb_to_recordset($2::jsonb) d(field text,value jsonb,source text,"recordedOn" date,evidence text)`,
      [entity.id, JSON.stringify(entity.details)],
    );
    await insertTies(manager, entity, null);
    await new EntityRecordsRepository(manager).append({
      entityId: entity.id,
      change: 'Built from the public record',
      author: 'Public record',
    });
    created++;
  }
  tiesAdded += await insertRelationships(manager, data.entities);
  if (data.entities.some((entity) => entity.work?.length))
    await assertWorkShared(manager);
  await manager.query(
    'INSERT INTO entity_imports(version,checksum) VALUES($1,$2)',
    [data.version, checksum],
  );
  return { created, tiesAdded };
}

/**
 * Gives existing entities the catalogue logo when they have no logo at all. A logo that is
 * already published, whether from the catalogue, a reviewer or the entity, is never replaced.
 */
export async function addCatalogueLogos(
  manager: EntityManager,
  input: unknown,
) {
  const data = validateEntityCatalogue(input);
  const logos = data.entities.flatMap((entity) =>
    entity.details
      .filter((d) => d.field === 'logo')
      .map((d) => ({ ...d, entityId: entity.id })),
  );
  await manager.query(ENTITY_CATALOGUE_LOCK_SQL);
  const added = await manager.query<{ entity_id: string }[]>(
    `INSERT INTO entity_details(entity_id,field,value,source,recorded_on,evidence)
    SELECT d."entityId",d.field,d.value,d.source,d."recordedOn",d.evidence
    FROM jsonb_to_recordset($1::jsonb) d("entityId" text,field text,value jsonb,source text,"recordedOn" date,evidence text)
    WHERE EXISTS(SELECT 1 FROM entities e WHERE e.id=d."entityId")
    ON CONFLICT (entity_id,field) DO NOTHING
    RETURNING entity_id`,
    [JSON.stringify(logos)],
  );
  const records = new EntityRecordsRepository(manager);
  for (const { entity_id } of added)
    await records.append({
      entityId: entity_id,
      change: 'Logo added from the public record',
      author: 'Public record',
    });
  return { added: added.length };
}
