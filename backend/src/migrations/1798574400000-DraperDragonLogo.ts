import type { MigrationInterface, QueryRunner } from 'typeorm';
import { addCatalogueLogos } from '../entity-registry/entity-registry.seed';

/** Adds the approved Draper Dragon logo. A logo that is already published stays. */
export class DraperDragonLogo1798574400000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    const { default: catalogue } = await import(
      '../entity-registry/data/draper-dragon-logo-2026-12-29.json',
      { with: { type: 'json' } }
    );
    await addCatalogueLogos(q.manager, catalogue);
  }

  down(): Promise<void> {
    return Promise.resolve();
  }
}
