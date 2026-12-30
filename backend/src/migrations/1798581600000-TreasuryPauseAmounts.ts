import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A pause or resume now carries the amount of the milestones it is about (#876). Rows
 * saved before have none until the next run of the treasury job works them out again.
 */
export class TreasuryPauseAmounts1798581600000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      ALTER TABLE treasury_contract_movement
        DROP CONSTRAINT treasury_contract_movement_check1,
        ADD CONSTRAINT treasury_contract_movement_amount CHECK(
          kind IN ('paused','resumed')
          OR (amount IS NULL)=(kind IN ('changed','evidence','reorganized')));
    `);
  }

  async down(r: QueryRunner) {
    // A payout that pays in two assets had one row for its pause.
    await r.query(`
      CREATE TEMP TABLE treasury_pause ON COMMIT DROP AS
        SELECT DISTINCT network,instance_id,tx_hash,kind,funding_output
        FROM treasury_contract_movement WHERE kind IN ('paused','resumed');
      DELETE FROM treasury_contract_movement WHERE kind IN ('paused','resumed');
      INSERT INTO treasury_contract_movement(network,instance_id,tx_hash,kind,funding_output)
        SELECT * FROM treasury_pause;
      ALTER TABLE treasury_contract_movement
        DROP CONSTRAINT treasury_contract_movement_amount,
        ADD CONSTRAINT treasury_contract_movement_check1
          CHECK((amount IS NULL)=(kind IN ('paused','resumed','changed','evidence','reorganized')));
    `);
  }
}
