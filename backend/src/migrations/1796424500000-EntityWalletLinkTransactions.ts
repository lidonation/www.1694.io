import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * #520: a script address links with a transaction of its own (spec 17 section 8.4).
 * An attempt carries the challenge (the nonce), what the chain showed, and its outcome.
 */
export class EntityWalletLinkTransactions1796424500000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      ALTER TABLE entity_wallet_link_attempts
        DROP CONSTRAINT entity_wallet_link_attempts_state_check,
        DROP CONSTRAINT entity_wallet_link_attempts_failure_check,
        DROP CONSTRAINT entity_wallet_link_attempts_check1,
        DROP CONSTRAINT entity_wallet_link_attempts_check2,
        ADD COLUMN route text NOT NULL DEFAULT 'signed_message' CHECK(route IN ('signed_message','transaction')),
        ADD COLUMN address_kind text NOT NULL DEFAULT 'key'
          CHECK(address_kind IN ('key','native_script','plutus_script','unknown_script')),
        ADD COLUMN nonce text CHECK(nonce ~ '^[a-f0-9]{32}$'),
        ADD COLUMN reason text CHECK(reason IS NULL OR length(btrim(reason)) BETWEEN 1 AND 5000),
        ADD COLUMN tx_hash text CHECK(tx_hash ~ '^[a-f0-9]{64}$'),
        ADD COLUMN tx_index integer CHECK(tx_index>=0),
        ADD COLUMN block_hash text CHECK(block_hash ~ '^[a-f0-9]{64}$'),
        ADD COLUMN block_height bigint CHECK(block_height>=0),
        ADD COLUMN block_time timestamptz,
        ADD COLUMN proof_kind text CHECK(proof_kind IN ('withdrawal','vote_delegation','deregistration','registration')),
        ADD COLUMN script_hash text CHECK(script_hash ~ '^[a-f0-9]{56}$'),
        ADD COLUMN script_type text CHECK(script_type IN ('timelock','plutusV1','plutusV2','plutusV3')),
        ADD COLUMN script_size integer CHECK(script_size>=0),
        ADD COLUMN script_cbor text CHECK(script_cbor ~ '^([a-f0-9]{2})*$'),
        ADD COLUMN metadata jsonb,
        ADD COLUMN found_at timestamptz,
        ADD COLUMN depth integer CHECK(depth>=0),
        ADD COLUMN checked_at timestamptz,
        ADD CONSTRAINT entity_wallet_link_attempts_state_check
          CHECK(state IN ('pending','found','review','failed','proved')),
        ADD CONSTRAINT entity_wallet_link_attempts_failure_check CHECK(failure IN (
          'another_address_signed','challenge_expired','challenge_used',
          'not_authorised','before_challenge','after_expiry','rolled_back','metadata_differs','refused_by_reviewer')),
        ADD CONSTRAINT entity_wallet_link_attempts_failed_has_failure CHECK((state='failed') = (failure IS NOT NULL)),
        ADD CONSTRAINT entity_wallet_link_attempts_open_undecided
          CHECK((state IN ('pending','found','review')) = (decided_at IS NULL)),
        ADD CONSTRAINT entity_wallet_link_attempts_route_nonce CHECK((route='transaction') = (nonce IS NOT NULL)),
        ADD CONSTRAINT entity_wallet_link_attempts_reason_refused
          CHECK((reason IS NOT NULL) = (failure IS NOT DISTINCT FROM 'refused_by_reviewer')),
        ADD CONSTRAINT entity_wallet_link_attempts_found_evidence CHECK(
          state NOT IN ('found','review') OR (route='transaction' AND tx_hash IS NOT NULL AND block_hash IS NOT NULL
            AND block_height IS NOT NULL AND block_time IS NOT NULL AND proof_kind IS NOT NULL AND script_hash IS NOT NULL
            AND script_type IS NOT NULL AND metadata IS NOT NULL AND found_at IS NOT NULL)),
        ADD CONSTRAINT entity_wallet_link_attempts_review_plutus
          CHECK(state<>'review' OR (script_type LIKE 'plutus%' AND script_cbor IS NOT NULL));
      CREATE UNIQUE INDEX entity_wallet_link_attempt_nonce ON entity_wallet_link_attempts(nonce) WHERE nonce IS NOT NULL;
      CREATE INDEX entity_wallet_link_attempt_open_tx ON entity_wallet_link_attempts(network,state,expires_at)
        WHERE route='transaction' AND state IN ('pending','found');
      CREATE INDEX entity_wallet_link_attempt_review ON entity_wallet_link_attempts(network,found_at,id) WHERE state='review';
      ALTER TABLE entity_wallet_links
        DROP CONSTRAINT entity_wallet_links_method_check,
        ADD CONSTRAINT entity_wallet_links_method_check
          CHECK(method IN ('signed_message','signed_message_offline','transaction','transaction_reviewed'));
      CREATE UNIQUE INDEX entity_wallet_link_attempt_once ON entity_wallet_links(attempt_id) WHERE attempt_id IS NOT NULL;
    `);
  }

  async down(r: QueryRunner) {
    await r.query(`
      DROP INDEX entity_wallet_link_attempt_once;
      DELETE FROM entity_wallet_links WHERE method IN ('transaction','transaction_reviewed');
      ALTER TABLE entity_wallet_links DROP CONSTRAINT entity_wallet_links_method_check,
        ADD CONSTRAINT entity_wallet_links_method_check CHECK(method IN ('signed_message','signed_message_offline'));
      DROP INDEX entity_wallet_link_attempt_review;
      DROP INDEX entity_wallet_link_attempt_open_tx;
      DROP INDEX entity_wallet_link_attempt_nonce;
      DELETE FROM entity_wallet_link_attempts WHERE route='transaction';
      ALTER TABLE entity_wallet_link_attempts
        DROP CONSTRAINT entity_wallet_link_attempts_review_plutus,
        DROP CONSTRAINT entity_wallet_link_attempts_found_evidence,
        DROP CONSTRAINT entity_wallet_link_attempts_reason_refused,
        DROP CONSTRAINT entity_wallet_link_attempts_route_nonce,
        DROP CONSTRAINT entity_wallet_link_attempts_open_undecided,
        DROP CONSTRAINT entity_wallet_link_attempts_failed_has_failure,
        DROP CONSTRAINT entity_wallet_link_attempts_failure_check,
        DROP CONSTRAINT entity_wallet_link_attempts_state_check,
        DROP COLUMN checked_at, DROP COLUMN depth, DROP COLUMN found_at, DROP COLUMN metadata,
        DROP COLUMN script_cbor, DROP COLUMN script_size, DROP COLUMN script_type, DROP COLUMN script_hash,
        DROP COLUMN proof_kind, DROP COLUMN block_time, DROP COLUMN block_height, DROP COLUMN block_hash,
        DROP COLUMN tx_index, DROP COLUMN tx_hash, DROP COLUMN reason, DROP COLUMN nonce,
        DROP COLUMN address_kind, DROP COLUMN route,
        ADD CONSTRAINT entity_wallet_link_attempts_state_check CHECK(state IN ('pending','failed','proved')),
        ADD CONSTRAINT entity_wallet_link_attempts_failure_check
          CHECK(failure IN ('another_address_signed','challenge_expired','challenge_used')),
        ADD CONSTRAINT entity_wallet_link_attempts_check1 CHECK((state='failed') = (failure IS NOT NULL)),
        ADD CONSTRAINT entity_wallet_link_attempts_check2 CHECK((state='pending') = (decided_at IS NULL));
    `);
  }
}
