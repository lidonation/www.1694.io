import type { MigrationInterface, QueryRunner } from 'typeorm';
import matches from '../treasury-matches/data/action-matches-2026-12-27.json';

/** #866: which vendor projects, contract or wallet each enacted withdrawal paid, and who reviewed that. */
export class TreasuryActionMatches1798380000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      CREATE TABLE treasury_action_matches (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        network text NOT NULL CHECK(network IN ('mainnet','preview','preprod')),
        action_ref text NOT NULL CHECK(action_ref ~ '^[a-f0-9]{64}#(0|[1-9][0-9]*)$'),
        tracking text NOT NULL CHECK(tracking IN ('project','contract','wallet')),
        instance_id text CHECK(instance_id ~ '^[a-f0-9]{56}$'),
        project_id text CHECK(length(btrim(project_id))>0),
        vendor_entity_id text REFERENCES entities(id),
        evidence text NOT NULL CHECK(length(btrim(evidence))>0),
        reviewer text CHECK(length(btrim(reviewer))>0),
        reviewed_on date CHECK(isfinite(reviewed_on)),
        CHECK((tracking='wallet')=(instance_id IS NULL)),
        CHECK((tracking='project')=(project_id IS NOT NULL)),
        -- A row without a reviewer is a suggestion and is never published.
        CHECK((reviewer IS NULL)=(reviewed_on IS NULL)),
        -- Test projects on the Mainnet contracts.
        CONSTRAINT treasury_match_not_a_test CHECK(project_id NOT IN ('EX-000-01','EX-000-02','12345')),
        CONSTRAINT treasury_match_once UNIQUE NULLS NOT DISTINCT(network,action_ref,instance_id,project_id)
      );
      CREATE FUNCTION treasury_match_one_tracking() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.reviewer IS NULL THEN RETURN NEW; END IF;
        PERFORM pg_advisory_xact_lock(866, hashtext(NEW.network||NEW.action_ref));
        IF EXISTS (SELECT 1 FROM treasury_action_matches m WHERE m.network=NEW.network
                   AND m.action_ref=NEW.action_ref AND m.reviewer IS NOT NULL
                   AND m.id<>NEW.id AND m.tracking<>NEW.tracking) THEN
          RAISE check_violation USING MESSAGE='A withdrawal has one reviewed kind of tracking: project, contract or wallet';
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER treasury_match_one_tracking BEFORE INSERT OR UPDATE ON treasury_action_matches
        FOR EACH ROW EXECUTE FUNCTION treasury_match_one_tracking();
    `);
    await r.query(
      `INSERT INTO treasury_action_matches
        (network,action_ref,tracking,instance_id,project_id,vendor_entity_id,evidence,reviewer,reviewed_on)
      SELECT 'mainnet',m."actionId",m.tracking,m."instanceId",m."projectId",m."vendorEntityId",m.evidence,m.reviewer,m."reviewedOn"
      FROM jsonb_to_recordset($1::jsonb) AS m("actionId" text,tracking text,"instanceId" text,"projectId" text,
        "vendorEntityId" text,evidence text,reviewer text,"reviewedOn" date)`,
      [JSON.stringify(matches)],
    );
  }

  async down(r: QueryRunner) {
    await r.query(`
      DROP TABLE treasury_action_matches;
      DROP FUNCTION treasury_match_one_tracking();
    `);
  }
}
