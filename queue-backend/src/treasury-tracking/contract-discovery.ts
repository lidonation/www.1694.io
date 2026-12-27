import { HttpException, Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import {
  actionRef,
  mapBounded,
} from '../action-surveys/shared/gateway-action-list';
import { rewardCredential } from '../governance-core/entity-wallet-links/wallet-link-chain';
import { readRegistryDatum } from './registry-datum';
import {
  TreasuryContractStore,
  type TreasuryInstance,
} from './treasury-contract.store';
import type { TreasuryChain, TreasurySourceTarget } from './treasury-source';

const PAGE = 100;
// Low, because the asset and script reads pass through to a rate-limited provider.
const CONCURRENCY = 4;
const NOTE_LABEL = '1694';
const REGISTRY_TOKEN = Buffer.from('REGISTRY').toString('hex');
const MAX_LABEL_LENGTH = 200;

const txHash = z.string().regex(/^[0-9a-f]{64}$/);
const instanceId = z.string().regex(/^[0-9a-f]{56}$/);
const withdrawalPage = z.object({
  freshness: z.string(),
  next_cursor: z.string().min(1).nullable(),
  data: z.array(
    z.object({
      tx_hash: txHash,
      cert_index: z.number().int().nonnegative(),
      stake_address: z.string().min(1),
    }),
  ),
});
const notePage = z.array(z.object({ json_metadata: z.unknown() }));
const note = z.object({ instance: instanceId, body: z.unknown() });
const publishBody = z.object({
  event: z.literal('publish'),
  // Metadata text over 64 bytes is split into a list.
  label: z.union([z.string(), z.array(z.string())]),
});
const holders = z.array(
  z.object({ address: z.string().min(1), quantity: z.string() }),
);
const registryOutputs = z.array(
  z.object({
    tx_hash: txHash,
    block: z.string().min(1),
    inline_datum: z.string().nullable(),
  }),
);
const script = z.object({ cbor: z.string().nullable() });
const transactionNotes = z.array(
  z.object({ label: z.string(), json_metadata: z.unknown() }),
);
const block = z.object({ height: z.number().int().nonnegative() });

/** Null when the chain has no such record; any other failure is not an answer. */
async function found<T>(read: Promise<T>): Promise<T | null> {
  try {
    return await read;
  } catch (error) {
    if (error instanceof HttpException && error.getStatus() === 404)
      return null;
    throw error;
  }
}

export type DiscoveryResult =
  { skipped: 'stale-gateway' } | { found: number; unknown: number };

/** Finds the treasury contracts from the scripts that received enacted withdrawals (#867). */
@Injectable()
export class ContractDiscovery {
  private readonly logger = new Logger(ContractDiscovery.name);

  constructor(private readonly store: TreasuryContractStore) {}

  async run({
    network,
    chain,
  }: TreasurySourceTarget): Promise<DiscoveryResult> {
    const receiving = await this.receivingScripts(chain, network);
    if (!receiving) return { skipped: 'stale-gateway' };
    for (const hash of await this.store.trackedScripts(network))
      receiving.delete(hash);

    let tracked = 0;
    const failures: unknown[] = [];
    // Saved one by one, so a failed read costs only its own contract until the next run.
    const attempt =
      (step: (item: string) => Promise<void>) => async (item: string) => {
        try {
          await step(item);
        } catch (error) {
          failures.push(error);
        }
      };

    // The scripts still to identify. One the chain has never seen has no code to check.
    const code = new Map<string, string>();
    const readCode = attempt(async (hash) => {
      const source = await found(chain.getScriptCbor(hash));
      const cbor = source && script.parse(source).cbor;
      if (cbor) code.set(hash, cbor);
    });
    await mapBounded([...receiving.keys()], readCode, CONCURRENCY);

    const consider = attempt(async (candidate) => {
      const instance = await this.identify(chain, candidate, code);
      if (!instance) return;
      const { treasuryScriptHash: hash } = instance;
      await this.store.track(network, instance, receiving.get(hash));
      receiving.delete(hash);
      code.delete(hash);
      tracked++;
    });
    if (code.size)
      for await (const candidates of this.candidates(chain, code)) {
        await mapBounded(candidates, consider, CONCURRENCY);
        if (!code.size) break;
      }
    // A contract is unknown only when every note was checked.
    if (receiving.size && failures.length) throw failures[0];

    const added = await this.store.recordUnknown(
      network,
      [...receiving].map(([scriptHash, ref]) => ({
        scriptHash,
        actionRef: ref,
      })),
    );
    for (const hash of added)
      this.logger.warn(
        `Unknown treasury contract ${hash}, paid by ${receiving.get(hash)}`,
      );
    return { found: tracked, unknown: receiving.size };
  }

  /** Each script paid by an enacted withdrawal and the first action that paid it; null when the gateway is behind. */
  private async receivingScripts(
    chain: TreasuryChain,
    network: TreasurySourceTarget['network'],
  ): Promise<Map<string, string> | null> {
    const scripts = new Map<string, string>();
    const seen = new Set<string>();
    let after: string | null = null;
    do {
      const page = withdrawalPage.parse(
        await chain.readGatewayGovernance('treasury/withdrawals', {
          limit: PAGE,
          order: 'asc',
          ...(after ? { after } : {}),
        }),
      );
      if (page.freshness !== 'current') return null;
      for (const row of page.data) {
        const credential = rewardCredential(
          row.stake_address,
          network === 'mainnet' ? 1 : 0,
        );
        if (!credential) throw new Error('Unreadable withdrawal address');
        if (credential.kind === 'script' && !scripts.has(credential.hash))
          scripts.set(credential.hash, actionRef(row));
      }
      after = page.next_cursor;
      if (after && seen.has(after)) throw new Error('Repeated list cursor');
      seen.add(after);
    } while (after);
    return scripts;
  }

  /**
   * Instance IDs named by a note and built into one of the scripts, a page at a
   * time, newest first. Anyone can post a note, so no other ID costs a read.
   */
  private async *candidates(
    chain: TreasuryChain,
    code: ReadonlyMap<string, string>,
  ): AsyncGenerator<string[]> {
    const seen = new Set<string>();
    for (let page = 1; ; page++) {
      const rows = notePage.parse(
        await chain.getTransactionsByMetadataLabel(NOTE_LABEL, page, PAGE),
      );
      const added: string[] = [];
      for (const { json_metadata } of rows) {
        const id = note.safeParse(json_metadata).data?.instance;
        if (!id || seen.has(id)) continue;
        if (![...code.values()].some((cbor) => cbor.includes(id))) continue;
        seen.add(id);
        added.push(id);
      }
      yield added;
      if (rows.length < PAGE) return;
    }
  }

  /**
   * The instance behind an ID, when its treasury contract is one of those in `code`.
   * Anyone can mint a REGISTRY token that names a funded contract, so the
   * contract's own script must name this registry too. A script hash fixes its
   * script, and the registry's policy is built into it.
   */
  private async identify(
    chain: TreasuryChain,
    id: string,
    code: ReadonlyMap<string, string>,
  ): Promise<TreasuryInstance | null> {
    const token = id + REGISTRY_TOKEN;
    const held = holders.parse(
      (await found(chain.getAssetAddresses(token))) ?? [],
    );
    if (held.length !== 1 || held[0].quantity !== '1') return null;
    const [output] = registryOutputs.parse(
      (await found(chain.getAddressAssetUtxos(held[0].address, token))) ?? [],
    );
    const scripts = output?.inline_datum
      ? readRegistryDatum(output.inline_datum)
      : null;
    if (!scripts || !code.get(scripts.treasuryScriptHash)?.includes(id))
      return null;

    return {
      ...scripts,
      instanceId: id,
      label: await this.publishedLabel(chain, id, output.tx_hash),
      registryTx: output.tx_hash,
      registryBlock: block.parse(await chain.getBlock(output.block)).height,
    };
  }

  /** Only the registry's own transaction can name the contract: any other note could be anyone's. */
  private async publishedLabel(
    chain: TreasuryChain,
    id: string,
    registryTx: string,
  ): Promise<string | null> {
    const notes = transactionNotes.parse(
      (await found(chain.getTransactionMetadata(registryTx))) ?? [],
    );
    for (const { label, json_metadata } of notes) {
      const parsed = label === NOTE_LABEL && note.safeParse(json_metadata).data;
      if (!parsed || parsed.instance !== id) continue;
      const body = publishBody.safeParse(parsed.body).data;
      const text = [body?.label ?? '']
        .flat()
        .join('')
        .replace(/\p{Cc}+/gu, ' ')
        .trim();
      if (text) return [...text].slice(0, MAX_LABEL_LENGTH).join('');
    }
    return null;
  }
}
