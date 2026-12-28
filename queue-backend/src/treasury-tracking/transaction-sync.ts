import { Injectable, Logger } from '@nestjs/common';
import { gatewayFailureReason } from '../action-surveys/shared/gateway-failure';
import { deriveLedgers } from './movements';
import {
  TransactionReader,
  type TransactionChanges,
} from './transaction-reader';
import { TreasuryLedgerStore } from './treasury-ledger.store';
import type {
  TrackedInstance,
  TreasuryTransaction,
} from './treasury-ledger.types';
import type { TreasurySourceTarget } from './treasury-source';

const NOTHING: TransactionChanges = { added: [], removed: [] };

export type TransactionResult =
  { skipped: 'stale-gateway' } | { read: number; removed: number };

/** Records every transaction of the tracked contracts and what it did (#868). */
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
    // A gateway behind our last read would look like a rollback.
    if (instances.some(({ readBlock }) => readBlock > tip))
      return { skipped: 'stale-gateway' };
    const transactions = await this.store.transactions(network);

    // One contract that cannot be read does not stop the others.
    const failures: unknown[] = [];
    const failed = (instanceId: string, error: unknown) => {
      failures.push(error);
      this.logger.warn(
        `Treasury contract ${instanceId} was not updated: ${gatewayFailureReason(error)}`,
      );
    };
    const changes = new Map<string, TransactionChanges>();
    for (const instance of instances) {
      const { instanceId } = instance;
      const stored = transactions.get(instanceId) ?? [];
      try {
        const read = await this.reader.changes(
          chain,
          network === 'mainnet' ? 1 : 0,
          instance,
          stored,
        );
        const next = apply(stored, read);
        assertComplete(instance, next);
        transactions.set(instanceId, next);
        changes.set(instanceId, read);
      } catch (error) {
        failed(instanceId, error);
      }
    }

    // Always from every stored transaction, so a new rule or a newly found contract corrects the past.
    const ledgers = deriveLedgers(instances, transactions);
    const total = { read: 0, removed: 0 };
    for (const instance of instances) {
      const { instanceId } = instance;
      const read = changes.get(instanceId);
      if (!read && !transactions.has(instanceId)) continue;
      try {
        await this.store.save(
          network,
          instance,
          read ?? NOTHING,
          read ? tip : null,
          ledgers.get(instanceId),
        );
        total.read += read?.added.length ?? 0;
        total.removed += read?.removed.length ?? 0;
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

/** Every output the contracts spent must come from a transaction we have. */
function assertComplete(
  { treasuryScriptHash, vendorScriptHash }: TrackedInstance,
  transactions: readonly TreasuryTransaction[],
): void {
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
        throw new Error(`The transaction that created ${ref} is missing`);
}
