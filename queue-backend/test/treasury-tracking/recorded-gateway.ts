import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { Address, ScriptHash } from '@emurgo/cardano-serialization-lib-nodejs';
import { of, throwError } from 'rxjs';
import { RequestBudget } from '../../src/blockfrost/request-budget';
import { TreasurySource } from '../../src/treasury-tracking/treasury-source';

export interface RecordedOutput {
  address: string;
  amount: { unit: string; quantity: string }[];
  output_index: number;
  collateral: boolean;
  tx_hash?: string;
  reference?: boolean;
  inline_datum?: string | null;
}

export interface RecordedTransaction {
  tx: {
    hash: string;
    block: string;
    block_height: number;
    block_time: number;
    slot: number;
    index: number;
    invalid_before: string | null;
    withdrawal_count: number;
    redeemer_count: number;
    valid_contract: boolean;
    treasury_donation: string;
  };
  inputs: RecordedOutput[];
  outputs: RecordedOutput[];
  redeemers: {
    purpose: string;
    script_hash: string;
    redeemer_data_hash: string;
  }[];
  withdrawals: { address: string; amount: string }[];
  note: unknown;
}

export interface Recording {
  instances: {
    instanceId: string;
    treasuryScriptHash: string;
    vendorScriptHash: string | null;
  }[];
  redeemers: Record<string, { json_value: { constructor: number } }>;
  /** What Sundae says Intersect 2 paid, by transaction and asset, on 27 December 2026. */
  sundaeIntersect2Payouts: Record<string, Record<string, string | number>>;
  transactions: Record<string, RecordedTransaction>;
}

const bytes = gunzipSync(
  readFileSync(join(__dirname, 'mainnet-transactions-2026-12-27.json.gz')),
).toString();

/**
 * All 1,371 transactions of the 15 funded contracts up to block 14,366,359, in the
 * gateway's own shapes. Fields the reader does not use, and long texts in notes, are left out.
 */
export const recording = (): Recording => JSON.parse(bytes) as Recording;

/** A gateway that answers from recorded transactions, which a test may change. */
export class RecordedGateway {
  private readonly scripts = new Map<string, string | null>();
  tip = 14_366_359;
  readonly calls: string[] = [];
  /** Paths that fail with a 429. */
  readonly failing = new Set<string>();
  /** Transactions the list leaves out although the chain has them. */
  readonly unlisted = new Set<string>();

  constructor(readonly data: Recording) {}

  source() {
    const settings: Record<string, string> = {
      CARDANO_DAILY_LIMIT: '1000',
      CARDANO_BATCH_DAILY_LIMIT: '1000',
      TREASURY_TRACKING_NETWORK: 'mainnet',
      TREASURY_TRACKING_API_URL: 'http://mainnet.test/api/v0',
      TREASURY_TRACKING_API_PROJECT_ID: 'mainnet-key',
    };
    const config = { get: (name: string) => settings[name] } as ConfigService;
    const http = { get: (href: string) => this.get(href) };
    return new TreasurySource(
      config,
      http as unknown as HttpService,
      new RequestBudget(config),
    ).open();
  }

  private get(href: string) {
    const { pathname, search, searchParams } = new URL(href);
    const path = pathname.replace('/api/v0', '');
    this.calls.push(path + search);
    const failed = [...this.failing].some((part) =>
      (path + search).includes(part),
    );
    const body = failed ? undefined : this.answer(path, searchParams);
    return body === undefined
      ? throwError(() => ({ response: { status: failed ? 429 : 404 } }))
      : of({ data: body });
  }

  private answer(path: string, query: URLSearchParams): unknown {
    if (path === '/blocks/latest') return { height: this.tip };
    const [resource, id, part] = path.slice(1).split('/');
    if (resource === 'scripts') return this.data.redeemers[part];
    if (resource === 'addresses') return this.list(id, query);
    const recorded = this.data.transactions[id];
    if (!recorded) return undefined;
    if (!part) return recorded.tx;
    if (part === 'utxos')
      return { inputs: recorded.inputs, outputs: recorded.outputs };
    if (part === 'metadata')
      return recorded.note === null
        ? []
        : [{ label: '1694', json_metadata: recorded.note }];
    return recorded[part as 'redeemers' | 'withdrawals'];
  }

  private list(credential: string, query: URLSearchParams) {
    const script = ScriptHash.from_bech32(credential).to_hex();
    const from = Number(query.get('from'));
    const size = Number(query.get('count'));
    const start = (Number(query.get('page')) - 1) * size;
    return Object.values(this.data.transactions)
      .filter(
        ({ tx, inputs, outputs }) =>
          tx.block_height >= from &&
          !this.unlisted.has(tx.hash) &&
          [...inputs, ...outputs].some(
            (output) =>
              !output.reference && this.paysTo(output.address, script),
          ),
      )
      .sort(
        (a, b) =>
          a.tx.block_height - b.tx.block_height || a.tx.index - b.tx.index,
      )
      .slice(start, start + size)
      .map(({ tx }) => ({
        tx_hash: tx.hash,
        tx_index: tx.index,
        block_height: tx.block_height,
        block_time: tx.block_time,
      }));
  }

  paysTo(address: string, script: string | null) {
    if (!this.scripts.has(address))
      this.scripts.set(
        address,
        Address.from_bech32(address).payment_cred().to_scripthash()?.to_hex() ??
          null,
      );
    return script !== null && this.scripts.get(address) === script;
  }
}
