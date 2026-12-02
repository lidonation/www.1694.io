import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTreasuryHistory1796218000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE treasury_epochs (
      network text NOT NULL CHECK (network IN ('mainnet', 'preview')),
      epoch integer NOT NULL CHECK (epoch >= 0),
      treasury bigint NOT NULL CHECK (treasury >= 0),
      reserves bigint NOT NULL CHECK (reserves >= 0),
      fees bigint NOT NULL CHECK (fees >= 0),
      deposits_stake bigint NOT NULL CHECK (deposits_stake >= 0),
      deposits_drep bigint NOT NULL CHECK (deposits_drep >= 0),
      deposits_proposal bigint NOT NULL CHECK (deposits_proposal >= 0),
      treasury_delta bigint,
      income_fees bigint CHECK (income_fees >= 0),
      income_reserves bigint CHECK (income_reserves >= 0),
      withdrawals_paid bigint NOT NULL CHECK (withdrawals_paid >= 0),
      withdrawals_unpaid bigint NOT NULL CHECK (withdrawals_unpaid >= 0),
      legacy_treasury_rewards bigint NOT NULL DEFAULT 0 CHECK (legacy_treasury_rewards >= 0),
      incomplete_reason text CHECK (incomplete_reason IN (
        'missing_opening', 'missing_reward_pot', 'missing_inputs', 'unverified_deposit', 'unreconciled'
      )),
      complete boolean GENERATED ALWAYS AS (incomplete_reason IS NULL) STORED,
      income_derived boolean GENERATED ALWAYS AS (income_fees IS NOT NULL) STORED,
      source text NOT NULL DEFAULT 'db-sync' CHECK (source = 'db-sync'),
      read_at timestamptz NOT NULL,
      PRIMARY KEY (network, epoch),
      CHECK ((incomplete_reason IS NULL AND treasury_delta IS NOT NULL
          AND income_fees IS NOT NULL AND income_reserves IS NOT NULL)
        OR (incomplete_reason IS NOT NULL AND income_fees IS NULL AND income_reserves IS NULL))
    )`);
    await queryRunner.query(`CREATE TABLE treasury_movements (
      network text NOT NULL,
      epoch integer NOT NULL,
      kind text NOT NULL CHECK (kind IN ('donation', 'proposal_deposit', 'pool_deposit', 'pot_transfer')),
      reference text NOT NULL,
      amount bigint NOT NULL CHECK (amount > 0 OR kind = 'pot_transfer'),
      tx_hash text NOT NULL CHECK (tx_hash ~ '^[0-9a-f]{64}$'),
      occurred_at timestamptz NOT NULL,
      paying_addresses jsonb,
      PRIMARY KEY (network, epoch, kind, reference),
      FOREIGN KEY (network, epoch) REFERENCES treasury_epochs ON DELETE CASCADE,
      CHECK ((kind = 'donation' AND paying_addresses IS NOT NULL AND jsonb_typeof(paying_addresses) = 'array')
        OR (kind <> 'donation' AND paying_addresses IS NULL))
    )`);
    await queryRunner.query(`CREATE TABLE treasury_history_sync (
      network text PRIMARY KEY,
      latest_epoch integer NOT NULL,
      read_at timestamptz NOT NULL,
      FOREIGN KEY (network, latest_epoch) REFERENCES treasury_epochs(network, epoch)
    )`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'DROP TABLE treasury_history_sync, treasury_movements, treasury_epochs',
    );
  }
}
