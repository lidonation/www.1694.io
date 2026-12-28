import {
  amountsOf,
  changeOf,
  followProjects,
  type InstanceFlow,
} from './project-history';
import {
  addTo,
  type Amounts,
  type InstanceLedger,
  type MovementRow,
  type TrackedInstance,
  type TreasuryTransaction,
} from './treasury-ledger.types';

const ADA = 'lovelace';
const UNREAD: Omit<InstanceFlow, 'change'> = {
  withdrawn: 0n,
  deposits: new Map(),
  projects: [],
};
const least = (...values: bigint[]) => values.reduce((a, b) => (b < a ? b : a));

/** Transactions in chain order. */
export const inChainOrder = (
  transactions: Iterable<TreasuryTransaction>,
): TreasuryTransaction[] =>
  [...transactions].sort(
    (a, b) => a.blockHeight - b.blockHeight || a.blockIndex - b.blockIndex,
  );

/**
 * Everything the stored transactions say, for every instance together, because a
 * move between two instances has a row in each (#864, "Movements").
 */
export function deriveLedgers(
  instances: readonly TrackedInstance[],
  stored: ReadonlyMap<string, readonly TreasuryTransaction[]>,
): Map<string, InstanceLedger> {
  const ledgers = new Map<string, InstanceLedger>();
  const flows = new Map<string, Map<string, InstanceFlow>>();
  const transactions = new Map<string, TreasuryTransaction>();
  // In ID order, so that the same transactions always give the same rows.
  const ordered = [...instances].sort((a, b) =>
    a.instanceId < b.instanceId ? -1 : 1,
  );
  for (const instance of ordered) {
    const own = inChainOrder(stored.get(instance.instanceId) ?? []);
    const { projects, milestones, flows: did } = followProjects(instance, own);
    ledgers.set(instance.instanceId, { projects, milestones, movements: [] });
    flows.set(instance.instanceId, did);
    for (const tx of own) transactions.set(tx.txHash, tx);
  }
  const contracts = new Set(
    ordered.flatMap((i) => [i.treasuryScriptHash, i.vendorScriptHash]),
  );

  for (const tx of transactions.values()) {
    const involved = ordered.flatMap((instance) => {
      const flow = flows.get(instance.instanceId).get(tx.txHash);
      if (flow) return [{ instance, flow }];
      // Not read for this instance yet, but money that went there is still a move.
      const change = changeOf(instance, tx);
      return change.size ? [{ instance, flow: { ...UNREAD, change } }] : [];
    });
    for (const [instanceId, rows] of explain(tx, involved, contracts))
      if (flows.get(instanceId).has(tx.txHash))
        ledgers.get(instanceId).movements.push(...rows);
  }
  return ledgers;
}

/** The rows of one transaction for each instance it touches. */
function explain(
  tx: TreasuryTransaction,
  involved: readonly { instance: TrackedInstance; flow: InstanceFlow }[],
  contracts: ReadonlySet<string | null>,
): Map<string, MovementRow[]> {
  const outside = new Outside(tx, contracts);
  let donation = BigInt(tx.donation);

  const books = involved.map(({ instance, flow }) => {
    const { instanceId, treasuryScriptHash } = instance;
    const rows: MovementRow[] = [];
    const book = (
      kind: MovementRow['kind'],
      asset: string | null,
      amount: bigint | null,
      counterparty: string | null = null,
      funding_output: string | null = null,
    ) => {
      if (amount === 0n) return;
      rows.push({
        tx_hash: tx.txHash,
        kind,
        asset,
        amount: amount?.toString() ?? null,
        counterparty,
        funding_output,
      });
    };
    // What the instance's change still has to be explained by.
    const rest: Amounts = new Map(flow.change);
    book('withdrawal', ADA, flow.withdrawn);
    for (const { kind, fundingOutput, amounts } of flow.projects) {
      if (!amounts) book(kind, null, null, null, fundingOutput);
      for (const [asset, amount] of amounts ?? [])
        if (kind === 'paid') {
          addTo(rest, asset, amount);
          for (const [address, part] of outside.received(asset, amount))
            book(kind, asset, part, address, fundingOutput);
        } else book(kind, asset, amount, null, fundingOutput);
    }
    for (const [asset, held] of flow.deposits) {
      const left = -(rest.get(asset) ?? 0n);
      if (left <= 0n) continue;
      const amount = least(left, held);
      addTo(rest, asset, amount);
      for (const [address, part] of outside.received(asset, amount))
        book('deposit_out', asset, part, address);
    }
    const lost = -(rest.get(ADA) ?? 0n);
    if (
      lost > 0n &&
      donation > 0n &&
      tx.inputs.some(({ script }) => script === treasuryScriptHash)
    ) {
      const amount = least(lost, donation);
      donation -= amount;
      addTo(rest, ADA, amount);
      book('returned', ADA, amount);
    }
    return { instanceId, rows, rest, book };
  });

  // Money from one tracked instance to another, in the same asset.
  for (const from of books)
    for (const to of books)
      for (const asset of from.rest.keys()) {
        const amount = least(-from.rest.get(asset), to.rest.get(asset) ?? 0n);
        if (amount <= 0n) continue;
        addTo(from.rest, asset, amount);
        addTo(to.rest, asset, -amount);
        from.book('moved_out', asset, amount, to.instanceId);
        to.book('moved_in', asset, amount, from.instanceId);
      }

  for (const { rest, book } of books)
    for (const [asset, amount] of rest)
      if (amount < 0n)
        for (const [address, part] of outside.received(asset, -amount))
          book('sent_out', asset, part, address);
      else if (amount > 0n)
        for (const [address, part] of outside.gave(asset, amount))
          book('other_in', asset, part, address);
  return new Map(books.map(({ instanceId, rows }) => [instanceId, rows]));
}

/** What each address outside the tracked contracts gained or lost, to name who was paid and who paid. */
class Outside {
  private readonly net = new Map<string, Amounts>();

  constructor(tx: TreasuryTransaction, contracts: ReadonlySet<string | null>) {
    for (const [side, sign] of [
      [tx.outputs, 1n],
      [tx.inputs, -1n],
    ] as const)
      for (const output of side) {
        if (output.script && contracts.has(output.script)) continue;
        for (const [asset, amount] of amountsOf(output)) {
          const addresses = this.net.get(asset) ?? new Map<string, bigint>();
          this.net.set(asset, addresses);
          addTo(addresses, output.address, sign * amount);
        }
      }
  }

  received(asset: string, amount: bigint) {
    return this.split(asset, amount, 1n);
  }

  gave(asset: string, amount: bigint) {
    return this.split(asset, amount, -1n);
  }

  /**
   * Shares an amount between the addresses that gained (or lost) the asset, most
   * first. What no address accounts for is the network fee, which came out of the
   * largest share. The address is null when no address outside changed that way.
   */
  private split(
    asset: string,
    amount: bigint,
    sign: bigint,
  ): [string | null, bigint][] {
    const net: Amounts = this.net.get(asset) ?? new Map();
    const parts: [string | null, bigint][] = [];
    let left = amount;
    const sides = [...net]
      .map(([address, change]) => [address, change * sign] as const)
      .filter(([, change]) => change > 0n)
      .sort(([a, x], [b, y]) => Number(y - x) || (a < b ? -1 : 1));
    for (const [address, available] of sides) {
      const part = least(left, available);
      if (!part) break;
      addTo(net, address, -sign * part);
      parts.push([address, part]);
      left -= part;
    }
    if (left)
      if (parts.length) parts[0][1] += left;
      else parts.push([null, left]);
    return parts;
  }
}
