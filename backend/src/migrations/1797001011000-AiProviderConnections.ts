import { MigrationInterface, QueryRunner } from 'typeorm';

export class AiProviderConnections1797001011000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE ai_provider_connection (
      owner text NOT NULL,
      provider text NOT NULL,
      sealed_key text NOT NULL,
      key_hash text NOT NULL,
      connected_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (owner, provider)
    )`);
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE ai_provider_connection');
  }
}
