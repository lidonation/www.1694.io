import { MigrationInterface, QueryRunner } from 'typeorm';

export class ActionVotePowerIndex1796175000001 implements MigrationInterface {
  transaction = false;
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_vote_body_power ON proposal_votes
      (proposal_id,voter_role,voting_power_lovelace DESC NULLS LAST,voter)`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP INDEX CONCURRENTLY IF EXISTS idx_vote_body_power');
  }
}
