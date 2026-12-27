import type { MigrationInterface, QueryRunner } from 'typeorm';

/** #878: what each reviewer's decision on a withdrawal replaced, and why. */
export class TreasuryMatchHistory1798400000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      CREATE TABLE treasury_action_match_changes (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        network text NOT NULL CHECK(network IN ('mainnet','preview','preprod')),
        action_ref text NOT NULL CHECK(action_ref ~ '^[a-f0-9]{64}#(0|[1-9][0-9]*)$'),
        matches_before jsonb NOT NULL CHECK(jsonb_typeof(matches_before)='array'),
        matches_after jsonb NOT NULL CHECK(jsonb_typeof(matches_after)='array'),
        evidence text NOT NULL CHECK(length(btrim(evidence))>0),
        reviewer text NOT NULL CHECK(length(btrim(reviewer))>0),
        changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
      );
      CREATE INDEX treasury_action_match_changes_action
        ON treasury_action_match_changes(network,action_ref,id);
      CREATE TRIGGER treasury_action_match_changes_append_only
        BEFORE UPDATE OR DELETE OR TRUNCATE ON treasury_action_match_changes
        FOR EACH STATEMENT EXECUTE FUNCTION entity_append_only();
    `);
  }

  async down(r: QueryRunner) {
    await r.query('DROP TABLE treasury_action_match_changes');
  }
}
