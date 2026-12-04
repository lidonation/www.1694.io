import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { isVotingOption } from 'src/governance/drep-stake.util';
import type { ChainHistory, ChainCertificate } from './chain-history.types';

export const HISTORY_PAGE_SIZE = 500;
export const HISTORY_MAX_CERTIFICATES = 10_000;
const SOURCE_BUDGET_MS = 5000;
/** Upper bound for background readers that pass a larger per-snapshot budget. */
export const MAX_SOURCE_BUDGET_MS = 60_000;
const uint = z.string().regex(/^\d+$/);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const tipSchema = z.object({
  block_hash: hash,
  slot: uint,
  time: z.coerce.date(),
  network: z.enum(['mainnet', 'preview']),
});
type SnapshotQuery = <T>(sql: string, params?: unknown[]) => Promise<T[]>;

export const certificateSchema = z
  .object({
    tx_hash: hash,
    cert_index: z.number().int().nonnegative(),
    tx_index: z.number().int().nonnegative(),
    slot: uint,
    epoch: z.number().int().nonnegative(),
    timestamp: z
      .union([z.string().min(1), z.date()])
      .pipe(z.coerce.date())
      .transform((d) => d.toISOString()),
    event_type: z.enum(['delegation', 'deregistration']),
    drep_id: z.string().min(1).nullable(),
    chain_id: z
      .string()
      .regex(/^[a-f0-9]{56}$/)
      .nullable(),
  })
  .superRefine((c, ctx) => {
    const automatic = isVotingOption(c.drep_id);
    if (
      (c.event_type === 'deregistration' &&
        (c.drep_id !== null || c.chain_id !== null)) ||
      (c.event_type === 'delegation' &&
        (!c.drep_id || (!automatic && !c.chain_id)))
    )
      ctx.addIssue({ code: 'custom', message: 'Invalid certificate target' });
  });
export function parseCertificates(value: unknown): ChainCertificate[] {
  return certificateSchema
    .array()
    .max(HISTORY_MAX_CERTIFICATES)
    .parse(value)
    .map((row) => ({
      ...row,
      timestamp: row.timestamp,
      drep_id: row.drep_id ?? null,
      chain_id: row.chain_id ?? null,
    }));
}

export const HISTORY_TIP_SQL = `SELECT encode(hash,'hex') AS block_hash,slot_no::text AS slot,time AT TIME ZONE 'UTC' AS time,
  (SELECT network_name FROM meta LIMIT 1) AS network
  FROM block WHERE slot_no IS NOT NULL ORDER BY slot_no DESC LIMIT 1`;
export const HISTORY_PAGE_SQL = `WITH certificates AS (
  SELECT dv.tx_id,dv.cert_index,'delegation'::text AS event_type,dh.view AS drep_id,
    CASE WHEN dh.view IN ('drep_always_abstain','drep_always_no_confidence') THEN NULL
      ELSE encode(dh.raw,'hex') END AS chain_id
  FROM delegation_vote dv JOIN stake_address sa ON sa.id=dv.addr_id
  JOIN drep_hash dh ON dh.id=dv.drep_hash_id WHERE sa.view=$1
  UNION ALL
  SELECT sd.tx_id,sd.cert_index,'deregistration',NULL,NULL
  FROM stake_deregistration sd JOIN stake_address sa ON sa.id=sd.addr_id WHERE sa.view=$1
)
SELECT encode(t.hash,'hex') AS tx_hash,c.cert_index,t.block_index AS tx_index,
  b.slot_no::text AS slot,b.epoch_no AS epoch,b.time AT TIME ZONE 'UTC' AS timestamp,
  c.event_type,c.drep_id,c.chain_id
FROM certificates c JOIN tx t ON t.id=c.tx_id JOIN block b ON b.id=t.block_id
WHERE t.valid_contract IS DISTINCT FROM false AND b.slot_no <= $2::bigint
  AND (b.slot_no,t.block_index,c.cert_index)>($3::bigint,$4::integer,$5::integer)
ORDER BY b.slot_no,t.block_index,c.cert_index LIMIT $6`;

@Injectable()
export class ChainHistorySource implements OnModuleDestroy {
  private db?: Promise<DataSource>;
  constructor(private readonly config: ConfigService) {}
  network(): 'preview' | 'mainnet' | null {
    const network = this.config.get<string>('VOTER_HISTORY_NETWORK');
    const appNetwork = this.config.get<string>('CARDANO_NETWORK');
    if (
      (network !== 'preview' && network !== 'mainnet') ||
      network !== appNetwork ||
      this.config.get<string>('VOTER_HISTORY_DBSYNC_COMPLETE') !== 'true' ||
      !this.config.get<string>('VOTER_HISTORY_DBSYNC_URL')
    )
      return null;
    return network;
  }
  private connection(): Promise<DataSource> {
    if (this.db === undefined) {
      const url = this.config.get<string>('VOTER_HISTORY_DBSYNC_URL');
      const parsed = new URL(url);
      if (!['postgres:', 'postgresql:'].includes(parsed.protocol))
        throw new Error('Invalid history source');
      const db = new DataSource({
        type: 'postgres',
        url,
        entities: [],
        logging: false,
        extra: {
          max: 2,
          connectionTimeoutMillis: 1000,
          statement_timeout: SOURCE_BUDGET_MS,
          idle_in_transaction_session_timeout: SOURCE_BUDGET_MS,
        },
      });
      this.db = db.initialize().catch((error: unknown) => {
        this.db = undefined;
        throw error;
      });
    }
    return this.db;
  }
  /**
   * Request paths keep the default 5s budget. Background jobs may pass a larger
   * budget, capped at MAX_SOURCE_BUDGET_MS, because they hold one of the two
   * pooled connections for that long.
   */
  async readSnapshot<T>(
    read: (query: SnapshotQuery, tip: z.infer<typeof tipSchema>) => Promise<T>,
    budgetMs = SOURCE_BUDGET_MS,
  ): Promise<T> {
    if (
      !Number.isSafeInteger(budgetMs) ||
      budgetMs <= 0 ||
      budgetMs > MAX_SOURCE_BUDGET_MS
    )
      throw new Error('Invalid history source budget');
    const network = this.network();
    if (!network) throw new Error('History source is not configured');
    const runner = (await this.connection()).createQueryRunner();
    try {
      await runner.connect();
      await runner.startTransaction('REPEATABLE READ');
      await runner.query('SET TRANSACTION READ ONLY');
      const deadline = Date.now() + budgetMs;
      const query: SnapshotQuery = async <Row>(
        sql: string,
        params: unknown[] = [],
      ) => {
        const remaining = deadline - Date.now();
        if (remaining <= 0) throw new Error('History source timeout');
        await runner.query(
          `SET LOCAL statement_timeout = ${Math.min(remaining, budgetMs)}`,
        );
        return runner.query(sql, params) as Promise<Row[]>;
      };
      const [tip] = tipSchema
        .array()
        .length(1)
        .parse(await query<unknown>(HISTORY_TIP_SQL));
      if (tip.network !== network)
        throw new Error('History source network mismatch');
      // db-sync block times are UTC timestamps without timezone.
      const age = Date.now() - tip.time.getTime();
      if (age < -60_000 || age > 120_000)
        throw new Error('History source tip is stale');
      const result = await read(query, tip);
      await runner.commitTransaction();
      return result;
    } catch (error) {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      throw error;
    } finally {
      await runner.release();
    }
  }
  async read(address: string): Promise<ChainHistory> {
    return this.readSnapshot(async (query, tip) => {
      const certificates: ChainCertificate[] = [];
      let cursor: [string, number, number] = ['-1', -1, -1];
      for (
        let page = 0;
        page <= HISTORY_MAX_CERTIFICATES / HISTORY_PAGE_SIZE;
        page++
      ) {
        const rows = parseCertificates(
          await query<unknown>(HISTORY_PAGE_SQL, [
            address,
            tip.slot,
            ...cursor,
            HISTORY_PAGE_SIZE,
          ]),
        );
        if (rows.length > HISTORY_PAGE_SIZE)
          throw new Error('Invalid history page');
        for (const row of rows) {
          if (BigInt(row.slot) > BigInt(tip.slot) || compare(row, cursor) <= 0)
            throw new Error('Invalid history order');
          cursor = [row.slot, row.tx_index, row.cert_index];
          certificates.push(row);
        }
        if (certificates.length > HISTORY_MAX_CERTIFICATES)
          throw new Error('History exceeds certificate budget');
        if (rows.length < HISTORY_PAGE_SIZE) {
          return {
            network: tip.network,
            block_hash: tip.block_hash,
            slot: tip.slot,
            certificates,
          };
        }
      }
      throw new Error('History exceeds page budget');
    });
  }
  impactNetwork() {
    return this.config.get<string>('VOTER_IMPACT_DBSYNC_COMPLETE') === 'true'
      ? this.network()
      : null;
  }
  async readImpact(address: string) {
    const network = this.impactNetwork();
    if (!network)
      throw new Error('Complete governance history is not configured');
    const { readImpactSnapshot } = await import('./impact-snapshot-source.js');
    return readImpactSnapshot(
      (await this.connection()).createQueryRunner(),
      address,
      network,
    );
  }
  async onModuleDestroy(): Promise<void> {
    if (this.db !== undefined) await (await this.db).destroy();
  }
}
function compare(row: ChainCertificate, cursor: [string, number, number]) {
  if (BigInt(row.slot) !== BigInt(cursor[0]))
    return BigInt(row.slot) > BigInt(cursor[0]) ? 1 : -1;
  return row.tx_index - cursor[1] || row.cert_index - cursor[2];
}
