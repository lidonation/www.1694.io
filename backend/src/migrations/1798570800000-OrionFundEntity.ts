import type { MigrationInterface, QueryRunner } from 'typeorm';
import { seedEntityCatalogueWith } from '../entity-registry/entity-registry.seed';

/**
 * The Orion Fund is Draper Dragon's. The proposal names the Cardano Foundation only as its
 * constitutional administrator, so the Foundation no longer counts as the recipient.
 */
export class OrionFundEntity1798570800000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    const { default: catalogue } = await import(
      '../entity-registry/data/orion-fund-2026-12-29.json',
      { with: { type: 'json' } }
    );
    await q.query(
      `UPDATE entity_governance_actions
      SET role='administrator',basis='public_record',recorded_on='2026-12-29',evidence=$2
      WHERE entity_id='ent_cardano_foundation' AND network='mainnet' AND action_ref=$1 AND role='recipient'`,
      [
        '8807e3cee3be5647742c329c1dea242f0c1c29b8ad050e15169e3b0302fcbfd6#0',
        'Named "the constitutional administrator of this Proposal", with "no role in managing the Orion Fund or taking investments", in the Orion Fund FAQ: https://forum.cardano.org/t/cardano-x-draper-dragon-orion-fund-faq/153797, read 2026-12-29.',
      ],
    );
    await seedEntityCatalogueWith(q.manager, catalogue);
  }

  down(): Promise<void> {
    return Promise.resolve();
  }
}
