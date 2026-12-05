import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Counts the governance actions that share a deposit return address (#516). */
export class ProposalReturnAddressIndex1796424100000 implements MigrationInterface {
  // proposals is a large table: build the index without a table-wide write lock.
  transaction = false;
  async up(r: QueryRunner) {
    // A failed concurrent build can leave an invalid index; a retry must rebuild it.
    await r.query(
      'DROP INDEX CONCURRENTLY IF EXISTS idx_proposal_return_stake_address',
    );
    await r.query(
      'CREATE INDEX CONCURRENTLY idx_proposal_return_stake_address ON proposals(return_stake_address)',
    );
  }
  async down(r: QueryRunner) {
    await r.query(
      'DROP INDEX CONCURRENTLY IF EXISTS idx_proposal_return_stake_address',
    );
  }
}
