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
 */
export const BUDGET_BALLOT_ACTIVITY_SQL = `SELECT v.drep_id AS drep_key, v.group_slug, v.cycle_slug, v.ballot_id,
  COALESCE((SELECT entry.value->'data'->>'title'
    FROM jsonb_each(s.etags->'ballot') AS entry
    WHERE entry.value->'data'->>'_id' = v.ballot_id LIMIT 1), c.record->>'label', v.ballot_id) AS title,
  (s.ballot_voting->>'end')::timestamptz AS closes_at,
  count(DISTINCT p.ballot_proposal_id)::int AS voted,
  (SELECT count(*) FROM budget_upstream_proposal t
    WHERE (t.group_slug, t.cycle_slug) = (v.group_slug, v.cycle_slug)
      AND t.ballot_proposal_id IS NOT NULL AND ${published('t')})::int AS total
  FROM budget_upstream_voter_vote v
  JOIN budget_upstream_source s USING (group_slug, cycle_slug, ballot_id)
  JOIN budget_upstream_proposal p ON (p.group_slug, p.cycle_slug, p.ballot_proposal_id) = (v.group_slug, v.cycle_slug, v.proposal_id)
  JOIN funding_cycles c ON c.group_slug = v.group_slug AND c.slug = v.cycle_slug
  WHERE s.frozen_at IS NOT NULL AND s.ballot_voting->>'end' IS NOT NULL AND ${published('p')}
    AND ($1::text IS NULL OR v.drep_id = $1)
  GROUP BY v.drep_id, v.group_slug, v.cycle_slug, v.ballot_id, s.etags, s.ballot_voting, c.record
  ORDER BY closes_at DESC, v.ballot_id, v.drep_id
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
