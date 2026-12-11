import type { MigrationInterface, QueryRunner } from 'typeorm';
export class BudgetResponseWeights1796156001000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(
      `CREATE TABLE budget_response_weight (response_id text PRIMARY KEY,poll_id text NOT NULL,drep_id text NOT NULL,power_ada numeric(30,6),recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),CHECK (power_ada IS NULL OR power_ada>=0)); CREATE INDEX budget_response_weight_poll ON budget_response_weight(poll_id)`,
    );
  }
  async down(r: QueryRunner) {
    await r.query('DROP TABLE budget_response_weight');
  }
}
