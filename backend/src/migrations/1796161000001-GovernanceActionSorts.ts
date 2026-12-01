import type { MigrationInterface, QueryRunner } from 'typeorm';

export class GovernanceActionSorts1796161000001 implements MigrationInterface {
  transaction = false;
  async up(runner: QueryRunner): Promise<void> {
    for (const [name, column] of [
      ['idx_proposal_block_time', 'block_time'],
      ['idx_proposal_expiration', 'expiration_epoch'],
      ['idx_proposal_withdrawal_total', 'withdrawal_total_lovelace'],
    ]) {
      // A failed concurrent build can leave an invalid index; retry must rebuild it.
      await runner.query(`DROP INDEX CONCURRENTLY IF EXISTS ${name}`);
      await runner.query(
        `CREATE INDEX CONCURRENTLY ${name} ON proposals(${column})`,
      );
    }
  }
  async down(runner: QueryRunner): Promise<void> {
    for (const name of [
      'idx_proposal_withdrawal_total',
      'idx_proposal_expiration',
      'idx_proposal_block_time',
    ])
      await runner.query(`DROP INDEX CONCURRENTLY IF EXISTS ${name}`);
  }
}
