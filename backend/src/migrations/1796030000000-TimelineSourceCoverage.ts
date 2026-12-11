import type { MigrationInterface, QueryRunner } from 'typeorm';

const tables = [
  'drep_timeline_event',
  'proposal_votes',
  'drep_site_event',
  'delegator_stake_epochs',
  'delegator_stake_epoch_members',
  'delegator_stake_change_events',
  'timeline_event_gap',
  'dreps',
  'proposals',
];
export class TimelineSourceCoverage1796030000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE timeline_source_coverage (
      network text NOT NULL CHECK(network IN ('mainnet','preview')),
      drep_id text NOT NULL CHECK(length(drep_id)>0),
      source text NOT NULL CHECK(source IN ('registration','retirement','metadata_update','delegation','undelegation','votes','profile_claim','stake_changes','note_publication')),
      state text NOT NULL CHECK(state IN ('verified','revoked')),
      from_epoch integer NOT NULL CHECK(from_epoch>=0),
      from_slot bigint NOT NULL CHECK(from_slot>=0),
      from_time timestamptz NOT NULL,
      from_hash text NOT NULL CHECK(from_hash ~ '^[a-f0-9]{64}$'),
      through_epoch integer NOT NULL CHECK(through_epoch>=from_epoch),
      through_slot bigint NOT NULL CHECK(through_slot>=from_slot),
      through_time timestamptz NOT NULL CHECK(through_time>=from_time),
      through_hash text NOT NULL CHECK(through_hash ~ '^[a-f0-9]{64}$'),
      range_basis text NOT NULL CHECK(range_basis IN ('first_registration','earliest_delegation')),
      backfill_state text NOT NULL CHECK(backfill_state='complete'),
      source_revision text NOT NULL CHECK(length(source_revision)>0),
      source_sha256 text NOT NULL CHECK(source_sha256 ~ '^[a-f0-9]{64}$'),
      approval_ref text NOT NULL CHECK(length(approval_ref)>0),
      identities_sha256 text NOT NULL CHECK(identities_sha256 ~ '^[a-f0-9]{64}$'),
      verified_count integer NOT NULL CHECK(verified_count>=0),
      successful_at timestamptz NOT NULL,
      reconciled_at timestamptz NOT NULL DEFAULT clock_timestamp(),
      revoked_at timestamptz,
      run_id uuid NOT NULL DEFAULT gen_random_uuid(),
      last_failure text CHECK(last_failure IN ('source_mutation','source_contract_unavailable','reconciliation_failed','receipt_regression')),
      PRIMARY KEY(network,drep_id,source)
    )`);
    await runner.query(
      `CREATE INDEX timeline_verified_coverage ON timeline_source_coverage(state) WHERE state='verified'`,
    );
    // Conservative invalidation is independent of private/deleted note activity.
    await runner.query(`CREATE FUNCTION revoke_timeline_coverage() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        UPDATE timeline_source_coverage SET state='revoked',revoked_at=clock_timestamp(),last_failure='source_mutation' WHERE state='verified';
        RETURN NULL;
      END $$`);
    for (const table of tables) {
      let events = 'INSERT OR UPDATE OR DELETE OR TRUNCATE';
      if (table === 'dreps')
        events = 'INSERT OR UPDATE OF drep_id,hex OR DELETE OR TRUNCATE';
      if (table === 'proposals')
        events = 'INSERT OR UPDATE OF id,tx_hash OR DELETE OR TRUNCATE';
      await runner.query(`CREATE TRIGGER timeline_coverage_revoke AFTER ${events} ON ${table}
        FOR EACH STATEMENT EXECUTE FUNCTION revoke_timeline_coverage()`);
    }
  }
  async down(runner: QueryRunner): Promise<void> {
    for (const table of tables)
      await runner.query(`DROP TRIGGER timeline_coverage_revoke ON ${table}`);
    await runner.query('DROP FUNCTION revoke_timeline_coverage()');
    await runner.query('DROP TABLE timeline_source_coverage');
  }
}
