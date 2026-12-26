import { Processor } from '@nestjs/bullmq';
import { Inject } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { assignments } from '../governance-core/action-surveys/action-survey.store';
import { ActionSurveyReads } from '../governance-core/action-surveys/action-survey-reads';
import { GatewaySurveys } from '../action-surveys/shared/gateway-surveys';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { gatewayDrepNames } from '../governance-core/drep/gateway-drep-names';
import { readActionSummaries } from '../governance-core/governance-actions/action-summaries';
import { canonicalActionId } from '../action-surveys/shared/action-id';
import { GatewayActions } from '../governance-core/governance/gateway-actions';
import { NOTIFICATION_LOCK } from '../notifications/shared/notification-lock';
import type {
  Choice,
  CountedAnswer,
} from '../governance-core/notifications/voting-center-notice.contract';
import { VotingCenterNotices } from '../governance-core/notifications/voting-center-notices';
import { RuntimeConfigService } from '../runtime-config/shared/runtime-config.service';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
import {
  answerOf,
  CHOICES,
  countedAnswers,
  type Delegation,
  delegatorsOf,
  liveDelegations,
  signedInDelegators,
} from './delegators';
import { Held, NoticeFailure, SwitchedNoticeJob } from './notice-job';

/** A vote first seen later than this after its block is recorded, never notified. */
export const DELEGATED_VOTE_WINDOW_MS = 30 * 60_000;
/**
 * How long after its block a vote waits for a delegator who cannot be read. Shorter than
 * the window, so one such delegator never fills the batch and holds up newer votes.
 */
export const DELEGATED_VOTE_RETRY_MS = 5 * 60_000;
/** Votes taken per run, oldest first. */
export const DELEGATED_VOTE_BATCH = 20;

type PendingVote = {
  id: string;
  drep: string;
  action_id: string;
  vote: string;
  slot: string;
  block_at: Date | null;
};

const isChoice = (vote: string): vote is Choice =>
  (CHOICES as readonly string[]).includes(vote);

/**
 * Tells delegators when the DRep they delegate to votes (spec:
 * docs/specs/delegated-drep-vote-notices.md). Adder ingest stores each vote;
 * this worker reads, outside the webhook, each known delegator's live
 * delegation and, for those delegated to the voting DRep, their counted
 * Stakeholder answer. The notice and the vote's done mark are written in one
 * transaction under the notification lock, so a retry never sends twice; a
 * failed gateway read leaves the vote for the next run until its window ends.
 * A delegator who cannot be read never holds back the others: they are told now,
 * and the vote stays pending for that one until the retry time ends.
 */
@Processor(Queues.DELEGATED_VOTE_NOTICES, { metrics: WORKER_METRICS })
export class DelegatedDrepVoteNotices extends SwitchedNoticeJob {
  constructor(
    private readonly db: DataSource,
    private readonly chain: BlockfrostService,
    private readonly gateway: GatewayActions,
    private readonly surveys: ActionSurveyReads,
    private readonly gatewaySurveys: GatewaySurveys,
    private readonly notices: VotingCenterNotices,
    @Inject(RuntimeConfigService)
    runtimeConfig: Pick<RuntimeConfigService, 'isEnabled'>,
  ) {
    super(runtimeConfig);
  }

  async run(now: Date) {
    const pending: PendingVote[] = await this.db.query(
      `SELECT id, drep, action_id, vote, slot, block_at FROM notification_adder_vote
      WHERE delegators_done_at IS NULL ORDER BY slot, id LIMIT $1`,
      [DELEGATED_VOTE_BATCH],
    );
    const late = (vote: PendingVote) =>
      vote.block_at === null ||
      now.getTime() - new Date(vote.block_at).getTime() >
        DELEGATED_VOTE_WINDOW_MS;
    const stale = pending.filter(late);
    if (stale.length)
      await this.db.query(
        `UPDATE notification_adder_vote SET delegators_done_at = now()
        WHERE id = ANY($1) AND delegators_done_at IS NULL`,
        [stale.map((vote) => vote.id)],
      );
    const fresh = pending.filter((vote) => !late(vote));
    const done = { votes: 0, late: stale.length };
    if (!fresh.length) return done;
    const { delegations, unread } = await liveDelegations(
      this.chain,
      await signedInDelegators(this.db, 'delegated-drep-vote'),
    );
    const { epoch } = await this.gateway.point();
    const held = new Held();
    for (const error of unread) held.add(error);
    for (const vote of fresh) {
      const age = now.getTime() - new Date(vote.block_at).getTime();
      const finish = !unread.length || age > DELEGATED_VOTE_RETRY_MS;
      try {
        await this.notify(vote, delegations, epoch, finish);
        if (finish) done.votes++;
      } catch (error) {
        // Left unprocessed; the next run tries again until the window ends.
        held.add(error);
      }
    }
    return held.settle(done);
  }

  private async notify(
    vote: PendingVote,
    delegations: Delegation[],
    epoch: number,
    finish: boolean,
  ) {
    const told = delegatorsOf(vote.drep, delegations);
    if (!told.length || !isChoice(vote.vote))
      return this.write(vote, null, finish);
    const txId = vote.id.split(':')[1];
    const [summaries, names, open] = await Promise.all([
      readActionSummaries(this.gateway, [vote.action_id], epoch),
      gatewayDrepNames(this.chain, [vote.drep]),
      this.surveys.open(epoch, vote.action_id),
    ]);
    const summary = summaries.get(vote.action_id.toLowerCase());
    const survey = assignments(open)[0]?.stakeholder ?? null;
    const answers = survey
      ? await countedAnswers(this.gatewaySurveys, survey)
      : new Map<string, CountedAnswer>();
    const choice = vote.vote;
    const delegators = told.map((recipient) => {
      const answer = answerOf(answers, recipient);
      return { recipient, ...(answer ? { answer } : {}) };
    });
    const against = delegators.some(
      ({ answer }) => answer && answer.choice !== choice,
    );
    const rationale = against ? await this.rationale(vote, txId) : undefined;
    const event = {
      kind: 'DRepVoteSeen' as const,
      at: vote.block_at,
      epoch,
      txId,
      slot: Number(vote.slot),
      drepName: names.get(vote.drep) ?? vote.drep,
      vote: choice,
      ...(rationale ? { rationale } : {}),
      delegators,
      action: {
        id: vote.action_id,
        title: summary?.title ?? '',
        type: summary?.type ?? '',
        expiry: summary?.expirationEpoch ?? epoch,
      },
    };
    await this.write(vote, event, finish);
  }

  /** The vote's rationale anchor; throws while the gateway has not indexed the vote yet. */
  private async rationale(vote: PendingVote, txId: string) {
    const answer = await this.chain.readGatewayGovernance<unknown>('votes', {
      voter_role: 'drep',
      voter: vote.drep,
      proposal: canonicalActionId(vote.action_id),
      order: 'desc',
      limit: 100,
    });
    const rows = Array.isArray(answer.data)
      ? (answer.data as { tx_hash?: unknown; anchor_url?: unknown }[])
      : [];
    const row = rows.find((r) => r.tx_hash === txId);
    if (!row) throw new NoticeFailure('vote not indexed yet');
    return typeof row.anchor_url === 'string' ? row.anchor_url : undefined;
  }

  /**
   * Writes the vote's notices and, unless it must be tried again, its done mark together.
   * A vote rolled back meanwhile is skipped; a notice already written is not repeated.
   */
  private async write(
    vote: PendingVote,
    event: Parameters<VotingCenterNotices['accept']>[0] | null,
    finish: boolean,
  ) {
    if (!event && !finish) return;
    await this.db.transaction(async (db) => {
      await db.query(NOTIFICATION_LOCK);
      const claimed: unknown[] = await db.query(
        finish
          ? `WITH done AS (UPDATE notification_adder_vote SET delegators_done_at = now()
            WHERE id = $1 AND delegators_done_at IS NULL RETURNING id) SELECT id FROM done`
          : 'SELECT id FROM notification_adder_vote WHERE id = $1 AND delegators_done_at IS NULL',
        [vote.id],
      );
      if (claimed.length && event) await this.notices.accept(event, db);
    });
  }
}
