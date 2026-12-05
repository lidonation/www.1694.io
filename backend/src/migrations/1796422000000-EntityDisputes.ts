import type { MigrationInterface, QueryRunner } from 'typeorm';

export class EntityDisputes1796422000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`CREATE TABLE entity_disputes (
      reference text PRIMARY KEY CHECK(reference ~ '^dsp_[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'),
      entity_id text NOT NULL REFERENCES entities(id),
      network text NOT NULL CHECK(network IN ('mainnet','preview','preprod')),
      subject text NOT NULL CHECK(subject IN ('wrong_managers','wrong_detail','wrong_wallet','wrong_attribution','other')),
      text text NOT NULL CHECK(length(btrim(text))>0 AND length(text)<=10000),
      email text NOT NULL CHECK(length(email) BETWEEN 3 AND 254),
      account_stake_address text,
      state text NOT NULL DEFAULT 'open' CHECK(state IN ('open','closed')),
      submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
      closed_at timestamptz,
      outcome text CHECK(length(btrim(outcome))>0 AND length(outcome)<=10000),
      CHECK((state='open' AND closed_at IS NULL AND outcome IS NULL) OR
            (state='closed' AND closed_at IS NOT NULL AND outcome IS NOT NULL))
    );
    CREATE INDEX entity_disputes_queue ON entity_disputes(network,state,submitted_at,reference);
    CREATE TABLE entity_dispute_reviews (
      reference text PRIMARY KEY REFERENCES entity_disputes(reference),
      reviewer_stake_address text NOT NULL CHECK(length(btrim(reviewer_stake_address))>0),
      outcome text NOT NULL CHECK(length(btrim(outcome))>0 AND length(outcome)<=10000),
      decided_at timestamptz NOT NULL DEFAULT clock_timestamp()
    );
    CREATE TRIGGER entity_dispute_reviews_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON entity_dispute_reviews
      FOR EACH STATEMENT EXECUTE FUNCTION entity_append_only();
    CREATE TABLE entity_dispute_rate_events (
      bucket text NOT NULL CHECK(length(bucket) BETWEEN 1 AND 300),
      created_at timestamptz NOT NULL DEFAULT clock_timestamp()
    );
    CREATE INDEX entity_dispute_rate_lookup ON entity_dispute_rate_events(bucket,created_at);
    CREATE INDEX entity_dispute_rate_expiry ON entity_dispute_rate_events(created_at);`);
  }
  async down(r: QueryRunner) {
    await r.query(
      'DROP TABLE entity_dispute_rate_events; DROP TABLE entity_dispute_reviews; DROP TABLE entity_disputes;',
    );
  }
}
