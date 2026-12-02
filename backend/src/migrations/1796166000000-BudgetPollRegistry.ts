import type { MigrationInterface, QueryRunner } from 'typeorm';

export class BudgetPollRegistry1796166000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(
      'CREATE TABLE budget_poll_registry_intent (proposal_id text PRIMARY KEY)',
    );
    await q.query(`CREATE TABLE budget_poll_registry (
      proposal_id text PRIMARY KEY, poll_id text NOT NULL UNIQUE,
      revision text NOT NULL, is_open boolean NOT NULL,
      certain boolean NOT NULL DEFAULT false
    )`);
    await q.query(`CREATE TABLE budget_poll_registry_response (
      poll_id text NOT NULL REFERENCES budget_poll_registry(poll_id) ON DELETE CASCADE,
      response_id text NOT NULL UNIQUE, drep_key text NOT NULL, vote boolean NOT NULL,
      PRIMARY KEY(poll_id,drep_key)
    )`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE budget_poll_registry_response');
    await q.query('DROP TABLE budget_poll_registry');
    await q.query('DROP TABLE budget_poll_registry_intent');
  }
}
