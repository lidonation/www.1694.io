import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject } from '@nestjs/common';
import { gatewayFailureReason } from '../action-surveys/shared/gateway-failure';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import {
  CHAIN_CACHE,
  mapBounded,
  type ChainCache,
} from '../governance-core/governance/gateway-actions';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
import { failureReasons } from './failure-reasons';
import { readChainEpoch } from './shared/treasury/chain-epoch';
import {
  ACTIONS_ON_RECORD_FROM,
  DEFAULT_PERIOD_EPOCHS,
  fetchTreasuryPot,
  treasuryPotKey,
  treasuryPotTtl,
} from './shared/treasury/treasury-pots';

/** Fills the cache behind the treasury pages; the API reads what is missing itself. */
@Processor(Queues.TREASURY_CACHE, { metrics: WORKER_METRICS })
export class TreasuryCache extends WorkerHost {
  constructor(
    private readonly chain: BlockfrostService,
    @Inject(CHAIN_CACHE) private readonly cache: ChainCache,
  ) {
    super();
  }

  async process() {
    const tip = await readChainEpoch(this.chain);
    if (tip === null) throw new Error('The gateway tip has no epoch');
    const from = Math.max(
      ACTIONS_ON_RECORD_FROM,
      tip - DEFAULT_PERIOD_EPOCHS + 1,
    );
    const epochs = Array.from(
      { length: Math.max(0, tip - from + 1) },
      (_, n) => from + n,
    );
    const failures: unknown[] = [];
    const read = await mapBounded(epochs, (epoch) =>
      this.fill(epoch).catch((error: unknown) => {
        failures.push(error);
        return false;
      }),
    );
    const filled = read.filter(Boolean).length;
    if (failures.length)
      throw new Error(
        `${failures.length} of ${epochs.length} treasury epochs could not be cached (${failureReasons(failures, gatewayFailureReason)}). ${filled} were read.`,
      );
    return { epochs: epochs.length, read: filled };
  }

  /** Whether the epoch had to be read from the gateway. */
  private async fill(epoch: number): Promise<boolean> {
    const key = treasuryPotKey(epoch);
    if (await this.cache.get(key)) return false;
    const pot = await fetchTreasuryPot(this.chain, epoch);
    await this.cache.set(key, pot, treasuryPotTtl(pot));
    return true;
  }
}
