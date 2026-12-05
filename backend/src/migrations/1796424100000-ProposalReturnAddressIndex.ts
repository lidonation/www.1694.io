import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Counts the governance actions that share a deposit return address (#516). */
export class ProposalReturnAddressIndex1796424100000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(
      'CREATE INDEX IF NOT EXISTS idx_proposal_return_stake_address ON proposals(return_stake_address)',
    );
  }
  async down(r: QueryRunner) {
    await r.query('DROP INDEX IF EXISTS idx_proposal_return_stake_address');
  }
}
