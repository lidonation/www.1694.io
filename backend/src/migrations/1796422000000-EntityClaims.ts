import type { MigrationInterface, QueryRunner } from 'typeorm';

export class EntityClaims1796422000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      CREATE TABLE entity_claim_codes (
        entity_id text NOT NULL REFERENCES entities(id),
        stake_key text NOT NULL CHECK(length(btrim(stake_key))>0),
        code text NOT NULL UNIQUE,
        expires_at timestamptz NOT NULL,
        PRIMARY KEY(entity_id,stake_key)
      );
      CREATE INDEX entity_claim_code_expiry ON entity_claim_codes(expires_at);
      CREATE TABLE entity_claims (
        id uuid PRIMARY KEY,
        entity_id text NOT NULL REFERENCES entities(id),
        stake_key text NOT NULL CHECK(length(btrim(stake_key))>0),
        code text NOT NULL UNIQUE,
        name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 200),
        role text NOT NULL CHECK(length(btrim(role)) BETWEEN 1 AND 200),
        email text NOT NULL CHECK(length(email) BETWEEN 3 AND 254),
        published_code_url text NOT NULL,
        note text NOT NULL DEFAULT '' CHECK(length(note)<=5000),
        authorised boolean NOT NULL CHECK(authorised),
        state text NOT NULL DEFAULT 'submitted' CHECK(state IN ('submitted','in_review','approved','declined')),
        submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        email_confirmed_at timestamptz,
        review_started_at timestamptz,
        decided_at timestamptz,
        reason text,
        token_hash text,
        token_expires_at timestamptz,
        CHECK(state='submitted' OR email_confirmed_at IS NOT NULL),
        CHECK(state<>'declined' OR length(btrim(reason))>0),
        CHECK((state IN ('approved','declined')) = (decided_at IS NOT NULL)),
        CHECK((token_hash IS NULL) = (token_expires_at IS NULL))
      );
      CREATE UNIQUE INDEX entity_claim_one_open ON entity_claims(entity_id,stake_key)
        WHERE state IN ('submitted','in_review');
      CREATE UNIQUE INDEX entity_claim_one_approved ON entity_claims(entity_id,stake_key) WHERE state='approved';
      CREATE INDEX entity_claim_actor ON entity_claims(stake_key,entity_id,submitted_at);
      CREATE INDEX entity_claim_queue ON entity_claims(submitted_at,id)
        WHERE email_confirmed_at IS NOT NULL AND state IN ('submitted','in_review');
      CREATE TABLE entity_claim_rate_event (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        stake_key text NOT NULL,
        kind text NOT NULL CHECK(kind IN ('code','submit','email')),
        created_at timestamptz NOT NULL DEFAULT clock_timestamp()
      );
      CREATE INDEX entity_claim_rate_expiry ON entity_claim_rate_event(created_at);
      CREATE INDEX entity_claim_rate_actor ON entity_claim_rate_event(stake_key,kind,created_at);
    `);
  }
  async down(r: QueryRunner) {
    await r.query(
      'DROP TABLE entity_claim_rate_event,entity_claims,entity_claim_codes',
    );
  }
}
