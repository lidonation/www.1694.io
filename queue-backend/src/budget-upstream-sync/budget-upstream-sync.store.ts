import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import { ProviderDeferred } from '../blockfrost/request-budget';
import { EkklesiaClient } from '../budget-upstream/ekklesia.client';
import { ProposalModuleClient } from '../budget-upstream/proposal-module.client';
import {
  type CycleKey,
  type CycleSource,
  readCycle,
} from './budget-upstream-sync.read';

type CycleRead = Awaited<ReturnType<typeof readCycle>>;
type Outcome =
  | { status: 'skipped' | 'synced'; discovered?: string }
  | { status: 'failed'; error: unknown };

function errorSummary(error: unknown) {
  if (error instanceof ProviderDeferred)
    return `${error.scope} deferred: ${error.reason}`;
  if (error instanceof QueryFailedError)
    return 'Could not publish upstream data to PostgreSQL';
  return error instanceof Error
    ? error.message.slice(0, 500)
    : 'Unknown upstream sync error';
}

@Injectable()
export class BudgetUpstreamSyncStore {
  private readonly logger = new Logger(BudgetUpstreamSyncStore.name);

  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly moduleClient: ProposalModuleClient,
    private readonly ekklesia: EkklesiaClient,
  ) {}

  async run(
    completed = new Set<string>(),
    onCompleted?: (key: string) => Promise<void>,
  ) {
    const cycles: CycleKey[] = await this.db.query(`
      SELECT group_slug, cycle_slug FROM budget_upstream_source
      WHERE frozen_at IS NULL ORDER BY group_slug, cycle_slug`);
    const failures: string[] = [];
    for (const cycle of cycles) {
      const key = JSON.stringify([cycle.group_slug, cycle.cycle_slug]);
      if (completed.has(key)) continue;
      try {
        await this.syncCycle(cycle);
        await onCompleted?.(key);
        completed.add(key);
      } catch (error) {
        if (error instanceof ProviderDeferred) throw error;
        failures.push(errorSummary(error));
      }
    }
    if (failures.length)
      throw new Error(
        `Budget upstream sync failed for ${failures.length} cycle(s): ${failures[0]}`,
      );
    return { completed: completed.size };
  }

  async syncCycle(cycle: CycleKey) {
    const key = [cycle.group_slug, cycle.cycle_slug];
    const outcome = await this.db.transaction(async (tx): Promise<Outcome> => {
      const [lock]: { locked: boolean }[] = await tx.query(
        'SELECT pg_try_advisory_xact_lock(hashtext($1), hashtext($2)) AS locked',
        ['1694:budget-upstream-sync', JSON.stringify(key)],
      );
      if (!lock.locked) return { status: 'skipped' };
      const [source]: CycleSource[] = await tx.query(
        `
        SELECT group_slug, cycle_slug, module_vote_slug, module_vote_id, ballot_id, etags
        FROM budget_upstream_source WHERE group_slug = $1 AND cycle_slug = $2
          AND frozen_at IS NULL FOR UPDATE`,
        key,
      );
      if (!source) return { status: 'skipped' };

      await tx.query(
        `UPDATE budget_upstream_source SET last_attempt_at = clock_timestamp()
        WHERE group_slug = $1 AND cycle_slug = $2`,
        key,
      );
      await tx.query('SAVEPOINT publish_budget_upstream');
      try {
        const read = await readCycle(source, this.moduleClient, this.ekklesia);
        await this.publish(tx, key, read);
        if (!source.ballot_id && read.ballotId) {
          return { status: 'synced', discovered: read.ballotId };
        }
        return { status: 'synced' };
      } catch (error) {
        // Roll back payloads and ETags, not the attempt; keep the source lock until the error is recorded.
        await tx.query('ROLLBACK TO SAVEPOINT publish_budget_upstream');
        await tx.query(
          `UPDATE budget_upstream_source SET last_error = $3
          WHERE group_slug = $1 AND cycle_slug = $2`,
          [...key, errorSummary(error)],
        );
        return { status: 'failed', error };
      }
    });
    if (outcome.status === 'failed') throw outcome.error;
    if (outcome.discovered)
      this.logger.log(
        `Linked Ekklesia ballot ${outcome.discovered} to ${key.join('/')}`,
      );
    return outcome.status;
  }

  private async publish(tx: EntityManager, key: string[], read: CycleRead) {
    const current: { identity: string; ballot_proposal_id: string | null }[] =
      await tx.query(
        `
      SELECT COALESCE(module_proposal_id, ballot_proposal_id) AS identity, ballot_proposal_id
      FROM budget_upstream_proposal WHERE group_slug = $1 AND cycle_slug = $2`,
        key,
      );
    const existing = new Map(
      current.map((row) => [row.identity, row.ballot_proposal_id]),
    );
    const publishedBallots = new Set(read.proposals.map((row) => row.ballotId));
    const publishedIds = new Set(
      read.proposals.map((row) => row.moduleId ?? row.ballotId),
    );
    if (current.some(({ identity }) => !publishedIds.has(identity))) {
      throw new Error('Known proposal is missing from the upstream read');
    }
    if (
      current.some(
        ({ ballot_proposal_id: id }) => id && !publishedBallots.has(id),
      )
    ) {
      throw new Error(
        'Known ballot proposal is missing from the complete upstream read',
      );
    }
    const withResults = new Set(read.results.map((row) => row.ballotId));
    for (const row of read.proposals) {
      const identity = row.moduleId ?? row.ballotId;
      const previousBallot = existing.get(identity);
      if (previousBallot && row.ballotId && row.ballotId !== previousBallot) {
        throw new Error(
          'Ballot proposal ID conflicts with the stored module link',
        );
      }
      const draft =
        row.payload.module?.status === 'draft' ||
        row.payload.ballot?.status === 'draft';
      if (draft && !existing.has(identity)) continue;
      // A formerly public proposal may become a draft. Keep its identity for existing references,
      // but remove its unpublished fields. The reader must not display this marker.
      const payload = draft ? { draft: true } : row.payload;
      await tx.query(
        `
        INSERT INTO budget_upstream_proposal AS previous
          (group_slug, cycle_slug, module_proposal_id, ballot_proposal_id, payload,
           content_hash, upstream_updated_at, withdrawn, read_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,transaction_timestamp())
        ON CONFLICT (group_slug, cycle_slug, (COALESCE(module_proposal_id, ballot_proposal_id)))
        DO UPDATE SET ballot_proposal_id = EXCLUDED.ballot_proposal_id,
          payload = EXCLUDED.payload, content_hash = EXCLUDED.content_hash,
          upstream_updated_at = EXCLUDED.upstream_updated_at, withdrawn = EXCLUDED.withdrawn,
          read_at = EXCLUDED.read_at
        WHERE (previous.ballot_proposal_id, previous.payload, previous.content_hash,
               previous.upstream_updated_at, previous.withdrawn) IS DISTINCT FROM
              (EXCLUDED.ballot_proposal_id, EXCLUDED.payload, EXCLUDED.content_hash,
               EXCLUDED.upstream_updated_at, EXCLUDED.withdrawn)`,
        [
          ...key,
          row.moduleId,
          row.ballotId ?? previousBallot ?? null,
          JSON.stringify(payload),
          draft ? null : row.contentHash,
          row.updatedAt,
          row.withdrawn,
        ],
      );
      const ballotId = row.ballotId ?? (draft ? previousBallot : null);
      if (ballotId && (draft || !withResults.has(ballotId))) {
        await tx.query(
          `DELETE FROM budget_upstream_result
          WHERE group_slug = $1 AND cycle_slug = $2 AND ballot_proposal_id = $3`,
          [...key, ballotId],
        );
      }
    }
    for (const row of read.results) {
      await tx.query(
        `
        INSERT INTO budget_upstream_result AS previous
          (group_slug, cycle_slug, ballot_proposal_id, state, options, participation,
           certified_at, certified_snapshot_id, certified_version, read_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,transaction_timestamp())
        ON CONFLICT (group_slug, cycle_slug, ballot_proposal_id) DO UPDATE SET
          state = EXCLUDED.state, options = EXCLUDED.options, participation = EXCLUDED.participation,
          certified_at = EXCLUDED.certified_at, certified_snapshot_id = EXCLUDED.certified_snapshot_id,
          certified_version = EXCLUDED.certified_version, read_at = EXCLUDED.read_at
        WHERE (previous.state, previous.options, previous.participation,
               previous.certified_at, previous.certified_snapshot_id, previous.certified_version) IS DISTINCT FROM
              (EXCLUDED.state, EXCLUDED.options, EXCLUDED.participation,
               EXCLUDED.certified_at, EXCLUDED.certified_snapshot_id, EXCLUDED.certified_version)`,
        [
          ...key,
          row.ballotId,
          row.state,
          JSON.stringify(row.options),
          JSON.stringify(row.participation),
          row.certifiedAt,
          row.certifiedSnapshotId,
          row.certifiedVersion,
        ],
      );
    }
    await tx.query(
      `UPDATE budget_upstream_source SET module_vote_id = $3, ballot_id = $4,
      etags = $5, ballot_voting = $6, last_success_at = clock_timestamp(), last_error = NULL,
      voter_sync = CASE WHEN voter_sync ? 'final' AND (
        ballot_id IS DISTINCT FROM $4 OR ballot_voting IS DISTINCT FROM $6 OR
        voter_sync->'final'->'proposalIds' IS DISTINCT FROM (
          SELECT COALESCE(jsonb_agg(ballot_proposal_id ORDER BY ballot_proposal_id COLLATE "C"), '[]'::jsonb)
          FROM budget_upstream_proposal WHERE group_slug = $1 AND cycle_slug = $2
            AND ballot_proposal_id IS NOT NULL AND payload->'ballot' IS NOT NULL
        )
      ) THEN voter_sync - 'final' ELSE voter_sync END
      WHERE group_slug = $1 AND cycle_slug = $2`,
      [
        ...key,
        read.voteId,
        read.ballotId,
        JSON.stringify(read.etags),
        read.ballotVoting ? JSON.stringify(read.ballotVoting) : null,
      ],
    );
  }
}
