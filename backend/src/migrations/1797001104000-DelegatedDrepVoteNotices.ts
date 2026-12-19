import type { MigrationInterface, QueryRunner } from 'typeorm';

export class DelegatedDrepVoteNotices1797001104000 implements MigrationInterface {
  // block_at: the vote's block time, so a late vote is recorded without telling delegators.
  // delegators_done_at: set once the vote's delegator notices are written (or skipped).
  // Votes already stored are marked done: no backfill.
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE notification_adder_vote
      ADD COLUMN block_at timestamptz,
      ADD COLUMN delegators_done_at timestamptz`);
    await runner.query(
      'UPDATE notification_adder_vote SET delegators_done_at = now()',
    );
    await runner.query(
      `CREATE INDEX notification_adder_vote_delegators_pending
      ON notification_adder_vote (slot, id) WHERE delegators_done_at IS NULL`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP INDEX notification_adder_vote_delegators_pending');
    await runner.query(`ALTER TABLE notification_adder_vote
      DROP COLUMN delegators_done_at, DROP COLUMN block_at`);
  }
}
