import { bech32 } from 'bech32';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { assignments } from '../action-surveys/action-survey.store';
import { ActionSurveysService } from '../action-surveys/action-surveys.service';
import type { SurveyAssignment } from '../action-surveys/action-surveys.contract';
import { GatewaySurveys } from '../action-surveys/gateway-surveys';
import type { GovernanceIdentity } from '../auth/governance-session.contract';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { gatewayDrepNames } from '../drep/gateway-drep-names';
import { readActionSummaries } from '../governance-actions/action-summaries';
import type { GovernanceActionType } from '../governance-actions/governance-actions.schemas';
import { canonicalActionId } from '../governance/action-id';
import { GatewayActions, mapBounded } from '../governance/gateway-actions';
import { gatewayFailureReason } from '../governance/gateway-failure';
import { drepIdAliases } from '../governance/timeline-aliases';
import { stakeDelegation } from '../note/stake-delegation';
import { NOTIFICATION_LOCK } from '../notifications/notification-lock';
import { NOTIFICATION_CHANNELS } from '../notifications/notification-preferences';
import type {
  Choice,
  CountedAnswer,
} from '../notifications/voting-center-notice.contract';
import { VotingCenterNotices } from '../notifications/voting-center-notices';
import { RuntimeConfigService } from '../runtime-config/runtime-config.service';
import { stakeholderAnswers } from '../voting-center/drep-queue.store';

/** A vote first seen later than this after its block is recorded, never notified. */
export const DELEGATED_VOTE_WINDOW_MS = 30 * 60_000;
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

const TYPE_NAMES: Record<GovernanceActionType, string> = {
  'treasury-withdrawal': 'Treasury withdrawal',
  'parameter-change': 'Parameter change',
  'hard-fork': 'Hard fork',
  'committee-update': 'Committee update',
  'new-constitution': 'New constitution',
  'no-confidence': 'No confidence',
  info: 'Info action',
};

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
 */
@Injectable()
export class DelegatedDrepVoteNotices {
  private readonly logger = new Logger(DelegatedDrepVoteNotices.name);
  private running = false;

  constructor(
    private readonly db: DataSource,
    private readonly chain: BlockfrostService,
    private readonly gateway: GatewayActions,
    private readonly surveys: ActionSurveysService,
    private readonly gatewaySurveys: GatewaySurveys,
    private readonly notices: VotingCenterNotices,
    @Inject(RuntimeConfigService)
    private readonly runtimeConfig: Pick<RuntimeConfigService, 'isEnabled'>,
  ) {}

  @Interval(15_000)
  async tick() {
    if (this.running || !this.runtimeConfig.isEnabled('adder-notifications'))
      return;
    this.running = true;
    try {
      await this.produce(new Date());
    } catch (error) {
      this.logger.warn(
        `Delegated DRep vote notices held (${gatewayFailureReason(error)})`,
      );
    } finally {
      this.running = false;
    }
  }

  async produce(now: Date) {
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
    if (!fresh.length) return;
    const delegators = await this.recipients();
    // One live read per delegator per run, shared by every vote in the batch.
    const targets = await mapBounded(delegators, (d) =>
      stakeDelegation(this.chain, d.credential)(),
    );
    const delegatedTo = delegators.map((recipient, i) => ({
      recipient,
      drep: targets[i],
    }));
    const { epoch } = await this.gateway.point();
    for (const vote of fresh) {
      try {
        await this.notify(vote, delegatedTo, epoch);
      } catch (error) {
        // Left unprocessed; the next run tries again until the window ends.
        this.logger.warn(
          `Delegated DRep vote notice held for ${vote.id} (${gatewayFailureReason(error)})`,
        );
      }
    }
  }

  private async notify(
    vote: PendingVote,
    delegatedTo: { recipient: Delegator; drep: string | null }[],
    epoch: number,
  ) {
    const aliases = drepIdAliases(vote.drep);
    const told = delegatedTo
      .filter(({ drep }) => drep !== null && aliases.includes(drep))
      .map(({ recipient }) => recipient);
    if (!told.length || !isChoice(vote.vote)) return this.done(vote, null);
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
    const type = summary?.type ? TYPE_NAMES[summary.type] : 'Governance action';
    await this.done(vote, {
      kind: 'DRepVoteSeen',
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
        title: summary?.title ?? type,
        type,
        expiry: summary?.expirationEpoch ?? epoch,
      },
    });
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
    if (!row) throw new Error('vote not indexed yet');
    return typeof row.anchor_url === 'string' ? row.anchor_url : undefined;
  }

  /** Marks the vote done and writes its notices together; a vote rolled back meanwhile is skipped. */
  private async done(
    vote: PendingVote,
    event: Parameters<VotingCenterNotices['accept']>[0] | null,
  ) {
    await this.db.transaction(async (db) => {
      await db.query(NOTIFICATION_LOCK);
      const claimed: unknown[] = await db.query(
        `UPDATE notification_adder_vote SET delegators_done_at = now()
        WHERE id = $1 AND delegators_done_at IS NULL RETURNING id`,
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
