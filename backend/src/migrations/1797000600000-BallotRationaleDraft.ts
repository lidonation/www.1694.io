import type { MigrationInterface, QueryRunner } from 'typeorm';

/** A voter's rationale draft text is kept with their ballot entry. */
export class BallotRationaleDraft1797000600000 implements MigrationInterface {
  name = 'BallotRationaleDraft1797000600000';

  async up(queryRunner: QueryRunner) {
    await queryRunner.query(
      `ALTER TABLE voting_center_ballot ADD COLUMN rationale_draft text
         CHECK (char_length(rationale_draft) <= 10000)`,
    );
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(
      'ALTER TABLE voting_center_ballot DROP COLUMN rationale_draft',
    );
  }
}
