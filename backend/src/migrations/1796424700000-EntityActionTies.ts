import type { MigrationInterface, QueryRunner } from 'typeorm';

export class EntityActionTies1796424700000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      CREATE TABLE entity_tie_requests (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        entity_id text NOT NULL REFERENCES entities(id),
        claim_id uuid NOT NULL REFERENCES entity_claims(id),
        network text NOT NULL CHECK(network IN ('mainnet','preview','preprod')),
        action_ref text NOT NULL CHECK(action_ref ~ '^[a-f0-9]{64}#(0|[1-9][0-9]*)$'),
        statement text NOT NULL CHECK(length(btrim(statement)) BETWEEN 1 AND 5000),
        evidence_url text CHECK(length(evidence_url)<=2000 AND evidence_url LIKE 'https://%'),
        submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        state text NOT NULL DEFAULT 'open' CHECK(state IN ('open','tied','refused')),
        decided_at timestamptz,
        CHECK((state='open') = (decided_at IS NULL))
      );
      CREATE UNIQUE INDEX entity_tie_request_one_open ON entity_tie_requests(entity_id,network,action_ref) WHERE state='open';
      CREATE INDEX entity_tie_request_queue ON entity_tie_requests(network,submitted_at,id) WHERE state='open';
      CREATE TABLE entity_untied_actions (
        entity_id text NOT NULL REFERENCES entities(id),
        network text NOT NULL CHECK(network IN ('mainnet','preview','preprod')),
        action_ref text NOT NULL CHECK(action_ref ~ '^[a-f0-9]{64}#(0|[1-9][0-9]*)$'),
        reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 5000),
        untied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        PRIMARY KEY(entity_id,network,action_ref)
      );
      ALTER TABLE entity_claim_rate_event DROP CONSTRAINT entity_claim_rate_event_kind_check,
        ADD CONSTRAINT entity_claim_rate_event_kind_check CHECK(kind IN ('code','submit','email','tie_request'));
      CREATE FUNCTION entity_prevent_retie() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        -- Serialize with the entity lock taken by the reviewer before untying or restoring.
        PERFORM id FROM entities WHERE id=NEW.entity_id FOR UPDATE;
        IF EXISTS (SELECT 1 FROM entity_untied_actions u WHERE u.entity_id=NEW.entity_id
                   AND u.network=NEW.network AND u.action_ref=NEW.action_ref) THEN
          RAISE check_violation USING MESSAGE='This action was untied; only a reviewed request can restore it';
        END IF;
        RETURN NEW;
      END;
      $$;
      CREATE TRIGGER entity_prevent_retie BEFORE INSERT OR UPDATE OF entity_id,network,action_ref,basis
        ON entity_governance_actions FOR EACH ROW EXECUTE FUNCTION entity_prevent_retie();
    `);
  }

  async down(r: QueryRunner) {
    await r.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM entity_tie_requests) OR EXISTS (SELECT 1 FROM entity_untied_actions) THEN
        RAISE EXCEPTION 'Action tie decisions or requests exist; roll forward to preserve history';
      END IF;
    END $$;
    DROP TRIGGER entity_prevent_retie ON entity_governance_actions;
    DROP FUNCTION entity_prevent_retie();
    DROP TABLE entity_untied_actions,entity_tie_requests;
    DELETE FROM entity_claim_rate_event WHERE kind='tie_request';
    ALTER TABLE entity_claim_rate_event DROP CONSTRAINT entity_claim_rate_event_kind_check,
      ADD CONSTRAINT entity_claim_rate_event_kind_check CHECK(kind IN ('code','submit','email'));`);
  }
}
