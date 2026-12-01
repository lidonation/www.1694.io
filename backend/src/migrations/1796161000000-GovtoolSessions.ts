import { MigrationInterface, QueryRunner } from 'typeorm';

export class GovtoolSessions1796161000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE govtool_session (
      id uuid PRIMARY KEY,
      expires_at timestamptz NOT NULL,
      encrypted_state text NOT NULL
    )`);
    await queryRunner.query(
      'CREATE INDEX govtool_session_expiry ON govtool_session (expires_at)',
    );
    // Legacy wallet-wide records cannot prove a browser-session binding.
    await queryRunner.query(`DELETE FROM oauth WHERE provider = 'govtools'`);
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE govtool_session');
  }
}
