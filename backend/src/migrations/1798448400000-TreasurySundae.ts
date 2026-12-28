import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * #874: what Sundae's treasury site says, kept apart from the chain tables. The daily
 * queue job writes all three tables. No amount, state or date is ever read from them.
 */
export class TreasurySundae1798448400000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      -- The last good reading of each network.
      CREATE TABLE treasury_sundae_reading (
        network text PRIMARY KEY,
        read_at timestamptz NOT NULL
      );

      -- Exactly the projects of that reading. Their text is written by vendors and administrators.
      CREATE TABLE treasury_sundae_project (
        network text NOT NULL REFERENCES treasury_sundae_reading ON DELETE CASCADE,
        instance_id text NOT NULL,
        project_id text NOT NULL CHECK(length(btrim(project_id))>0),
        title text,
        description text,
        vendor_name text,
        contract_url text,
        milestones jsonb NOT NULL CHECK(jsonb_typeof(milestones)='array'),
        PRIMARY KEY(network,instance_id,project_id)
      );

      -- Where Sundae and the chain disagree on what a project was paid.
      CREATE TABLE treasury_sundae_difference (
        network text NOT NULL,
        instance_id text NOT NULL,
        project_id text NOT NULL,
        asset text NOT NULL,
        -- In the smallest unit of the asset. Null when that side has no such project.
        chain_amount numeric CHECK(chain_amount>=0),
        sundae_amount numeric CHECK(sundae_amount>=0),
        gap numeric GENERATED ALWAYS AS (COALESCE(sundae_amount,0)-COALESCE(chain_amount,0)) STORED,
        first_seen_at timestamptz NOT NULL DEFAULT now(),
        seen_at timestamptz NOT NULL DEFAULT now(),
        resolved_at timestamptz,
        -- Why a reviewed difference is expected. It sends no alert.
        review_note text,
        -- The gap that the last alert named. A new one is sent when the gap changes.
        alerted_gap numeric,
        PRIMARY KEY(network,instance_id,project_id,asset),
        CHECK(gap<>0)
      );
    `);
  }

  async down(r: QueryRunner) {
    await r.query(
      'DROP TABLE treasury_sundae_difference,treasury_sundae_project,treasury_sundae_reading',
    );
  }
}
