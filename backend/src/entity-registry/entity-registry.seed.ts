import { createHash } from 'node:crypto';
import type { DataSource } from 'typeorm';
import {
  entityCatalogueSchema,
  type EntityCatalogue,
} from './entity-registry.schema';
import { EntityRecordsRepository } from './entity-records.repository';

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
  const checksum = entityCatalogueChecksum(data);
  return db.transaction(async (manager) => {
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
      return { created: 0 };
    }
    let created = 0;
    for (const entity of data.entities) {
      const existing: { slug: string; kind: string }[] = await manager.query(
        'SELECT slug,kind FROM entities WHERE id=$1',
        [entity.id],
      );
      if (existing.length) {
        if (
          existing[0].slug !== entity.slug ||
          existing[0].kind !== entity.kind
        )
          throw new Error(`Entity identity conflicts: ${entity.id}`);
        continue;
      }
      await manager.query(
        'INSERT INTO entities(id,slug,kind) VALUES($1,$2,$3)',
        [entity.id, entity.slug, entity.kind],
      );
      await manager.query(
        'INSERT INTO entity_slugs(slug,entity_id) VALUES($1,$2)',
        [entity.slug, entity.id],
      );
      await manager.query(
        `INSERT INTO entity_details(entity_id,field,value,source,recorded_on,evidence)
        SELECT $1,d.field,d.value,d.source,d."recordedOn",d.evidence FROM jsonb_to_recordset($2::jsonb) d(field text,value jsonb,source text,"recordedOn" date,evidence text)`,
        [entity.id, JSON.stringify(entity.details)],
      );
      await manager.query(
        `INSERT INTO entity_governance_actions(entity_id,network,action_ref,basis,recorded_on,evidence,role)
        SELECT $1,a.network,a."actionRef",a.basis,a."recordedOn",a.evidence,COALESCE(a.role,'recipient') FROM jsonb_to_recordset($2::jsonb) a(network text,"actionRef" text,basis text,"recordedOn" date,evidence text,role text)`,
        [entity.id, JSON.stringify(entity.actions)],
      );
      await manager.query(
        `INSERT INTO entity_proposals(entity_id,network,proposal_source,proposal_id,basis,recorded_on,evidence)
        SELECT $1,p.network,p."proposalSource",p."proposalId",p.basis,p."recordedOn",p.evidence FROM jsonb_to_recordset($2::jsonb) p(network text,"proposalSource" text,"proposalId" text,basis text,"recordedOn" date,evidence text)`,
        [entity.id, JSON.stringify(entity.proposals)],
      );
      await manager.query(
        'INSERT INTO entity_groups(entity_id,group_slug) SELECT $1,g FROM jsonb_array_elements_text($2::jsonb) g',
        [entity.id, JSON.stringify(entity.groups)],
      );
      await manager.query(
        `INSERT INTO entity_dreps(entity_id,network,drep_id)
        SELECT $1,d.network,d."drepId" FROM jsonb_to_recordset($2::jsonb) d(network text,"drepId" text)`,
        [entity.id, JSON.stringify(entity.dreps)],
      );
      await new EntityRecordsRepository(manager).append({
        entityId: entity.id,
        change: 'Built from the public record',
        author: 'Public record',
      });
      created++;
    }
    await manager.query(
      'INSERT INTO entity_imports(version,checksum) VALUES($1,$2)',
      [data.version, checksum],
    );
    return { created };
  });
}
