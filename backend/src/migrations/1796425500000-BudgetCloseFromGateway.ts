import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A closing `drep-poll` cycle now freezes DRep powers read from the Cardano
 * gateway by the catalogue import (recordBudgetCycleClose), not from the synced
 * `dreps` table, so the database trigger that copied them is dropped.
 */
export class BudgetCloseFromGateway1796425500000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
      DROP TRIGGER capture_budget_cycle_power ON funding_cycles;
      DROP FUNCTION capture_budget_cycle_power();
    `);
  }

  async down(r: QueryRunner) {
    await r.query(`
      CREATE FUNCTION capture_budget_cycle_power() RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE at_close timestamptz; snapshot_id text; frozen jsonb; epoch_ref integer;
      BEGIN
        IF NOT COALESCE(OLD.record->>'state' IN ('open','ongoing'),false) OR NEW.record->>'state' IS DISTINCT FROM 'closed'
          OR NOT EXISTS(SELECT 1 FROM funding_groups g WHERE g.slug=NEW.group_slug AND g.record->'mechanism'->>'kind'='drep-poll')
          OR EXISTS(SELECT 1 FROM budget_cycle_close c WHERE c.group_slug=NEW.group_slug AND c.cycle_slug=NEW.slug)
        THEN RETURN NEW; END IF;
        at_close := clock_timestamp();
        snapshot_id := md5(NEW.group_slug || '/' || NEW.slug || '/' || txid_current()::text || '/' || at_close::text);
        SELECT COALESCE(jsonb_agg(jsonb_build_object('drepId',drep_id,'powerAda',voting_power_ada::text) ORDER BY drep_id),'[]'::jsonb),
          CASE WHEN count(*)>0 AND count(snapshot_epoch_no)=count(*) AND min(snapshot_epoch_no)=max(snapshot_epoch_no) THEN min(snapshot_epoch_no) ELSE NULL END
          INTO frozen,epoch_ref FROM dreps;
        INSERT INTO budget_cycle_close(id,group_slug,cycle_slug,close_txid,captured_at,epoch,source,threshold,powers)
          VALUES(snapshot_id,NEW.group_slug,NEW.slug,txid_current(),at_close,epoch_ref,'indexed dreps at recorded cycle close',NEW.record->'pollThreshold',frozen);
        RETURN NEW;
      END $$;
      CREATE TRIGGER capture_budget_cycle_power AFTER UPDATE ON funding_cycles FOR EACH ROW EXECUTE FUNCTION capture_budget_cycle_power();
    `);
  }
}
