import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DefaultHandleResolver, handleKey } from './default-handle-resolver';
import { DrepHandleIndex } from './drep-handle-index';
import { HandleBackfill } from './handle-backfill';
import { HandleCache } from './handle-cache';
import { handleNetworkId, handleRuntime } from './handle-contract';

export const HANDLE_WARMUP_MAX = 200;

/**
 * Fills the handle cache for identifiers a page is about to show, so the first
 * reader sees handles too. Only against the self-hosted Handle API: the public
 * API's budget is kept for what readers actually look at (#786).
 */
@Injectable()
export class HandleWarmup {
  private readonly networkId?: number;
  /** Keys this pod is already warming, so concurrent feeds share one read. */
  private readonly inFlight = new Set<string>();

  constructor(
    @Inject(ConfigService) config: ConfigService,
    @Inject(HandleCache) private readonly cache: HandleCache,
    @Inject(HandleBackfill) private readonly backfill: HandleBackfill,
    @Inject(DefaultHandleResolver)
    private readonly resolver: DefaultHandleResolver,
    @Inject(DrepHandleIndex) private readonly index: DrepHandleIndex,
  ) {
    const { enabled, network, selfHosted } = handleRuntime(config);
    if (enabled && network && selfHosted)
      this.networkId = handleNetworkId(network);
  }

  /** Never waits and never throws; the reader's own lookup is the fallback. */
  warm(identifiers: Iterable<string>): void {
    if (this.networkId === undefined) return;
    const keys = new Set<string>();
    for (const input of identifiers) {
      if (keys.size >= HANDLE_WARMUP_MAX) break;
      if (typeof input !== 'string' || input.length > 128) continue;
      const key = handleKey(input, this.networkId);
      if (key && !this.inFlight.has(key)) keys.add(key);
    }
    for (const key of keys) {
      const load = () =>
        key.startsWith('drep1')
          ? this.index.lookup(key)
          : this.resolver.resolve(key);
      this.inFlight.add(key);
      this.cache
        .lookup(key, load)
        .then((answer) => {
          if (answer.kind === 'unavailable' && answer.reason === 'busy')
            this.backfill.schedule(key, load);
        })
        .catch(() => undefined)
        .finally(() => this.inFlight.delete(key));
    }
  }
}
