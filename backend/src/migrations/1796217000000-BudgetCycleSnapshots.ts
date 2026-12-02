import type { MigrationInterface, QueryRunner } from 'typeorm';

export class BudgetCycleSnapshots1796217000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE budget_cycle_close (
        id text PRIMARY KEY, group_slug text NOT NULL, cycle_slug text NOT NULL,
        close_txid bigint NOT NULL, captured_at timestamptz NOT NULL,
        epoch integer, source text NOT NULL, threshold jsonb, powers jsonb NOT NULL,
        UNIQUE(group_slug,cycle_slug),
        FOREIGN KEY(group_slug,cycle_slug) REFERENCES funding_cycles(group_slug,slug)
      );
      CREATE TABLE budget_cycle_capture (
        snapshot_id text PRIMARY KEY REFERENCES budget_cycle_close(id),
        results jsonb NOT NULL CHECK(jsonb_typeof(results)='array')
      );
      CREATE TABLE budget_cycle_snapshot (
        id text PRIMARY KEY REFERENCES budget_cycle_close(id)
      );
      CREATE TABLE budget_poll_result (
        poll_id text PRIMARY KEY, proposal_id text NOT NULL,
        snapshot_id text NOT NULL REFERENCES budget_cycle_snapshot(id) DEFERRABLE INITIALLY DEFERRED,
        result jsonb NOT NULL
      );
      CREATE INDEX budget_poll_result_proposal ON budget_poll_result(proposal_id);
      CREATE FUNCTION finalize_budget_cycle_snapshots(batch_size integer) RETURNS integer LANGUAGE plpgsql AS $$
      DECLARE item record; published integer := 0;
      BEGIN
        IF batch_size IS NULL OR batch_size < 1 OR batch_size > 50 THEN RAISE EXCEPTION 'Invalid snapshot batch size'; END IF;
        FOR item IN SELECT c.id,p.results FROM budget_cycle_close c JOIN budget_cycle_capture p ON p.snapshot_id=c.id
          WHERE NOT EXISTS(SELECT 1 FROM budget_cycle_snapshot s WHERE s.id=c.id)
          ORDER BY c.captured_at,c.id LIMIT batch_size FOR UPDATE OF c SKIP LOCKED
        LOOP
          IF EXISTS(SELECT 1 FROM budget_cycle_snapshot s WHERE s.id=item.id) THEN CONTINUE; END IF;
          -- Each cycle publishes all polls or none; one bad capture stays pending without blocking later cycles.
          BEGIN
            INSERT INTO budget_cycle_snapshot(id) VALUES(item.id);
            INSERT INTO budget_poll_result(poll_id,proposal_id,snapshot_id,result)
              SELECT r->>'pollId',r->>'proposalId',item.id,r FROM jsonb_array_elements(item.results) r;
            SET CONSTRAINTS ALL IMMEDIATE;
            published := published + 1;
          EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'Budget snapshot % left pending: %', item.id, SQLERRM;
          END;
        END LOOP;
        RETURN published;
      END $$;
      CREATE FUNCTION reject_budget_snapshot_change() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'Budget close records are immutable'; END $$;
      CREATE TRIGGER immutable_budget_close BEFORE UPDATE OR DELETE ON budget_cycle_close FOR EACH ROW EXECUTE FUNCTION reject_budget_snapshot_change();
      CREATE TRIGGER immutable_budget_capture BEFORE UPDATE OR DELETE ON budget_cycle_capture FOR EACH ROW EXECUTE FUNCTION reject_budget_snapshot_change();
      CREATE TRIGGER immutable_budget_snapshot BEFORE UPDATE OR DELETE ON budget_cycle_snapshot FOR EACH ROW EXECUTE FUNCTION reject_budget_snapshot_change();
      CREATE TRIGGER immutable_budget_poll_result BEFORE UPDATE OR DELETE ON budget_poll_result FOR EACH ROW EXECUTE FUNCTION reject_budget_snapshot_change();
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
  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      DROP TRIGGER capture_budget_cycle_power ON funding_cycles;
      DROP FUNCTION capture_budget_cycle_power();
      DROP FUNCTION finalize_budget_cycle_snapshots(integer);
      DROP TABLE budget_poll_result;
      DROP TABLE budget_cycle_snapshot;
      DROP TABLE budget_cycle_capture;
      DROP TABLE budget_cycle_close;
      DROP FUNCTION reject_budget_snapshot_change();
    `);
  }
}
