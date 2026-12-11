import type { MigrationInterface, QueryRunner } from 'typeorm';
export class InteractionRateLimits1796156000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE interaction_rate_event (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,"stakeKey" text NOT NULL,
      kind text NOT NULL CHECK(kind IN ('response','reaction')),
      "createdAt" timestamptz NOT NULL DEFAULT clock_timestamp())`);
    await queryRunner.query(
      `CREATE INDEX interaction_comment_parent ON comment ("parentEntity","parentId","createdAt",id) WHERE "deletedAt" IS NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX interaction_rate_actor ON interaction_rate_event ("stakeKey",kind,"createdAt")`,
    );
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX interaction_comment_parent');
    await queryRunner.query('DROP TABLE interaction_rate_event');
  }
}
