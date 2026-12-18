import type { MigrationInterface, QueryRunner } from 'typeorm';

export class BudgetUpstreamFreeze1797001012000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE budget_upstream_source ADD COLUMN certification jsonb
        CHECK (certification IS NULL OR (frozen_at IS NOT NULL AND jsonb_typeof(certification) = 'object'));
      CREATE TABLE budget_upstream_recertification (
        group_slug text NOT NULL,
        cycle_slug text NOT NULL,
        observed_day date NOT NULL,
        observed_version integer NOT NULL,
        PRIMARY KEY (group_slug, cycle_slug, observed_day),
        FOREIGN KEY (group_slug, cycle_slug) REFERENCES budget_upstream_source(group_slug, cycle_slug)
      );
      CREATE FUNCTION record_budget_cycle_close(text, text, integer, text, jsonb) RETURNS SETOF text LANGUAGE sql AS $$
        INSERT INTO budget_cycle_close(id,group_slug,cycle_slug,close_txid,captured_at,epoch,source,threshold,powers)
        SELECT md5(c.group_slug||'/'||c.slug||'/'||txid_current()::text||'/'||clock_timestamp()::text),
          c.group_slug,c.slug,txid_current(),clock_timestamp(),$3,$4,c.record->'pollThreshold',$5
        FROM funding_cycles c JOIN funding_groups g ON g.slug=c.group_slug
        WHERE c.group_slug=$1 AND c.slug=$2 AND c.record->>'state'='closed'
          AND g.record->'mechanism'->>'kind'='drep-poll'
        ON CONFLICT (group_slug,cycle_slug) DO NOTHING
        RETURNING id
      $$;
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      DROP FUNCTION record_budget_cycle_close(text, text, integer, text, jsonb);
      DROP TABLE budget_upstream_recertification;
      ALTER TABLE budget_upstream_source DROP COLUMN certification;
    `);
  }
}
