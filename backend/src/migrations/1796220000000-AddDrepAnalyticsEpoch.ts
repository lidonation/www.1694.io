import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDrepAnalyticsEpoch1796220000000 implements MigrationInterface {
  async up(query: QueryRunner): Promise<void> {
    await query.query(`CREATE TABLE drep_analytics_epoch (
      epoch_no integer PRIMARY KEY CHECK (epoch_no >= 0),
      registered_dreps integer NOT NULL CHECK (registered_dreps >= 0),
      active_dreps integer NOT NULL CHECK (active_dreps BETWEEN 0 AND registered_dreps),
      counts_observed_at timestamptz NOT NULL,
      delegating_addresses integer CHECK (delegating_addresses >= 0),
      delegators_observed_at timestamptz,
      CHECK ((delegating_addresses IS NULL) = (delegators_observed_at IS NULL))
    )`);
  }
  async down(query: QueryRunner): Promise<void> {
    await query.query('DROP TABLE drep_analytics_epoch');
  }
}
