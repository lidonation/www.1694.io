import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSiteEventHistory1795991400000 implements MigrationInterface {
  name = 'AddSiteEventHistory1795991400000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE drep_site_event (
      id bigserial PRIMARY KEY,
      event_key text NOT NULL UNIQUE,
      event_type text NOT NULL CHECK (event_type='profile_claim'),
      profile_id integer NOT NULL,
      drep_id text NOT NULL CHECK (drep_id<>''),
      actor_signature_id integer NOT NULL,
      actor_stake_key text NOT NULL,
      controller_id text NOT NULL,
      occurred_at timestamptz NOT NULL,
      source text NOT NULL CHECK (source IN ('claim_writer','audit_recovery')),
      evidence_ref text NOT NULL CHECK (evidence_ref<>''),
      recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
    )`);
    await runner.query(
      'CREATE INDEX idx_site_event_drep_time ON drep_site_event (drep_id,occurred_at DESC,id)',
    );
    await runner.query(`CREATE TABLE site_event_recovery_checkpoint (
      evidence_set text PRIMARY KEY,
      manifest_sha256 text NOT NULL,
      network text NOT NULL CHECK (network IN ('mainnet','preview')),
      source_sha256 text NOT NULL,
      approval_ref text NOT NULL,
      last_event_key text,
      processed integer NOT NULL DEFAULT 0,
      updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
      completeness text NOT NULL DEFAULT 'blocked' CHECK (completeness='blocked')
    )`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE site_event_recovery_checkpoint');
    await runner.query('DROP TABLE drep_site_event');
  }
}
