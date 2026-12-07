import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ActionSurveys1796425400000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      CREATE TABLE voting_center_survey_pin (
        proposal_id text PRIMARY KEY REFERENCES proposals(id) ON DELETE CASCADE,
        survey_tx_hash text NOT NULL CHECK (survey_tx_hash ~ '^[0-9a-f]{64}$'),
        survey_index integer NOT NULL CHECK (survey_index BETWEEN 0 AND 65535),
        pinned_by text NOT NULL,
        pinned_at timestamptz NOT NULL DEFAULT clock_timestamp()
      );
      CREATE TABLE voting_center_survey_batch (
        tx_hash text PRIMARY KEY CHECK (tx_hash ~ '^[0-9a-f]{64}$'),
        signed_tx text NOT NULL,
        expires_slot bigint NOT NULL,
        fee_inputs text[] NOT NULL
      );
      CREATE TABLE voting_center_survey_definition (
        proposal_id text NOT NULL REFERENCES proposals(id) ON DELETE CASCADE,
        tx_hash text NOT NULL REFERENCES voting_center_survey_batch(tx_hash),
        survey_index integer NOT NULL CHECK (survey_index BETWEEN 0 AND 65535),
        PRIMARY KEY (tx_hash, survey_index),
        UNIQUE (proposal_id, tx_hash)
      );
    `);
  }
  async down(r: QueryRunner) {
    await r.query(
      'DROP TABLE voting_center_survey_definition, voting_center_survey_batch, voting_center_survey_pin',
    );
  }
}
