import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  type GovtoolSurveyListQuery,
  type GovtoolSurveyRow,
  type SurveyProvider,
} from './govtool-survey.contract';
import { SURVEY_PAGE_SIZE } from './surveys-read.contract';

type RegistrySummary = {
  proposal_id: string;
  route_id: string | null;
  poll_id: string;
  is_open: boolean;
  title: string | null;
  yes: number;
  no: number;
};

// Neither an uncertain copy nor an in-flight write is a publishable registry read.
// This does not acquire or substitute for the authority fence used by mutations.
const titles = `proposal_titles AS MATERIALIZED (
  SELECT ref.id, min(r->>'title') AS title, min(r->>'id') AS route_id
  FROM funding_cycles c
  CROSS JOIN LATERAL jsonb_array_elements(COALESCE(c.record->'proposalList'->'rows','[]'::jsonb)) r
  CROSS JOIN LATERAL (
    SELECT r->>'id' AS id UNION ALL SELECT r->'poll'->>'proposalId'
    UNION ALL SELECT jsonb_array_elements_text(COALESCE(r->'detail'->'legacyIds','[]'::jsonb))
  ) ref
  WHERE ref.id IS NOT NULL
  GROUP BY ref.id HAVING count(DISTINCT r->>'title')=1 AND count(DISTINCT r->>'id')=1
)`;
const registry = `
  SELECT p.proposal_id, p.poll_id, p.is_open, proposal.title, proposal.route_id, votes.yes, votes.no
  FROM budget_poll_registry p
  LEFT JOIN proposal_titles proposal ON proposal.id=p.proposal_id
  CROSS JOIN LATERAL (
    SELECT count(*) FILTER (WHERE vote)::int AS yes,
           count(*) FILTER (WHERE NOT vote)::int AS no
    FROM budget_poll_registry_response WHERE poll_id=p.poll_id
  ) votes
  WHERE p.certain AND NOT EXISTS (
    SELECT 1 FROM budget_poll_registry_intent i WHERE i.proposal_id=p.proposal_id
  ) AND p.proposal_id ~ '^[1-9][0-9]{0,14}$' AND p.poll_id ~ '^[1-9][0-9]{0,14}$'`;

const row = (item: RegistrySummary): GovtoolSurveyRow => ({
  source: 'govtool',
  proposalId: item.proposal_id,
  routeId: item.route_id ?? item.proposal_id,
  pollId: item.poll_id,
  title: item.title,
  status: item.is_open ? 'open' : 'closed',
  responses: item.yes + item.no,
});

@Injectable()
export class GovtoolSurveyProvider implements SurveyProvider {
  constructor(private readonly db: DataSource) {}

  async list(query: GovtoolSurveyListQuery) {
    const { order, after, status, role, q, mine, linked } = query;
    const cursor = after?.match(
      /^(closing|newest|answers)\.([0-9]{1,10})\.([1-9][0-9]{0,14})$/,
    );
    if (after && cursor?.[1] !== order)
      throw new BadRequestException('Invalid GovTool survey cursor');
    if (
      mine ||
      linked ||
      (role !== undefined && role !== '0') ||
      (status && status !== 'open' && status !== 'closed')
    )
      return { data: [], next_cursor: null };

    // The registry has no recorded deadline or creation time. Open first for
    // closing order; numeric GovTool poll IDs are the stable recency proxy.
    const results = await this.db.query<
      Array<RegistrySummary & { sort_key: number }>
    >(
      `WITH ${titles}, polls AS (
        ${registry}
        AND ($1::boolean IS NULL OR p.is_open=$1)
        AND ($2::text IS NULL OR strpos(lower(proposal.title),lower($2))>0)
      ), ranked AS (
        SELECT *, CASE $3 WHEN 'answers' THEN yes+no
          WHEN 'closing' THEN is_open::int ELSE 0 END AS sort_key
        FROM polls
      )
      SELECT * FROM ranked
      WHERE $4::bigint IS NULL OR (sort_key,poll_id::bigint)<($4,$5::bigint)
      ORDER BY sort_key DESC,poll_id::bigint DESC LIMIT $6`,
      [
        status ? status === 'open' : null,
        q ?? null,
        order,
        cursor?.[2] ?? null,
        cursor?.[3] ?? null,
        SURVEY_PAGE_SIZE + 1,
      ],
    );
    const tail = results[SURVEY_PAGE_SIZE - 1];
    return {
      data: results.slice(0, SURVEY_PAGE_SIZE).map(row),
      next_cursor:
        results.length > SURVEY_PAGE_SIZE
          ? `${order}.${tail.sort_key}.${tail.poll_id}`
          : null,
    };
  }

  private async summary(proposalId: string): Promise<RegistrySummary> {
    const [item] = await this.db.query<RegistrySummary[]>(
      `WITH ${titles} ${registry} AND p.proposal_id=$1`,
      [proposalId],
    );
    if (!item) throw new NotFoundException('Budget poll not found');
    return item;
  }

  async read(proposalId: string) {
    return row(await this.summary(proposalId));
  }

  answer({ routeId }: GovtoolSurveyRow) {
    return `/cardano-governance-proposals/${encodeURIComponent(routeId)}#poll-response-title`;
  }

  async tally(proposalId: string) {
    const { yes, no } = await this.summary(proposalId);
    return { kind: 'registry' as const, yes, no };
  }
}
