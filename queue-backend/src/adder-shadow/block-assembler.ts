import type {
  BlockRef,
  ChainPoint,
  GovernanceTx,
  SourceEvent,
} from './adder-events';

/** A whole block (or rollback) that is safe to commit as one shadow transaction. */
export type ChainStep =
  | {
      kind: 'forward';
      block: BlockRef;
      governance: GovernanceTx[];
      position: string;
    }
  | { kind: 'backward'; point: ChainPoint; position: string };

/** The stream cannot prove a block is complete; the consumer must resync from its checkpoint. */
export class StreamIntegrityError extends Error {}

interface Pending {
  block: BlockRef;
  transactionCount: number;
  transactions: Map<number, string>;
  governance: Map<number, GovernanceTx>;
  position: string;
}

const describe = (block: BlockRef) =>
  `block ${block.number} (slot ${block.slot}, ${block.hash})`;

/**
 * Groups one Adder writer's events (in arrival order) into complete blocks. A block is complete
 * only when the next block or rollback arrives, so a crash never commits half a block.
 * With `requireTransactions`, every transaction index 0..n-1 must arrive and each governance
 * event must follow its transaction event, so any lost row inside a block is detected.
 */
export class BlockAssembler {
  private pending: Pending | null = null;

  constructor(private readonly requireTransactions = true) {}

  get pendingBlock(): BlockRef | null {
    return this.pending?.block ?? null;
  }

  push({ position, event }: SourceEvent): ChainStep[] {
    switch (event.kind) {
      case 'block': {
        const steps = this.finish();
        this.pending = {
          block: event.block,
          transactionCount: event.transactionCount,
          transactions: new Map(),
          governance: new Map(),
          position,
        };
        return steps;
      }
      case 'transaction': {
        const pending = this.current(event.block, 'transaction');
        this.checkIndex(pending, event.txIndex);
        if (pending.transactions.has(event.txIndex))
          throw new StreamIntegrityError(
            `transaction ${event.txIndex} repeated in ${describe(pending.block)}`,
          );
        pending.transactions.set(event.txIndex, event.txHash);
        pending.position = position;
        return [];
      }
      case 'governance': {
        const pending = this.current(event.block, 'governance');
        const { txIndex, txHash } = event.tx;
        this.checkIndex(pending, txIndex);
        if (pending.governance.has(txIndex))
          throw new StreamIntegrityError(
            `governance for transaction ${txIndex} repeated in ${describe(pending.block)}`,
          );
        if (
          this.requireTransactions &&
          pending.transactions.get(txIndex) !== txHash
        )
          throw new StreamIntegrityError(
            `governance for transaction ${txIndex} has no matching transaction event in ${describe(pending.block)}`,
          );
        pending.governance.set(txIndex, event.tx);
        pending.position = position;
        return [];
      }
      case 'rollback': {
        const pending = this.pending;
        const steps =
          pending && pending.block.slot > event.point.slot ? [] : this.finish();
        this.pending = null;
        return [...steps, { kind: 'backward', point: event.point, position }];
      }
    }
  }

  private current(block: BlockRef, kind: string): Pending {
    const pending = this.pending;
    if (!pending || pending.block.hash !== block.hash)
      throw new StreamIntegrityError(
        `${kind} event for ${describe(block)} arrived without its block event`,
      );
    return pending;
  }

  private checkIndex(pending: Pending, index: number) {
    if (index >= pending.transactionCount)
      throw new StreamIntegrityError(
        `transaction index ${index} exceeds ${pending.transactionCount} in ${describe(pending.block)}`,
      );
  }

  private finish(): ChainStep[] {
    const pending = this.pending;
    if (!pending) return [];
    this.pending = null;
    if (
      this.requireTransactions &&
      pending.transactions.size !== pending.transactionCount
    )
      throw new StreamIntegrityError(
        `${describe(pending.block)} has ${pending.transactions.size} of ${pending.transactionCount} transaction events`,
      );
    return [
      {
        kind: 'forward',
        block: pending.block,
        governance: [...pending.governance.values()].sort(
          (a, b) => a.txIndex - b.txIndex,
        ),
        position: pending.position,
      },
    ];
  }
}
