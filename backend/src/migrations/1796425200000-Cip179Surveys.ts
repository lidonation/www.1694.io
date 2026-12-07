import type { MigrationInterface, QueryRunner } from 'typeorm';

const hex = (column: string, bytes: number) =>
  `CHECK (${column} ~ '^[0-9a-f]{${bytes * 2}}$')`;

/**
 * UI Build 15.1 (#574): every CIP-179 survey, response and cancellation read
 * from db-sync label 17, the action links found in fetched CIP-108 anchors,
 * and 1694.io note-key announcements. cip179_payloads keeps each indexed
 * metadatum's raw CBOR (label 17 and the note-key label), so rows can be
 * re-decoded without the lossy JSON form. Each response keeps the facts its
 * decision is built from and the decision itself: counted or excluded, the
 * reason, and whether it is the newest for its survey, role and credential.
 */
export class Cip179Surveys1796425200000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      CREATE TABLE cip179_index_state (
        id smallint PRIMARY KEY CHECK (id = 1),
        tx_id bigint NOT NULL CHECK (tx_id >= 0),
        slot bigint NOT NULL CHECK (slot >= 0),
        block_hash text NOT NULL ${hex('block_hash', 32)},
        updated_at timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE cip179_payloads (
        tx_hash text NOT NULL ${hex('tx_hash', 32)},
        label integer NOT NULL CHECK (label >= 0),
        slot bigint NOT NULL,
        block_hash text NOT NULL ${hex('block_hash', 32)},
        tx_index integer NOT NULL CHECK (tx_index >= 0),
        epoch integer NOT NULL CHECK (epoch >= 0),
        payload_tag smallint,
        item_count integer NOT NULL DEFAULT 0,
        status text NOT NULL CHECK (status IN ('decoded','malformed')),
        reason text,
        cbor text NOT NULL CHECK (cbor ~ '^([0-9a-f]{2})+$'),
        PRIMARY KEY (tx_hash, label)
      );
      CREATE INDEX cip179_payloads_slot ON cip179_payloads (slot);

      CREATE TABLE cip179_surveys (
        tx_hash text NOT NULL ${hex('tx_hash', 32)},
        survey_index integer NOT NULL CHECK (survey_index >= 0),
        slot bigint NOT NULL,
        block_hash text NOT NULL ${hex('block_hash', 32)},
        tx_index integer NOT NULL,
        epoch integer NOT NULL,
        spec_version integer,
        owner_kind smallint CHECK (owner_kind IN (0,1)),
        owner_hash text CHECK (owner_hash IS NULL OR owner_hash ~ '^[0-9a-f]{56}$'),
        owner_proven boolean NOT NULL DEFAULT false,
        title text,
        description text,
        eligible_roles integer[],
        end_epoch integer,
        submission_mode smallint CHECK (submission_mode IN (0,1)),
        content_anchor_url text,
        content_anchor_hash text CHECK (content_anchor_hash IS NULL OR content_anchor_hash ~ '^[0-9a-f]{64}$'),
        content_check text CHECK (content_check IN ('match','mismatch','unreachable')),
        content_json jsonb,
        content_checked_at timestamptz,
        valid boolean NOT NULL,
        invalid_reason text,
        cancelled_tx_hash text,
        cancelled_slot bigint,
        final boolean NOT NULL DEFAULT false,
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (tx_hash, survey_index),
        CONSTRAINT cip179_surveys_reason CHECK (valid = (invalid_reason IS NULL))
      );
      CREATE INDEX cip179_surveys_open ON cip179_surveys (end_epoch) WHERE NOT final;

      CREATE TABLE cip179_questions (
        survey_tx_hash text NOT NULL,
        survey_index integer NOT NULL,
        question_index integer NOT NULL CHECK (question_index >= 0),
        spec_version integer NOT NULL,
        type_tag smallint NOT NULL CHECK (type_tag BETWEEN 0 AND 6),
        prompt text NOT NULL,
        required boolean NOT NULL,
        options text[],
        option_count integer,
        spec jsonb NOT NULL,
        PRIMARY KEY (survey_tx_hash, survey_index, question_index),
        FOREIGN KEY (survey_tx_hash, survey_index)
          REFERENCES cip179_surveys (tx_hash, survey_index) ON DELETE CASCADE
      );

      CREATE TABLE cip179_responses (
        tx_hash text NOT NULL ${hex('tx_hash', 32)},
        response_index integer NOT NULL CHECK (response_index >= 0),
        slot bigint NOT NULL,
        block_hash text NOT NULL ${hex('block_hash', 32)},
        tx_index integer NOT NULL,
        epoch integer NOT NULL,
        spec_version integer,
        survey_tx_hash text CHECK (survey_tx_hash IS NULL OR survey_tx_hash ~ '^[0-9a-f]{64}$'),
        survey_index integer,
        role smallint CHECK (role BETWEEN 0 AND 4),
        credential_kind smallint CHECK (credential_kind IN (0,1)),
        credential_hash text CHECK (credential_hash IS NULL OR credential_hash ~ '^[0-9a-f]{56}$'),
        answers jsonb,
        sealed_answers text CHECK (sealed_answers IS NULL OR sealed_answers ~ '^([0-9a-f]{2})*$'),
        rationale_url text,
        rationale_hash text CHECK (rationale_hash IS NULL OR rationale_hash ~ '^[0-9a-f]{64}$'),
        malformed_reason text,
        signer_proof text CHECK (signer_proof IN ('required_signers','native_script')),
        vote_actions text[] NOT NULL DEFAULT '{}',
        role_held boolean,
        role_held_end_epoch boolean,
        counted boolean NOT NULL DEFAULT false,
        exclusion_reason text,
        proof text CHECK (proof IN ('required_signers','native_script','vote_binding')),
        is_latest boolean NOT NULL DEFAULT false,
        phase text NOT NULL DEFAULT 'provisional' CHECK (phase IN ('provisional','final')),
        decided_at timestamptz,
        PRIMARY KEY (tx_hash, response_index),
        CONSTRAINT cip179_responses_decision CHECK (
          counted = (exclusion_reason IS NULL) AND (NOT is_latest OR counted)
          AND (NOT counted OR proof IS NOT NULL))
      );
      CREATE INDEX cip179_responses_survey ON cip179_responses (survey_tx_hash, survey_index);
      CREATE INDEX cip179_responses_credential ON cip179_responses (credential_hash, role);
      CREATE INDEX cip179_responses_slot ON cip179_responses (slot);

      CREATE TABLE cip179_cancellations (
        tx_hash text NOT NULL ${hex('tx_hash', 32)},
        cancel_index integer NOT NULL CHECK (cancel_index >= 0),
        slot bigint NOT NULL,
        block_hash text NOT NULL ${hex('block_hash', 32)},
        tx_index integer NOT NULL,
        epoch integer NOT NULL,
        spec_version integer NOT NULL,
        survey_tx_hash text CHECK (survey_tx_hash IS NULL OR survey_tx_hash ~ '^[0-9a-f]{64}$'),
        survey_index integer,
        owner_proven boolean NOT NULL DEFAULT false,
        valid boolean NOT NULL DEFAULT false,
        invalid_reason text,
        PRIMARY KEY (tx_hash, cancel_index),
        CONSTRAINT cip179_cancellations_reason CHECK (valid = (invalid_reason IS NULL))
      );
      CREATE INDEX cip179_cancellations_survey ON cip179_cancellations (survey_tx_hash, survey_index);

      CREATE TABLE cip179_action_links (
        proposal_id text PRIMARY KEY,
        action_tx_hash text NOT NULL ${hex('action_tx_hash', 32)},
        action_index integer NOT NULL CHECK (action_index >= 0),
        expiration_epoch integer,
        spec_version integer,
        survey_tx_hash text CHECK (survey_tx_hash IS NULL OR survey_tx_hash ~ '^[0-9a-f]{64}$'),
        survey_index integer,
        valid boolean NOT NULL,
        invalid_reason text,
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT cip179_action_links_reason CHECK (valid = (invalid_reason IS NULL))
      );
      CREATE INDEX cip179_action_links_survey ON cip179_action_links (survey_tx_hash, survey_index) WHERE valid;

      CREATE TABLE note_key_announcements (
        tx_hash text NOT NULL ${hex('tx_hash', 32)},
        announcement_index integer NOT NULL CHECK (announcement_index >= 0),
        slot bigint NOT NULL,
        block_hash text NOT NULL ${hex('block_hash', 32)},
        tx_index integer NOT NULL,
        epoch integer NOT NULL,
        format_version integer,
        credential_kind smallint CHECK (credential_kind IN (0,1)),
        credential_hash text CHECK (credential_hash IS NULL OR credential_hash ~ '^[0-9a-f]{56}$'),
        public_key text CHECK (public_key IS NULL OR public_key ~ '^[0-9a-f]{64}$'),
        key_version integer,
        signer_proof boolean NOT NULL DEFAULT false,
        drep_registered boolean NOT NULL DEFAULT false,
        valid boolean NOT NULL,
        invalid_reason text,
        is_latest boolean NOT NULL DEFAULT false,
        PRIMARY KEY (tx_hash, announcement_index),
        CONSTRAINT note_key_announcements_reason CHECK (
          valid = (invalid_reason IS NULL) AND (NOT is_latest OR valid))
      );
      CREATE INDEX note_key_announcements_credential ON note_key_announcements (credential_hash);
    `);
  }

  async down(r: QueryRunner) {
    await r.query(`DROP TABLE note_key_announcements, cip179_action_links,
      cip179_cancellations, cip179_responses, cip179_questions, cip179_surveys,
      cip179_payloads, cip179_index_state`);
  }
}
