import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTimelineRepairState1795990000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE timeline_event_gap (
      event_id bigint PRIMARY KEY REFERENCES drep_timeline_event(id) ON DELETE CASCADE,
      reason text NOT NULL,
      attempts integer NOT NULL DEFAULT 1 CHECK(attempts > 0),
      first_failed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
      last_failed_at timestamptz NOT NULL DEFAULT clock_timestamp()
    )`);
    await runner.query(`CREATE TABLE timeline_snapshot_observation (
      id bigserial PRIMARY KEY,
      drep_id text NOT NULL,
      stake_address text NOT NULL,
      observed_at timestamptz NOT NULL,
      source text NOT NULL CHECK(source IN ('legacy_snapshot','delegator_snapshot')),
      payload jsonb NOT NULL,
      UNIQUE(drep_id,stake_address,observed_at,source)
    )`);
  }
  async down(runner: QueryRunner): Promise<void> {
    const [row] = await runner.query(
      `SELECT COUNT(*)::int AS count FROM timeline_snapshot_observation WHERE source='delegator_snapshot'`,
    );
    if (row.count > 0)
      throw new Error(
        'Export snapshot observations before reverting timeline repair state',
      );
    const [gap] = await runner.query(
      'SELECT COUNT(*)::int AS count FROM timeline_event_gap',
    );
    if (gap.count > 0)
      throw new Error(
        'Resolve or export timeline processing gaps before reverting repair state',
      );
    await runner.query('DROP TABLE timeline_snapshot_observation');
    await runner.query('DROP TABLE timeline_event_gap');
  }
}
