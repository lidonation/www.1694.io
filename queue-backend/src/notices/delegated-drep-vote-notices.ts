import { bech32 } from 'bech32';
import { Processor } from '@nestjs/bullmq';
import { Inject } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { assignments } from '../governance-core/action-surveys/action-survey.store';
import { ActionSurveyReads } from '../governance-core/action-surveys/action-survey-reads';
import type { SurveyAssignment } from '../action-surveys/shared/action-surveys.contract';
import { GatewaySurveys } from '../action-surveys/shared/gateway-surveys';
import type { GovernanceIdentity } from '../governance-core/auth/governance-session.contract';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { gatewayDrepNames } from '../governance-core/drep/gateway-drep-names';
import { readActionSummaries } from '../governance-core/governance-actions/action-summaries';
import { canonicalActionId } from '../action-surveys/shared/action-id';
import {
  GatewayActions,
  mapBounded,
} from '../governance-core/governance/gateway-actions';
import { drepIdAliases } from '../governance-core/governance/timeline-aliases';
import { stakeDelegation } from '../governance-core/note/stake-delegation';
import { NOTIFICATION_LOCK } from '../governance-core/notifications/notification-lock';
import { NOTIFICATION_CHANNELS } from '../governance-core/notifications/notification-preferences';
import type {
  Choice,
  CountedAnswer,
} from '../governance-core/notifications/voting-center-notice.contract';
import { VotingCenterNotices } from '../governance-core/notifications/voting-center-notices';
import { RuntimeConfigService } from '../runtime-config/shared/runtime-config.service';
import { stakeholderAnswers } from '../governance-core/voting-center/drep-queue.store';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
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

type Delegator = GovernanceIdentity & { role: 'delegator' };
type PendingVote = {
  id: string;
  drep: string;
  action_id: string;
  vote: string;
  slot: string;
  block_at: Date | null;
};

const CHOICES = ['Yes', 'No', 'Abstain'] as const;
const isChoice = (vote: string): vote is Choice =>
  (CHOICES as readonly string[]).includes(vote);

/** Credential kind (0 key, 1 script) and hash of a CIP-19 reward address; null if it is not one. */
export function rewardCredential(
  address: string,
): { kind: 0 | 1; hash: string } | null {
  try {
    const { prefix, words } = bech32.decode(address, 1000);
    const bytes = Buffer.from(bech32.fromWords(words));
    const header = bytes[0] >> 4;
    if (
      !['stake', 'stake_test'].includes(prefix) ||
      bytes.length !== 29 ||
      (header !== 0xe && header !== 0xf)
    )
      return null;
    return {
      kind: header === 0xe ? 0 : 1,
      hash: bytes.subarray(1).toString('hex'),
    };
  } catch {
    return null;
  }
}

/** Each credential's newest counted answer to the survey, keyed `kind:hash`. */
async function countedAnswers(
  surveys: GatewaySurveys,
  survey: SurveyAssignment,
): Promise<Map<string, CountedAnswer>> {
  const rows = await stakeholderAnswers(surveys, [survey]);
  const latest = new Map<string, CountedAnswer>();
  // Rows are oldest first; a later answer replaces an earlier one.
  for (const row of rows) {
    const key = `${row.credential_kind}:${row.credential_hash}`;
    const choice = CHOICES.find(
      (c) =>
        survey.options[c.toLowerCase() as keyof SurveyAssignment['options']] ===
        row.option,
    );
    if (choice)
      latest.set(key, {
        choice,
        responseId: `${row.survey}:${row.slot}:${row.tx_index}:${row.response_index}`,
      });
    else latest.delete(key);
  }
  return latest;
}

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
    const delegators = await this.recipients();
    const unread: unknown[] = [];
    // One live read per delegator per run, shared by every vote in the batch.
    const targets = await mapBounded(delegators, (d) =>
      stakeDelegation(this.chain, d.credential)().catch((error: unknown) => {
        unread.push(error);
        return null;
      }),
    );
    // Nobody could be read: an outage, so every vote waits.
    if (unread.length && unread.length === delegators.length) throw unread[0];
    const delegatedTo = delegators.map((recipient, i) => ({
      recipient,
      drep: targets[i],
    }));
    const { epoch } = await this.gateway.point();
    const held = new Held();
    for (const error of unread) held.add(error);
    for (const vote of fresh) {
      const age = now.getTime() - new Date(vote.block_at).getTime();
      const finish = !unread.length || age > DELEGATED_VOTE_RETRY_MS;
      try {
        await this.notify(vote, delegatedTo, epoch, finish);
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
    delegatedTo: { recipient: Delegator; drep: string | null }[],
    epoch: number,
    finish: boolean,
  ) {
    const aliases = drepIdAliases(vote.drep);
    const told = delegatedTo
      .filter(({ drep }) => drep !== null && aliases.includes(drep))
      .map(({ recipient }) => recipient);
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
      const credential = rewardCredential(recipient.credential);
      const answer = credential
        ? answers.get(`${credential.kind}:${credential.hash}`)
        : undefined;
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

  /** Signed-in delegators that left the event on for at least one channel. */
  private async recipients(): Promise<Delegator[]> {
    const rows: { role: string; credential: string }[] = await this.db.query(
      `SELECT r.role, r.credential FROM notification_recipient r
      WHERE r.role = 'delegator' AND (
        SELECT count(*) FROM notification_preference p
        WHERE p.recipient = r.recipient AND p.event = 'delegated-drep-vote' AND NOT p.enabled
      ) < $1
      ORDER BY r.recipient`,
      [NOTIFICATION_CHANNELS.length],
    );
    return rows.filter(
      (r): r is Delegator =>
        r.role === 'delegator' && rewardCredential(r.credential) !== null,
    );
  }
}
