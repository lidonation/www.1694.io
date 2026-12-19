import type { MigrationInterface, QueryRunner } from 'typeorm';

export class FollowedVoteLabels1797001105000 implements MigrationInterface {
  // Followers are told after the webhook transaction, once DRep names and action
  // titles are read. Votes already stored were notified at ingest and stay done.
  // The vote's time is block_at, added by DelegatedDrepVoteNotices1797001104000.
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE notification_adder_vote
      ADD COLUMN followers_done_at timestamptz`);
    await runner.query(
      'UPDATE notification_adder_vote SET followers_done_at = now()',
    );
    await runner.query(`CREATE INDEX notification_adder_vote_followers_pending
      ON notification_adder_vote (slot) WHERE followers_done_at IS NULL`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP INDEX notification_adder_vote_followers_pending');
    await runner.query(`ALTER TABLE notification_adder_vote
      DROP COLUMN followers_done_at`);
  }
}
