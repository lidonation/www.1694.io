import { Processor } from '@nestjs/bullmq';
import { Inject } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { GatewaySurveys } from '../action-surveys/shared/gateway-surveys';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { ActionSurveyReads } from '../governance-core/action-surveys/action-survey-reads';
import { assignments } from '../governance-core/action-surveys/action-survey.store';
import { gatewayDrepNames } from '../governance-core/drep/gateway-drep-names';
import { readActionSummaries } from '../governance-core/governance-actions/action-summaries';
import { GatewayActions } from '../governance-core/governance/gateway-actions';
import type {
  CountedAnswer,
  VotingCenterNoticeEvent,
} from '../governance-core/notifications/voting-center-notice.contract';
import { VotingCenterNotices } from '../governance-core/notifications/voting-center-notices';
import { NOTIFICATION_LOCK } from '../notifications/shared/notification-lock';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
import { RuntimeConfigService } from '../runtime-config/shared/runtime-config.service';
import {
  answerOf,
  countedAnswers,
  type Delegation,
  type Delegator,
  delegatorsOf,
  liveDelegations,
  signedInDelegators,
} from './delegators';
import { Held, NoticeFailure, SwitchedNoticeJob } from './notice-job';

/** A reply not told within this time of being posted is old news and is never told. */
export const REPLY_WINDOW_MS = 24 * 60 * 60_000;
/** How long a reply waits for a delegator who answered but cannot be read. */
export const REPLY_RETRY_MS = 60 * 60_000;

type PendingReply = {
  id: string;
  author: string;
  action: string;
  created_at: Date;
};
type Answers = Map<Delegator, CountedAnswer>;
type ReplyEvent = Omit<
  Extract<VotingCenterNoticeEvent, { kind: 'DRepReplyPosted' }>,
  'text'
>;

/**
 * Tells delegators who answered an action's survey when their DRep posts a reply on it
 * (spec: docs/specs/773-drep-reply-notices.md). Gateway reads happen first; the notices and
 * the reply's done mark are then written in one transaction, with the reply's text read
 * there, so a reply removed or edited meanwhile is never told as it was.
 */
@Processor(Queues.DREP_REPLY_NOTICES, { metrics: WORKER_METRICS })
export class DRepReplyNotices extends SwitchedNoticeJob {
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
    const expired: unknown[] = await this.db.query(
      `WITH expired AS (UPDATE voting_center_drep_reply SET delegators_done_at = now()
      WHERE delegators_done_at IS NULL AND created_at < $1 RETURNING id) SELECT id FROM expired`,
      [new Date(now.getTime() - REPLY_WINDOW_MS)],
    );
    // No limit: a DRep writes one reply per action by hand, and a limit would let
    // replies that keep failing hold up the others.
    const pending: PendingReply[] = await this.db.query(
      `SELECT id, author, action, created_at FROM voting_center_drep_reply
      WHERE delegators_done_at IS NULL ORDER BY created_at, id`,
    );
    const done = { replies: 0, late: expired.length };
    if (!pending.length) return done;
    const { epoch } = await this.gateway.point();
    const signedIn = await signedInDelegators(this.db, 'drep-reply');
    const held = new Held();
    const waiting: { reply: PendingReply; answers: Answers }[] = [];
    for (const reply of pending) {
      try {
        const answers = await this.answered(reply.action, signedIn, epoch);
        if (answers.size) {
          waiting.push({ reply, answers });
          continue;
        }
        await this.write(reply, null, true);
        done.replies++;
      } catch (error) {
        // Left unprocessed; the next run tries again until the window ends.
        held.add(error);
      }
    }
    if (!waiting.length) return held.settle(done);
    // Live reads only for those who answered: nobody else can be told, or hold a reply.
    const { delegations, unread } = await liveDelegations(
      this.chain,
      signedIn.filter((d) => waiting.some(({ answers }) => answers.has(d))),
    );
    for (const error of unread) held.add(error);
    for (const { reply, answers } of waiting) {
      const age = now.getTime() - reply.created_at.getTime();
      const finish = !unread.length || age > REPLY_RETRY_MS;
      try {
        const event = await this.event(reply, answers, delegations, epoch);
        await this.write(reply, event, finish);
        if (finish) done.replies++;
      } catch (error) {
        held.add(error);
      }
    }
    return held.settle(done);
  }

  /** Who to tell and what about; null when no current delegator answered. */
  private async event(
    reply: PendingReply,
    answers: Answers,
    delegations: Delegation[],
    epoch: number,
  ): Promise<ReplyEvent | null> {
    const delegators = delegatorsOf(reply.author, delegations).flatMap(
      (recipient) => {
        const answer = answers.get(recipient);
        return answer ? [{ recipient, answer }] : [];
      },
    );
    if (!delegators.length) return null;
    const [summaries, names] = await Promise.all([
      readActionSummaries(this.gateway, [reply.action], epoch),
      gatewayDrepNames(this.chain, [reply.author]),
    ]);
    const summary = summaries.get(reply.action.toLowerCase());
    return {
      kind: 'DRepReplyPosted',
      at: reply.created_at,
      epoch,
      replyId: reply.id,
      drepId: reply.author,
      drepName: names.get(reply.author) ?? reply.author,
      delegators,
      action: {
        id: reply.action,
        title: summary?.title ?? '',
        type: summary?.type ?? '',
        expiry: summary?.expirationEpoch ?? epoch,
      },
    };
  }

  /** The delegators with a counted answer to the action's survey, and that answer. */
  private async answered(
    action: string,
    delegators: Delegator[],
    epoch: number,
  ): Promise<Answers> {
    if (!delegators.length) return new Map();
    const open = await this.surveys.open(epoch, action);
    const survey = assignments(open)[0]?.stakeholder;
    if (!survey) {
      if (open[0]?.anchor_pending)
        throw new NoticeFailure('survey not readable yet');
      return new Map();
    }
    const answers = await countedAnswers(this.gatewaySurveys, survey);
    return new Map(
      delegators.flatMap((delegator): [Delegator, CountedAnswer][] => {
        const answer = answerOf(answers, delegator);
        return answer ? [[delegator, answer]] : [];
      }),
    );
  }

  private async write(
    reply: PendingReply,
    event: ReplyEvent | null,
    finish: boolean,
  ) {
    if (!event && !finish) return;
    await this.db.transaction(async (db) => {
      await db.query(NOTIFICATION_LOCK);
      const [claimed]: { text: string }[] = await db.query(
        finish
          ? `WITH done AS (UPDATE voting_center_drep_reply SET delegators_done_at = now()
            WHERE id = $1 AND delegators_done_at IS NULL RETURNING text) SELECT text FROM done`
          : `SELECT text FROM voting_center_drep_reply
            WHERE id = $1 AND delegators_done_at IS NULL FOR UPDATE`,
        [reply.id],
      );
      if (claimed && event)
        await this.notices.accept({ ...event, text: claimed.text }, db);
    });
  }
}
