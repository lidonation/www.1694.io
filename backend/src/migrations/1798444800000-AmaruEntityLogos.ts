import type { MigrationInterface, QueryRunner } from 'typeorm';
import { addCatalogueLogos } from '../entity-registry/entity-registry.seed';

/** Adds the approved logos of Amaru contributors. A logo that is already published stays. */
export class AmaruEntityLogos1798444800000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    const { default: catalogue } = await import(
      '../entity-registry/data/amaru-logos-2026-12-28.json',
      { with: { type: 'json' } }
    );
    await addCatalogueLogos(q.manager, catalogue);
  }

  down(): Promise<void> {
    return Promise.resolve();
  }
}
