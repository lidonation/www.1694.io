import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * #868: every transaction of the tracked treasury contracts, and what each one did.
 * Movements, projects and milestones are rebuilt from the transactions. The queue
 * writes all four tables; the API only reads them.
 */
export class TreasuryMovements1798410000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      ALTER TABLE treasury_contract
        ADD COLUMN read_block integer CHECK(read_block>=0),
        ADD COLUMN read_at timestamptz,
        ADD CHECK((read_block IS NULL)=(read_at IS NULL)),
        ADD CHECK(instance_id IS NOT NULL OR read_block IS NULL);

      CREATE TABLE treasury_transaction (
        network text NOT NULL,
        instance_id text NOT NULL,
        tx_hash text NOT NULL CHECK(tx_hash ~ '^[a-f0-9]{64}$'),
        block_hash text NOT NULL CHECK(block_hash ~ '^[a-f0-9]{64}$'),
        block_height integer NOT NULL CHECK(block_height>=0),
        block_index integer NOT NULL CHECK(block_index>=0),
        block_time timestamptz NOT NULL,
        -- Start of the validity range, which the contracts test milestone dates against.
        valid_from timestamptz,
        actions text[] NOT NULL,
        inputs jsonb NOT NULL,
        outputs jsonb NOT NULL,
        -- Lovelace taken from the reward account of this instance's treasury contract.
        withdrawn numeric NOT NULL CHECK(withdrawn>=0),
        donation numeric NOT NULL CHECK(donation>=0),
        -- json, not jsonb: a note can hold text that jsonb refuses.
        note json,
        PRIMARY KEY(network,instance_id,tx_hash),
        FOREIGN KEY(network,instance_id) REFERENCES treasury_contract(network,instance_id) ON DELETE CASCADE
      );

      CREATE TABLE treasury_project (
        network text NOT NULL,
        instance_id text NOT NULL,
        funding_output text NOT NULL CHECK(funding_output ~ '^[a-f0-9]{64}#(0|[1-9][0-9]*)$'),
        project_id text CHECK(length(btrim(project_id))>0),
        title text CHECK(length(btrim(title))>0),
        vendor_name text CHECK(length(btrim(vendor_name))>0),
        is_test boolean NOT NULL,
        PRIMARY KEY(network,instance_id,funding_output),
        FOREIGN KEY(network,instance_id) REFERENCES treasury_contract(network,instance_id) ON DELETE CASCADE
      );

      CREATE TABLE treasury_milestone (
        network text NOT NULL,
        instance_id text NOT NULL,
        funding_output text NOT NULL,
        position integer NOT NULL CHECK(position>0),
        -- A milestone that pays in two assets has two rows.
        asset text NOT NULL,
        amount numeric NOT NULL CHECK(amount>=0),
        label text CHECK(length(btrim(label))>0),
        claim_from timestamptz NOT NULL,
        state text NOT NULL CHECK(state IN ('scheduled','paused','paid','cancelled','replaced')),
        changed_tx text NOT NULL CHECK(changed_tx ~ '^[a-f0-9]{64}$'),
        PRIMARY KEY(network,instance_id,funding_output,position,asset),
        FOREIGN KEY(network,instance_id,funding_output) REFERENCES treasury_project ON DELETE CASCADE
      );

      CREATE TABLE treasury_contract_movement (
        network text NOT NULL,
        instance_id text NOT NULL,
        tx_hash text NOT NULL,
        kind text NOT NULL CHECK(kind IN (
          'withdrawal','other_in','moved_in','paid','returned','moved_out','deposit_out','sent_out',
          'funded','cancelled',
          'paused','resumed','changed','evidence','reorganized')),
        asset text,
        amount numeric CHECK(amount>0),
        -- An address, or the other instance of a move. Null when the chain does not name one.
        counterparty text,
        funding_output text,
        CONSTRAINT treasury_contract_movement_once
          UNIQUE NULLS NOT DISTINCT(network,instance_id,tx_hash,kind,asset,counterparty,funding_output),
        FOREIGN KEY(network,instance_id,tx_hash) REFERENCES treasury_transaction ON DELETE CASCADE,
        FOREIGN KEY(network,instance_id,funding_output) REFERENCES treasury_project ON DELETE CASCADE,
        CHECK((asset IS NULL)=(amount IS NULL)),
        CHECK((amount IS NULL)=(kind IN ('paused','resumed','changed','evidence','reorganized'))),
        CHECK(funding_output IS NOT NULL OR kind NOT IN ('paid','funded','cancelled'))
      );
    `);
  }

  async down(r: QueryRunner) {
    await r.query(`
      DROP TABLE treasury_contract_movement,treasury_milestone,treasury_project,treasury_transaction;
      ALTER TABLE treasury_contract DROP COLUMN read_block, DROP COLUMN read_at;
    `);
  }
}
