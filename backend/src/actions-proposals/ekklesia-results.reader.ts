import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { pollThresholdFor } from 'src/governance/thresholds';
import { budgetDrepIdentity, budgetDrepKey } from './budget-identity';
import {
  storedOptions,
  storedParticipation,
  thresholdMet,
  voteLabel,
} from './ekklesia-results.contract';

type ResultRow = {
  state: 'live' | 'certified';
  certified_at: Date | null;
  options: unknown;
  participation: unknown;
  threshold: unknown;
  group_slug?: string;
  cycle_slug?: string;
};
const storedVote = z.array(z.object({ label: voteLabel })).min(1);
type VoteRow = {
  group_slug: string;
  cycle_slug: string;
  ballot_id: string;
  ballot_title: string;
  starts_at: string | null;
  ends_at: string | null;
  voting_power: string | null;
  proposal_id: string;
  proposal_title: string;
  vote: unknown;
  state: ResultRow['state'] | null;
  historical: boolean | null;
};

type VoterRow = {
  total: number;
  drep_id: string | null;
  vote: unknown;
  voting_power: string | null;
};

// Freeze seals these same tables in place; there is no separate mutable copy to prefer.
const published = `p.payload->>'draft' IS DISTINCT FROM 'true'
  AND p.payload->'ballot'->>'status' IS DISTINCT FROM 'draft'
  AND p.payload->'module'->>'status' IS DISTINCT FROM 'draft'`;

export function projectEkklesiaTally(proposalId: string, row: ResultRow) {
  const stored = storedOptions.parse(row.options);
  const group = stored.resultsByGroup?.drep;
  const results = stored.resultsByGroup ? group?.results : stored.results;
  if (!results?.length)
    throw new NotFoundException('No DRep result for this proposal.');
  if (row.state === 'certified' && !row.certified_at)
    throw new Error('Missing certification date');
  const reported = new Map(results.map((option) => [option.label, option]));
  // Zero-fill the display only. An omitted power is not an explicit zero.
  const options = voteLabel.options.map(
    (label) => reported.get(label) ?? { label, count: 0, votingPower: '0' },
  );
  const yes = reported.get('Yes');
  const no = reported.get('No');
  const threshold = pollThresholdFor(
    row.group_slug ?? '',
    row.cycle_slug ?? '',
    row.threshold,
  );
  return {
    source: 'ekklesia' as const,
    proposalId,
    state: row.state,
    historicalFinal: row.state === 'live' && stored.source === 'final',
    certifiedAt: row.certified_at?.toISOString() ?? null,
    options,
    participation: {
      ...storedParticipation.parse(row.participation),
      drepTotalVotes: group?.totalVotes ?? null,
    },
    threshold: threshold && {
      ...threshold,
      met:
        yes && no
          ? thresholdMet(
              BigInt(yes.votingPower),
              BigInt(no.votingPower),
              threshold,
            )
          : null,
    },
  };
}

@Injectable()
export class EkklesiaResultsReader {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async tally(id: string) {
    const rows = await this.db.query<ResultRow[]>(
      `SELECT r.state, r.certified_at, r.options, r.participation,
      p.group_slug, p.cycle_slug, c.record->'pollThreshold' AS threshold
      FROM budget_upstream_proposal p
      JOIN budget_upstream_result r USING (group_slug, cycle_slug, ballot_proposal_id)
      JOIN funding_cycles c ON c.group_slug = p.group_slug AND c.slug = p.cycle_slug
      WHERE (p.module_proposal_id = $1 OR p.ballot_proposal_id = $1) AND ${published}
      LIMIT 2`,
      [id],
    );
    if (rows.length !== 1)
      throw new NotFoundException(
        'No unambiguous Ekklesia result for this proposal.',
      );
    return projectEkklesiaTally(id, rows[0]);
  }

  /**
   * The DRep voters of one published proposal, as Ekklesia's captured voter
   * records list them. The certified tally is not recounted from these rows.
   */
  async voters(id: string, page: number, pageSize: number) {
    const proposals = await this.db.query<
      {
        group_slug: string;
        cycle_slug: string;
        ballot_proposal_id: string;
        state: ResultRow['state'] | null;
        historical: boolean | null;
      }[]
    >(
      `SELECT p.group_slug, p.cycle_slug, p.ballot_proposal_id,
      r.state, r.options->>'source' = 'final' AS historical
      FROM budget_upstream_proposal p
      LEFT JOIN budget_upstream_result r USING (group_slug, cycle_slug, ballot_proposal_id)
      WHERE (p.module_proposal_id = $1 OR p.ballot_proposal_id = $1) AND ${published}
      LIMIT 2`,
      [id],
    );
    if (proposals.length !== 1)
      throw new NotFoundException('No unambiguous Ekklesia proposal.');
    const [proposal] = proposals;
    const rows = await this.db.query<VoterRow[]>(
      `WITH voters AS (
        SELECT v.drep_id, v.ballot_id, v.vote, v.voting_power
        FROM budget_upstream_voter_vote v
        WHERE (v.group_slug, v.cycle_slug, v.proposal_id) = ($1, $2, $3)
      )
      SELECT (SELECT count(*)::integer FROM voters) AS total,
        page.drep_id, page.vote, trim_scale(page.voting_power)::text AS voting_power
      FROM (SELECT 1) AS one
      LEFT JOIN LATERAL (
        SELECT * FROM voters
        ORDER BY voting_power DESC NULLS LAST, drep_id, ballot_id
        LIMIT $4 OFFSET $5
      ) AS page ON true`,
      [
        proposal.group_slug,
        proposal.cycle_slug,
        proposal.ballot_proposal_id,
        pageSize,
        (page - 1) * pageSize,
      ],
    );
    const total = rows[0]?.total ?? 0;
    return {
      proposalId: id,
      resultState:
        proposal.state === 'live' && proposal.historical
          ? ('historical-final' as const)
          : proposal.state,
      items: rows
        .filter((row) => row.drep_id !== null)
        .map((row) => ({
          ...budgetDrepIdentity(row.drep_id),
          name: null,
          votes: storedVote.parse(row.vote).map(({ label }) => label),
          votingPower: row.voting_power,
        })),
      meta: {
        totalItems: total,
        currentPage: page,
        itemsPerPage: pageSize,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  async votes(drepId: string) {
    const rows = await this.db.query<VoteRow[]>(
      `SELECT v.group_slug, v.cycle_slug, v.ballot_id,
      COALESCE((SELECT entry.value->'data'->>'title'
        FROM jsonb_each(s.etags->'ballot') AS entry
        WHERE entry.value->'data'->>'_id' = v.ballot_id LIMIT 1), c.record->>'label') AS ballot_title,
      s.ballot_voting->>'start' AS starts_at, s.ballot_voting->>'end' AS ends_at,
      trim_scale(v.voting_power)::text AS voting_power,
      COALESCE(p.module_proposal_id, p.ballot_proposal_id) AS proposal_id,
      COALESCE(p.payload->'module'->>'title', p.payload->'ballot'->>'title') AS proposal_title,
      v.vote, r.state, r.options->>'source' = 'final' AS historical
      FROM budget_upstream_voter_vote v
      JOIN budget_upstream_source s USING (group_slug, cycle_slug, ballot_id)
      JOIN budget_upstream_proposal p ON (p.group_slug, p.cycle_slug, p.ballot_proposal_id) = (v.group_slug, v.cycle_slug, v.proposal_id)
      JOIN funding_cycles c ON c.group_slug = v.group_slug AND c.slug = v.cycle_slug
      LEFT JOIN budget_upstream_result r ON (r.group_slug, r.cycle_slug, r.ballot_proposal_id) = (v.group_slug, v.cycle_slug, v.proposal_id)
      WHERE v.drep_id = $1 AND ${published}
      ORDER BY (s.ballot_voting->>'start')::timestamptz DESC NULLS LAST,
        c.record->>'startDate' DESC, v.group_slug, v.cycle_slug, v.ballot_id, proposal_title, proposal_id`,
      [budgetDrepKey(drepId)],
    );
    type Proposal = {
      id: string;
      title: string;
      votes: z.infer<typeof voteLabel>[];
      resultState: 'live' | 'historical-final' | 'certified' | null;
    };
    const ballots = new Map<
      string,
      {
        ballotId: string;
        title: string;
        cycleHref: string;
        startsAt: string | null;
        endsAt: string | null;
        votingPower: string | null;
        proposals: Proposal[];
      }
    >();
    for (const row of rows) {
      const key = JSON.stringify([
        row.group_slug,
        row.cycle_slug,
        row.ballot_id,
      ]);
      let ballot = ballots.get(key);
      if (!ballot) {
        const query = new URLSearchParams({
          group: row.group_slug,
          cycle: row.cycle_slug,
        });
        ballot = {
          ballotId: row.ballot_id,
          title: row.ballot_title,
          cycleHref: `/cardano-governance-proposals?${query}`,
          startsAt: row.starts_at,
          endsAt: row.ends_at,
          votingPower: row.voting_power,
          proposals: [],
        };
        ballots.set(key, ballot);
      }
      ballot.proposals.push({
        id: row.proposal_id,
        title: row.proposal_title,
        votes: storedVote.parse(row.vote).map(({ label }) => label),
        resultState:
          row.state === 'live' && row.historical
            ? 'historical-final'
            : row.state,
      });
    }
    return [...ballots.values()];
  }
}
