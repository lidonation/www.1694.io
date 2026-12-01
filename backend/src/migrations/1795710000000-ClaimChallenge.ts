import { MigrationInterface, QueryRunner } from 'typeorm';

export class ClaimChallenge1795710000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE claim_challenge (
      id uuid PRIMARY KEY,
      stake_key text NOT NULL,
      drep_id text NOT NULL,
      nonce text NOT NULL,
      expires_at timestamptz NOT NULL
    )`);
    await queryRunner.query(
      'CREATE INDEX claim_challenge_expiry ON claim_challenge (expires_at)',
    );
    await queryRunner.query(
      'CREATE INDEX claim_challenge_stake ON claim_challenge (stake_key)',
    );
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE claim_challenge');
  }
}
