import { Processor, WorkerHost } from '@nestjs/bullmq';
import { gatewayFailureReason } from '../action-surveys/shared/gateway-failure';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
import { ContractDiscovery } from './contract-discovery';
import { TreasurySource } from './treasury-source';

/** The 15-minute treasury contract job (#864). Its steps run in order and share one gateway. */
@Processor(Queues.TREASURY_TRACKING, { metrics: WORKER_METRICS })
export class TreasuryTrackingWorker extends WorkerHost {
  constructor(
    private readonly source: TreasurySource,
    private readonly discovery: ContractDiscovery,
  ) {
    super();
  }

  async process() {
    const target = this.source.open();
    if (!target) return { skipped: 'not-configured' };
    try {
      return { contracts: await this.discovery.run(target) };
    } catch (error) {
      throw new Error(
        `Treasury contracts could not be looked up (${gatewayFailureReason(error)})`,
        { cause: error },
      );
    }
  }
}
