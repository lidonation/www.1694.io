import type { MigrationInterface, QueryRunner } from 'typeorm';

export class VotingCenterNoteQuota1796425900000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`CREATE TABLE voting_center_note_quota (
      kind text NOT NULL,
      actor text NOT NULL,
      action_ref text,
      created_at timestamptz NOT NULL,
      CHECK ((kind = 'note' AND action_ref IS NOT NULL)
        OR (kind = 'report' AND action_ref IS NULL))
    )`);
    await queryRunner.query(`CREATE INDEX voting_center_note_quota_actor_time
      ON voting_center_note_quota (kind, actor, created_at)`);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query('DROP TABLE voting_center_note_quota');
  }
}
