import type { MigrationInterface, QueryRunner } from 'typeorm';

export class BudgetUpstreamAlerts1797001014000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE budget_upstream_alert (
        group_slug text NOT NULL,
        cycle_slug text NOT NULL,
        alert_day date NOT NULL,
        PRIMARY KEY (group_slug, cycle_slug, alert_day),
        FOREIGN KEY (group_slug, cycle_slug)
          REFERENCES budget_upstream_source (group_slug, cycle_slug) ON DELETE CASCADE
      )
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE budget_upstream_alert');
  }
}
