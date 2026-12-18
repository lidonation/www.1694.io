import type { MigrationInterface, QueryRunner } from 'typeorm';

/** A voter's constitution checklist draft is kept with their ballot entry, next to the draft text. */
export class BallotRationaleChecklist1797001013000 implements MigrationInterface {
  name = 'BallotRationaleChecklist1797001013000';

  async up(queryRunner: QueryRunner) {
    await queryRunner.query(
      `ALTER TABLE voting_center_ballot ADD COLUMN rationale_checklist jsonb
         CHECK (octet_length(rationale_checklist::text) <= 524288)`,
    );
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(
      'ALTER TABLE voting_center_ballot DROP COLUMN rationale_checklist',
    );
  }
}
