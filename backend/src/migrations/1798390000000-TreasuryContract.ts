import type { MigrationInterface, QueryRunner } from 'typeorm';

/** #867: the contracts that received enacted treasury withdrawals. The queue writes it; the API only reads it. */
export class TreasuryContract1798390000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      CREATE TABLE treasury_contract (
        network text NOT NULL CHECK(network IN ('mainnet','preview','preprod')),
        treasury_script_hash text NOT NULL CHECK(treasury_script_hash ~ '^[a-f0-9]{56}$'),
        first_action_ref text NOT NULL CHECK(first_action_ref ~ '^[a-f0-9]{64}#(0|[1-9][0-9]*)$'),
        -- Null while the contract is unknown and waits for a review.
        instance_id text CHECK(instance_id ~ '^[a-f0-9]{56}$'),
        -- Null when the instance has no vendor contract.
        vendor_script_hash text CHECK(vendor_script_hash ~ '^[a-f0-9]{56}$' AND vendor_script_hash !~ '^0+$'),
        label text CHECK(length(btrim(label))>0),
        registry_tx text CHECK(registry_tx ~ '^[a-f0-9]{64}$'),
        registry_block integer CHECK(registry_block>=0),
        found_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY(network,treasury_script_hash),
        UNIQUE(network,instance_id),
        CHECK((instance_id IS NULL)=(registry_tx IS NULL) AND (instance_id IS NULL)=(registry_block IS NULL)),
        CHECK(instance_id IS NOT NULL OR (vendor_script_hash IS NULL AND label IS NULL))
      );
    `);
  }

  async down(r: QueryRunner) {
    await r.query('DROP TABLE treasury_contract');
  }
}
