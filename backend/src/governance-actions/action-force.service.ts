import { Inject, Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { ConstitutionService } from 'src/constitution/constitution.service';
import { canonicalActionId } from 'src/governance/action-id';
import { committeeInForce } from 'src/governance/committee-gateway';
import {
  actionRef,
  CHAIN_CACHE,
  GatewayActions,
  mapBounded,
  type ChainCache,
  type GatewayAction,
} from 'src/governance/gateway-actions';
import { gatewayFailureReason } from 'src/governance/gateway-failure';
import {
  chainForce,
  chainOf,
  committeeChange,
  parameterChange,
  wholeChange,
  type ActionChange,
  type ChainForce,
} from './action-force';
import { anchorText } from './action-text';
import type {
  ActionForce,
  ActionForceState,
} from './governance-action-record.types';

const proposalParameters = z.object({
  parameters: z.record(z.string(), z.unknown()),
});
const costModels = z.record(z.string(), z.unknown());
/** The page shows the action without this answer rather than wait longer. */
export const FORCE_DEADLINE_MS = 5_000;
/** A title is only a label: past this, or unread, the link shows the action's ID. */
export const TITLE_DEADLINE_MS = 2_000;

async function within<T>(ms: number, read: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timed out')), ms);
  });
  try {
    return await Promise.race([read, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** The parameters a change sets. Cost models count one by one, by Plutus version. */
export function changedParameters(answer: unknown): string[] {
  const { parameters } = proposalParameters.parse(answer);
  const changed = Object.entries(parameters).flatMap(([name, value]) => {
    // The epoch is a column of the answer, not a protocol parameter.
    if (value === null || name === 'epoch') return [];
    if (name !== 'cost_models') return [name];
    return Object.entries(costModels.parse(value))
      .filter(([, model]) => model !== null)
      .map(([version]) => `${name}.${version}`);
  });
  // Thrown before the caller keeps the answer, so the next read asks again.
  if (!changed.length) throw new Error('Parameter change sets nothing');
  return changed;
}

/** Whether an enacted action still applies, read from the gateway at request time. */
@Injectable()
export class ActionForceService {
  private readonly logger = new Logger(ActionForceService.name);

  constructor(
    private readonly gateway: GatewayActions,
    private readonly chain: BlockfrostService,
    @Inject(CHAIN_CACHE) private readonly cache: ChainCache,
    private readonly constitutions: ConstitutionService,
  ) {}

  /** Null for an action that is not enacted, a kind that ends, or an unknown answer. */
  async read(ref: string): Promise<ActionForce | null> {
    try {
      return await within(FORCE_DEADLINE_MS, this.answer(ref));
    } catch (error) {
      this.logger.warn(
        `Action force unavailable (${gatewayFailureReason(error)})`,
      );
      return null;
    }
  }

  private async answer(ref: string): Promise<ActionForce | null> {
    // One list for the whole chain, so both committee kinds are read at one point.
    const { actions, epoch } = await this.gateway.listActions();
    const subject = actions.find((action) => actionRef(action) === ref);
    const kinds = subject && chainOf(subject.governance_type);
    if (!kinds || subject.enacted_epoch === null) return null;
    const enacted = await mapBounded(
      actions.filter(
        (action) =>
          action.enacted_epoch !== null &&
          kinds.includes(action.governance_type),
      ),
      async (action) => ({
        action,
        change: await this.change(action).catch((error: unknown) => {
          this.logger.warn(
            `Enacted action body unavailable (${gatewayFailureReason(error)})`,
          );
          return null;
        }),
      }),
    );
    const force = chainForce(subject, enacted);
    if (!force) return null;
    const state = await this.state(subject, force, epoch);
    if (!state) return null;
    const [replacedBy, replaces] = await Promise.all([
      mapBounded(state === 'in_force' ? [] : force.replacedBy, (action) =>
        this.link(action),
      ),
      mapBounded(force.replaces, async ({ action, effect }) => ({
        ...(await this.link(action)),
        effect,
      })),
    ]);
    return { state, replacedBy, replaces };
  }

  private async link(action: GatewayAction) {
    const title = await within(TITLE_DEADLINE_MS, this.gateway.anchor(action))
      .then((anchor) => anchorText(anchor, 'title'))
      .catch(() => null);
    return { id: canonicalActionId(actionRef(action)), title };
  }

  private async state(
    subject: GatewayAction,
    force: ChainForce,
    epoch: number,
  ): Promise<ActionForceState | null> {
    // The Constitution page asks the ledger, so both pages give its answer.
    if (subject.governance_type === 'new_constitution') {
      const id = canonicalActionId(actionRef(subject));
      const { versions } = await this.constitutions.read();
      const status = versions.find(({ actionId }) => actionId === id)?.status;
      if (status === 'in_force') return status;
      return status === 'replaced' ? 'not_in_force' : null;
    }
    if (
      subject.governance_type !== 'new_committee' ||
      force.state !== 'partially_in_force'
    )
      return force.state;
    // A seat also ends when its member resigns or its term is over.
    const committee = await committeeInForce(this.chain, epoch);
    if (!committee) return null;
    return committee.members.some(
      ({ cold_id, status }) =>
        force.remaining.has(cold_id) &&
        status !== 'resigned' &&
        status !== 'expired',
    )
      ? 'partially_in_force'
      : 'not_in_force';
  }

  private async change(action: GatewayAction): Promise<ActionChange> {
    if (action.governance_type === 'new_committee')
      return committeeChange(action, await this.gateway.description(action));
    if (action.governance_type === 'parameter_change')
      return parameterChange(action, await this.parameters(action));
    return wholeChange(action);
  }

  /** What an action changes never changes itself, so it is kept once read. */
  private async parameters(action: GatewayAction): Promise<string[]> {
    const key = `changed-parameters:${actionRef(action)}`;
    const kept = await this.cache.get<string[]>(key).catch(() => null);
    if (kept) return kept;
    const changed = changedParameters(
      await this.chain.getProposalParameters(action.tx_hash, action.cert_index),
    );
    await this.cache.set(key, changed).catch(() => undefined);
    return changed;
  }
}
