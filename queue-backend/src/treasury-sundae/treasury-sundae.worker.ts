import { Processor, WorkerHost } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
import { TreasurySource } from '../treasury-tracking/treasury-source';
import { DifferenceAlerts } from './difference-alerts';
import { comparePayouts } from './payout-comparison';
import { SundaeClient } from './sundae.client';
import { SundaeStore } from './sundae.store';

/** The daily read of Sundae's treasury site (#874). It writes no chain table. */
@Processor(Queues.TREASURY_SUNDAE, { metrics: WORKER_METRICS })
export class TreasurySundaeWorker extends WorkerHost {
  constructor(
    private readonly config: ConfigService,
    private readonly source: TreasurySource,
    private readonly sundae: SundaeClient,
    private readonly store: SundaeStore,
    private readonly alerts: DifferenceAlerts,
  ) {
    super();
  }

  async process() {
    if (this.config.get<string>('SUNDAE_SYNC_ENABLED') === 'false')
      return { skipped: 'switched-off' };
    // Sundae's site covers Mainnet, and there is nothing to compare without our own reading.
    const network = this.source.open()?.network;
    if (network !== 'mainnet') return { skipped: 'not-configured' };
    const instances = await this.sundae.read();
    await this.store.save(network, instances);
    const chain = await this.store.chainPayouts(
      network,
      instances.map(({ instanceId }) => instanceId),
    );
    const comparison = comparePayouts(
      chain.payouts,
      instances.filter(({ instanceId }) =>
        chain.instanceIds.includes(instanceId),
      ),
      chain.until,
    );
    await this.store.saveDifferences(network, chain.instanceIds, comparison);
    if (!(await this.alerts.send(network)))
      throw new Error('The Sundae comparison alert could not be delivered');
    return {
      projects: instances.reduce(
        (sum, { projects }) => sum + projects.length,
        0,
      ),
      compared: chain.instanceIds.length,
      waiting: comparison.waiting.length,
      differences: comparison.differences.length,
    };
  }
}
