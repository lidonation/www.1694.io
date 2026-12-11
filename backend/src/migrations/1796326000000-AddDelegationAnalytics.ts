import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDelegationAnalytics1796326000000 implements MigrationInterface {
  async up(query: QueryRunner): Promise<void> {
    await query.query(`CREATE TABLE delegation_size_bands (
      id text PRIMARY KEY, ordinal integer NOT NULL UNIQUE,
      lower_lovelace bigint NOT NULL CHECK (lower_lovelace >= 0),
      upper_lovelace bigint CHECK (upper_lovelace > lower_lovelace));
      CREATE TABLE delegation_size_epochs (
        epoch_no integer PRIMARY KEY CHECK (epoch_no >= 0),
        observed_at timestamptz NOT NULL,
        bands jsonb NOT NULL CHECK (jsonb_typeof(bands)='array'));`);
    // Inlined so this migration never changes after release; the API constant is
    // checked against these rows by the migration spec.
    await query.query(`INSERT INTO delegation_size_bands VALUES
      ('under500',0,0,500000000),
      ('500to10k',1,500000000,10000000000),
      ('10kto100k',2,10000000000,100000000000),
      ('100kto1m',3,100000000000,1000000000000),
      ('1mandmore',4,1000000000000,NULL)`);
    // One row per network and epoch, read once from db-sync by the
    // delegation-stake-history job; the API never queries db-sync for it.
    await query.query(`CREATE TABLE delegation_stake_epochs (
      network text NOT NULL CHECK (network IN ('mainnet', 'preview')),
      epoch_no integer NOT NULL CHECK (epoch_no >= 0),
      delegated_to_dreps bigint NOT NULL CHECK (delegated_to_dreps >= 0),
      automatic_options bigint NOT NULL CHECK (automatic_options >= 0),
      no_governance_delegation bigint NOT NULL CHECK (no_governance_delegation >= 0),
      total bigint NOT NULL
        CHECK (total = delegated_to_dreps + automatic_options + no_governance_delegation),
      source_block_hash text NOT NULL CHECK (source_block_hash ~ '^[a-f0-9]{64}$'),
      read_at timestamptz NOT NULL,
      PRIMARY KEY (network, epoch_no))`);
  }
  async down(query: QueryRunner): Promise<void> {
    await query.query(
      'DROP TABLE delegation_stake_epochs; DROP TABLE delegation_size_epochs; DROP TABLE delegation_size_bands',
    );
  }
}
