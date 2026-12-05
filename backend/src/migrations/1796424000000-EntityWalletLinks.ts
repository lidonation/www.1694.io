import type { MigrationInterface, QueryRunner } from 'typeorm';

export class EntityWalletLinks1796424000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      CREATE TABLE entity_wallet_link_attempts (
        id uuid PRIMARY KEY,
        entity_id text NOT NULL REFERENCES entities(id),
        network text NOT NULL CHECK(network IN ('mainnet','preview')),
        action_ref text NOT NULL CHECK(action_ref ~ '^[a-f0-9]{64}#(0|[1-9][0-9]*)$'),
        stake_address text NOT NULL CHECK(length(btrim(stake_address))>0),
        issued_to text NOT NULL CHECK(length(btrim(issued_to))>0),
        issued_at timestamptz NOT NULL,
        expires_at timestamptz NOT NULL CHECK(expires_at>issued_at),
        state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','failed','proved')),
        failure text CHECK(failure IN ('another_address_signed','challenge_expired','challenge_used')),
        decided_at timestamptz,
        CHECK((state='failed') = (failure IS NOT NULL)),
        CHECK((state='pending') = (decided_at IS NULL))
      );
      CREATE INDEX entity_wallet_link_attempt_action ON entity_wallet_link_attempts(entity_id,network,action_ref,issued_at);
      CREATE TABLE entity_wallet_links (
        id uuid PRIMARY KEY,
        entity_id text NOT NULL REFERENCES entities(id),
        network text NOT NULL CHECK(network IN ('mainnet','preview')),
        action_ref text NOT NULL CHECK(action_ref ~ '^[a-f0-9]{64}#(0|[1-9][0-9]*)$'),
        stake_address text NOT NULL CHECK(length(btrim(stake_address))>0),
        address_kind text NOT NULL CHECK(address_kind IN ('key','native_script','plutus_script','unknown_script')),
        state text NOT NULL CHECK(state IN ('linked','waiting_for_person','withdrawn','revoked')),
        method text CHECK(method IN ('signed_message','signed_message_offline')),
        proved_at timestamptz,
        attempt_id uuid REFERENCES entity_wallet_link_attempts(id),
        created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        ended_at timestamptz,
        ended_by text CHECK(ended_by IN ('The entity','Lido Nation')),
        reason text CHECK(reason IS NULL OR length(btrim(reason)) BETWEEN 1 AND 1000),
        CHECK(state<>'linked' OR (method IS NOT NULL AND proved_at IS NOT NULL AND attempt_id IS NOT NULL)),
        CHECK((state IN ('withdrawn','revoked')) = (ended_at IS NOT NULL AND reason IS NOT NULL AND ended_by IS NOT NULL)),
        CHECK(state<>'withdrawn' OR ended_by='The entity'),
        CHECK(state<>'revoked' OR ended_by='Lido Nation')
      );
      CREATE UNIQUE INDEX entity_wallet_link_live ON entity_wallet_links(entity_id,network,action_ref)
        WHERE state IN ('linked','waiting_for_person');
      CREATE INDEX entity_wallet_link_public ON entity_wallet_links(entity_id,network,proved_at) WHERE state='linked';
      ALTER TABLE entity_records ADD COLUMN reason text
        CHECK(reason IS NULL OR length(btrim(reason)) BETWEEN 1 AND 1000);
      CREATE INDEX IF NOT EXISTS idx_proposal_return_stake_address ON proposals(return_stake_address);
    `);
  }
  async down(r: QueryRunner) {
    await r.query(`DROP INDEX IF EXISTS idx_proposal_return_stake_address;
      ALTER TABLE entity_records DROP COLUMN reason;
      DROP TABLE entity_wallet_links,entity_wallet_link_attempts;`);
  }
}
