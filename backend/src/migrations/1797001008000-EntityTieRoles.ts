import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Administering a withdrawal is not receiving it. Ties held by the programme administrators
 * (Intersect, AlphaGrowth, Cardano Builder DAO) become `administrator`, except the actions
 * whose vendor is Intersect itself or one of its own committees. Only `recipient` ties carry
 * money to an entity or make an action shared between entities.
 *
 * Only the class is exported: the full-chain migration spec loads every export as a migration.
 */
const ADMINISTRATOR_ENTITIES = [
  'ent_intersect',
  'ent_alphagrowth',
  'ent_cardano_builder_dao',
];
const INTERSECT_RECEIVES = [
  // 2025 budget: Intersect MBO operations, Open Source Committee, Product Committee.
  '8ad3d454f3496a35cb0d07b0fd32f687f66338b7d60e787fc0a22939e5d8833e#21',
  '8ad3d454f3496a35cb0d07b0fd32f687f66338b7d60e787fc0a22939e5d8833e#11',
  '8ad3d454f3496a35cb0d07b0fd32f687f66338b7d60e787fc0a22939e5d8833e#35',
  // 2026 budget: Technical Steering Committee support, governance coordination.
  'b3d452bff7769d7f557ec6b8974760ee6c5e496c276652b654032966621e0ccf#3',
  'b3d452bff7769d7f557ec6b8974760ee6c5e496c276652b654032966621e0ccf#4',
];

export class EntityTieRoles1797001008000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`ALTER TABLE entity_governance_actions
      ADD COLUMN role text NOT NULL DEFAULT 'recipient' CHECK(role IN ('recipient','administrator'))`);
    await r.query(
      `UPDATE entity_governance_actions SET role='administrator'
      WHERE entity_id=ANY($1::text[]) AND NOT (entity_id='ent_intersect' AND network='mainnet' AND action_ref=ANY($2::text[]))`,
      [ADMINISTRATOR_ENTITIES, INTERSECT_RECEIVES],
    );
    await r.query(
      `CREATE INDEX entity_action_recipients ON entity_governance_actions(network,action_ref) WHERE role='recipient'`,
    );
  }

  async down(r: QueryRunner) {
    await r.query(`DROP INDEX entity_action_recipients`);
    await r.query(`ALTER TABLE entity_governance_actions DROP COLUMN role`);
  }
}
