import { Inject, Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { CHAIN_CACHE, type ChainCache } from '../governance/gateway-actions';
import { gatewayFailureReason } from '../governance/gateway-failure';
import type { TreasuryAnalytics, TreasuryDonation } from './analytics.types';

const ROUTE = 'treasury/donations';
const SOURCE = 'Cardano gateway / treasury donations';
const KEY = 'analytics:treasury-donations:v2';
const TTL = 60;
const LIMIT = 50;
const MAX_PAGES = 4;
const pageSchema = z
  .array(
    z.object({
      tx_hash: z.string().regex(/^[0-9a-f]{64}$/),
      epoch: z.number().int().nonnegative(),
      at: z.iso.datetime(),
      amount: z.string().regex(/^[1-9]\d{0,19}$/),
    }),
  )
  .max(LIMIT);
type Snapshot = {
  rows: TreasuryDonation[];
  epoch: number;
  readAt: string;
  capped: boolean;
};

@Injectable()
export class GatewayTreasuryDonations {
  private readonly logger = new Logger(GatewayTreasuryDonations.name);
  private pending?: Promise<Snapshot | null>;

  constructor(
    @Inject(BlockfrostService) private readonly chain: BlockfrostService,
    @Inject(CHAIN_CACHE) private readonly cache: ChainCache,
  ) {}

  async read(
    from: number,
    to: number,
  ): Promise<TreasuryAnalytics['donations']> {
    const snapshot = await this.recent();
    const source = {
      name: SOURCE,
      latestEpoch: snapshot?.epoch ?? null,
      readAt: snapshot?.readAt ?? null,
      readAtKind: snapshot ? ('record_update' as const) : null,
    };
    const rows =
      snapshot?.rows.filter(({ epoch }) => epoch >= from && epoch <= to) ?? [];
    if (!snapshot || !rows.length)
      return {
        status: 'unavailable',
        source,
        onRecordFrom: null,
        data: null,
        reasons: [
          snapshot ? 'donation_history_unverified' : 'source_unavailable',
        ],
      };
    const amounts = new Map<number, bigint>();
    for (const { epoch, amount } of rows)
      amounts.set(epoch, (amounts.get(epoch) ?? 0n) + BigInt(amount));
    return {
      status: 'partial',
      source,
      onRecordFrom: null,
      // The gateway attests observed transactions, not a complete ledger history.
      // It also excludes unreturned deposits and does not attest paying addresses.
      reasons: [
        'donation_history_unverified',
        'unreturned_deposits_unavailable',
        ...(snapshot.capped && (snapshot.rows.at(-1)?.epoch ?? -1) >= from
          ? ['donation_page_limit']
          : []),
      ],
      data: {
        series: [...amounts]
          .reverse()
          .map(([epoch, amount]) => ({ epoch, amount: amount.toString() })),
        rows,
      },
    };
  }

  recent(): Promise<Snapshot | null> {
    this.pending ??= this.load().finally(() => {
      this.pending = undefined;
    });
    return this.pending;
  }

  private async load(): Promise<Snapshot | null> {
    const cached: { snapshot: Snapshot | null } | null = await this.cache
      .get<{ snapshot: Snapshot | null }>(KEY)
      .catch((): null => null);
    if (cached) return cached.snapshot;
    let snapshot: Snapshot | null = null;
    try {
      snapshot = await this.loadPages();
    } catch (error) {
      this.logger.warn(
        `Treasury donation gateway data unavailable (${gatewayFailureReason(error)})`,
      );
    }
    await this.cache.set(KEY, { snapshot }, TTL).catch(() => {});
    return snapshot;
  }

  private async loadPages(): Promise<Snapshot> {
    const rows: TreasuryDonation[] = [];
    const hashes = new Set<string>();
    const cursors = new Set<string>();
    const signal = AbortSignal.timeout(6000);
    let after: string | null = null;
    let epoch = 0;
    let readAt = '';
    for (let i = 0; i < MAX_PAGES; i++) {
      const answer = await this.chain.readGatewayGovernance<unknown>(
        ROUTE,
        after === null ? { limit: LIMIT } : { limit: LIMIT, after },
        signal,
      );
      if (i === 0) {
        epoch = answer.epoch;
        readAt = new Date(answer.updated_at).toISOString();
      }
      for (const row of pageSchema.parse(answer.data)) {
        // Pulse uses unsigned Unix microseconds and advances its live cursor
        // to the newest event. Never advance past the gateway snapshot.
        const occurredAt = Date.parse(row.at);
        if (
          !Number.isFinite(occurredAt) ||
          occurredAt < 0 ||
          occurredAt > Date.parse(readAt) ||
          row.epoch >
            Math.min(epoch, answer.epoch, rows.at(-1)?.epoch ?? epoch) ||
          hashes.has(row.tx_hash)
        )
          throw new Error('inconsistent treasury donation page');
        hashes.add(row.tx_hash);
        rows.push({
          epoch: row.epoch,
          reference: row.tx_hash,
          transaction: row.tx_hash,
          occurredAt: row.at,
          amount: row.amount,
          kind: 'donation',
          depositKind: null,
          payingAddresses: null,
          wallets: [],
        });
      }
      const next = answer.next_cursor;
      if (next === null) return { rows, epoch, readAt, capped: false };
      if (next === undefined || cursors.has(next))
        throw new Error('invalid treasury donation continuation');
      cursors.add(next);
      after = next;
    }
    return { rows, epoch, readAt, capped: true };
  }
}
