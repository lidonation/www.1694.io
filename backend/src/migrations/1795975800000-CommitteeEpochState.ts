import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CommitteeEpochState1795975800000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE committee_epoch_states (
      network text NOT NULL CHECK (network IN ('preview','mainnet')),
      epoch_no integer NOT NULL CHECK (epoch_no >= 0),
      source text NOT NULL CHECK (length(trim(source)) > 0),
      complete boolean NOT NULL DEFAULT false,
      expected_member_count integer NOT NULL CHECK (expected_member_count >= 0),
      confidence text NOT NULL CHECK (confidence IN ('normal','no_confidence')),
      threshold_numerator integer, threshold_denominator integer,
      snapshotted_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (network, epoch_no),
      CHECK ((confidence = 'no_confidence' AND threshold_numerator IS NULL AND threshold_denominator IS NULL)
        OR (threshold_numerator IS NOT NULL AND threshold_denominator IS NOT NULL
          AND threshold_numerator >= 0 AND threshold_denominator > 0 AND threshold_numerator <= threshold_denominator))
    )`);
    await runner.query(`CREATE TABLE committee_epoch_members (
      network text NOT NULL, epoch_no integer NOT NULL,
      cold_credential text NOT NULL CHECK (length(trim(cold_credential)) > 0),
      hot_credential text,
      voter_aliases text[] NOT NULL,
      expiration_epoch integer NOT NULL CHECK (expiration_epoch >= 0),
      resigned boolean NOT NULL,
      PRIMARY KEY (network, epoch_no, cold_credential),
      FOREIGN KEY (network, epoch_no) REFERENCES committee_epoch_states(network, epoch_no) ON DELETE CASCADE
    )`);
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE committee_epoch_members');
    await runner.query('DROP TABLE committee_epoch_states');
  }
}
