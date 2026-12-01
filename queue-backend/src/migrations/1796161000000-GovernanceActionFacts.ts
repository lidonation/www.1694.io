import type { MigrationInterface, QueryRunner } from 'typeorm';

export class GovernanceActionFacts1796161000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE proposals
      ADD COLUMN submission_epoch integer CHECK (submission_epoch >= 0),
      ADD COLUMN withdrawal_total_lovelace bigint CHECK (withdrawal_total_lovelace >= 0),
      ADD COLUMN facts_version smallint NOT NULL DEFAULT 0`);
    await runner.query(`CREATE TABLE proposal_withdrawals (
      proposal_id text NOT NULL REFERENCES proposals(id) ON DELETE CASCADE,
      stake_address text NOT NULL,
      amount_lovelace bigint NOT NULL CHECK (amount_lovelace >= 0),
      is_script boolean NOT NULL,
      PRIMARY KEY (proposal_id, stake_address)
    )`);
    await runner.query(`CREATE TABLE governance_epochs (
      epoch_no integer PRIMARY KEY CHECK (epoch_no >= 0),
      start_time timestamptz NOT NULL,
      end_time timestamptz NOT NULL CHECK (end_time > start_time)
    )`);
    await runner.query(`ALTER TABLE proposal_metadata ADD COLUMN anchor_check text
      CHECK (anchor_check IN ('match','mismatch','unreachable'))`);
    await runner.query(
      'ALTER TABLE cardano_sync_run ADD COLUMN finished_at timestamptz',
    );
    await runner.query(`CREATE TABLE cardano_sync_completion (
      scope text PRIMARY KEY, epoch integer NOT NULL CHECK (epoch >= 0),
      finished_at timestamptz NOT NULL
    )`);
    await runner.query(
      'CREATE INDEX idx_proposal_block_time ON proposals(block_time)',
    );
    await runner.query(
      'CREATE INDEX idx_proposal_expiration ON proposals(expiration_epoch)',
    );
    await runner.query(
      'CREATE INDEX idx_proposal_withdrawal_total ON proposals(withdrawal_total_lovelace)',
    );
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP INDEX idx_proposal_withdrawal_total');
    await runner.query('DROP INDEX idx_proposal_expiration');
    await runner.query('DROP INDEX idx_proposal_block_time');
    await runner.query('DROP TABLE cardano_sync_completion');
    await runner.query('ALTER TABLE cardano_sync_run DROP COLUMN finished_at');
    await runner.query(
      'ALTER TABLE proposal_metadata DROP COLUMN anchor_check',
    );
    await runner.query('DROP TABLE governance_epochs');
    await runner.query('DROP TABLE proposal_withdrawals');
    await runner.query(`ALTER TABLE proposals DROP COLUMN facts_version,
      DROP COLUMN withdrawal_total_lovelace, DROP COLUMN submission_epoch`);
  }
}
