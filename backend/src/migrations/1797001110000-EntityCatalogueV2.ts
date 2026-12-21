import type { MigrationInterface, QueryRunner } from 'typeorm';
import { seedEntityCatalogueWith } from '../entity-registry/entity-registry.seed';

// Pinned public-record catalogue v2: the live entities plus verified off-chain grantees and
// proposers. Later updates need a new dated file and migration.
export class EntityCatalogueV21797001110000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    const { default: catalogue } = await import(
      '../entity-registry/data/public-record-2026-12-21.json',
      { with: { type: 'json' } }
    );
    await seedEntityCatalogueWith(q.manager, catalogue);
  }

  down(): Promise<void> {
    // The public Record is append-only; removing imported entities needs a reviewed restore.
    return Promise.resolve();
  }
}
