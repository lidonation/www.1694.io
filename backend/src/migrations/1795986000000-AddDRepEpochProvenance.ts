import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDRepEpochProvenance1795986000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE drep_stake_epoch_provenance (
      body text NOT NULL DEFAULT 'drep' CHECK (body='drep'),
      epoch_no integer PRIMARY KEY,
      network text NOT NULL CHECK (network IN ('preview','mainnet')),
      expected_total_lovelace bigint NOT NULL CHECK (expected_total_lovelace BETWEEN 0 AND 45000000000000000),
      FOREIGN KEY (body,epoch_no) REFERENCES governance_stake_epochs(body,epoch_no) ON DELETE CASCADE
    )`);
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE drep_stake_epoch_provenance');
  }
}
