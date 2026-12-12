import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddGovernanceStakeEpochs1795979000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE governance_stake_epochs (
      body text NOT NULL CHECK (body IN ('drep', 'spo')),
      epoch_no integer NOT NULL CHECK (epoch_no >= 0),
      expected_members integer NOT NULL CHECK (expected_members >= 0),
      complete boolean NOT NULL DEFAULT false,
      source text NOT NULL,
      captured_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (body, epoch_no)
    )`);
    await queryRunner.query(`CREATE TABLE governance_stake_epoch_members (
      body text NOT NULL,
      epoch_no integer NOT NULL,
      voter text NOT NULL CHECK (length(voter) > 0),
      amount_lovelace bigint NOT NULL CHECK (amount_lovelace >= 0 AND amount_lovelace <= 45000000000000000),
      active boolean NOT NULL,
      default_vote text CHECK (default_vote IN ('none', 'abstain', 'no_confidence')),
      PRIMARY KEY (body, epoch_no, voter),
      FOREIGN KEY (body, epoch_no) REFERENCES governance_stake_epochs(body, epoch_no) ON DELETE CASCADE
    )`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE governance_stake_epoch_members');
    await queryRunner.query('DROP TABLE governance_stake_epochs');
  }
}
