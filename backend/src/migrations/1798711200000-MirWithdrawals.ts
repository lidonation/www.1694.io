import type { MigrationInterface, QueryRunner } from 'typeorm';
import {
  FUNDING_CATALOGUE_LOCK_SQL,
  writeFundingCatalogue,
} from '../funding-groups/funding-groups.seed';
import { mirWithdrawalCatalogue } from '../funding-groups/mir-withdrawal-group';

// Pinned editorial seeds. Later updates need new dated files and a migration.
async function catalogue() {
  const [{ default: group }, { default: withdrawals }] = await Promise.all([
    import('../funding-groups/data/mir-withdrawals-group-2026-12-31.json', {
      with: { type: 'json' },
    }),
    import('../treasury-matches/data/mir-withdrawals-2026-12-31.json', {
      with: { type: 'json' },
    }),
  ]);
  return mirWithdrawalCatalogue(group, withdrawals);
}

/** The guard of a group without a process. `exempt` is a condition under which it may have cycles. */
const noProcessGuard = (exempt: string) => `
  CREATE OR REPLACE FUNCTION funding_directory_no_process() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    PERFORM pg_advisory_xact_lock(1694,369);
    IF EXISTS (
      SELECT 1 FROM funding_groups g WHERE g.record->>'fundingModel'='not-applicable'
      AND (COALESCE(length(trim(g.record->>'fundingModelReason')),0)=0
        OR g.record->'reportedFigures' IS DISTINCT FROM '[]'::jsonb
        OR (NOT (${exempt}) AND (g.record->'mechanism' IS DISTINCT FROM 'null'::jsonb
          OR g.record->'filters' IS DISTINCT FROM '[]'::jsonb
          OR EXISTS (SELECT 1 FROM funding_cycles c WHERE c.group_slug=g.slug))))
    ) THEN RAISE EXCEPTION 'No-process group cannot have cycles, figures, filters or a mechanism and requires a reason'; END IF;
    RETURN NULL;
  END $$`;

/** #935: the payments made with MIR certificates before governance, as a group of closed history. */
export class MirWithdrawals1798711200000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    const data = await catalogue();
    await q.query(FUNDING_CATALOGUE_LOCK_SQL);
    await q.query(
      noProcessGuard(
        `COALESCE(g.record->'mechanism'->>'kind','')='genesis-keys'`,
      ),
    );
    await writeFundingCatalogue(q, data);
  }

  async down(q: QueryRunner): Promise<void> {
    const { groups, cycles } = await catalogue();
    const [{ slug }] = groups;
    await q.query(FUNDING_CATALOGUE_LOCK_SQL);
    await q.query(
      'DELETE FROM funding_cycles WHERE group_slug=$1 AND slug = ANY($2::text[])',
      [slug, cycles.map((cycle) => cycle.slug)],
    );
    await q.query('DELETE FROM funding_groups WHERE slug=$1', [slug]);
    await q.query(noProcessGuard('false'));
  }
}
