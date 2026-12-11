import { MigrationInterface, QueryRunner } from 'typeorm';

export class DelegatorStakeEpochs1795995000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE delegator_stake_epochs (
      network text NOT NULL CHECK(network IN ('preview','mainnet')),
      drep_id text NOT NULL CHECK(length(drep_id)>0),
      epoch_no integer NOT NULL CHECK(epoch_no>=0),
      boundary_time timestamptz NOT NULL,
      boundary_slot bigint NOT NULL CHECK(boundary_slot>=0),
      block_hash text NOT NULL CHECK(block_hash ~ '^[a-f0-9]{64}$'),
      source text NOT NULL, source_revision text NOT NULL, evidence_ref text NOT NULL,
      digest text NOT NULL CHECK(digest ~ '^[a-f0-9]{64}$'),
      expected_members integer NOT NULL CHECK(expected_members>=0),
      expected_total_lovelace bigint NOT NULL CHECK(expected_total_lovelace BETWEEN 0 AND 45000000000000000),
      complete boolean NOT NULL DEFAULT false,
      captured_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY(network,drep_id,epoch_no)
    )`);
    await runner.query(`CREATE TABLE delegator_stake_epoch_members (
      network text NOT NULL, drep_id text NOT NULL, epoch_no integer NOT NULL,
      stake_address text NOT NULL,
      amount_lovelace bigint NOT NULL CHECK(amount_lovelace BETWEEN 0 AND 45000000000000000),
      continuous boolean NOT NULL,
      PRIMARY KEY(network,drep_id,epoch_no,stake_address),
      UNIQUE(network,epoch_no,stake_address),
      FOREIGN KEY(network,drep_id,epoch_no) REFERENCES delegator_stake_epochs(network,drep_id,epoch_no) ON DELETE CASCADE
    )`);
    await runner.query(`CREATE TABLE delegator_stake_change_events (
      network text NOT NULL, drep_id text NOT NULL, epoch_no integer NOT NULL,
      previous_epoch integer NOT NULL CHECK(previous_epoch=epoch_no-1),
      stake_address text NOT NULL, delta_lovelace bigint NOT NULL,
      stake_after_lovelace bigint NOT NULL,
      PRIMARY KEY(network,drep_id,epoch_no,stake_address),
      FOREIGN KEY(network,drep_id,epoch_no) REFERENCES delegator_stake_epochs(network,drep_id,epoch_no) ON DELETE CASCADE,
      FOREIGN KEY(network,drep_id,previous_epoch) REFERENCES delegator_stake_epochs(network,drep_id,epoch_no) ON DELETE CASCADE
    )`);
    await runner.query(
      'CREATE INDEX delegator_stake_changes_target ON delegator_stake_change_events(drep_id,epoch_no)',
    );
    await runner.query(
      'CREATE INDEX delegator_stake_boundaries_target ON delegator_stake_epochs(drep_id,epoch_no)',
    );
    // Completion, derived events and retry/rollback invalidation share the same transaction.
    // Thresholds are frozen here (1,000 ADA and 1%); a later contract change needs a new migration.
    await runner.query(`CREATE FUNCTION refresh_delegator_stake_changes() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      DELETE FROM delegator_stake_change_events WHERE network=NEW.network AND drep_id=NEW.drep_id
        AND epoch_no IN (NEW.epoch_no,NEW.epoch_no+1);
      INSERT INTO delegator_stake_change_events(network,drep_id,epoch_no,previous_epoch,stake_address,delta_lovelace,stake_after_lovelace)
      SELECT n.network,n.drep_id,n.epoch_no,p.epoch_no,n.stake_address,n.amount_lovelace-p.amount_lovelace,n.amount_lovelace
        FROM delegator_stake_epochs c
        JOIN delegator_stake_epochs b ON b.network=c.network AND b.drep_id=c.drep_id AND b.epoch_no=c.epoch_no-1
        JOIN delegator_stake_epoch_members n ON n.network=c.network AND n.drep_id=c.drep_id AND n.epoch_no=c.epoch_no
        JOIN delegator_stake_epoch_members p ON p.network=b.network AND p.drep_id=b.drep_id AND p.epoch_no=b.epoch_no AND p.stake_address=n.stake_address
        WHERE c.network=NEW.network AND c.drep_id=NEW.drep_id AND c.epoch_no IN (NEW.epoch_no,NEW.epoch_no+1)
          AND c.complete AND b.complete AND c.boundary_slot>b.boundary_slot AND c.boundary_time>b.boundary_time
          AND n.continuous AND p.amount_lovelace>0
          AND ABS(n.amount_lovelace::numeric-p.amount_lovelace::numeric)>=1000000000::numeric
          AND ABS(n.amount_lovelace::numeric-p.amount_lovelace::numeric)*100>=p.amount_lovelace::numeric;
      RETURN NEW;
    END $$`);
    await runner.query(`CREATE TRIGGER delegator_stake_complete AFTER INSERT OR UPDATE OF complete ON delegator_stake_epochs
      FOR EACH ROW EXECUTE FUNCTION refresh_delegator_stake_changes()`);
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE delegator_stake_change_events');
    await runner.query(
      'DROP TRIGGER delegator_stake_complete ON delegator_stake_epochs',
    );
    await runner.query('DROP FUNCTION refresh_delegator_stake_changes()');
    await runner.query('DROP TABLE delegator_stake_epoch_members');
    await runner.query('DROP TABLE delegator_stake_epochs');
  }
}
