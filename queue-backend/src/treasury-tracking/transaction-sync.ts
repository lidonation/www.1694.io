import { Injectable, Logger } from '@nestjs/common';
import { gatewayFailureReason } from '../action-surveys/shared/gateway-failure';
import { balanceProblem } from './balance-check';
import { deriveLedgers } from './movements';
import {
  TransactionReader,
  type InstanceReading,
  type TransactionChanges,
} from './transaction-reader';
import { TreasuryLedgerStore } from './treasury-ledger.store';
import type {
  TrackedInstance,
  TreasuryTransaction,
} from './treasury-ledger.types';
import type { TreasurySourceTarget } from './treasury-source';

export type TransactionResult =
  { skipped: 'stale-gateway' } | { read: number; removed: number };

/** Records every transaction of the tracked contracts, what it did (#868), and whether it adds up (#869). */
@Injectable()
export class TransactionSync {
  private readonly logger = new Logger(TransactionSync.name);

  constructor(
    private readonly reader: TransactionReader,
    private readonly store: TreasuryLedgerStore,
  ) {}

  async run({
    network,
    chain,
  }: TreasurySourceTarget): Promise<TransactionResult> {
    const tip = await this.reader.tip(chain);
    const instances = await this.store.instances(network);
    const transactions = await this.store.transactions(network);
    // A gateway behind what we have would look like a rollback. While a check
    // fails, what is stored is newer than the last read that balanced.
    if (
      instances.some(({ readBlock }) => readBlock > tip) ||
      [...transactions.values()].some((stored) =>
        stored.some(({ blockHeight }) => blockHeight > tip),
      )
    )
      return { skipped: 'stale-gateway' };

    // One contract that cannot be read does not stop the others.
    const failures: unknown[] = [];
    const failed = (instanceId: string, error: unknown) => {
      failures.push(error);
      this.logger.warn(
        `Treasury contract ${instanceId} was not updated: ${gatewayFailureReason(error)}`,
      );
    };
    const readings = new Map<string, InstanceReading>();
    for (const instance of instances) {
      const { instanceId } = instance;
      const stored = transactions.get(instanceId) ?? [];
      // Rows that were saved whole and now have a gap have lost a transaction.
      const lost = missingOutput(instance, stored) !== null;
      if (lost) transactions.delete(instanceId);
      try {
        const reading = await this.reader.readInstance(
          chain,
          network === 'mainnet' ? 1 : 0,
          instance,
          stored,
        );
        const next = apply(stored, reading);
        const missing = missingOutput(instance, next);
        if (missing) {
          const problem = `the transaction that created ${missing} is missing`;
          // In a new read it is the list that lags, which is not a failed check.
          if (!lost) throw new Error(problem);
          await this.store.markUnbalanced(network, instance, problem);
          continue;
        }
        transactions.set(instanceId, next);
        readings.set(instanceId, reading);
      } catch (error) {
        failed(instanceId, error);
      }
    }

    // Always from every stored transaction, so a new rule or a newly found contract corrects the past.
    const ledgers = deriveLedgers(instances, transactions);
    const total = { read: 0, removed: 0 };
    for (const instance of instances) {
      const { instanceId } = instance;
      const reading = readings.get(instanceId);
      if (!reading) continue;
      const ledger = ledgers.get(instanceId);
      try {
        await this.store.save(
          network,
          instance,
          reading,
          ledger,
          { ...reading, tip },
          balanceProblem(ledger, transactions.get(instanceId), reading.held),
        );
        total.read += reading.added.length;
        total.removed += reading.removed.length;
      } catch (error) {
        failed(instanceId, error);
      }
    }
    if (failures.length) throw failures[0];
    return total;
  }
}

function apply(
  stored: readonly TreasuryTransaction[],
  { added, removed }: TransactionChanges,
): TreasuryTransaction[] {
  const replaced = new Set([...removed, ...added.map(({ txHash }) => txHash)]);
  return [...stored.filter(({ txHash }) => !replaced.has(txHash)), ...added];
}

/** An output the contracts spent although no transaction we have created it. */
function missingOutput(
  { treasuryScriptHash, vendorScriptHash }: TrackedInstance,
  transactions: readonly TreasuryTransaction[],
): string | null {
  const created = new Set(
    transactions.flatMap(({ outputs }) => outputs.map(({ ref }) => ref)),
  );
  for (const { inputs } of transactions)
    for (const { script, ref } of inputs)
      if (
        script &&
        (script === treasuryScriptHash || script === vendorScriptHash) &&
        !created.has(ref)
      )
        return ref;
  return null;
}
