import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { ProviderDeferred } from 'src/blockfrost/request-budget';
import { MemoryHttpCacheStore } from 'src/common/http/shared/http-cache';
import {
  type ActionAnchor,
  type ActionWithdrawal,
  type ChainCache,
  GatewayActions,
  type GatewayAction,
} from 'src/governance/gateway-actions';
import { gatewayFailureReason } from 'src/governance/gateway-failure';
import { GatewayGovernanceUnavailable } from 'src/blockfrost/gateway-governance';
import type { GovernanceService } from 'src/governance/governance.service';
import { actionFreshness } from 'src/governance-actions/governance-action-freshness';
import { cachedChainEpoch } from 'src/governance/profile-metrics';

const logger = new Logger('PublicApi');

/** The caller only learns that a source failed; the log says which one and why. */
export function unavailable(what: string, error?: unknown) {
  logger.warn(`${what} unavailable (${gatewayFailureReason(error)})`);
  return new ServiceUnavailableException(`${what} unavailable`);
}

/** A failed read is a 503 with a `Retry-After`, whatever the gateway answered. */
export async function orUnavailable<T>(
  what: string,
  read: Promise<T>,
): Promise<T> {
  try {
    return await read;
  } catch (error) {
    if (
      error instanceof ProviderDeferred ||
      error instanceof ServiceUnavailableException
    )
      throw error;
    throw unavailable(what, error);
  }
}

/**
 * The site shows an action without its title, amount or dates when one of them
 * cannot be read. `/v1` answers 503 then: other people store its answers, and a
 * null there must not mean that our read failed.
 */
@Injectable()
export class StrictGatewayActions extends GatewayActions {
  override async anchor(action: GatewayAction): Promise<ActionAnchor> {
    return orUnavailable(
      'Action document',
      this.anchorOrThrow(action).catch((error: unknown) => {
        // An answer, not a failure: the gateway has no document with this hash.
        if (
          error instanceof GatewayGovernanceUnavailable &&
          error.status === 404
        )
          return { state: null, document: null };
        throw error;
      }),
    );
  }

  override withdrawals(action: GatewayAction): Promise<ActionWithdrawal[]> {
    return orUnavailable('Withdrawals', super.withdrawals(action));
  }

  override description(
    action: Parameters<GatewayActions['description']>[0],
  ): Promise<unknown> {
    return orUnavailable('Action parameters', super.description(action));
  }

  override async epochBounds(epochs: number[]) {
    // Throws when the tip cannot be read; the dates below then come from the same tip.
    if (epochs.length) await this.point();
    return super.epochBounds(epochs);
  }
}

/** The one thing the action readers ask of `GovernanceService`. */
export const strictChainEpoch = (chain: BlockfrostService) => ({
  async getChainEpoch(): Promise<number> {
    let failure: unknown;
    const epoch = await cachedChainEpoch(chain, (error) => (failure = error));
    if (epoch === null) throw unavailable('Chain epoch', failure);
    return epoch;
  },
});

/** The newest block the gateway has, for an answer made of many reads. */
export async function gatewayFreshness(
  actions: GatewayActions,
  governance: Pick<GovernanceService, 'getChainEpoch'>,
) {
  const [{ updatedAt, epoch }, chainEpoch] = await Promise.all([
    actions.point(),
    governance.getChainEpoch(),
  ]);
  return actionFreshness({ updated_at: updatedAt, epoch }, chainEpoch);
}

const DAY_SECONDS = 24 * 60 * 60;

/** Parsed gateway answers in limited memory: these pods never use the shared Redis. */
export class MemoryChainCache implements ChainCache {
  private readonly store: MemoryHttpCacheStore;

  constructor(maxBytes: number) {
    this.store = new MemoryHttpCacheStore(Date.now, maxBytes);
  }

  async get<T>(key: string): Promise<T | null> {
    const entry = await this.store.get(key);
    return entry && (JSON.parse(entry.body) as T);
  }

  set(key: string, value: unknown, ttlSeconds = DAY_SECONDS): Promise<void> {
    return this.store.set(
      key,
      {
        status: 200,
        statusText: '',
        headers: {},
        body: JSON.stringify(value),
        binary: false,
      },
      ttlSeconds,
    );
  }
}
