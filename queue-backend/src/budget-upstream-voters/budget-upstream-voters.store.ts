import { createHash } from 'node:crypto';
import { Injectable, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { ProviderDeferred } from '../blockfrost/request-budget';
import { CertifiedFreezeStore } from '../budget-upstream-sync/certified-freeze.store';
import { EkklesiaClient } from '../budget-upstream/ekklesia.client';
import type { UpstreamCache } from '../budget-upstream/upstream-http';
import {
  type BallotProposalOptions,
  type VoterVotes,
  projectVoter,
  selectVoters,
} from './voter-read';

type CycleKey = { group_slug: string; cycle_slug: string };
type VoterSync = {
  scope: string;
  watermark: number;
  listCache: UpstreamCache;
  final?: { ballotId: string; startedAt: string; proposalIds: string[] };
};
type Source = {
  ballot_id: string;
  ballot_voting: { start: string | null; end: string | null; status: string };
  voter_sync: VoterSync | null;
  proposals: [string, BallotProposalOptions | null][];
};
export type VoterPassProgress = {
  revision: string;
  startedAt: number;
  listCache: UpstreamCache;
  selected: string[];
  captured: VoterVotes[];
};

function scopeFor(source: Source) {
  return createHash('sha256')
    .update(
      JSON.stringify([
        source.ballot_id,
        source.ballot_voting,
        source.proposals,
      ]),
    )
    .digest('hex');
}

function revisionFor(source: Source) {
  return `${scopeFor(source)}:${source.voter_sync?.watermark ?? ''}`;
}

function votingPhase(source: Source, at: number) {
  const { start, end, status } = source.ballot_voting;
  if (!start || Date.parse(start) > at || !['open', 'closed'].includes(status))
    return;
  if (end && Date.parse(end) < at) return 'final';
  if (status === 'open') return 'live';
}

@Injectable()
export class BudgetUpstreamVotersStore {
  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly ekklesia: EkklesiaClient,
    @Optional() private readonly certifiedFreeze?: CertifiedFreezeStore,
  ) {}

  /** `only` limits a hand-run pass, such as a backfill, to the named cycles. */
  async run(
    resume?: VoterPassProgress,
    checkpoint?: (value: VoterPassProgress) => Promise<void>,
    only?: readonly CycleKey[],
  ) {
    const cycles = (
      await this.db.query<CycleKey[]>(`
      SELECT group_slug, cycle_slug FROM budget_upstream_source
      WHERE frozen_at IS NULL AND ballot_id IS NOT NULL AND ballot_voting IS NOT NULL
      ORDER BY group_slug, cycle_slug`)
    ).filter(
      (cycle) =>
        !only ||
        only.some(
          (key) =>
            key.group_slug === cycle.group_slug &&
            key.cycle_slug === cycle.cycle_slug,
        ),
    );
    let list: Awaited<ReturnType<EkklesiaClient['listVoters']>> | undefined;
    let listStartedAt: number | undefined;
    const errors: unknown[] = [];
    let synced = 0;
    for (const cycle of cycles) {
      try {
        const source = await this.source(this.db, cycle);
        if (!source?.proposals.some(([, options]) => options !== null))
          continue;
        const scope = scopeFor(source);
        const phase = votingPhase(source, Date.now());
        if (
          !phase ||
          (phase === 'final' &&
            source.voter_sync?.scope === scope &&
            source.voter_sync.final)
        )
          continue;
        const revision = JSON.stringify([cycle, revisionFor(source)]);
        const pending =
          resume?.revision === revision &&
          votingPhase(source, resume.startedAt) === phase
            ? resume
            : undefined;
        let progress = pending;
        if (!progress) {
          if (!list || votingPhase(source, listStartedAt) !== phase) {
            const requestedAt = Date.now();
            list = await this.ekklesia.listVoters(source.voter_sync?.listCache);
            listStartedAt = requestedAt;
          }
          if (votingPhase(source, listStartedAt) !== phase) continue;
          const previous =
            source.voter_sync?.scope === scope
              ? source.voter_sync.watermark
              : 0;
          if (previous >= listStartedAt) continue;
          progress = {
            revision,
            startedAt: listStartedAt,
            selected: selectVoters(
              list.data,
              Date.parse(source.ballot_voting.start),
              previous,
              phase === 'final',
              listStartedAt,
            ),
            listCache: list.cache,
            captured: [],
          };
        }
        const proposals = new Map(source.proposals);
        try {
          for (const id of progress.selected.slice(progress.captured.length)) {
            const { data } = await this.ekklesia.getVoter(id);
            progress.captured.push(
              projectVoter(data, id, source.ballot_id, proposals),
            );
          }
        } catch (error) {
          // A provider can defer partway through a pass. Resume the captured prefix,
          // but never expose partial votes or advance the durable watermark.
          if (error instanceof ProviderDeferred) await checkpoint?.(progress);
          throw error;
        }
        if (await this.publish(cycle, source, phase, progress)) {
          synced++;
          if (phase === 'final') await this.certifiedFreeze?.freeze(cycle);
        }
      } catch (error) {
        if (error instanceof ProviderDeferred) throw error;
        errors.push(error);
      }
    }
    if (errors.length)
      throw new AggregateError(
        errors,
        `Voter sync failed for ${errors.length} cycle(s)`,
        { cause: errors[0] },
      );
    return { synced };
  }

  private async source(
    db: DataSource | EntityManager,
    cycle: CycleKey,
  ): Promise<Source | undefined> {
    const [source]: Source[] = await db.query(
      `
      SELECT source.ballot_id, source.ballot_voting, source.voter_sync, proposals.rows AS proposals
      FROM budget_upstream_source source
      CROSS JOIN LATERAL (
        SELECT COALESCE(jsonb_agg(jsonb_build_array(ballot_proposal_id,
          CASE WHEN payload->'ballot' IS NOT NULL THEN jsonb_build_object(
            'voteType', payload->'ballot'->'voteType', 'voteOptions', payload->'ballot'->'voteOptions') END)
          ORDER BY ballot_proposal_id COLLATE "C"), '[]'::jsonb) AS rows
        FROM budget_upstream_proposal
        WHERE group_slug = source.group_slug AND cycle_slug = source.cycle_slug
          AND ballot_proposal_id IS NOT NULL
      ) proposals
      WHERE source.group_slug = $1 AND source.cycle_slug = $2 AND source.frozen_at IS NULL
        AND source.ballot_id IS NOT NULL AND source.ballot_voting IS NOT NULL`,
      [cycle.group_slug, cycle.cycle_slug],
    );
    return source;
  }

  private async publish(
    cycle: CycleKey,
    source: Source,
    phase: 'live' | 'final',
    progress: VoterPassProgress,
  ) {
    const scope = scopeFor(source);
    const { startedAt, captured, listCache } = progress;
    const key = [cycle.group_slug, cycle.cycle_slug];
    return this.db.transaction(async (tx) => {
      // Lock first, then read the proposal set again with a fresh statement snapshot.
      // A proposal writer that committed while we waited must invalidate this pass.
      const [locked] = await tx.query(
        `SELECT 1 FROM budget_upstream_source
        WHERE group_slug = $1 AND cycle_slug = $2 AND frozen_at IS NULL FOR UPDATE`,
        key,
      );
      if (!locked) return false;
      const current = await this.source(tx, cycle);
      if (
        !current ||
        revisionFor(current) !== revisionFor(source) ||
        votingPhase(current, Date.now()) !== phase
      )
        return false;
      const voterSync: VoterSync = { scope, watermark: startedAt, listCache };
      if (phase === 'final') {
        // Only a fresh detail can confirm a removal. A missing DRep must
        // neither lose their rows nor carry stale votes into a freeze.
        const [missing] = await tx.query(
          `SELECT 1 FROM budget_upstream_voter_vote
           WHERE group_slug = $1 AND cycle_slug = $2 AND ballot_id = $3
             AND drep_id <> ALL($4::text[]) LIMIT 1`,
          [...key, source.ballot_id, captured.map(({ drepId }) => drepId)],
        );
        if (missing) throw new Error('Final pass omitted a recorded voter');
        voterSync.final = {
          ballotId: source.ballot_id,
          startedAt: new Date(startedAt).toISOString(),
          proposalIds: source.proposals
            .filter(([, options]) => options !== null)
            .map(([id]) => id),
        };
      }
      if (captured.length) {
        await tx.query(
          `
          WITH voters AS (
            SELECT * FROM jsonb_to_recordset($4::jsonb) AS voter("drepId" text, power numeric, votes jsonb)
          ), incoming AS (
            SELECT "drepId", power, "proposalId", options
            FROM voters CROSS JOIN LATERAL jsonb_to_recordset(votes) AS choice("proposalId" text, options jsonb)
          ), removed AS (
            DELETE FROM budget_upstream_voter_vote AS v USING voters
            WHERE (v.group_slug, v.cycle_slug, v.ballot_id, v.drep_id) = ($1, $2, $3, voters."drepId")
              AND NOT EXISTS (SELECT 1 FROM incoming i WHERE i."drepId" = v.drep_id AND i."proposalId" = v.proposal_id)
          )
          INSERT INTO budget_upstream_voter_vote AS v
            (group_slug, cycle_slug, ballot_id, drep_id, proposal_id, vote, voting_power, read_at)
          SELECT $1, $2, $3, "drepId", "proposalId", options, power, $5 FROM incoming
          ON CONFLICT (group_slug, cycle_slug, ballot_id, drep_id, proposal_id) DO UPDATE
            SET vote = EXCLUDED.vote, voting_power = EXCLUDED.voting_power, read_at = EXCLUDED.read_at
            WHERE (v.vote, v.voting_power) IS DISTINCT FROM (EXCLUDED.vote, EXCLUDED.voting_power)`,
          [
            ...key,
            source.ballot_id,
            JSON.stringify(captured),
            new Date(startedAt),
          ],
        );
      }
      await tx.query(
        `UPDATE budget_upstream_source SET voter_sync = $3 WHERE group_slug = $1 AND cycle_slug = $2`,
        [...key, JSON.stringify(voterSync)],
      );
      return true;
    });
  }
}
