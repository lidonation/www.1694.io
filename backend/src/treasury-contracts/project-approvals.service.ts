import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { within } from '../common/deadline';
import { canonicalActionId } from '../governance/action-id';
import { GatewayActions, mapBounded } from '../governance/gateway-actions';
import { gatewayFailureReason } from '../governance/gateway-failure';
import { GatewayVotes } from '../governance/gateway-votes';
import {
  bodyVotes,
  epochPoint,
  isWholeTally,
  type BodyVotes,
} from '../governance-actions/action-facts';
import { indexedAction } from '../governance-actions/action-record';
import type { EpochPoint } from '../governance-actions/governance-action-record.types';
import type { IndexedAction } from '../governance-actions/governance-action-record.sql';
import { NETWORK } from './treasury-record.reader';
import type { ProjectApproval } from './tracked-projects.contract';

/** How long the site waits for the gateway before it answers without it (spec 939). */
export const APPROVAL_WAIT_MS = 2000;

export const NOT_MATCHED =
  'No one has matched this project to a governance action yet.';
/** For a project without an ID, which no match can name. */
export const CONTRACT_MATCHED =
  'A governance action is matched to the whole contract, and not to this project by itself.';
export const NOT_READ = 'The chain could not be read just now.';
const OTHER_NETWORK =
  'This project was approved on Mainnet, and this site reads another network.';

/** A value, or why there is none. */
type Read<T> = { value: T; reason: null } | { value: null; reason: string };

/**
 * What the gateway says about the actions that approved treasury projects. A part that
 * fails or takes too long is left out with its reason, so the figures still show.
 */
@Injectable()
export class ProjectApprovals {
  private readonly logger = new Logger(ProjectApprovals.name);

  constructor(
    private readonly config: ConfigService,
    private readonly gateway: GatewayActions,
    private readonly votes: GatewayVotes,
  ) {}

  /** When each action was enacted, by `<tx hash>#<index>`. */
  enactments(refs: readonly string[]): Promise<Read<Map<string, EpochPoint>>> {
    return this.read('Enactment dates', async () => {
      const actions = await this.byRefs(refs);
      const epochs = [...actions.values()].flatMap(
        ({ enacted_epoch }) => enacted_epoch ?? [],
      );
      const bounds = await this.gateway.epochBounds([...new Set(epochs)]);
      return new Map(
        [...actions].flatMap(([ref, { enacted_epoch: epoch }]) =>
          epoch === null
            ? []
            : [[ref, { epoch, date: bounds.get(epoch)?.start ?? null }]],
        ),
      );
    });
  }

  /** The facts and votes of each action, by `<tx hash>#<index>`. */
  async approvals(
    refs: readonly string[],
  ): Promise<Map<string, Omit<ProjectApproval, 'otherProjects'>>> {
    const wanted = [...new Set(refs)];
    if (!wanted.length) return new Map();
    const [facts, votes] = await Promise.all([
      this.collect<IndexedAction>('Approving actions', (found) =>
        this.facts(wanted, found),
      ),
      this.collect<BodyVotes[]>('Votes of approving actions', (found) =>
        this.bodies(wanted, found),
      ),
    ]);
    return new Map(
      wanted.map((ref) => {
        const action = facts.found.get(ref);
        const bodies = votes.found.get(ref);
        return [
          ref,
          {
            id: canonicalActionId(ref),
            title: action?.title ?? null,
            enacted: action ? epochPoint(action, action.enacted_epoch) : null,
            approvedLovelace: action?.withdrawal_total_lovelace ?? null,
            reason: action ? null : facts.reason,
            votes: bodies ?? null,
            votesReason: bodies ? null : votes.reason,
          },
        ];
      }),
    );
  }

  private async byRefs(refs: readonly string[]) {
    const actions = await this.gateway.byIds(refs);
    if (refs.some((ref) => !actions.has(ref)))
      this.missing('An approving action', new Error('not in the answer'));
    return actions;
  }

  private async facts(
    refs: string[],
    found: Map<string, IndexedAction>,
  ): Promise<void> {
    const [actions, point] = await Promise.all([
      this.byRefs(refs),
      this.gateway.point(),
    ]);
    await mapBounded([...actions], async ([ref, action]) => {
      try {
        found.set(
          ref,
          await indexedAction(this.gateway, { action, ...point }, null),
        );
      } catch (error) {
        this.missing('An approving action', error);
      }
    });
  }

  /** Each action on its own, so that a slow one does not hold back the others. */
  private async bodies(
    refs: string[],
    found: Map<string, BodyVotes[]>,
  ): Promise<void> {
    await mapBounded(refs, async (ref) => {
      const tallies = await this.votes.tallies([ref], {
        includeCommitteeNonVoters: true,
        includeUnavailable: true,
      });
      const tally = tallies.get(ref);
      if (tally && isWholeTally(tally)) found.set(ref, bodyVotes(tally));
      else this.missing('Votes of an approving action');
    });
  }

  /** What `work` has found when it ends, fails or runs out of time, and why the rest is missing. */
  private async collect<T>(
    what: string,
    work: (found: Map<string, T>) => Promise<void>,
  ): Promise<{ found: Map<string, T>; reason: string }> {
    const found = new Map<string, T>();
    const { reason } = await this.read(what, () => work(found));
    return { found, reason: reason ?? NOT_READ };
  }

  private async read<T>(
    what: string,
    work: () => Promise<T>,
  ): Promise<Read<T>> {
    if (this.config.get<string>('CARDANO_NETWORK') !== NETWORK)
      return { value: null, reason: OTHER_NETWORK };
    try {
      return { value: await this.wait(work()), reason: null };
    } catch (error) {
      this.missing(what, error);
      return { value: null, reason: NOT_READ };
    }
  }

  protected wait<T>(work: Promise<T>): Promise<T> {
    return within(APPROVAL_WAIT_MS, work);
  }

  /** A part of the answer that could not be read. Without an error, its reader has logged why. */
  protected missing(what: string, error?: unknown): void {
    if (error)
      this.logger.warn(`${what} unavailable (${gatewayFailureReason(error)})`);
  }
}
