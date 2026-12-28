import { Injectable } from '@nestjs/common';
import {
  Address,
  Credential,
  RewardAddress,
  ScriptHash,
} from '@emurgo/cardano-serialization-lib-nodejs';
import { z } from 'zod';
import { mapBounded } from '../action-surveys/shared/gateway-action-list';
import { rewardCredential } from '../governance-core/entity-wallet-links/wallet-link-chain';
import { found } from './gateway-read';
import { NOTE_LABEL, transactionNotes } from './transaction-note';
import {
  addTo,
  type Amounts,
  type ContractAction,
  type Holdings,
  type StoredOutput,
  type TrackedInstance,
  type TreasuryTransaction,
} from './treasury-ledger.types';
import type { TreasuryChain } from './treasury-source';

const PAGE = 100;
// Low, because these reads pass through to a rate-limited provider.
const CONCURRENCY = 4;
/** Cardano's security parameter: a node never rolls back further than this. */
export const ROLLBACK_BLOCKS = 2160;
/** How often to start again when a transaction arrives during a read. */
const TRIES = 3;

// In the order of the contract's redeemer constructors.
const TREASURY_ACTIONS: ContractAction[] = [
  'reorganize',
  'sweep_treasury',
  'fund',
  'disburse',
];
const VENDOR_ACTIONS: ContractAction[] = [
  'withdraw',
  'adjudicate',
  'modify',
  'sweep_vendor',
  'malformed',
];

const hash = z.string().regex(/^[0-9a-f]{64}$/);
const natural = z.number().int().nonnegative();
const quantity = z.string().regex(/^\d+$/);
const amount = z.array(z.object({ unit: z.string().min(1), quantity }));
const listPage = z.array(
  z.object({
    tx_hash: hash,
    tx_index: natural,
    block_height: natural,
    block_time: natural,
  }),
);
const transaction = z.object({
  hash,
  block: hash,
  block_height: natural,
  block_time: natural,
  slot: natural,
  index: natural,
  invalid_before: quantity.nullable(),
  withdrawal_count: natural,
  redeemer_count: natural,
  valid_contract: z.boolean(),
  treasury_donation: quantity,
});
const output = z.object({
  address: z.string().min(1),
  amount,
  output_index: natural,
  collateral: z.boolean().nullish(),
});
const utxos = z.object({
  inputs: z.array(
    output.extend({ tx_hash: hash, reference: z.boolean().nullish() }),
  ),
  outputs: z.array(output.extend({ inline_datum: z.string().nullish() })),
});
const redeemers = z.array(
  z.object({
    purpose: z.string(),
    script_hash: z.string(),
    redeemer_data_hash: hash,
  }),
);
const redeemerData = z.object({
  json_value: z.object({ constructor: natural }),
});
const withdrawals = z.array(
  z.object({ address: z.string(), amount: quantity }),
);

const unspentPage = z.array(z.object({ amount }));
const account = z.object({ withdrawable_amount: quantity });

type Listed = z.infer<typeof listPage>[number];

/** What a read found, to be saved together or not at all. */
export interface TransactionChanges {
  /** New transactions, and those that moved to another block. */
  added: TreasuryTransaction[];
  /** Hashes a rollback undid. */
  removed: string[];
}

export interface InstanceReading extends TransactionChanges, Holdings {}

/** The payment credential of an address, when it is a script. */
function paymentScript(address: string): string | null {
  // Byron addresses are not bech32 and hold no script of ours.
  if (!address.startsWith('addr')) return null;
  return (
    Address.from_bech32(address).payment_cred()?.to_scripthash()?.to_hex() ??
    null
  );
}

/** Both contracts of an instance by payment credential, because they accept money at any stake part. */
const credentials = ({
  treasuryScriptHash,
  vendorScriptHash,
}: TrackedInstance): string[] =>
  [treasuryScriptHash, vendorScriptHash].flatMap((script) =>
    script ? [ScriptHash.from_hex(script).to_bech32('script')] : [],
  );

const placesOf = (listed: ReadonlyMap<string, Listed>) =>
  [...listed.values()]
    .map((row) => `${row.tx_hash} ${row.block_height} ${row.tx_index}`)
    .sort()
    .join();

const sameBlock = (stored: TreasuryTransaction, row: Listed) =>
  stored.blockHeight === row.block_height &&
  stored.blockIndex === row.tx_index &&
  stored.blockTime.getTime() === row.block_time * 1000;

/** Reads the transactions of one instance's contracts from the gateway (#864, "Reading and rollbacks"). */
@Injectable()
export class TransactionReader {
  /**
   * Transactions read but not saved yet, by instance. A contract is saved whole or
   * not at all, so without this a first read that fails would start from nothing.
   */
  private readonly unsaved = new Map<
    string,
    Map<string, TreasuryTransaction>
  >();

  /** The newest block. */
  async tip(chain: TreasuryChain): Promise<number> {
    return z.object({ height: natural }).parse(await chain.getLatestBlock())
      .height;
  }

  /**
   * What changed since the stored transactions were read, and what the instance has
   * after them. Throws when any part of it cannot be read.
   */
  async readInstance(
    chain: TreasuryChain,
    networkId: number,
    instance: TrackedInstance,
    stored: readonly TreasuryTransaction[],
  ): Promise<InstanceReading> {
    // The first read lists everything. So does one after a failed check, which may
    // be missing a transaction from any time.
    const from =
      instance.readBlock === null || instance.unbalanced
        ? 0
        : Math.max(0, instance.readBlock - ROLLBACK_BLOCKS);
    let listed = await this.list(chain, instance, from);
    for (let attempt = 1; attempt <= TRIES; attempt++) {
      const changes = await this.changes(
        chain,
        networkId,
        instance,
        stored,
        listed,
        from,
      );
      const held = await this.held(chain, instance);
      const uncollected = await this.uncollected(chain, networkId, instance);
      // The amounts belong to these transactions only if none arrived meanwhile.
      const after = await this.list(chain, instance, from);
      if (placesOf(after) === placesOf(listed))
        return { ...changes, held, uncollected };
      listed = after;
    }
    throw new Error('Transactions kept arriving while the contract was read');
  }

  private async changes(
    chain: TreasuryChain,
    networkId: number,
    instance: TrackedInstance,
    stored: readonly TreasuryTransaction[],
    listed: ReadonlyMap<string, Listed>,
    from: number,
  ): Promise<TransactionChanges> {
    const known = new Map(stored.map((tx) => [tx.txHash, tx]));

    const missing = stored.filter(
      ({ blockHeight, txHash }) => blockHeight >= from && !listed.has(txHash),
    );
    // A list that lags the chain is not a rollback: only the chain itself can say so.
    await mapBounded(
      missing,
      async ({ txHash }) => {
        if (await found(chain.getTransaction(txHash)))
          throw new Error(`The transaction list leaves out ${txHash}`);
      },
      CONCURRENCY,
    );

    const wanted = [...listed.values()].filter((row) => {
      const tx = known.get(row.tx_hash);
      return !tx || !sameBlock(tx, row);
    });
    const before = this.unsaved.get(instance.instanceId);
    const kept = new Map<string, TreasuryTransaction>();
    this.unsaved.set(instance.instanceId, kept);
    for (const row of wanted) {
      const earlier = before?.get(row.tx_hash);
      if (earlier && sameBlock(earlier, row)) kept.set(row.tx_hash, earlier);
    }
    const actions = new Map<string, Promise<number>>();
    const added = await mapBounded(
      wanted,
      async ({ tx_hash }) => {
        const tx =
          kept.get(tx_hash) ??
          (await this.read(chain, networkId, instance, tx_hash, actions));
        kept.set(tx_hash, tx);
        return tx;
      },
      CONCURRENCY,
    );
    return { added, removed: missing.map(({ txHash }) => txHash) };
  }

  /** The transactions at both contracts, by hash. */
  private async list(
    chain: TreasuryChain,
    instance: TrackedInstance,
    from: number,
  ): Promise<Map<string, Listed>> {
    const listed = new Map<string, Listed>();
    for (const credential of credentials(instance))
      for (let page = 1; ; page++) {
        const rows = listPage.parse(
          (await found(
            chain.getAddressTransactions(credential, from, page, PAGE),
          )) ?? [],
        );
        for (const row of rows) listed.set(row.tx_hash, row);
        if (rows.length < PAGE) break;
      }
    return listed;
  }

  /** The unspent outputs at both contracts, added up. */
  private async held(
    chain: TreasuryChain,
    instance: TrackedInstance,
  ): Promise<Amounts> {
    const held: Amounts = new Map();
    for (const credential of credentials(instance))
      for (let page = 1; ; page++) {
        // A contract that holds nothing is not found.
        const rows = unspentPage.parse(
          (await found(chain.getAddressUtxoPage(credential, page, PAGE))) ?? [],
        );
        for (const { amount: amounts } of rows)
          for (const { unit, quantity: value } of amounts)
            addTo(held, unit, BigInt(value));
        if (rows.length < PAGE) break;
      }
    return held;
  }

  private async uncollected(
    chain: TreasuryChain,
    networkId: number,
    { treasuryScriptHash }: TrackedInstance,
  ): Promise<bigint> {
    const address = RewardAddress.new(
      networkId,
      Credential.from_scripthash(ScriptHash.from_hex(treasuryScriptHash)),
    )
      .to_address()
      .to_bech32();
    const body: unknown = await found(chain.getStakeAddressInfo(address));
    return body ? BigInt(account.parse(body).withdrawable_amount) : 0n;
  }

  private async read(
    chain: TreasuryChain,
    networkId: number,
    instance: TrackedInstance,
    txHash: string,
    actions: Map<string, Promise<number>>,
  ): Promise<TreasuryTransaction> {
    const [tx, moved, metadata] = await Promise.all([
      chain.getTransaction(txHash).then((body) => transaction.parse(body)),
      chain.getTransactionUtxos(txHash).then((body) => utxos.parse(body)),
      found(chain.getTransactionMetadata(txHash)),
    ]);
    const valid = tx.valid_contract;
    const [did, withdrawn] = await Promise.all([
      valid && tx.redeemer_count
        ? this.actions(chain, instance, txHash, actions)
        : [],
      valid && tx.withdrawal_count
        ? this.withdrawn(chain, networkId, instance, txHash)
        : 0n,
    ]);
    // When its scripts failed, a transaction takes its collateral and nothing else.
    const moves = (item: z.infer<typeof output>) =>
      Boolean(item.collateral) !== valid;
    const store = (
      item: z.infer<typeof output>,
      ref: string,
    ): StoredOutput => ({
      ref: `${ref}#${item.output_index}`,
      address: item.address,
      script: paymentScript(item.address),
      amounts: Object.fromEntries(
        item.amount.map(({ unit, quantity: held }) => [unit, held]),
      ),
    });
    return {
      txHash,
      blockHash: tx.block,
      blockHeight: tx.block_height,
      blockIndex: tx.index,
      blockTime: new Date(tx.block_time * 1000),
      // A slot has been one second since the Shelley era, long before these contracts.
      validFrom:
        tx.invalid_before === null
          ? null
          : new Date(
              (tx.block_time - (tx.slot - Number(tx.invalid_before))) * 1000,
            ),
      actions: did,
      inputs: moved.inputs
        .filter((input) => !input.reference && moves(input))
        .map((input) => store(input, input.tx_hash)),
      outputs: moved.outputs.filter(moves).map((created) => {
        const kept = store(created, txHash);
        const isVendor =
          kept.script !== null && kept.script === instance.vendorScriptHash;
        return isVendor && created.inline_datum
          ? { ...kept, datum: created.inline_datum }
          : kept;
      }),
      withdrawn: withdrawn.toString(),
      donation: valid ? tx.treasury_donation : '0',
      note:
        transactionNotes
          .parse(metadata ?? [])
          .find(({ label }) => label === NOTE_LABEL)?.json_metadata ?? null,
    };
  }

  /** What the redeemers told the instance's own contracts to do. */
  private async actions(
    chain: TreasuryChain,
    instance: TrackedInstance,
    txHash: string,
    cache: Map<string, Promise<number>>,
  ): Promise<ContractAction[]> {
    const own = new Map([
      [instance.treasuryScriptHash, TREASURY_ACTIONS],
      [instance.vendorScriptHash, VENDOR_ACTIONS],
    ]);
    const did = new Set<ContractAction>();
    const rows = redeemers.parse(await chain.getTransactionRedeemers(txHash));
    for (const { purpose, script_hash, redeemer_data_hash } of rows) {
      const names = own.get(script_hash);
      if (purpose !== 'spend' || !names) continue;
      const known =
        cache.get(redeemer_data_hash) ??
        chain
          .getScriptDatum(redeemer_data_hash)
          .then((body) => redeemerData.parse(body).json_value.constructor);
      cache.set(redeemer_data_hash, known);
      const action = names[await known];
      if (!action) throw new Error(`Unknown contract action in ${txHash}`);
      did.add(action);
    }
    return [...did].sort();
  }

  private async withdrawn(
    chain: TreasuryChain,
    networkId: number,
    instance: TrackedInstance,
    txHash: string,
  ): Promise<bigint> {
    const rows = withdrawals.parse(
      await chain.getTransactionWithdrawals(txHash),
    );
    return rows
      .filter(({ address }) => {
        const owner = rewardCredential(address, networkId);
        return (
          owner?.kind === 'script' && owner.hash === instance.treasuryScriptHash
        );
      })
      .reduce((total, row) => total + BigInt(row.amount), 0n);
  }
}
