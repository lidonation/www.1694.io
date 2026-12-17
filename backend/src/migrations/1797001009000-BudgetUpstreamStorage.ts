import type { MigrationInterface, QueryRunner } from 'typeorm';

export class BudgetUpstreamStorage1797001009000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE budget_upstream_source (
        group_slug text NOT NULL,
        cycle_slug text NOT NULL,
        module_vote_id text CHECK (module_vote_id <> ''),
        module_vote_slug text CHECK (module_vote_slug <> ''),
        ballot_id text CHECK (ballot_id <> ''),
        last_success_at timestamptz,
        last_attempt_at timestamptz,
        last_error text,
        etags jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(etags) = 'object'),
        frozen_at timestamptz,
        PRIMARY KEY (group_slug, cycle_slug),
        UNIQUE (group_slug, cycle_slug, ballot_id),
        FOREIGN KEY (group_slug, cycle_slug) REFERENCES funding_cycles(group_slug, slug),
        CHECK (module_vote_slug IS NOT NULL OR ballot_id IS NOT NULL)
      );
      CREATE TABLE budget_upstream_proposal (
        group_slug text NOT NULL,
        cycle_slug text NOT NULL,
        module_proposal_id text CHECK (module_proposal_id <> ''),
        ballot_proposal_id text CHECK (ballot_proposal_id <> ''),
        payload jsonb NOT NULL,
        content_hash text,
        upstream_updated_at timestamptz,
        read_at timestamptz NOT NULL,
        withdrawn boolean NOT NULL DEFAULT false,
        FOREIGN KEY (group_slug, cycle_slug) REFERENCES budget_upstream_source(group_slug, cycle_slug),
        UNIQUE (group_slug, cycle_slug, ballot_proposal_id),
        CHECK (COALESCE(module_proposal_id, ballot_proposal_id) IS NOT NULL)
      );
      CREATE UNIQUE INDEX budget_upstream_proposal_identity ON budget_upstream_proposal
        (group_slug, cycle_slug, COALESCE(module_proposal_id, ballot_proposal_id));
      CREATE TABLE budget_upstream_result (
        group_slug text NOT NULL,
        cycle_slug text NOT NULL,
        ballot_proposal_id text NOT NULL,
        state text NOT NULL CHECK (state IN ('live', 'certified')),
        options jsonb NOT NULL,
        participation jsonb NOT NULL,
        certified_at timestamptz,
        certified_snapshot_id text,
        certified_version integer,
        read_at timestamptz NOT NULL,
        PRIMARY KEY (group_slug, cycle_slug, ballot_proposal_id),
        FOREIGN KEY (group_slug, cycle_slug, ballot_proposal_id)
          REFERENCES budget_upstream_proposal(group_slug, cycle_slug, ballot_proposal_id),
        CHECK ((state = 'live' AND certified_at IS NULL AND certified_snapshot_id IS NULL AND certified_version IS NULL)
          OR (state = 'certified' AND certified_at IS NOT NULL AND COALESCE(certified_snapshot_id, '') <> ''
            AND certified_version IS NOT NULL AND certified_version >= 0))
      );
      CREATE TABLE budget_upstream_voter_vote (
        group_slug text NOT NULL,
        cycle_slug text NOT NULL,
        ballot_id text NOT NULL,
        drep_id text NOT NULL CHECK (drep_id ~ '^(hex:[0-9a-f]{56}|id:.+)$'),
        proposal_id text NOT NULL,
        vote jsonb NOT NULL,
        voting_power numeric CHECK (voting_power >= 0 AND voting_power < 'Infinity'::numeric
          AND voting_power = trunc(voting_power)),
        read_at timestamptz NOT NULL,
        PRIMARY KEY (group_slug, cycle_slug, ballot_id, drep_id, proposal_id),
        FOREIGN KEY (group_slug, cycle_slug, ballot_id) REFERENCES budget_upstream_source(group_slug, cycle_slug, ballot_id),
        FOREIGN KEY (group_slug, cycle_slug, proposal_id)
          REFERENCES budget_upstream_proposal(group_slug, cycle_slug, ballot_proposal_id)
      );
      CREATE INDEX budget_upstream_voter_vote_proposal ON budget_upstream_voter_vote(group_slug, cycle_slug, proposal_id);

      CREATE FUNCTION reject_frozen_budget_upstream_change() RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE frozen timestamptz;
      BEGIN
        IF TG_TABLE_NAME = 'budget_upstream_source' THEN
          RAISE EXCEPTION 'Frozen budget upstream records are immutable';
        END IF;
        IF TG_OP <> 'INSERT' THEN
          SELECT frozen_at INTO frozen FROM budget_upstream_source
            WHERE group_slug = OLD.group_slug AND cycle_slug = OLD.cycle_slug FOR SHARE;
          IF frozen IS NOT NULL THEN RAISE EXCEPTION 'Frozen budget upstream records are immutable'; END IF;
        END IF;
        IF TG_OP <> 'DELETE' THEN
          -- Lock the parent so an in-flight child write and the freeze cannot pass one another.
          SELECT frozen_at INTO frozen FROM budget_upstream_source
            WHERE group_slug = NEW.group_slug AND cycle_slug = NEW.cycle_slug FOR SHARE;
          IF frozen IS NOT NULL THEN RAISE EXCEPTION 'Frozen budget upstream records are immutable'; END IF;
          RETURN NEW;
        END IF;
        RETURN OLD;
      END $$;
      CREATE TRIGGER immutable_budget_upstream_source BEFORE UPDATE OR DELETE ON budget_upstream_source
        FOR EACH ROW WHEN (OLD.frozen_at IS NOT NULL) EXECUTE FUNCTION reject_frozen_budget_upstream_change();
      CREATE TRIGGER immutable_budget_upstream_proposal BEFORE INSERT OR UPDATE OR DELETE ON budget_upstream_proposal
        FOR EACH ROW EXECUTE FUNCTION reject_frozen_budget_upstream_change();
      CREATE TRIGGER immutable_budget_upstream_result BEFORE INSERT OR UPDATE OR DELETE ON budget_upstream_result
        FOR EACH ROW EXECUTE FUNCTION reject_frozen_budget_upstream_change();
      CREATE TRIGGER immutable_budget_upstream_voter_vote BEFORE INSERT OR UPDATE OR DELETE ON budget_upstream_voter_vote
        FOR EACH ROW EXECUTE FUNCTION reject_frozen_budget_upstream_change();
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      DROP TABLE budget_upstream_voter_vote, budget_upstream_result, budget_upstream_proposal, budget_upstream_source;
      DROP FUNCTION reject_frozen_budget_upstream_change();
    `);
  }
}
