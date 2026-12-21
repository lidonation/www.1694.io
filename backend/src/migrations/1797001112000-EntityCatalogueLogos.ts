import type { MigrationInterface, QueryRunner } from 'typeorm';
import { addCatalogueLogos } from '../entity-registry/entity-registry.seed';

/**
 * Entities imported before their catalogue logos were committed never received them,
 * because a catalogue import does not change an existing entity's details.
 */
export class EntityCatalogueLogos1797001112000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    const { default: catalogue } = await import(
      '../entity-registry/data/public-record-2026-12-21-v3.json',
      { with: { type: 'json' } }
    );
    await addCatalogueLogos(q.manager, catalogue);
  }

  down(): Promise<void> {
    return Promise.resolve();
  }
}
