import { DRep } from '@emurgo/cardano-serialization-lib-nodejs';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { bech32 } from 'bech32';
import { DataSource } from 'typeorm';
import { ActionSurveysService } from '../action-surveys/action-surveys.service';
import type { GovernanceIdentity } from '../auth/governance-session.contract';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { readActionSummaries } from '../governance-actions/action-summaries';
import {
  actionRef,
  GatewayActions,
  mapBounded,
} from '../governance/gateway-actions';
import { gatewayFailureReason } from '../governance/gateway-failure';
import { NOTIFICATION_LOCK } from '../notifications/notification-lock';
import type {
  Action,
  VotingCenterNoticeEvent,
} from '../notifications/voting-center-notice.contract';
import { VotingCenterNotices } from '../notifications/voting-center-notices';
import { RuntimeConfigService } from '../runtime-config/runtime-config.service';
import { drepVotes } from '../voting-center/drep-queue.chain';
import { readSignals } from '../voting-center/delegator-signals';
import {
  planActionNotices,
  type ActionStage,
  type OpenAction,
} from './action-notice-plan';

export const ACTION_NOTICE_INTERVAL_MS = 5 * 60_000;
// Written on the first run, so a later run never mistakes an empty backlog for a fresh start.
const STARTED = { ref: '', stage: 'opened' } as const;
const REMINDERS: ReadonlySet<ActionStage> = new Set([
  'final-epoch',
  'final-day',
]);

const TYPE_LABEL: Record<string, string> = {
  'treasury-withdrawal': 'treasury withdrawal',
  'parameter-change': 'parameter change',
  'hard-fork': 'hard fork',
  'committee-update': 'committee update',
  'new-constitution': 'new constitution',
  'no-confidence': 'motion of no confidence',
  info: 'info action',
};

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
 * stage of an action is produced once across all backend processes.
 */
@Injectable()
export class GovernanceActionNotices {
  private readonly logger = new Logger(GovernanceActionNotices.name);
  private running = false;

  constructor(
    private readonly db: DataSource,
    private readonly gateway: GatewayActions,
    private readonly chain: BlockfrostService,
    private readonly surveys: ActionSurveysService,
    private readonly notices: VotingCenterNotices,
    @Inject(RuntimeConfigService)
    private readonly runtimeConfig: Pick<RuntimeConfigService, 'isEnabled'>,
  ) {}

  @Interval(ACTION_NOTICE_INTERVAL_MS)
  async tick() {
    if (this.running || !this.runtimeConfig.isEnabled('adder-notifications'))
      return;
    this.running = true;
    try {
      await this.produce(new Date());
    } catch (error) {
      // The next tick retries: nothing is recorded for a stage that failed.
      this.logger.warn(
        `Action notices skipped (${gatewayFailureReason(error)})`,
      );
    } finally {
      this.running = false;
    }
  }

  async produce(now: Date) {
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
    if (!plan.produce.length) return;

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
        const type = summary?.type ? TYPE_LABEL[summary.type] : null;
        const action: Action = {
          id: a.ref,
          title: summary?.title?.trim() || type || 'A governance action',
          type: type ?? 'governance action',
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
          this.voted(dreps, reminded),
          this.answered(
            delegators,
            reminded.filter((ref) => actions.get(ref)?.open.survey),
          ),
        ]);
      } catch (error) {
        // Reminders wait for the next run; announcements do not depend on these reads.
        due = plan.produce.filter((s) => !REMINDERS.has(s.stage));
        this.logger.warn(
          `Action reminders deferred (${gatewayFailureReason(error)})`,
        );
      }
    }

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
      await this.emit(ref, stage, event);
    }
  }

  private async emit(
    ref: string,
    stage: ActionStage,
    event: VotingCenterNoticeEvent,
  ) {
    await this.db.transaction(async (db) => {
      await db.query(NOTIFICATION_LOCK);
      const claimed: unknown[] = await db.query(
        `INSERT INTO notification_action_receipt (action_id, stage) VALUES ($1, $2)
        ON CONFLICT DO NOTHING RETURNING action_id`,
        [ref, stage],
      );
      if (claimed.length) await this.notices.accept(event, db);
    });
  }

  private async record(stages: { ref: string; stage: ActionStage }[]) {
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

  private async firstRun() {
    const rows: unknown[] = await this.db.query(
      'SELECT 1 FROM notification_action_receipt WHERE action_id = $1 AND stage = $2',
      [STARTED.ref, STARTED.stage],
    );
    return rows.length === 0;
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
  private async voted(dreps: Drep[], refs: string[]) {
    const votes = await readEach(dreps, (d) =>
      drepVotes(this.chain, d.credential, refs).then((found) => [
        ...found.keys(),
      ]),
    );
    return completedBy(dreps, votes);
  }

  /** `credential:ref` for each delegator's counted answer on the actions. */
  private async answered(delegators: Delegator[], refs: string[]) {
    if (!refs.length) return new Set<string>();
    const wanted = new Set(refs);
    const source = this.surveys.source();
    const answers = await readEach(delegators, (d) =>
      readSignals(source, this.gateway, d.credential).then(({ answers }) =>
        answers.map((a) => a.action).filter((ref) => wanted.has(ref)),
      ),
    );
    return completedBy(delegators, answers);
  }
}

/**
 * Reads every recipient. One whose record cannot be read counts as done, so a wrong
 * "you have not voted" is never sent; when no record can be read, reminders wait for the next run.
 */
async function readEach<T>(
  recipients: T[],
  read: (recipient: T) => Promise<string[]>,
): Promise<(string[] | null)[]> {
  const results = await mapBounded(recipients, (r) =>
    read(r).catch(() => null),
  );
  if (results.length && results.every((r) => r === null))
    throw new Error('No participant record could be read');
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
