import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CommunityFeedbackContacts1797001001000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE community_feedback_contact (
        project text NOT NULL,
        id uuid NOT NULL,
        email text NOT NULL,
        resend_hash text NOT NULL,
        stop_hash text NOT NULL UNIQUE,
        verify_hash text UNIQUE,
        verify_until timestamptz,
        verified_at timestamptz,
        expires_at timestamptz NOT NULL DEFAULT (statement_timestamp() + interval '72 hours'),
        attempts integer NOT NULL DEFAULT 0,
        sent_at timestamptz,
        queued boolean NOT NULL DEFAULT true,
        PRIMARY KEY (project, id),
        FOREIGN KEY (project, id) REFERENCES community_feedback_receipt ON DELETE CASCADE
      );
      CREATE INDEX community_feedback_contact_expiry ON community_feedback_contact (expires_at);
      CREATE INDEX community_feedback_contact_queue ON community_feedback_contact (expires_at) WHERE queued;
      CREATE TABLE community_feedback_delivery (
        project text NOT NULL,
        id uuid NOT NULL,
        occurred_at timestamptz NOT NULL,
        action text NOT NULL CHECK (action IN ('close', 'reopen')),
        claimed_at timestamptz,
        PRIMARY KEY (project, id, occurred_at, action),
        FOREIGN KEY (project, id) REFERENCES community_feedback_contact ON DELETE CASCADE
      );
      CREATE INDEX community_feedback_delivery_queue ON community_feedback_delivery (project, occurred_at) WHERE claimed_at IS NULL;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'DROP TABLE community_feedback_delivery, community_feedback_contact',
    );
  }
}
