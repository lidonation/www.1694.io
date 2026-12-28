import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * #869: whether each treasury contract balances, and what it held when it last did.
 * `read_block` and `read_at` become the last read that balanced, so a contract read
 * before this check existed counts as not read yet.
 */
export class TreasuryBalanceCheck1798420000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      UPDATE treasury_contract SET read_block=NULL,read_at=NULL;
      ALTER TABLE treasury_contract
        -- By asset, in its smallest unit, as text. An asset that is not held is left out.
        ADD COLUMN held jsonb CHECK(jsonb_typeof(held)='object'),
        -- Lovelace enacted for the contract and still in its reward account.
        ADD COLUMN uncollected numeric CHECK(uncollected>=0),
        -- Set while the last check failed: its figures are then unavailable.
        ADD COLUMN unbalanced_since timestamptz,
        ADD COLUMN balance_problem text,
        -- Whether the last alert sent says that it does not balance.
        ADD COLUMN balance_alerted boolean NOT NULL DEFAULT false,
        ADD CONSTRAINT treasury_contract_reading_whole
          CHECK((held IS NULL)=(read_block IS NULL) AND (uncollected IS NULL)=(read_block IS NULL)),
        ADD CONSTRAINT treasury_contract_problem_whole
          CHECK((unbalanced_since IS NULL)=(balance_problem IS NULL)),
        ADD CONSTRAINT treasury_contract_check_tracked
          CHECK(instance_id IS NOT NULL OR (unbalanced_since IS NULL AND NOT balance_alerted));
    `);
  }

  async down(r: QueryRunner) {
    await r.query(`
      ALTER TABLE treasury_contract
        DROP COLUMN held, DROP COLUMN uncollected, DROP COLUMN unbalanced_since,
        DROP COLUMN balance_problem, DROP COLUMN balance_alerted;
    `);
  }
}
