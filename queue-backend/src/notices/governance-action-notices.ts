import { DRep } from '@emurgo/cardano-serialization-lib-nodejs';
import { Processor } from '@nestjs/bullmq';
import { Inject } from '@nestjs/common';
import { bech32 } from 'bech32';
import { DataSource } from 'typeorm';
import {
  COMMITTEE_MEMBER,
  DREP,
  STAKE_POOL,
  STAKEHOLDER,
} from '../action-surveys/shared/action-surveys.contract';
import { ActionSurveyReads } from '../governance-core/action-surveys/action-survey-reads';
import { surveyKey } from '../action-surveys/shared/gateway-surveys';
import { readPollEvents } from '../governance-core/activity/gateway-poll-activity';
import type { GovernanceIdentity } from '../governance-core/auth/governance-session.contract';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { readActionSummaries } from '../governance-core/governance-actions/action-summaries';
import {
  actionRef,
  GatewayActions,
  mapBounded,
} from '../governance-core/governance/gateway-actions';
import { NOTIFICATION_LOCK } from '../governance-core/notifications/notification-lock';
import type {
  Action,
  VotingCenterNoticeEvent,
} from '../governance-core/notifications/voting-center-notice.contract';
import { VotingCenterNotices } from '../governance-core/notifications/voting-center-notices';
import { RuntimeConfigService } from '../runtime-config/shared/runtime-config.service';
import { drepVotes } from '../governance-core/voting-center/drep-queue.chain';
import { readSignals } from '../governance-core/voting-center/delegator-signals';
import {
  planActionNotices,
  type ActionStage,
  type OpenAction,
} from './action-notice-plan';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
import { Held, NoticeFailure, SwitchedNoticeJob } from './notice-job';

// Written on the first run, so a later run never mistakes an empty backlog for a fresh start.
const STARTED = { ref: '', stage: 'opened' } as const;
const POLLS_STARTED = { ref: '', stage: 'poll' } as const;
/** Polls published within this window are announced; older ones are not looked for. */
export const POLL_LOOKBACK_SECONDS = 10 * 24 * 60 * 60;
/** CIP-179 role codes and the Voting Center role that answers for each. */
const POLL_ROLE: Record<number, GovernanceIdentity['role']> = {
  [DREP]: 'drep',
  [STAKE_POOL]: 'spo',
  [COMMITTEE_MEMBER]: 'committee',
  [STAKEHOLDER]: 'delegator',
};
const ALL_POLL_ROLES = [DREP, STAKE_POOL, COMMITTEE_MEMBER, STAKEHOLDER];
const REMINDERS: ReadonlySet<ActionStage> = new Set([
  'final-epoch',
  'final-day',
]);

type Drep = GovernanceIdentity & { role: 'drep' };
type Delegator = GovernanceIdentity & { role: 'delegator' };

const validDrep = (credential: string) => {
  try {
    DRep.from_bech32(credential);
    return true;
  } catch {
    return false;
  }
};
const validStake = (credential: string) => {
  try {
    return bech32.decode(credential, 128).prefix.startsWith('stake');
  } catch {
    return false;
  }
};

const isDone = (
  completed: ReadonlySet<string>,
  { credential }: GovernanceIdentity,
  ref: string,
) => completed.has(`${credential}:${ref}`) || completed.has(`${credential}:*`);

/**
 * Tells known DReps and delegators when a governance action opens and, unless they
 * already voted or answered, when it enters its final epoch and its final day. Every
 * stage of an action is produced once across all processes.
 */
@Processor(Queues.GOVERNANCE_ACTION_NOTICES, { metrics: WORKER_METRICS })
export class GovernanceActionNotices extends SwitchedNoticeJob {
  constructor(
    private readonly db: DataSource,
    private readonly gateway: GatewayActions,
    private readonly chain: BlockfrostService,
    private readonly surveys: ActionSurveyReads,
    private readonly notices: VotingCenterNotices,
    @Inject(RuntimeConfigService)
    runtimeConfig: Pick<RuntimeConfigService, 'isEnabled'>,
  ) {
    super(runtimeConfig);
  }

  /** Actions and polls are read apart, so an outage of one never holds the other. */
  async run(now: Date) {
    const held = new Held();
    const actions = await this.produce(now, held).catch((error: unknown) => {
      held.add(error);
      return 0;
    });
    const polls = await this.producePolls(now, held).catch((error: unknown) => {
      held.add(error);
      return 0;
    });
    return held.settle({ actions, polls });
  }

  /**
   * Invites the roles a new standalone CIP-179 poll asks to answer it. Polls linked to
   * an action, and the platform's own action surveys, are announced with their action.
   * Reads the gateway's poll feed only while Pulse may (the `activity-feed-cip179` switch).
   */
  async producePolls(now: Date, held: Held): Promise<number> {
    if (!this.runtimeConfig.isEnabled('activity-feed-cip179')) return 0;
    const since = Math.floor(now.getTime() / 1000) - POLL_LOOKBACK_SECONDS;
    const [{ epoch }, events] = await Promise.all([
      this.gateway.point(),
      readPollEvents(
        this.chain,
        { order: 'desc', kind: 'poll_published' },
        (_, at) => at < since,
      ),
    ]);
    const published = new Map(
      events.map((e) => [surveyKey(e.tx_hash, e.index), e]),
    );
    const [done, firstRun] = await Promise.all([
      this.receipts([...published.keys()]),
      this.firstRun(POLLS_STARTED),
    ]);
    const fresh = [...published].filter(([ref]) => !done.has(`${ref}:poll`));
    if (firstRun) {
      await this.record([
        ...fresh.map(([ref]) => ({ ref, stage: 'poll' as const })),
        POLLS_STARTED,
      ]);
      return 0;
    }
    if (!fresh.length) return 0;
    const source = this.surveys.source();
    const [details, recipients] = await Promise.all([
      source.surveys.details(
        fresh.map(([, e]) => ({ txHash: e.tx_hash, index: e.index })),
      ),
      this.pollRecipients(),
    ]);
    let told = 0;
    for (const [ref, e] of fresh) {
      const poll = details.get(surveyKey(e.tx_hash, e.index));
      if (!poll) {
        // Asked again on the next run.
        held.add(new NoticeFailure('poll not indexed yet'));
        continue;
      }
      const standalone =
        poll.valid &&
        !poll.cancellation &&
        !poll.linked_actions.some((link) => link.valid) &&
        (!source.owner || poll.owner?.hash !== source.owner) &&
        (poll.end_epoch === null || poll.end_epoch >= epoch);
      const asked = new Set(
        (poll.eligible_roles?.length ? poll.eligible_roles : ALL_POLL_ROLES)
          .map((code) => POLL_ROLE[code])
          .filter(Boolean),
      );
      const emitted = await this.emit(
        ref,
        'poll',
        standalone
          ? {
              kind: 'PollPublished',
              poll: {
                txHash: e.tx_hash,
                index: e.index,
                title: poll.title?.trim() || e.title.trim(),
                endEpoch: poll.end_epoch,
              },
              recipients: recipients.filter((r) => asked.has(r.role)),
              at: now,
              epoch,
            }
          : null,
        held,
      );
      if (emitted) told++;
    }
    return told;
  }

  async produce(now: Date, held: Held): Promise<number> {
    const { epoch } = await this.gateway.point();
    const listed = (await this.gateway.openActions()).filter(
      (a) => a.expiration !== null && a.expiration >= epoch,
    );
    const refs = listed.map(actionRef);
    const [assignments, bounds, done, firstRun] = await Promise.all([
      this.surveys.roleAssignments(epoch, listed),
      this.gateway.epochBounds([epoch]),
      this.receipts(refs),
      this.firstRun(),
    ]);
    const end = bounds.get(epoch)?.end;
    const open: OpenAction[] = listed.map((a) => {
      const ref = actionRef(a);
      return {
        ref,
        expiry: a.expiration,
        closesAt: a.expiration === epoch && end ? new Date(end) : null,
        survey: Boolean(assignments.get(ref)?.stakeholder),
      };
    });
    const plan = planActionNotices(open, done, { epoch, now, firstRun });
    if (firstRun) plan.seed.push(STARTED);
    if (plan.seed.length) await this.record(plan.seed);
    if (!plan.produce.length) return 0;

    const [{ dreps, delegators }, summaries] = await Promise.all([
      this.recipients(),
      readActionSummaries(
        this.gateway,
        [...new Set(plan.produce.map((s) => s.ref))],
        epoch,
      ),
    ]);
    const actions = new Map(
      open.map((a) => {
        const summary = summaries.get(a.ref);
        const action: Action = {
          id: a.ref,
          title: summary?.title?.trim() ?? '',
          type: summary?.type ?? '',
          expiry: a.expiry,
        };
        return [a.ref, { open: a, action }];
      }),
    );
    const reminded = [
      ...new Set(
        plan.produce.filter((s) => REMINDERS.has(s.stage)).map((s) => s.ref),
      ),
    ];
    let voted = new Set<string>();
    let answered = new Set<string>();
    let due = plan.produce;
    if (reminded.length) {
      try {
        [voted, answered] = await Promise.all([
          this.voted(dreps, reminded, held),
          this.answered(
            delegators,
            reminded.filter((ref) => actions.get(ref)?.open.survey),
            held,
          ),
        ]);
      } catch (error) {
        // Reminders wait for the next run; announcements do not depend on these reads.
        due = plan.produce.filter((s) => !REMINDERS.has(s.stage));
        held.add(error, plan.produce.length - due.length);
      }
    }

    let told = 0;
    for (const { ref, stage } of due) {
      const { open: facts, action } = actions.get(ref);
      const participants = [
        ...dreps.map((recipient) => ({
          recipient,
          completed: isDone(voted, recipient, ref),
        })),
        ...(facts.survey
          ? delegators.map((recipient) => ({
              recipient,
              completed: isDone(answered, recipient, ref),
            }))
          : []),
      ];
      const at = now;
      const event: VotingCenterNoticeEvent =
        stage === 'opened'
          ? { kind: 'GovActionIndexed', action, recipients: dreps, at, epoch }
          : stage === 'survey'
            ? {
                kind: 'SurveySettled',
                action,
                recipients: delegators,
                at,
                epoch,
              }
            : stage === 'final-epoch'
              ? {
                  kind: 'EpochStarted',
                  epoch,
                  actions: [{ action, participants }],
                  at,
                }
              : {
                  kind: 'ActionFinalDay',
                  action,
                  closesAt: facts.closesAt,
                  participants,
                  at,
                  epoch,
                };
      if (await this.emit(ref, stage, event, held)) told++;
    }
    return told;
  }

  /**
   * Records the stage once; its notices, if any, are written in the same transaction.
   * True when notices were written; a stage that fails is held, and the rest go on.
   */
  private async emit(
    ref: string,
    stage: ActionStage | 'poll',
    event: VotingCenterNoticeEvent | null,
    held: Held,
  ): Promise<boolean> {
    try {
      return await this.db.transaction(async (db) => {
        await db.query(NOTIFICATION_LOCK);
        const claimed: unknown[] = await db.query(
          `INSERT INTO notification_action_receipt (action_id, stage) VALUES ($1, $2)
          ON CONFLICT DO NOTHING RETURNING action_id`,
          [ref, stage],
        );
        if (!claimed.length || !event) return false;
        await this.notices.accept(event, db);
        return true;
      });
    } catch (error) {
      held.add(error);
      return false;
    }
  }

  private async record(stages: { ref: string; stage: ActionStage | 'poll' }[]) {
    await this.db.query(
      `INSERT INTO notification_action_receipt (action_id, stage)
      SELECT * FROM unnest($1::text[], $2::text[]) ON CONFLICT DO NOTHING`,
      [stages.map((s) => s.ref), stages.map((s) => s.stage)],
    );
  }

  private async receipts(refs: string[]) {
    const rows: { action_id: string; stage: string }[] = await this.db.query(
      'SELECT action_id, stage FROM notification_action_receipt WHERE action_id = ANY($1::text[])',
      [refs],
    );
    return new Set(rows.map((r) => `${r.action_id}:${r.stage}`));
  }

  private async firstRun(marker: { ref: string; stage: string } = STARTED) {
    const rows: unknown[] = await this.db.query(
      'SELECT 1 FROM notification_action_receipt WHERE action_id = $1 AND stage = $2',
      [marker.ref, marker.stage],
    );
    return rows.length === 0;
  }

  private async pollRecipients(): Promise<GovernanceIdentity[]> {
    return this.db.query(
      `SELECT role, credential FROM notification_recipient
      WHERE role = ANY($1::text[]) ORDER BY recipient`,
      [Object.values(POLL_ROLE)],
    );
  }

  private async recipients() {
    const rows: { role: string; credential: string }[] = await this.db.query(
      `SELECT role, credential FROM notification_recipient
      WHERE role IN ('drep', 'delegator') ORDER BY recipient`,
    );
    return {
      dreps: rows.filter(
        (r): r is Drep => r.role === 'drep' && validDrep(r.credential),
      ),
      delegators: rows.filter(
        (r): r is Delegator =>
          r.role === 'delegator' && validStake(r.credential),
      ),
    };
  }

  /** `credential:ref` for each DRep's vote in force on the actions. */
  private async voted(dreps: Drep[], refs: string[], held: Held) {
    const votes = await readEach(dreps, held, (d) =>
      drepVotes(this.chain, d.credential, refs).then((found) => [
        ...found.keys(),
      ]),
    );
    return completedBy(dreps, votes);
  }

  /** `credential:ref` for each delegator's counted answer on the actions. */
  private async answered(delegators: Delegator[], refs: string[], held: Held) {
    if (!refs.length) return new Set<string>();
    const wanted = new Set(refs);
    const source = this.surveys.source();
    const answers = await readEach(delegators, held, (d) =>
      readSignals(source, this.gateway, d.credential).then(({ answers }) =>
        answers.map((a) => a.action).filter((ref) => wanted.has(ref)),
      ),
    );
    return completedBy(delegators, answers);
  }
}

/**
 * Reads every recipient. One whose record cannot be read counts as done, so a wrong
 * "you have not voted" is never sent, and is held so the run still fails; when no record
 * can be read, reminders wait for the next run.
 */
async function readEach<T>(
  recipients: T[],
  held: Held,
  read: (recipient: T) => Promise<string[]>,
): Promise<(string[] | null)[]> {
  const errors: unknown[] = [];
  const results = await mapBounded(recipients, (r) =>
    read(r).catch((error: unknown) => {
      errors.push(error);
      return null;
    }),
  );
  if (errors.length && errors.length === results.length)
    throw new NoticeFailure('No participant record could be read');
  for (const error of errors) held.add(error);
  return results;
}

/** `credential:ref` keys; an unreadable recipient is marked done on every action with `*`. */
function completedBy(
  recipients: GovernanceIdentity[],
  refs: (string[] | null)[],
) {
  return new Set(
    recipients.flatMap((r, i) =>
      (refs[i] ?? ['*']).map((ref) => `${r.credential}:${ref}`),
    ),
  );
}
