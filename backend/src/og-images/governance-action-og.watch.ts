import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import type {
  BodyTally,
  GovernanceTally,
} from 'src/common/governance-tally.types';
import { canonicalActionId } from 'src/governance/action-id';
import {
  actionRef,
  actionStatus,
  GatewayActions,
  type ActionStatus,
} from 'src/governance/gateway-actions';
import { gatewayFailureReason } from 'src/governance/gateway-failure';
import { GatewayVotes } from 'src/governance/gateway-votes';
import { BudgetProposalLinks } from './budget-proposal-links';
import { FUNDED_ENTITY_OG, FundedEntityLinks } from './funded-entity-og.watch';
import { OgRenderEnqueuer } from './og-render.enqueuer';
import {
  BUDGET_PROPOSAL_OG_THROTTLE_MS,
  FUNDED_ENTITY_OG_THROTTLE_MS,
  GOVERNANCE_ACTION_OG_THROTTLE_MS,
} from './queue';

export const GOVERNANCE_ACTION_OG = 'governance-action';
export const BUDGET_PROPOSAL_OG = 'budget-proposal';
export const ACTION_OG_WATCH_INTERVAL_MS = 5 * 60_000;
const TERMINAL: ReadonlySet<ActionStatus> = new Set([
  'enacted',
  'expired',
  'dropped',
]);

const round = (value: number | null | undefined, digits: number) =>
  value === null || value === undefined
    ? null
    : Math.round(value * 10 ** digits) / 10 ** digits;

/**
 * What the governance action image shows that can change: the status and,
 * per voting body, the Yes share and threshold at the precision printed.
 */
export function actionOgFingerprint(
  status: ActionStatus,
  tally?: {
    votingBodies: GovernanceTally['votingBodies'];
    tallies: Pick<
      BodyTally,
      | 'body'
      | 'yesPercentage'
      | 'threshold'
      | 'fallbackThreshold'
      | 'seatedYes'
      | 'membersSeated'
    >[];
  } | null,
) {
  return JSON.stringify([
    status,
    tally?.votingBodies ?? null,
    (tally?.tallies ?? []).map((row) => [
      row.body,
      round(row.yesPercentage, 1),
      round(row.threshold ?? row.fallbackThreshold, 2),
      row.seatedYes,
      row.membersSeated,
    ]),
  ]);
}

export type ActionObservation = {
  fingerprint: string;
  terminal: boolean;
  /** Enacted: its withdrawal is a new payout for the entities it pays (#798). */
  enacted?: boolean;
};

/**
 * Which watched actions changed since the last run. The first run only
 * records what it sees (the hourly sweep covers anything older); after that a
 * new action or a moved fingerprint is a change. Terminal actions are
 * reported once and then forgotten: their image is frozen.
 */
export function planActionOgRenders(
  previous: ReadonlyMap<string, string> | null,
  current: ReadonlyMap<string, ActionObservation>,
) {
  const changed: string[] = [];
  const next = new Map<string, string>();
  for (const [ref, { fingerprint, terminal }] of current) {
    if (previous && previous.get(ref) !== fingerprint) changed.push(ref);
    if (!terminal) next.set(ref, fingerprint);
  }
  return { changed, next };
}

/**
 * Queues a governance action OG render (#794) when a live action's tally or
 * status changes, and a render of every budget proposal tied to it (#796).
 * The queue holds an action render for 15 minutes and a budget proposal
 * render for an hour, and collapses repeats, so each re-renders at most that
 * often. Other replicas watching the same actions add nothing, and a render
 * whose figures did not change is skipped by its content hash.
 */
@Injectable()
export class GovernanceActionOgWatch {
  private readonly logger = new Logger(GovernanceActionOgWatch.name);
  private seen: Map<string, string> | null = null;
  private running = false;

  constructor(
    private readonly gateway: GatewayActions,
    private readonly votes: GatewayVotes,
    private readonly enqueuer: OgRenderEnqueuer,
    private readonly links: BudgetProposalLinks,
    private readonly entities: FundedEntityLinks,
  ) {}

  @Interval(ACTION_OG_WATCH_INTERVAL_MS)
  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const observed = await this.observe();
      const { changed, next } = planActionOgRenders(this.seen, observed);
      this.seen = next;
      for (const ref of changed) {
        await this.enqueuer.changed(
          GOVERNANCE_ACTION_OG,
          canonicalActionId(ref),
          GOVERNANCE_ACTION_OG_THROTTLE_MS,
        );
        await this.queueBudgetProposals(ref);
        if (observed.get(ref)?.enacted) await this.queueFundedEntities(ref);
      }
      return changed;
    } catch (error) {
      this.logger.warn(
        `Governance action OG watch skipped (${gatewayFailureReason(error)})`,
      );
      return [];
    } finally {
      this.running = false;
    }
  }

  /** A failed link read is logged; the daily sweep still covers the proposal. */
  private async queueBudgetProposals(ref: string) {
    let ids: string[];
    try {
      ids = await this.links.ids(ref);
    } catch (error) {
      this.logger.warn(
        `Budget proposal OG links for ${ref} skipped (${error instanceof Error ? error.message : 'unknown error'})`,
      );
      return;
    }
    for (const id of ids)
      await this.enqueuer.changed(
        BUDGET_PROPOSAL_OG,
        id,
        BUDGET_PROPOSAL_OG_THROTTLE_MS,
      );
  }

  /** The entities an enacted withdrawal pays; their images show the new payout. */
  private async queueFundedEntities(ref: string) {
    let slugs: string[];
    try {
      slugs = await this.entities.recipients(ref);
    } catch (error) {
      this.logger.warn(
        `Funded entity OG links for ${ref} skipped (${error instanceof Error ? error.message : 'unknown error'})`,
      );
      return;
    }
    for (const slug of slugs)
      await this.enqueuer.changed(
        FUNDED_ENTITY_OG,
        slug,
        FUNDED_ENTITY_OG_THROTTLE_MS,
      );
  }

  /** Open actions with their tallies, plus watched ones that left voting. */
  async observe(): Promise<Map<string, ActionObservation>> {
    const open = await this.gateway.openActions();
    const refs = open.map(actionRef);
    const tallies = refs.length
      ? await this.votes.tallies(refs)
      : new Map<string, GovernanceTally>();
    const current = new Map<string, ActionObservation>();
    for (const ref of refs) {
      const tally = tallies.get(ref);
      // A tally the gateway could not read is not a change: keep the last view.
      const fingerprint = tally
        ? actionOgFingerprint('voting', tally)
        : this.seen?.get(ref);
      if (fingerprint) current.set(ref, { fingerprint, terminal: false });
    }
    const left = [...(this.seen?.keys() ?? [])].filter(
      (ref) => !current.has(ref),
    );
    if (!left.length) return current;
    const [byRef, { epoch }] = await Promise.all([
      this.gateway.byIds(left),
      this.gateway.point(),
    ]);
    for (const ref of left) {
      const action = byRef.get(ref);
      // Not in the gateway answer: forgotten; the sweep has its last image.
      if (!action) continue;
      const status = actionStatus(action, epoch);
      current.set(ref, {
        fingerprint: actionOgFingerprint(status),
        terminal: TERMINAL.has(status),
        enacted: status === 'enacted',
      });
    }
    return current;
  }
}
