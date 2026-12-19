import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { budgetDrepIdentity, budgetDrepKey } from './budget-identity';

/** One DRep's part in one frozen Ekklesia ballot, dated at ballot close. */
export interface BudgetBallotActivity {
  /** Stable feed ID: `<ballot>:<registry key>`. */
  id: string;
  drepId: string;
  ballotId: string;
  title: string;
  closesAt: string;
  voted: number;
  total: number;
  cycleHref: string;
}
type Row = {
  drep_key: string;
  group_slug: string;
  cycle_slug: string;
  ballot_id: string;
  title: string;
  closes_at: Date;
  voted: number;
  total: number;
};

const published = (
  alias: string,
) => `${alias}.payload->>'draft' IS DISTINCT FROM 'true'
  AND ${alias}.payload->'ballot'->>'status' IS DISTINCT FROM 'draft'
  AND ${alias}.payload->'module'->>'status' IS DISTINCT FROM 'draft'`;

/**
 * Ekklesia keeps no per-vote time, so each DRep has one entry per ballot at its
 * close. Only frozen sources are read: an unfrozen season's votes are provisional.
 * Ballot titles and totals come from a handful of source rows, so votes are
 * grouped on their narrow keys alone; grouping them by the ballot documents
 * costs a full-season read tens of seconds.
 */
export const BUDGET_BALLOT_ACTIVITY_SQL = `WITH published AS MATERIALIZED (
    SELECT p.group_slug, p.cycle_slug, p.ballot_proposal_id
    FROM budget_upstream_proposal p
    WHERE p.ballot_proposal_id IS NOT NULL AND ${published('p')}
  ), ballot AS MATERIALIZED (
    SELECT s.group_slug, s.cycle_slug, s.ballot_id,
      COALESCE((SELECT entry.value->'data'->>'title'
        FROM jsonb_each(s.etags->'ballot') AS entry
        WHERE entry.value->'data'->>'_id' = s.ballot_id LIMIT 1), c.record->>'label', s.ballot_id) AS title,
      (s.ballot_voting->>'end')::timestamptz AS closes_at,
      (SELECT count(*) FROM published t
        WHERE (t.group_slug, t.cycle_slug) = (s.group_slug, s.cycle_slug))::int AS total
    FROM budget_upstream_source s
    JOIN funding_cycles c ON c.group_slug = s.group_slug AND c.slug = s.cycle_slug
    WHERE s.frozen_at IS NOT NULL AND s.ballot_voting->>'end' IS NOT NULL
  ), voted AS (
    SELECT v.group_slug, v.cycle_slug, v.ballot_id, v.drep_id AS drep_key, count(*)::int AS voted
    FROM ballot b
    JOIN budget_upstream_voter_vote v USING (group_slug, cycle_slug, ballot_id)
    JOIN published p ON (p.group_slug, p.cycle_slug, p.ballot_proposal_id) = (v.group_slug, v.cycle_slug, v.proposal_id)
    WHERE $1::text IS NULL OR v.drep_id = $1
    GROUP BY v.group_slug, v.cycle_slug, v.ballot_id, v.drep_id
  )
  SELECT v.drep_key, b.group_slug, b.cycle_slug, b.ballot_id, b.title, b.closes_at, v.voted, b.total
  FROM voted v
  JOIN ballot b USING (group_slug, cycle_slug, ballot_id)
  ORDER BY b.closes_at DESC, b.ballot_id, v.drep_key
  LIMIT $2`;

/** Ballot entries for every DRep, or one DRep by any of its ID forms. */
export async function readBudgetBallotActivity(
  db: Pick<DataSource, 'query'>,
  drepId: string | undefined,
  limit: number,
): Promise<BudgetBallotActivity[]> {
  const rows = await db.query<Row[]>(BUDGET_BALLOT_ACTIVITY_SQL, [
    drepId === undefined ? null : budgetDrepKey(drepId),
    limit,
  ]);
  return rows.flatMap((row) => {
    // An alias the registry could not decode has no profile to link.
    const { drepId: id } = budgetDrepIdentity(row.drep_key);
    if (!id) return [];
    const query = new URLSearchParams({
      group: row.group_slug,
      cycle: row.cycle_slug,
    });
    return [
      {
        id: `${row.ballot_id}:${row.drep_key}`,
        drepId: id,
        ballotId: row.ballot_id,
        title: row.title,
        closesAt: new Date(row.closes_at).toISOString(),
        voted: row.voted,
        total: row.total,
        cycleHref: `/cardano-governance-proposals?${query}`,
      },
    ];
  });
}

/** Injectable read for feeds that run where the Ekklesia tables may be absent. */
@Injectable()
export class BudgetBallotActivityReader {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  read(drepId: string | undefined, limit: number) {
    return readBudgetBallotActivity(this.db, drepId, limit);
  }
}
