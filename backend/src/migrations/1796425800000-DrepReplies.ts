import type { MigrationInterface, QueryRunner } from 'typeorm';

export class DrepReplies1796425800000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`CREATE TABLE voting_center_drep_reply (
      id uuid PRIMARY KEY,
      author text NOT NULL,
      action text NOT NULL,
      text text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 500),
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (author, action)
    )`);
    await queryRunner.query(`CREATE INDEX voting_center_drep_reply_record
      ON voting_center_drep_reply (author, created_at DESC, id DESC)`);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query('DROP TABLE voting_center_drep_reply');
  }
}
