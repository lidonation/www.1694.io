import type { MigrationInterface, QueryRunner } from 'typeorm';

export class TeamVoteLifecycle1797000400000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      ALTER TABLE voting_center_team ADD COLUMN hot_credential text, ADD COLUMN read_only_reason text, ADD COLUMN read_only_since timestamptz;
      ALTER TABLE voting_center_team_member DROP CONSTRAINT voting_center_team_member_roles_check;
      ALTER TABLE voting_center_team_member ADD CONSTRAINT voting_center_team_member_roles_check CHECK (roles <@ ARRAY['drafter','approver','signer']::text[]);
      ALTER TABLE voting_center_team_signing DROP CONSTRAINT voting_center_team_signing_state_check;
      ALTER TABLE voting_center_team_signing ADD CONSTRAINT voting_center_team_signing_state_check CHECK (state IN ('collecting','discarded','pending','submitted','confirmed','rejected','expired'));
      ALTER TABLE voting_center_team_draft_event DROP CONSTRAINT voting_center_team_draft_event_kind_check;
      ALTER TABLE voting_center_team_draft_event ADD CONSTRAINT voting_center_team_draft_event_kind_check CHECK (kind IN ('save','request-approval','approve','request-changes','build','hot-credential-changed','term-expired','resigned','removed','no-hot-credential','confirmed'));
      CREATE FUNCTION release_discarded_team_funding() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.state='discarded' AND OLD.state='collecting' THEN
          PERFORM pg_advisory_xact_lock(1694,575);
          DELETE FROM voting_center_fee_transaction WHERE tx_hash=NEW.tx_id AND state='draft';
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER release_discarded_team_funding AFTER UPDATE OF state ON voting_center_team_signing
        FOR EACH ROW EXECUTE FUNCTION release_discarded_team_funding();
    `);
  }
  async down(queryRunner: QueryRunner) {
    // Refuse a destructive rollback once the new lifecycle has been used.
    await queryRunner.query(`
      DROP TRIGGER release_discarded_team_funding ON voting_center_team_signing;
      DROP FUNCTION release_discarded_team_funding();
      ALTER TABLE voting_center_team_signing DROP CONSTRAINT voting_center_team_signing_state_check;
      ALTER TABLE voting_center_team_signing ADD CONSTRAINT voting_center_team_signing_state_check CHECK (state IN ('collecting','discarded'));
      ALTER TABLE voting_center_team_draft_event DROP CONSTRAINT voting_center_team_draft_event_kind_check;
      ALTER TABLE voting_center_team_draft_event ADD CONSTRAINT voting_center_team_draft_event_kind_check CHECK (kind IN ('save','request-approval','approve','request-changes'));
      ALTER TABLE voting_center_team_member DROP CONSTRAINT voting_center_team_member_roles_check;
      ALTER TABLE voting_center_team_member ADD CONSTRAINT voting_center_team_member_roles_check CHECK (cardinality(roles)>0 AND roles <@ ARRAY['drafter','approver','signer']::text[]);
      ALTER TABLE voting_center_team DROP COLUMN hot_credential, DROP COLUMN read_only_reason, DROP COLUMN read_only_since;
    `);
  }
}
