import { Processor, WorkerHost } from '@nestjs/bullmq';
import { gatewayFailureReason } from '../action-surveys/shared/gateway-failure';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
import { BalanceAlerts } from './balance-alerts';
import { ContractDiscovery } from './contract-discovery';
import { TransactionSync } from './transaction-sync';
import { TreasurySource } from './treasury-source';

/** The 15-minute treasury contract job (#864). Its steps run in order and share one gateway. */
@Processor(Queues.TREASURY_TRACKING, { metrics: WORKER_METRICS })
export class TreasuryTrackingWorker extends WorkerHost {
  constructor(
    private readonly source: TreasurySource,
    private readonly discovery: ContractDiscovery,
    private readonly transactions: TransactionSync,
    private readonly alerts: BalanceAlerts,
  ) {
    super();
  }

  async process() {
    const target = this.source.open();
    if (!target) return { skipped: 'not-configured' };
    const failures: Error[] = [];
    // A failed step is reported, and the next one still runs on what is already saved.
    const step = async <T>(failure: string, run: () => Promise<T>) => {
      try {
        return await run();
      } catch (error) {
        failures.push(
          new Error(`${failure} (${gatewayFailureReason(error)})`, {
            cause: error,
          }),
        );
        return null;
      }
    };
    const contracts = await step(
      'Treasury contracts could not be looked up',
      () => this.discovery.run(target),
    );
    if (contracts && 'skipped' in contracts) return { contracts };
    const transactions = await step(
      'Treasury transactions could not be read',
      () => this.transactions.run(target),
    );
    await step('Treasury balance alerts could not be sent', () =>
      this.alerts.send(target.network),
    );
    if (failures.length > 1)
      throw new AggregateError(
        failures,
        failures.map(({ message }) => message).join('; '),
      );
    if (failures.length) throw failures[0];
    return { contracts, transactions };
  }
}
